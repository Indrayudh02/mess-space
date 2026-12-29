-- Billing is off until the operator adds themself to app_owner:
--   insert into app_owner (user_id) values ('<your auth user id>');
create table app_owner (
  user_id uuid primary key references auth.users on delete cascade,
  upi_id text,
  payee text
);
create table sub_payments (
  id bigint generated always as identity primary key,
  mess_id uuid not null references messes on delete cascade,
  member_id uuid references members on delete set null,
  utr text not null check (utr ~ '^[0-9A-Za-z]{8,35}$'),
  amount numeric not null,
  members integer not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- a rejected ID may be sent again (a typo by the reviewer), an accepted or waiting one may not
create unique index sub_utr on sub_payments (lower(utr)) where status <> 'rejected';
alter table app_owner enable row level security;
alter table sub_payments enable row level security;
revoke all on app_owner, sub_payments from anon, authenticated;

alter table messes
  add column trial_ends date not null default ((now() at time zone 'Asia/Kolkata')::date + 30),
  add column paid_until date,
  add column free_forever boolean not null default false;

-- only the functions below (run as the database owner) may change the plan
create function guard_plan() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon','authenticated') and (new.trial_ends, new.paid_until, new.free_forever)
     is distinct from (old.trial_ends, old.paid_until, old.free_forever) then
    raise exception 'The plan cannot be edited';
  end if;
  return new;
end $$;
create trigger plan_guard before update on messes for each row execute function guard_plan();

create function plan_active(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from app_owner) or coalesce((
    select free_forever or (now() at time zone 'Asia/Kolkata')::date <= greatest(trial_ends, paid_until)
    from messes where id = m), false)
$$;

create function plan_price(members integer) returns numeric language sql immutable as
$$ select 49 + 10 * greatest(members - 7, 0) $$;

-- an ended plan makes the mess view-only
create function need_plan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not plan_active(new.mess_id) then
    raise exception 'Your mess plan has ended. Renew it under More, Subscription.';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['meals','expenses','deposits','duty_done','rotations','away','staff_leave',
      'daily_menu','notices','late_requests','months','closed_months'] loop
    execute format('create trigger need_plan before insert or update on %I for each row execute function need_plan()', t);
  end loop;
end $$;

create function plan_info(m uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r messes; n integer; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if my_member(m) is null then raise exception 'Not a member'; end if;
  select * into r from messes where id = m;
  select count(*) into n from members where mess_id = m and left_on is null;
  return json_build_object(
    'billing', exists (select 1 from app_owner),
    'free', r.free_forever, 'active', plan_active(m),
    'paid', coalesce(r.paid_until >= r.trial_ends, false),
    'until', greatest(r.trial_ends, r.paid_until),
    'days', greatest(r.trial_ends, r.paid_until) - today,
    'members', n, 'price', plan_price(n),
    'upi', (select upi_id from app_owner where upi_id is not null limit 1),
    'payee', (select payee from app_owner where upi_id is not null limit 1),
    'can_pay', can_manage(m, today),
    'owner', exists (select 1 from app_owner where user_id = auth.uid()),
    'last', (select json_build_object('status', p.status, 'amount', p.amount, 'utr', p.utr)
             from sub_payments p where p.mess_id = m order by p.id desc limit 1));
end $$;

create function submit_payment(m uuid, utr text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not coalesce(can_manage(m, (now() at time zone 'Asia/Kolkata')::date), false) then
    raise exception 'Only the admin or manager can send the payment';
  end if;
  perform 1 from messes where id = m for update;
  if exists (select 1 from sub_payments p where p.mess_id = m and p.status = 'pending') then
    raise exception 'A payment is already waiting to be checked';
  end if;
  if exists (select 1 from sub_payments p where lower(p.utr) = lower(trim(submit_payment.utr)) and p.status <> 'rejected') then
    raise exception 'This transaction ID was already used';
  end if;
  select count(*) into n from members where mess_id = m and left_on is null;
  insert into sub_payments (mess_id, member_id, utr, amount, members)
  values (m, my_member(m), trim(submit_payment.utr), plan_price(n), n);
end $$;

create function owner_payments() returns table (id bigint, mess text, sender text, members integer,
  amount numeric, utr text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, ms.name, mb.name, p.members, p.amount, p.utr, p.status, p.created_at
  from sub_payments p join messes ms on ms.id = p.mess_id left join members mb on mb.id = p.member_id
  where exists (select 1 from app_owner where user_id = auth.uid())
  order by (p.status = 'pending') desc, p.id desc limit 40
$$;

create function decide_payment(pay bigint, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r sub_payments;
begin
  if not exists (select 1 from app_owner where user_id = auth.uid()) then raise exception 'Not allowed'; end if;
  select * into r from sub_payments where id = pay for update;
  if r.status is distinct from 'pending' then raise exception 'Already decided'; end if;
  update sub_payments set status = case when ok then 'approved' else 'rejected' end, decided_at = now() where id = pay;
  if ok then
    update messes set paid_until =
      (greatest((now() at time zone 'Asia/Kolkata')::date, trial_ends, paid_until) + interval '1 month')::date
    where id = r.mess_id;
  end if;
end $$;

create function set_upi(upi text, name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if trim(upi) !~ '^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$' then raise exception 'That does not look like a UPI ID'; end if;
  update app_owner set upi_id = trim(upi), payee = nullif(left(trim(name), 50), '') where user_id = auth.uid();
  if not found then raise exception 'Not allowed'; end if;
end $$;

revoke execute on function guard_plan(), plan_active(uuid), need_plan() from public, anon, authenticated;
revoke execute on function plan_info(uuid), submit_payment(uuid,text), owner_payments(), decide_payment(bigint,boolean), set_upi(text,text) from public, anon;
grant execute on function plan_info(uuid), submit_payment(uuid,text), owner_payments(), decide_payment(bigint,boolean), set_upi(text,text) to authenticated;

do $$
declare f text := pg_get_functiondef('public.push_due()'::regprocedure);
  a text := 'where n.created_at > now() - interval ''1 day'')';
begin
  if position(a in f) = 0 then raise exception 'push_due text not found'; end if;
  execute replace(f, a, 'where n.created_at > now() - interval ''1 day''
  union all
  select w.id, ''sub-'' || p.id, ''sub'', p.amount::text, null
  from sub_payments p cross join app_owner o
  join lateral (select who.id from who where who.user_id = o.user_id limit 1) w on true
  where p.status = ''pending''
  union all
  select w.id, ''subdone-'' || p.id, case p.status when ''approved'' then ''sub_yes'' else ''sub_no'' end, null, null
  from sub_payments p join who w on w.id = p.member_id
  where p.decided_at > now() - interval ''1 day'')');
end $$;
