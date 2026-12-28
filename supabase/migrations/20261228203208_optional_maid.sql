alter table messes add column has_maid boolean not null default false;
create or replace function check_settings() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.name, new.lunch_cutoff, new.dinner_cutoff, new.guest_rate, new.carry_from, new.rules, new.has_maid)
     is distinct from (old.name, old.lunch_cutoff, old.dinner_cutoff, old.guest_rate, old.carry_from, old.rules, old.has_maid)
     and auth.uid() is not null and not is_admin(old.id) then
    raise exception 'Only the admin can change settings';
  end if;
  return new;
end $$;
