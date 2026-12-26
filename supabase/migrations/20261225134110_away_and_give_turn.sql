create table away (
  id bigint generated always as identity primary key,
  mess_id uuid not null,
  member_id uuid not null,
  from_date date not null,
  to_date date not null check (to_date >= from_date),
  foreign key (mess_id, member_id) references members (mess_id, id)
);
alter table away enable row level security;
create policy see on away for select using (my_member(mess_id) is not null);

-- first person from the current position who is still here and not away today
create function current_turn(m uuid, duty text) returns uuid
language sql stable security definer set search_path = public as $$
  select q.id from rotations r
  cross join lateral unnest(r.queue) with ordinality q(id, n)
  join members mb on mb.id = q.id and mb.left_on is null
  where r.mess_id = m and r.kind = duty and my_member(m) is not null
    and not exists (select 1 from away a where a.member_id = q.id
      and (now() at time zone 'Asia/Kolkata')::date between a.from_date and a.to_date)
  order by (q.n - 1 - r.pos % cardinality(r.queue) + cardinality(r.queue)) % cardinality(r.queue)
  limit 1
$$;

create or replace function mark_done(m uuid, duty text, who uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rotations;
begin
  select * into r from rotations where mess_id = m and kind = duty for update;
  if not found then raise exception 'No list yet'; end if;
  if current_turn(m, duty) is distinct from who then raise exception 'The turn has already moved on'; end if;
  if not coalesce(who = my_member(m)
      or can_manage(m, (now() at time zone 'Asia/Kolkata')::date), false) then
    raise exception 'Only the person on duty or the manager can mark this';
  end if;
  insert into duty_done (mess_id, kind, member_id) values (m, duty, who);
  update rotations set pos = array_position(queue, who) % cardinality(queue)
    where mess_id = m and kind = duty;
end $$;

-- the person on turn swaps places with someone else
create function give_turn(m uuid, duty text, to_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rotations; me uuid := my_member(m); a int; b int; q uuid[];
begin
  select * into r from rotations where mess_id = m and kind = duty for update;
  if not found then raise exception 'No list yet'; end if;
  if me is null or current_turn(m, duty) is distinct from me then
    raise exception 'Only the person whose turn it is can give it';
  end if;
  a := array_position(r.queue, me);
  b := array_position(r.queue, to_member);
  if b is null or b = a or exists (select 1 from away x where x.member_id = to_member
      and (now() at time zone 'Asia/Kolkata')::date between x.from_date and x.to_date)
    or not exists (select 1 from members where id = to_member and left_on is null) then
    raise exception 'That person cannot take the turn';
  end if;
  q := r.queue;
  q[a] := to_member;
  q[b] := me;
  update rotations set queue = q, pos = a - 1 where mess_id = m and kind = duty;
end $$;

create or replace function has_bazar(m uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from duty_done
      where mess_id = m and kind = 'bazar' and done_on = d and member_id = my_member(m))
    or coalesce(d = (now() at time zone 'Asia/Kolkata')::date
      and current_turn(m, 'bazar') = my_member(m), false)
$$;

create function set_away(m uuid, first_day date, last_day date) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := my_member(m); today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if me is null then raise exception 'Not a member'; end if;
  if first_day < today or last_day < first_day or last_day - first_day > 90 then
    raise exception 'Choose dates from today onwards, at most 90 days';
  end if;
  perform 1 from members where id = me for update;
  if exists (select 1 from away where member_id = me
      and from_date <= last_day and to_date >= first_day) then
    raise exception 'You are already marked away on some of these days';
  end if;
  insert into away (mess_id, member_id, from_date, to_date) values (m, me, first_day, last_day);
  insert into meals (mess_id, member_id, meal_date, slot, is_on, guests)
  select m, me, g::date, s, false, 0
  from generate_series(first_day, last_day, interval '1 day') g
  cross join (values ('lunch'),('dinner')) v(s)
  where not cutoff_passed(m, g::date, s)
  on conflict (member_id, meal_date, slot) do update set is_on = false, guests = 0;
end $$;

-- "I'm back": meals that can still be changed go back to ON
create function end_away(away_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a away; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into a from away where id = away_id;
  if not found or a.member_id is distinct from my_member(a.mess_id) then
    raise exception 'Not your entry';
  end if;
  update meals set is_on = true where member_id = a.member_id
    and meal_date between greatest(a.from_date, today) and a.to_date
    and not cutoff_passed(a.mess_id, meal_date, slot);
  if a.from_date >= today then delete from away where id = a.id;
  else update away set to_date = least(a.to_date, today - 1) where id = a.id;
  end if;
end $$;

revoke execute on function current_turn(uuid,text), give_turn(uuid,text,uuid), set_away(uuid,date,date), end_away(bigint) from public, anon;
grant execute on function current_turn(uuid,text), give_turn(uuid,text,uuid), set_away(uuid,date,date), end_away(bigint) to authenticated;
