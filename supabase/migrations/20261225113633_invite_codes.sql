drop function claim_membership();

create table invites (
  member_id uuid primary key,
  mess_id uuid not null,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  foreign key (mess_id, member_id) references members (mess_id, id) on delete cascade
);
alter table invites enable row level security;
create policy admin_see on invites for select using (is_admin(mess_id));

create function add_member(m uuid, member_name text) returns text
language plpgsql security definer set search_path = public as $$
declare new_id uuid; c text;
begin
  if not coalesce(is_admin(m), false) then raise exception 'Only the admin can add members'; end if;
  if length(trim(member_name)) = 0 then raise exception 'Enter a name'; end if;
  insert into members (mess_id, name) values (m, trim(member_name)) returning id into new_id;
  insert into invites (member_id, mess_id) values (new_id, m) returning code into c;
  return c;
end $$;

create function join_mess(invite text) returns void
language plpgsql security definer set search_path = public as $$
declare i invites;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  delete from invites where code = upper(trim(invite)) returning * into i;
  if not found then raise exception 'That invite code is not valid'; end if;
  update members set user_id = auth.uid() where id = i.member_id and user_id is null;
end $$;

revoke execute on function add_member(uuid,text), join_mess(text) from public, anon;
grant execute on function add_member(uuid,text), join_mess(text) to authenticated;
