-- existing entries stay approved, new ones start unapproved
alter table expenses add column approved boolean not null default true;
alter table expenses alter column approved set default false;

create function set_approval() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if not can_manage(new.mess_id, new.spent_on) then new.approved := false;
    elsif tg_op = 'INSERT' then new.approved := true;
    end if;
  end if;
  return new;
end $$;
revoke execute on function set_approval() from public, anon;
create trigger expense_approval before insert or update on expenses
  for each row execute function set_approval();

-- a member can only touch their own entry while it is still waiting
alter policy bazar_edit on expenses
  using (kind = 'bazar' and not approved and has_bazar(mess_id, spent_on) and created_by = my_member(mess_id));

-- only today, only for whoever has the bazar turn today
create or replace function has_bazar(m uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(d = (now() at time zone 'Asia/Kolkata')::date and (
    current_turn(m, 'bazar') = my_member(m)
    or exists (select 1 from duty_done where mess_id = m and kind = 'bazar'
               and done_on = d and member_id = my_member(m))), false)
$$;

-- hisab counts approved expenses only
do $$
declare f text := pg_get_functiondef('public.hisab(uuid,date)'::regprocedure);
  old text[] := array['mess_id = m and kind = ''bazar''', 'e.mess_id = m and e.kind <> ''bazar''', 'e.mess_id = m and e.paid_by is not null'];
  new text[] := array['mess_id = m and kind = ''bazar'' and approved', 'e.mess_id = m and e.approved and e.kind <> ''bazar''', 'e.mess_id = m and e.approved and e.paid_by is not null'];
begin
  for i in 1..3 loop
    if position(old[i] in f) = 0 then raise exception 'hisab text % not found', i; end if;
    f := replace(f, old[i], new[i]);
  end loop;
  execute f;
end $$;
