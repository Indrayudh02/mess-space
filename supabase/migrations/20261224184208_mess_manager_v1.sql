create table messes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lunch_cutoff time not null default '07:00',
  dinner_cutoff time not null default '18:00',
  guest_rate numeric(8,2) not null default 40,
  qr_path text
);
create table members (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references messes,
  user_id uuid references auth.users,
  email text,
  name text not null,
  is_admin boolean not null default false,
  joined_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  left_on date,
  unique (mess_id, id),
  unique (mess_id, user_id)
);
create table months (
  mess_id uuid not null references messes,
  month date not null check (extract(day from month) = 1),
  manager_id uuid not null,
  locked boolean not null default false,
  primary key (mess_id, month),
  foreign key (mess_id, manager_id) references members (mess_id, id)
);
create table meals (
  mess_id uuid not null,
  member_id uuid not null,
  meal_date date not null,
  slot text not null check (slot in ('lunch','dinner')),
  is_on boolean not null default true,
  guests int not null default 0 check (guests between 0 and 10),
  primary key (member_id, meal_date, slot),
  foreign key (mess_id, member_id) references members (mess_id, id)
);
create table duties (
  mess_id uuid not null,
  duty_date date not null,
  kind text not null check (kind in ('cooking','bazar','garbage')),
  member_id uuid not null,
  primary key (mess_id, duty_date, kind),
  foreign key (mess_id, member_id) references members (mess_id, id)
);
create table expenses (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references messes,
  spent_on date not null,
  kind text not null check (kind in ('bazar','establishment','water','electricity','other')),
  amount numeric(10,2) not null check (amount > 0),
  note text,
  paid_by uuid,
  bill_path text,
  created_by uuid not null,
  unique (mess_id, id),
  foreign key (mess_id, paid_by) references members (mess_id, id),
  foreign key (mess_id, created_by) references members (mess_id, id)
);
create table expense_shares (
  mess_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  primary key (expense_id, member_id),
  foreign key (mess_id, expense_id) references expenses (mess_id, id) on delete cascade,
  foreign key (mess_id, member_id) references members (mess_id, id)
);
create table deposits (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  member_id uuid not null,
  amount numeric(10,2) not null check (amount > 0),
  paid_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  txn_ref text,
  approved boolean not null default false,
  foreign key (mess_id, member_id) references members (mess_id, id)
);

create function my_member(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where mess_id = m and user_id = auth.uid() and left_on is null
$$;
create function is_admin(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where id = my_member(m) and is_admin)
$$;
create function can_manage(m uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin(m) or exists (select 1 from months
    where mess_id = m and month = date_trunc('month', d)::date and manager_id = my_member(m))
$$;
create function has_bazar(m uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from duties
    where mess_id = m and duty_date = d and kind = 'bazar' and member_id = my_member(m))
$$;
create function cutoff_passed(m uuid, d date, s text) returns boolean
language sql stable security definer set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata') >=
         d + case s when 'lunch' then lunch_cutoff else dinner_cutoff end
  from messes where id = m
$$;

create function check_meal() returns trigger language plpgsql set search_path = public as $$
declare r meals;
begin
  foreach r in array case tg_op when 'INSERT' then array[new]
                               when 'DELETE' then array[old]
                               else array[old, new] end loop
    if not can_manage(r.mess_id, r.meal_date) and cutoff_passed(r.mess_id, r.meal_date, r.slot) then
      raise exception 'Cut-off time has passed';
    end if;
  end loop;
  return coalesce(new, old);
end $$;
create trigger meal_cutoff before insert or update or delete on meals
  for each row execute function check_meal();

create function check_locked() returns trigger language plpgsql
security definer set search_path = public as $$
declare rows jsonb[]; r jsonb;
begin
  rows := case tg_op when 'INSERT' then array[to_jsonb(new)]
                     when 'DELETE' then array[to_jsonb(old)]
                     else array[to_jsonb(old), to_jsonb(new)] end;
  foreach r in array rows loop
    if exists (select 1 from months where locked and mess_id = (r->>'mess_id')::uuid
        and month = date_trunc('month',
              coalesce(r->>'meal_date', r->>'spent_on', r->>'paid_on')::date)::date) then
      raise exception 'This month is locked';
    end if;
  end loop;
  return coalesce(new, old);
end $$;
create trigger lock_meals before insert or update or delete on meals
  for each row execute function check_locked();
create trigger lock_expenses before insert or update or delete on expenses
  for each row execute function check_locked();
create trigger lock_deposits before insert or update or delete on deposits
  for each row execute function check_locked();

create function check_size() returns trigger language plpgsql
security definer set search_path = public as $$
begin
  perform 1 from messes where id = new.mess_id for update;
  if new.left_on is null and (select count(*) from members
      where mess_id = new.mess_id and left_on is null and id <> new.id) >= 10 then
    raise exception 'A mess can have at most 10 members';
  end if;
  return new;
end $$;
create trigger max_members before insert or update on members
  for each row execute function check_size();

create function create_mess(mess_name text, my_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  insert into messes (name) values (mess_name) returning id into m;
  insert into members (mess_id, user_id, name, is_admin) values (m, auth.uid(), my_name, true);
  return m;
end $$;
create function claim_membership() returns void
language sql security definer set search_path = public as $$
  update members set user_id = auth.uid()
  where user_id is null and lower(email) = lower(auth.jwt()->>'email')
$$;

alter table messes enable row level security;
alter table members enable row level security;
alter table months enable row level security;
alter table meals enable row level security;
alter table duties enable row level security;
alter table expenses enable row level security;
alter table expense_shares enable row level security;
alter table deposits enable row level security;

create policy see on messes for select using (my_member(id) is not null);
create policy edit on messes for update
  using (can_manage(id, (now() at time zone 'Asia/Kolkata')::date));
create policy see on members        for select using (my_member(mess_id) is not null);
create policy see on months         for select using (my_member(mess_id) is not null);
create policy see on meals          for select using (my_member(mess_id) is not null);
create policy see on duties         for select using (my_member(mess_id) is not null);
create policy see on expenses       for select using (my_member(mess_id) is not null);
create policy see on expense_shares for select using (my_member(mess_id) is not null);
create policy see on deposits       for select using (my_member(mess_id) is not null);
create policy admin on members for all using (is_admin(mess_id)) with check (is_admin(mess_id));
create policy admin on months  for all using (is_admin(mess_id)) with check (is_admin(mess_id));
create policy own on meals for insert
  with check (member_id = my_member(mess_id) or can_manage(mess_id, meal_date));
create policy own_edit on meals for update
  using (member_id = my_member(mess_id) or can_manage(mess_id, meal_date));
create policy manage_delete on meals for delete using (can_manage(mess_id, meal_date));
create policy manage on duties for all
  using (can_manage(mess_id, duty_date)) with check (can_manage(mess_id, duty_date));
create policy manage on expenses for all
  using (can_manage(mess_id, spent_on)) with check (can_manage(mess_id, spent_on));
create policy bazar_add on expenses for insert
  with check (kind = 'bazar' and has_bazar(mess_id, spent_on) and created_by = my_member(mess_id)
              and (paid_by is null or paid_by = my_member(mess_id)));
create policy bazar_edit on expenses for update
  using (kind = 'bazar' and has_bazar(mess_id, spent_on) and created_by = my_member(mess_id))
  with check (kind = 'bazar' and has_bazar(mess_id, spent_on) and created_by = my_member(mess_id)
              and (paid_by is null or paid_by = my_member(mess_id)));
create policy manage on expense_shares for all
  using (exists (select 1 from expenses e where e.id = expense_id and can_manage(e.mess_id, e.spent_on)))
  with check (exists (select 1 from expenses e where e.id = expense_id and can_manage(e.mess_id, e.spent_on)));
create policy claim on deposits for insert
  with check (member_id = my_member(mess_id) and not approved);
create policy manage on deposits for all
  using (can_manage(mess_id, paid_on)) with check (can_manage(mess_id, paid_on));

create function hisab(m uuid, mon date)
returns table (member_id uuid, name text, meals bigint, guest_meals bigint,
               meal_rate numeric, meal_cost numeric, guest_cost numeric,
               other_share numeric, paid numeric, balance numeric)
language sql stable set search_path = public as $$
with p as (select date_trunc('month', mon)::date s,
                  (date_trunc('month', mon) + interval '1 month - 1 day')::date e),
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
tot as (
  select case when sum(own) > 0 then
    greatest(coalesce((select sum(amount) from expenses, p where mess_id = m and kind = 'bazar'
              and spent_on between p.s and p.e), 0)
      - sum(g) * (select guest_rate from messes where id = m), 0) / sum(own)
    else 0 end rate
  from cnt),
split as (
  select s.member_id, sum(e.amount / s.n) share
  from expenses e join p on e.spent_on between p.s and p.e
  cross join lateral (
    select z.member_id, count(*) over () n from (
      select es.member_id from expense_shares es where es.expense_id = e.id
      union all
      select mem.id from mem
      where not exists (select 1 from expense_shares where expense_id = e.id)
        and mem.joined_on <= e.spent_on and (mem.left_on is null or mem.left_on >= e.spent_on)
    ) z) s
  where e.mess_id = m and e.kind <> 'bazar'
  group by s.member_id),
money as (
  select member_id, sum(amount) amt from (
    select d.member_id, d.amount from deposits d, p
      where d.mess_id = m and d.approved and d.paid_on between p.s and p.e
    union all
    select e.paid_by, e.amount from expenses e, p
      where e.mess_id = m and e.paid_by is not null and e.spent_on between p.s and p.e) q
  group by member_id)
select mem.id, mem.name, coalesce(c.own,0), coalesce(c.g,0), round(tot.rate,2),
  round(coalesce(c.own,0)*tot.rate, 2),
  coalesce(c.g,0) * ms.guest_rate,
  round(coalesce(sp.share,0), 2),
  coalesce(mo.amt,0),
  round(coalesce(mo.amt,0) - coalesce(c.own,0)*tot.rate
        - coalesce(c.g,0)*ms.guest_rate - coalesce(sp.share,0), 2)
from mem cross join tot
join messes ms on ms.id = m
left join cnt c on c.id = mem.id
left join split sp on sp.member_id = mem.id
left join money mo on mo.member_id = mem.id
order by mem.name
$$;

-- logged-out visitors cannot call any of these
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
