create or replace function check_meal() returns trigger language plpgsql set search_path = public as $$
declare r meals;
begin
  foreach r in array case tg_op when 'INSERT' then array[new]
                               when 'DELETE' then array[old]
                               else array[old, new] end loop
    -- nobody can change their own meal late; a manager can still correct someone else's
    if (r.member_id is not distinct from my_member(r.mess_id) or not can_manage(r.mess_id, r.meal_date))
       and cutoff_passed(r.mess_id, r.meal_date, r.slot) then
      raise exception 'Cut-off time has passed';
    end if;
  end loop;
  return coalesce(new, old);
end $$;
