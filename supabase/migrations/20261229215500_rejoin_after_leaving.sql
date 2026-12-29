create or replace function join_mess(invite text) returns void
language plpgsql security definer set search_path = public as $$
declare i invites;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  delete from invites where code = upper(trim(invite)) returning * into i;
  if not found then raise exception 'That invite code is not valid'; end if;
  if exists (select 1 from members where id = i.member_id and user_id is null) then
    -- someone coming back: the old entry keeps its history but lets go of the login
    update members set user_id = null
    where mess_id = i.mess_id and user_id = auth.uid() and left_on is not null;
    update members set user_id = auth.uid() where id = i.member_id;
  end if;
end $$;
