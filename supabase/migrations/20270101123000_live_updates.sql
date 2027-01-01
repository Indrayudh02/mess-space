-- tells open apps when these change; row level security still decides who hears of it
alter publication supabase_realtime add table
  messes, members, meals, months, expenses, deposits, duty_done, rotations, away,
  staff_leave, daily_menu, notices, late_requests, closed_months;
