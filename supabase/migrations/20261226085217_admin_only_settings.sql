create function check_settings() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.name, new.lunch_cutoff, new.dinner_cutoff, new.guest_rate, new.carry_from)
     is distinct from (old.name, old.lunch_cutoff, old.dinner_cutoff, old.guest_rate, old.carry_from)
     and auth.uid() is not null and not is_admin(old.id) then
    raise exception 'Only the admin can change settings';
  end if;
  return new;
end $$;
revoke execute on function check_settings() from public, anon;
create trigger admin_settings before update on messes
  for each row execute function check_settings();
