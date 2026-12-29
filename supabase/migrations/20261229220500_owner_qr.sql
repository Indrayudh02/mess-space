alter table app_owner add column qr_path text;

create function set_owner_qr(path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update app_owner set qr_path = path where user_id = auth.uid();
  if not found then raise exception 'Not allowed'; end if;
end $$;
revoke execute on function set_owner_qr(text) from public, anon;
grant execute on function set_owner_qr(text) to authenticated;

do $$
declare f text := pg_get_functiondef('public.plan_info(uuid)'::regprocedure);
  a text := '''can_pay'',';
begin
  if position(a in f) = 0 then raise exception 'plan_info text not found'; end if;
  execute replace(f, a, '''qr'', (select qr_path from app_owner where qr_path is not null limit 1),
    ''can_pay'',');
end $$;
