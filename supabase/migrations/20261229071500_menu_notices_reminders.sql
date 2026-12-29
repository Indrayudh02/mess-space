create table daily_menu (
  mess_id uuid not null references messes on delete cascade,
  meal_date date not null,
  slot text not null check (slot in ('lunch','dinner')),
  dish text not null check (char_length(dish) between 1 and 120),
  primary key (mess_id, meal_date, slot)
);
alter table daily_menu enable row level security;
create policy see on daily_menu for select to authenticated using (my_member(mess_id) is not null);
create policy manage on daily_menu for all to authenticated
  using (can_manage(mess_id, meal_date)) with check (can_manage(mess_id, meal_date));

create table notices (
  id bigint generated always as identity primary key,
  mess_id uuid not null references messes on delete cascade,
  member_id uuid not null references members on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);
alter table notices enable row level security;
create policy see on notices for select to authenticated using (my_member(mess_id) is not null);
create policy post on notices for insert to authenticated with check (member_id = my_member(mess_id));
create policy remove on notices for delete to authenticated
  using (member_id = my_member(mess_id) or can_manage(mess_id, (now() at time zone 'Asia/Kolkata')::date));

create table reminders (
  member_id uuid not null references members on delete cascade,
  day date not null,
  amount numeric not null,
  primary key (member_id, day)
);
-- no policies: written by remind_dues, read by push_due
alter table reminders enable row level security;
revoke all on reminders from anon, authenticated;

-- reminds everyone who owes money this month, at most once a day each
create function remind_dues(m uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date; n integer;
begin
  if not coalesce(can_manage(m, today), false) then raise exception 'Only the manager can send reminders'; end if;
  insert into reminders (member_id, day, amount)
  select h.member_id, today, ceil(-(h.balance + coalesce(o.amount, 0)))
  from hisab(m, today) h
  left join opening(m, today) o on o.member_id = h.member_id
  join members mb on mb.id = h.member_id and mb.left_on is null
  where h.balance + coalesce(o.amount, 0) <= -1
    and h.member_id is distinct from my_member(m)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function remind_dues(uuid) from public, anon;
grant execute on function remind_dues(uuid) to authenticated;

do $$
declare f text := pg_get_functiondef('public.push_due()'::regprocedure);
  a text := 'where l.decided_at > now() - interval ''1 day'')';
begin
  if position(a in f) = 0 then raise exception 'push_due text not found'; end if;
  execute replace(f, a, 'where l.decided_at > now() - interval ''1 day''
  union all
  select w.id, ''due-'' || r.day, ''due'', r.amount::text, null
  from reminders r join who w on w.id = r.member_id
  where r.day = (now() at time zone ''Asia/Kolkata'')::date
  union all
  select w.id, ''notice-'' || n.id, ''notice'', left(n.body, 120), p.name
  from notices n join who w on w.mess_id = n.mess_id and w.id <> n.member_id
  join members p on p.id = n.member_id
  where n.created_at > now() - interval ''1 day'')');
end $$;
