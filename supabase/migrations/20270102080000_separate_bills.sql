-- Rent, Wi-Fi, cook salary, electricity and water are each kept on their own,
-- apart from the meal and establishment hisab. Used by messes with separate rules.

alter table deposits drop constraint deposits_account_check;
alter table deposits add constraint deposits_account_check
  check (account in ('meal','establishment','rent','wifi','cook','electricity','water'));

create table bill_items (
  mess_id uuid not null references messes on delete cascade,
  item text not null check (item in ('rent','wifi','cook','electricity','water')),
  enabled boolean not null default true,
  collector_id uuid references members on delete set null,
  due_day integer check (due_day between 1 and 28),
  total numeric check (total >= 0),
  upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$'),
  upi_name text check (char_length(upi_name) <= 50),
  primary key (mess_id, item)
);
create table rent_shares (
  mess_id uuid not null references messes on delete cascade,
  member_id uuid primary key references members on delete cascade,
  amount numeric not null check (amount >= 0)
);
create table bill_due_dates (
  mess_id uuid not null references messes on delete cascade,
  item text not null,
  month date not null,
  due date not null,
  primary key (mess_id, item, month)
);
create table bill_charges (
  id bigint generated always as identity primary key,
  mess_id uuid not null references messes on delete cascade,
  month date not null,
  item text not null check (item in ('rent','wifi','cook','electricity')),
  member_id uuid not null references members on delete cascade,
  amount numeric not null check (amount > 0),
  auto boolean not null default false,
  batch uuid,
  note text check (char_length(note) <= 60),
  created_at timestamptz not null default now()
);
create index on bill_charges (mess_id, month);

-- everyone in the mess can read; changes go through the functions below
do $$
declare t text;
begin
  foreach t in array array['bill_items','rent_shares','bill_due_dates','bill_charges'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy see on %I for select to authenticated using (my_member(mess_id) is not null)', t);
    execute format('create trigger need_plan before insert or update on %I for each row execute function need_plan()', t);
    execute format('alter publication supabase_realtime add table %I', t);
  end loop;
end $$;

-- who looks after an item: the admin, its collector, and for water the monthly manager
create function bill_manager(m uuid, i text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin(m)
    or case when i = 'water' then can_manage(m, (now() at time zone 'Asia/Kolkata')::date)
       else exists (select 1 from bill_items where mess_id = m and item = i and collector_id = my_member(m)) end
$$;

drop policy manage on deposits;
create policy manage on deposits for all to authenticated
  using (is_admin(mess_id) or (account in ('meal','establishment','water') and can_manage(mess_id, paid_on)))
  with check (is_admin(mess_id) or (account in ('meal','establishment','water') and can_manage(mess_id, paid_on)));
create policy collect on deposits for all to authenticated
  using (account in ('rent','wifi','cook','electricity') and bill_manager(mess_id, account))
  with check (account in ('rent','wifi','cook','electricity') and bill_manager(mess_id, account));

-- this month's charges for rent, Wi-Fi and the cook, from what is set up
create function bill_generate(m uuid, mon date) returns void
language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('month', mon)::date;
        e date := (date_trunc('month', mon) + interval '1 month - 1 day')::date;
begin
  if not coalesce((select (rules->>'from')::date <= s from messes where id = m), false)
     or exists (select 1 from closed_months where mess_id = m and month = s) then return; end if;
  delete from bill_charges where mess_id = m and month = s and auto;
  with mem as (select id from members where mess_id = m and joined_on <= e and (left_on is null or left_on >= s))
  insert into bill_charges (mess_id, month, item, member_id, amount, auto)
  select m, s, i.item, mem.id, round(i.total / (select count(*) from mem), 2), true
  from bill_items i cross join mem
  where i.mess_id = m and i.enabled and i.item in ('wifi','cook') and i.total > 0
    and round(i.total / (select count(*) from mem), 2) > 0
  union all
  select m, s, 'rent', mem.id, r.amount, true
  from mem join rent_shares r on r.member_id = mem.id
  where r.amount > 0 and coalesce((select enabled from bill_items where mess_id = m and item = 'rent'), true);
end $$;

create function bill_generate_all() returns void
language plpgsql security definer set search_path = public as $$
declare r record; s date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
begin
  for r in select id from messes where (rules->>'from')::date <= s loop
    -- once made, a month is only redone when the setup or the members change
    if not exists (select 1 from bill_charges where mess_id = r.id and month = s and auto) then
      perform bill_generate(r.id, s);
    end if;
  end loop;
end $$;

-- a member coming or going changes the equal shares of the running month
create function bill_members_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform bill_generate(coalesce(new.mess_id, old.mess_id), (now() at time zone 'Asia/Kolkata')::date);
  return null;
end $$;
create trigger bill_members after insert or delete or update of left_on, joined_on on members
  for each row execute function bill_members_changed();

create function set_bill(m uuid, i text, on_ boolean, collector uuid, day integer, amount numeric, upi text, upi_holder text)
returns void language plpgsql security definer set search_path = public as $$
declare keep bill_items; admin boolean := coalesce(is_admin(m), false);
begin
  if not coalesce(bill_manager(m, i), false) then raise exception 'Only the admin or the collector can change this'; end if;
  select * into keep from bill_items where mess_id = m and item = i;
  if not admin then
    -- a collector cannot hand the job over or switch the item off
    on_ := coalesce(keep.enabled, i <> 'wifi'); collector := keep.collector_id;
  end if;
  if collector is not null and not exists (select 1 from members where id = collector and mess_id = m and left_on is null) then
    raise exception 'The collector must be a member';
  end if;
  insert into bill_items (mess_id, item, enabled, collector_id, due_day, total, upi_id, upi_name)
  values (m, i, on_, collector, day, amount, nullif(trim(upi), ''), nullif(trim(upi_holder), ''))
  on conflict (mess_id, item) do update set enabled = excluded.enabled, collector_id = excluded.collector_id,
    due_day = excluded.due_day, total = excluded.total, upi_id = excluded.upi_id, upi_name = excluded.upi_name;
  if i in ('rent','wifi','cook') then perform bill_generate(m, (now() at time zone 'Asia/Kolkata')::date); end if;
end $$;

create function set_rent(m uuid, shares jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(bill_manager(m, 'rent'), false) then raise exception 'Only the admin or the collector can change this'; end if;
  insert into rent_shares (mess_id, member_id, amount)
  select m, x.id, coalesce((shares->>x.id::text)::numeric, 0) from members x where x.mess_id = m and shares ? x.id::text
  on conflict (member_id) do update set amount = excluded.amount;
  perform bill_generate(m, (now() at time zone 'Asia/Kolkata')::date);
end $$;

create function set_due_date(m uuid, i text, mon date, due_on date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(bill_manager(m, i), false) then raise exception 'Only the admin or the collector can change this'; end if;
  if due_on is null then
    delete from bill_due_dates where mess_id = m and item = i and month = date_trunc('month', mon);
  else
    insert into bill_due_dates values (m, i, date_trunc('month', mon)::date, due_on)
    on conflict (mess_id, item, month) do update set due = excluded.due;
  end if;
end $$;

create function add_split(m uuid, mon date, amount numeric, who uuid[], note text) returns void
language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('month', mon)::date; n integer := coalesce(cardinality(who), 0); b uuid := gen_random_uuid();
begin
  if not coalesce(bill_manager(m, 'electricity'), false) then raise exception 'Only the admin or the collector can change this'; end if;
  if exists (select 1 from closed_months where mess_id = m and month = s) then raise exception 'That month is closed'; end if;
  if n = 0 then raise exception 'Choose who shares this'; end if;
  if not coalesce(amount > 0 and round(amount / n, 2) > 0, false) then raise exception 'Enter the amount'; end if;
  if (select count(*) from members where mess_id = m and id = any(who)) <> n then raise exception 'Choose who shares this'; end if;
  insert into bill_charges (mess_id, month, item, member_id, amount, batch, note)
  select m, s, 'electricity', x, round(amount / n, 2), b, nullif(left(trim(note), 60), '') from unnest(who) x;
end $$;

create function delete_split(m uuid, split uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(bill_manager(m, 'electricity'), false) then raise exception 'Only the admin or the collector can change this'; end if;
  if exists (select 1 from bill_charges c join closed_months k on k.mess_id = c.mess_id and k.month = c.month
             where c.mess_id = m and c.batch = split) then raise exception 'That month is closed'; end if;
  delete from bill_charges where mess_id = m and batch = split;
end $$;

-- where every member stands on every item, as of one month
create function bill_rows(m uuid, mon date)
returns table (member_id uuid, item text, charged numeric, carried numeric, paid numeric, due numeric,
  pending numeric, due_date date)
language sql stable security definer set search_path = public as $$
with p as (
  select (ms.rules->>'from')::date f, date_trunc('month', mon)::date s,
         (date_trunc('month', mon) + interval '1 month - 1 day')::date e
  from messes ms where ms.id = m and (ms.rules->>'from')::date <= date_trunc('month', mon)),
water as (
  select x.* from expenses x, p
  where x.mess_id = m and x.kind = 'water' and x.approved and x.spent_on between p.f and p.e),
charges as (
  select c.member_id, c.item, c.month, c.amount from bill_charges c, p
  where c.mess_id = m and c.month between p.f and p.s
  union all
  select z.member_id, 'water', date_trunc('month', w.spent_on)::date, round(w.amount / z.n, 2)
  from water w cross join lateral (
    select y.member_id, count(*) over () n from (
      select es.member_id from expense_shares es where es.expense_id = w.id
      union all
      select mb.id from members mb where mb.mess_id = m and mb.joined_on <= w.spent_on
        and (mb.left_on is null or mb.left_on >= w.spent_on)
        and not exists (select 1 from expense_shares where expense_id = w.id)
    ) y) z),
money as (
  select d.member_id, d.account item, d.paid_on, d.amount, d.approved from deposits d, p
  where d.mess_id = m and d.account in ('rent','wifi','cook','electricity','water') and d.paid_on between p.f and p.e
  union all
  select w.paid_by, 'water', w.spent_on, w.amount, true from water w where w.paid_by is not null),
sums as (
  select q.member_id, q.item,
    sum(q.charged) charged, sum(q.before) - sum(q.paid_before) carried, sum(q.paid) paid, sum(q.pending) pending
  from (
    select c.member_id, c.item,
      case when c.month = p.s then c.amount else 0 end charged,
      case when c.month < p.s then c.amount else 0 end before,
      0::numeric paid_before, 0::numeric paid, 0::numeric pending
    from charges c, p
    union all
    select y.member_id, y.item, 0, 0,
      case when y.approved and y.paid_on < p.s then y.amount else 0 end,
      case when y.approved and y.paid_on >= p.s then y.amount else 0 end,
      case when not y.approved and y.paid_on >= p.s then y.amount else 0 end
    from money y, p) q
  group by q.member_id, q.item)
select s.member_id, s.item, s.charged, s.carried, s.paid, s.carried + s.charged - s.paid, s.pending,
  coalesce(o.due, p.s + (i.due_day - 1))
from sums s cross join p
left join bill_items i on i.mess_id = m and i.item = s.item
left join bill_due_dates o on o.mess_id = m and o.item = s.item and o.month = p.s
$$;

create function bill_ledger(m uuid, mon date)
returns table (member_id uuid, item text, charged numeric, carried numeric, paid numeric, due numeric,
  pending numeric, due_date date)
language sql stable security definer set search_path = public as $$
  select * from bill_rows(m, mon) where my_member(m) is not null
$$;

revoke execute on function bill_generate(uuid,date), bill_generate_all(), bill_members_changed(), bill_rows(uuid,date)
  from public, anon, authenticated;
revoke execute on function bill_manager(uuid,text), set_bill(uuid,text,boolean,uuid,integer,numeric,text,text),
  set_rent(uuid,jsonb), set_due_date(uuid,text,date,date), add_split(uuid,date,numeric,uuid[],text),
  delete_split(uuid,uuid), bill_ledger(uuid,date) from public, anon;
grant execute on function bill_manager(uuid,text), set_bill(uuid,text,boolean,uuid,integer,numeric,text,text),
  set_rent(uuid,jsonb), set_due_date(uuid,text,date,date), add_split(uuid,date,numeric,uuid[],text),
  delete_split(uuid,uuid), bill_ledger(uuid,date) to authenticated;

-- the meal and establishment hisab no longer takes in the other bills
do $$
declare f text := pg_get_functiondef('public.hisab(uuid,date)'::regprocedure);
  a text := 'where e.kind <> ''bazar'' and not (cfg.sep and e.kind in (''establishment'',''other''))';
  b text := 'where d.mess_id = m and d.approved and d.paid_on between p.s and p.e';
  c text := 'from spent where paid_by is not null) q';
begin
  if position(a in f) = 0 or position(b in f) = 0 or position(c in f) = 0 then raise exception 'hisab text not found'; end if;
  f := replace(f, a, 'where e.kind <> ''bazar'' and not cfg.sep');
  f := replace(f, b, b || '
        and (not (select sep from cfg) or d.account in (''meal'',''establishment''))');
  f := replace(f, c, 'from spent where paid_by is not null
      and (not (select sep from cfg) or kind in (''bazar'',''establishment'',''other''))) q');
  execute f;
end $$;

-- the cook's salary is now a charge of its own, not an expense from the fund
insert into bill_items (mess_id, item, total)
select id, 'cook', (rules->>'salary')::numeric from messes where (rules->>'salary')::numeric > 0;
select cron.unschedule('mess-salary');
drop function add_salaries();
select cron.schedule('mess-bills', '5,35 * * * *', 'select public.bill_generate_all()');
select bill_generate_all();

-- deadline reminders, the day before and on the day, not at night
do $$
declare f text := pg_get_functiondef('public.push_due()'::regprocedure);
  a text := 'where p.decided_at > now() - interval ''1 day'')';
begin
  if position(a in f) = 0 then raise exception 'push_due text not found'; end if;
  execute replace(f, a, 'where p.decided_at > now() - interval ''1 day''
  union all
  select w.id, ''bill-'' || l.item || ''-'' || d.today, ''bill'', l.item, ceil(l.due)::text
  from (select distinct who.mess_id from who) x cross join d
  cross join lateral bill_rows(x.mess_id, d.today) l
  join who w on w.id = l.member_id
  where d.daytime and l.due >= 1 and d.today between l.due_date - 1 and l.due_date)');
end $$;
