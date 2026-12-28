-- null rules = one common pool (the original way). Otherwise:
-- {"from":"2027-01-01","fee":1250,"salary":0,"guest":"establishment"|"meals","leftover":"divide"|"keep"}
alter table messes add column rules jsonb check (rules is null or (
  (rules->>'from')::date is not null and (rules->>'fee')::numeric >= 0 and (rules->>'salary')::numeric >= 0
  and rules->>'guest' in ('meals','establishment') and rules->>'leftover' in ('divide','keep')));
alter table closed_months add column rules jsonb;
alter table deposits add column account text not null default 'meal' check (account in ('meal','establishment','bills'));
alter table expenses drop constraint expenses_kind_check;
alter table expenses add constraint expenses_kind_check
  check (kind in ('bazar','establishment','water','electricity','salary','other'));

create or replace function check_settings() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.name, new.lunch_cutoff, new.dinner_cutoff, new.guest_rate, new.carry_from, new.rules)
     is distinct from (old.name, old.lunch_cutoff, old.dinner_cutoff, old.guest_rate, old.carry_from, old.rules)
     and auth.uid() is not null and not is_admin(old.id) then
    raise exception 'Only the admin can change settings';
  end if;
  return new;
end $$;

create or replace function close_month(m uuid, mon date) returns void
language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('month', mon)::date;
        e date := (date_trunc('month', mon) + interval '1 month - 1 day')::date;
begin
  if not coalesce(can_manage(m, s), false) then raise exception 'Only the admin or that month''s manager can close it'; end if;
  if (now() at time zone 'Asia/Kolkata')::date <= e then raise exception 'A month can be closed only after it ends'; end if;
  if exists (select 1 from expenses where mess_id = m and not approved and spent_on between s and e)
     or exists (select 1 from deposits where mess_id = m and not approved and paid_on between s and e) then
    raise exception 'Approve or reject the waiting entries first';
  end if;
  insert into closed_months (mess_id, month, guest_rate, closed_by, rules)
  select m, s, guest_rate, my_member(m), case when (rules->>'from')::date <= s then rules end
  from messes where id = m
  on conflict do nothing;
end $$;

drop function hisab(uuid, date);
create function hisab(m uuid, mon date)
returns table (member_id uuid, name text, meals bigint, guest_meals bigint, meal_rate numeric,
  meal_cost numeric, guest_cost numeric, other_share numeric, paid numeric, balance numeric,
  separate boolean, fee numeric, est_back numeric, meal_paid numeric, est_paid numeric, bills_paid numeric)
language sql stable set search_path = public as $$
with p as (select date_trunc('month', mon)::date s,
                  (date_trunc('month', mon) + interval '1 month - 1 day')::date e),
cl as (select c.* from closed_months c, p where c.mess_id = m and c.month = p.s),
ms as (
  select coalesce((select guest_rate from cl), x.guest_rate) guest_rate,
    case when exists (select 1 from cl) then (select rules from cl)
         when (x.rules->>'from')::date <= p.s then x.rules end rules
  from messes x, p where x.id = m),
cfg as (
  select guest_rate, rules is not null as sep,
    coalesce((rules->>'fee')::numeric, 0) fee,
    coalesce(rules->>'guest', 'meals') guest_to,
    coalesce(rules->>'leftover', 'divide') leftover
  from ms),
mem as (select x.* from members x, p
        where x.mess_id = m and x.joined_on <= p.e and (x.left_on is null or x.left_on >= p.s)),
slots as (
  select mem.id, d::date as day, t.slot
  from mem cross join p
  cross join lateral generate_series(greatest(p.s, mem.joined_on),
                                     least(p.e, mem.left_on), interval '1 day') d
  cross join (values ('lunch'),('dinner')) t(slot)
  where cutoff_passed(m, d::date, t.slot)),
cnt as (
  select s.id, count(*) filter (where coalesce(x.is_on, true)) own,
         coalesce(sum(x.guests), 0)::bigint g
  from slots s left join meals x
    on x.member_id = s.id and x.meal_date = s.day and x.slot = s.slot
  group by s.id),
spent as (
  select e.* from expenses e join p on e.spent_on between p.s and p.e
  where e.mess_id = m and e.approved),
tot as (
  select
    case when sum(own) > 0 then
      greatest(coalesce((select sum(amount) from spent where kind = 'bazar'), 0)
        - case when cfg.guest_to = 'meals' then sum(g) * cfg.guest_rate else 0 end, 0) / sum(own)
      else 0 end rate,
    coalesce(sum(g), 0) * cfg.guest_rate guest_total
  from cfg left join cnt on true
  group by cfg.guest_to, cfg.guest_rate),
-- what is left of the fee (plus guest money) after establishment spending
pot as (
  select (select count(*) from mem) n,
    (select count(*) from mem) * cfg.fee
      + case when cfg.guest_to = 'establishment' then tot.guest_total else 0 end
      - coalesce((select sum(amount) from spent where kind in ('establishment','other')), 0) left_over,
    (now() at time zone 'Asia/Kolkata')::date > p.e ended
  from cfg, tot, p),
back as (
  select case
    when not cfg.sep or cfg.leftover = 'keep' or pot.n = 0 then 0
    when pot.left_over < 0 or pot.ended then pot.left_over / pot.n
    else 0 end amt
  from cfg, pot),
-- shared bills, split between the people chosen for each one
split as (
  select s.member_id, sum(e.amount / s.n) share
  from spent e cross join cfg
  cross join lateral (
    select z.member_id, count(*) over () n from (
      select es.member_id from expense_shares es where es.expense_id = e.id
      union all
      select mem.id from mem
      where not exists (select 1 from expense_shares where expense_id = e.id)
        and mem.joined_on <= e.spent_on and (mem.left_on is null or mem.left_on >= e.spent_on)
    ) z) s
  where e.kind <> 'bazar' and not (cfg.sep and e.kind in ('establishment','other'))
  group by s.member_id),
money as (
  select q.member_id,
    sum(q.amount) filter (where q.account = 'meal') meal,
    sum(q.amount) filter (where q.account = 'establishment') est,
    sum(q.amount) filter (where q.account = 'bills') bills,
    sum(q.amount) amt
  from (
    select d.member_id, d.amount, d.account from deposits d, p
      where d.mess_id = m and d.approved and d.paid_on between p.s and p.e
    union all
    select paid_by, amount, case when kind = 'bazar' then 'meal'
      when kind in ('establishment','other') then 'establishment' else 'bills' end
    from spent where paid_by is not null) q
  group by q.member_id)
select mem.id, mem.name, coalesce(c.own,0), coalesce(c.g,0), round(tot.rate,2),
  round(coalesce(c.own,0)*tot.rate, 2),
  coalesce(c.g,0) * cfg.guest_rate,
  round(coalesce(sp.share,0), 2),
  coalesce(mo.amt,0),
  round(coalesce(mo.amt,0) - coalesce(c.own,0)*tot.rate - coalesce(c.g,0)*cfg.guest_rate
        - coalesce(sp.share,0) - case when cfg.sep then cfg.fee else 0 end + back.amt, 2),
  cfg.sep, case when cfg.sep then cfg.fee else 0 end, round(back.amt, 2),
  coalesce(mo.meal,0), coalesce(mo.est,0), coalesce(mo.bills,0)
from mem cross join tot cross join cfg cross join back
left join cnt c on c.id = mem.id
left join split sp on sp.member_id = mem.id
left join money mo on mo.member_id = mem.id
order by mem.name
$$;
revoke execute on function hisab(uuid,date) from public, anon;
grant execute on function hisab(uuid,date) to authenticated, service_role;

-- the cook's fixed salary is entered once each month
create table salary_months (
  mess_id uuid not null references messes on delete cascade,
  month date not null,
  primary key (mess_id, month)
);
alter table salary_months enable row level security;
revoke all on salary_months from anon, authenticated;

create function add_salaries() returns void language plpgsql security definer set search_path = public as $$
declare r record; s date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
begin
  for r in
    select ms.id, (ms.rules->>'salary')::numeric amount,
      (select x.id from members x where x.mess_id = ms.id and x.is_admin and x.left_on is null limit 1) admin
    from messes ms
    where (ms.rules->>'from')::date <= s and (ms.rules->>'salary')::numeric > 0
      and not exists (select 1 from closed_months c where c.mess_id = ms.id and c.month = s)
  loop
    continue when r.admin is null;
    insert into salary_months values (r.id, s) on conflict do nothing;
    if found then
      insert into expenses (mess_id, created_by, kind, spent_on, amount, note, approved)
      values (r.id, r.admin, 'salary', s, r.amount, 'Cook salary', true);
    end if;
  end loop;
end $$;
revoke execute on function add_salaries() from public, anon, authenticated;

create function rules_changed() returns trigger language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
begin
  if (new.rules->>'salary')::numeric > 0 and (old.rules->>'salary') is distinct from (new.rules->>'salary')
     and not exists (select 1 from closed_months where mess_id = new.id and month = s) then
    update expenses set amount = (new.rules->>'salary')::numeric
      where mess_id = new.id and kind = 'salary' and spent_on = s and note = 'Cook salary';
  end if;
  perform add_salaries();
  return null;
end $$;
revoke execute on function rules_changed() from public, anon, authenticated;
create trigger salary_on_rules after update of rules on messes for each row execute function rules_changed();

-- shortly after midnight India time
select cron.schedule('mess-salary', '40 18 * * *', 'select public.add_salaries()');
