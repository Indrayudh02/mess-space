-- going away starts and ends at a meal, not only at a day. Both ends are meals missed.
alter table away
  add column from_slot text not null default 'lunch' check (from_slot in ('lunch','dinner')),
  add column to_slot text not null default 'dinner' check (to_slot in ('lunch','dinner')),
  add column back_at timestamptz;

create function is_away(who uuid, d date, s text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from away a where a.member_id = who
    and (d, (s = 'dinner')::int) >= (a.from_date, (a.from_slot = 'dinner')::int)
    and (d, (s = 'dinner')::int) <= (a.to_date, (a.to_slot = 'dinner')::int))
$$;
revoke execute on function is_away(uuid,date,text) from public, anon, authenticated;

drop function set_away(uuid,date,date);
create function set_away(m uuid, first_day date, last_day date,
  first_slot text default 'lunch', last_slot text default 'dinner') returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := my_member(m); today date := (now() at time zone 'Asia/Kolkata')::date;
        a int := (first_slot = 'dinner')::int; b int := (last_slot = 'dinner')::int;
begin
  if me is null then raise exception 'Not a member'; end if;
  if first_slot not in ('lunch','dinner') or last_slot not in ('lunch','dinner') then
    raise exception 'Unknown meal';
  end if;
  if first_day < today or (last_day, b) < (first_day, a) or last_day - first_day > 90 then
    raise exception 'Choose dates from today onwards, at most 90 days';
  end if;
  perform 1 from members where id = me for update;
  if exists (select 1 from away x where x.member_id = me
      and (x.from_date, (x.from_slot = 'dinner')::int) <= (last_day, b)
      and (x.to_date, (x.to_slot = 'dinner')::int) >= (first_day, a)) then
    raise exception 'You are already marked away on some of these days';
  end if;
  insert into away (mess_id, member_id, from_date, to_date, from_slot, to_slot)
    values (m, me, first_day, last_day, first_slot, last_slot);
  insert into meals (mess_id, member_id, meal_date, slot, is_on, guests)
  select m, me, g::date, v.s, false, 0
  from generate_series(first_day, last_day, interval '1 day') g
  cross join (values ('lunch', 0), ('dinner', 1)) v(s, n)
  where (g::date, v.n) >= (first_day, a) and (g::date, v.n) <= (last_day, b)
    and not cutoff_passed(m, g::date, v.s)
  on conflict (member_id, meal_date, slot) do update set is_on = false, guests = 0;
end $$;
revoke execute on function set_away(uuid,date,date,text,text) from public, anon;
grant execute on function set_away(uuid,date,date,text,text) to authenticated;

-- "I'm back": meals that can still be changed go back to ON, and the entry
-- now ends at the last meal that was already missed
create or replace function end_away(away_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a away; today date := (now() at time zone 'Asia/Kolkata')::date;
        last_date date; last_meal text;
begin
  select * into a from away where id = away_id;
  if not found or a.member_id is distinct from my_member(a.mess_id) then
    raise exception 'Not your entry';
  end if;
  update meals set is_on = true where member_id = a.member_id
    and meal_date >= today
    and (meal_date, (slot = 'dinner')::int) >= (a.from_date, (a.from_slot = 'dinner')::int)
    and (meal_date, (slot = 'dinner')::int) <= (a.to_date, (a.to_slot = 'dinner')::int)
    and not cutoff_passed(a.mess_id, meal_date, slot);
  select g::date, v.s into last_date, last_meal
  from generate_series(a.from_date, least(a.to_date, today), interval '1 day') g
  cross join (values ('lunch', 0), ('dinner', 1)) v(s, n)
  where (g::date, v.n) >= (a.from_date, (a.from_slot = 'dinner')::int)
    and (g::date, v.n) <= (a.to_date, (a.to_slot = 'dinner')::int)
    and cutoff_passed(a.mess_id, g::date, v.s)
  order by g desc, v.n desc limit 1;
  if last_date is null then delete from away where id = a.id;
  else update away set to_date = last_date, to_slot = last_meal, back_at = now() where id = a.id;
  end if;
end $$;

-- the "mark your meal" reminder goes by the meal, so someone back for dinner still gets it
do $do$
declare old text := pg_get_functiondef('push_due()'::regprocedure); new text;
begin
  new := replace(old, 'from home h join messes ms on ms.id = h.mess_id', 'from who h join messes ms on ms.id = h.mess_id');
  new := replace(new, 'where (d.today + c.cut) > d.at', 'where not is_away(h.id, d.today, c.slot) and (d.today + c.cut) > d.at');
  if new = old or new not like '%is_away(h.id%' or new like '%from home h join%' then
    raise exception 'push_due did not change as expected';
  end if;
  execute new;
end $do$;
