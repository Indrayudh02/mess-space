create table rotations (
  mess_id uuid not null references messes,
  kind text not null check (kind in ('cooking','bazar','garbage')),
  queue uuid[] not null check (cardinality(queue) > 0),
  pos int not null default 0 check (pos >= 0),
  primary key (mess_id, kind)
);
create table duty_done (
  id bigint generated always as identity primary key,
  mess_id uuid not null,
  kind text not null,
  member_id uuid not null,
  done_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  done_at timestamptz not null default now(),
  foreign key (mess_id, member_id) references members (mess_id, id)
);
alter table rotations enable row level security;
alter table duty_done enable row level security;
create policy see on rotations for select using (my_member(mess_id) is not null);
create policy see on duty_done for select using (my_member(mess_id) is not null);
create policy manage on rotations for all
  using (can_manage(mess_id, (now() at time zone 'Asia/Kolkata')::date))
  with check (can_manage(mess_id, (now() at time zone 'Asia/Kolkata')::date));

-- who = the person the screen showed, so a double tap cannot skip anyone
create function mark_done(m uuid, duty text, who uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rotations; n int; i int;
begin
  select * into r from rotations where mess_id = m and kind = duty for update;
  if not found then raise exception 'No list yet'; end if;
  n := cardinality(r.queue);
  i := r.pos % n;
  -- skip anyone who has left the mess
  for step in 1..n loop
    exit when exists (select 1 from members where id = r.queue[i+1] and left_on is null);
    i := (i + 1) % n;
  end loop;
  if r.queue[i+1] is distinct from who then raise exception 'The turn has already moved on'; end if;
  if not coalesce(who = my_member(m)
      or can_manage(m, (now() at time zone 'Asia/Kolkata')::date), false) then
    raise exception 'Only the person on duty or the manager can mark this';
  end if;
  insert into duty_done (mess_id, kind, member_id) values (m, duty, who);
  update rotations set pos = (i + 1) % n where mess_id = m and kind = duty;
end $$;
revoke execute on function mark_done(uuid,text,uuid) from public, anon;
grant execute on function mark_done(uuid,text,uuid) to authenticated;

-- bazar can be added by whoever has the turn now (for today), or for the day they marked it done
create or replace function has_bazar(m uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from duty_done
      where mess_id = m and kind = 'bazar' and done_on = d and member_id = my_member(m))
    or (d = (now() at time zone 'Asia/Kolkata')::date and exists (select 1 from rotations
      where mess_id = m and kind = 'bazar' and queue[pos % cardinality(queue) + 1] = my_member(m)))
$$;
