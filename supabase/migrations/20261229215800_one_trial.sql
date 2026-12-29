-- remembers who has had which free trial, even after a member or mess is removed
create table trial_history (
  user_id uuid not null,
  mess_id uuid not null,
  was_admin boolean not null,
  trial_ends date not null,
  primary key (user_id, mess_id)
);
alter table trial_history enable row level security;
revoke all on trial_history from anon, authenticated;

insert into trial_history
select m.user_id, m.mess_id, m.is_admin, ms.trial_ends
from members m join messes ms on ms.id = m.mess_id where m.user_id is not null;

create function track_trial() returns trigger
language plpgsql security definer set search_path = public as $$
declare mine date; theirs date; ends date;
begin
  if new.user_id is null then return new; end if;
  -- rule 1: an admin who already had a trial does not get a new one
  if new.is_admin then
    select min(h.trial_ends) into mine from trial_history h
    where h.user_id = new.user_id and h.was_admin and h.mess_id <> new.mess_id
      and not exists (select 1 from messes f where f.id = h.mess_id and f.free_forever);
  end if;
  -- rule 2: three or more people arriving from the same earlier mess bring its trial date
  select min(g.ends) into theirs from (
    select min(h.trial_ends) as ends
    from members mb join trial_history h on h.user_id = mb.user_id and h.mess_id <> mb.mess_id
    where mb.mess_id = new.mess_id
      and not exists (select 1 from messes f where f.id = h.mess_id and f.free_forever)
    group by h.mess_id having count(distinct h.user_id) >= 3) g;
  -- least() skips nulls
  update messes set trial_ends = least(trial_ends, mine, theirs) where id = new.mess_id
  returning trial_ends into ends;
  insert into trial_history values (new.user_id, new.mess_id, new.is_admin, ends)
  on conflict (user_id, mess_id) do update set was_admin = trial_history.was_admin or excluded.was_admin;
  update trial_history set trial_ends = ends where mess_id = new.mess_id;
  return new;
end $$;
revoke execute on function track_trial() from public, anon, authenticated;
create trigger trial_once after insert or update of user_id, is_admin on members
  for each row execute function track_trial();
