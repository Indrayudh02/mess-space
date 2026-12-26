create table staff_leave (
  mess_id uuid not null references messes,
  leave_date date not null,
  staff text not null check (staff in ('cook','maid')),
  primary key (mess_id, leave_date, staff)
);
alter table staff_leave enable row level security;
create policy see on staff_leave for select using (my_member(mess_id) is not null);
create policy manage on staff_leave for all
  using (can_manage(mess_id, leave_date)) with check (can_manage(mess_id, leave_date));
