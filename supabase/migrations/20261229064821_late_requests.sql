alter table messes add column late_off boolean not null default false;

create table late_requests (
  id bigint generated always as identity primary key,
  mess_id uuid not null references messes on delete cascade,
  member_id uuid not null references members on delete cascade,
  meal_date date not null,
  slot text not null check (slot in ('lunch','dinner')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid references members on delete set null,
  decided_at timestamptz,
  unique (member_id, meal_date, slot)
);
alter table late_requests enable row level security;
-- everyone in the mess can see them; changes go through the functions below
create policy late_read on late_requests for select to authenticated using (my_member(mess_id) is not null);

-- after cut-off a meal changes only through an approved request
create or replace function check_meal() returns trigger language plpgsql set search_path = public as $$
declare r meals;
begin
  if current_setting('app.late_ok', true) = 'on' then return coalesce(new, old); end if;
  foreach r in array case tg_op when 'INSERT' then array[new]
                               when 'DELETE' then array[old]
                               else array[old, new] end loop
    -- deleting stays open to managers so that removing a member still works
    if (tg_op <> 'DELETE' or r.member_id is not distinct from my_member(r.mess_id)
        or not can_manage(r.mess_id, r.meal_date))
       and cutoff_passed(r.mess_id, r.meal_date, r.slot) then
      raise exception 'Cut-off time has passed';
    end if;
  end loop;
  return coalesce(new, old);
end $$;

create function request_late(m uuid, slot text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := my_member(m);
        at timestamp := now() at time zone 'Asia/Kolkata';
        cut time;
begin
  if me is null then raise exception 'Not a member'; end if;
  if slot not in ('lunch','dinner') then raise exception 'Unknown meal'; end if;
  select case request_late.slot when 'lunch' then lunch_cutoff else dinner_cutoff end into cut
    from messes where id = m and late_off;
  if cut is null then raise exception 'Late requests are not allowed in this mess'; end if;
  if at < at::date + cut then raise exception 'Cut-off has not passed yet'; end if;
  if at > at::date + cut + interval '1 hour' then
    raise exception 'Too late: requests close one hour after cut-off';
  end if;
  if not exists (select 1 from months mo where mo.mess_id = m and mo.manager_id is not null
      and mo.month = date_trunc('month', at)::date) then
    raise exception 'No manager is chosen for this month';
  end if;
  perform 1 from members where id = me for update;
  if exists (select 1 from meals x where x.member_id = me and x.meal_date = at::date
      and x.slot = request_late.slot and not x.is_on) then
    raise exception 'This meal is already off';
  end if;
  if exists (select 1 from late_requests l where l.member_id = me and l.meal_date = at::date
      and l.slot = request_late.slot) then
    raise exception 'You already asked for this meal';
  end if;
  if (select count(*) from late_requests l where l.member_id = me
      and date_trunc('month', l.meal_date) = date_trunc('month', at)) >= 3 then
    raise exception 'You have used all 3 requests this month';
  end if;
  insert into late_requests (mess_id, member_id, meal_date, slot) values (m, me, at::date, request_late.slot);
end $$;

create function cancel_late(req bigint) returns void
language sql security definer set search_path = public as $$
  delete from late_requests where id = req and status = 'pending' and member_id = my_member(mess_id)
$$;

-- only that month's manager decides, not even the admin
create function decide_late(req bigint, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r late_requests; me uuid;
begin
  select * into r from late_requests where id = req for update;
  me := my_member(r.mess_id);
  if me is null or not exists (select 1 from months mo where mo.mess_id = r.mess_id and mo.manager_id = me
      and mo.month = date_trunc('month', r.meal_date)::date) then
    raise exception 'Only this month''s manager can decide';
  end if;
  if r.status <> 'pending' then raise exception 'Already decided'; end if;
  if exists (select 1 from closed_months c where c.mess_id = r.mess_id
      and c.month = date_trunc('month', r.meal_date)::date) then
    raise exception 'That month is closed';
  end if;
  if ok then
    perform set_config('app.late_ok', 'on', true);
    insert into meals (mess_id, member_id, meal_date, slot, is_on, guests)
    values (r.mess_id, r.member_id, r.meal_date, r.slot, false, 0)
    on conflict (member_id, meal_date, slot) do update set is_on = false;
    perform set_config('app.late_ok', 'off', true);
  end if;
  update late_requests set status = case when ok then 'approved' else 'rejected' end,
    decided_by = me, decided_at = now() where id = req;
end $$;

revoke execute on function request_late(uuid,text), cancel_late(bigint), decide_late(bigint,boolean) from public, anon;
grant execute on function request_late(uuid,text), cancel_late(bigint), decide_late(bigint,boolean) to authenticated;

create or replace function check_settings() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.name, new.lunch_cutoff, new.dinner_cutoff, new.guest_rate, new.carry_from, new.rules, new.has_maid, new.late_off)
     is distinct from (old.name, old.lunch_cutoff, old.dinner_cutoff, old.guest_rate, old.carry_from, old.rules, old.has_maid, old.late_off)
     and auth.uid() is not null and not is_admin(old.id) then
    raise exception 'Only the admin can change settings';
  end if;
  return new;
end $$;

do $$
declare f text := pg_get_functiondef('public.close_month(uuid,date)'::regprocedure);
  a text := 'insert into closed_months';
begin
  if position(a in f) = 0 then raise exception 'close_month text not found'; end if;
  execute replace(f, a, 'if exists (select 1 from late_requests where mess_id = m and status = ''pending'' and meal_date between s and e) then
    raise exception ''Approve or reject the waiting entries first'';
  end if;
  insert into closed_months');

  f := pg_get_functiondef('public.push_due()'::regprocedure);
  a := 'and not x.approved)';
  if position(a in f) = 0 then raise exception 'push_due text not found'; end if;
  execute replace(f, a, 'and not x.approved
  union all
  select w.id, ''late-'' || l.id, ''late'', l.slot, null
  from late_requests l
  join months mo on mo.mess_id = l.mess_id and mo.month = date_trunc(''month'', l.meal_date)::date
  join who w on w.id = mo.manager_id
  where l.status = ''pending''
  union all
  select w.id, ''latedone-'' || l.id, case l.status when ''approved'' then ''late_yes'' else ''late_no'' end, l.slot, null
  from late_requests l join who w on w.id = l.member_id
  where l.decided_at > now() - interval ''1 day'')');
end $$;
