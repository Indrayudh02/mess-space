create table closed_months (
  mess_id uuid not null references messes on delete cascade,
  month date not null,
  guest_rate numeric not null,
  closed_by uuid references members on delete set null,
  closed_at timestamptz not null default now(),
  primary key (mess_id, month)
);
alter table closed_months enable row level security;
-- read only: closing and reopening go through the functions below
create policy closed_read on closed_months for select to authenticated using (my_member(mess_id) is not null);

create function close_month(m uuid, mon date) returns void
language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('month', mon)::date;
        e date := (date_trunc('month', mon) + interval '1 month - 1 day')::date;
begin
  if not coalesce(can_manage(m, s), false) then raise exception 'Only the admin or that month''s manager can close it'; end if;
  if (now() at time zone 'Asia/Kolkata')::date <= e then raise exception 'A month can be closed only after it ends'; end if;
  if exists (select 1 from expenses where mess_id = m and not approved and spent_on between s and e)
     or exists (select 1 from deposits where mess_id = m and not approved and paid_on between s and e) then
    raise exception 'Approve or reject the waiting entries first';
  end if;
  insert into closed_months (mess_id, month, guest_rate, closed_by)
  select m, s, guest_rate, my_member(m) from messes where id = m
  on conflict do nothing;
end $$;

create function reopen_month(m uuid, mon date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_admin(m), false) then raise exception 'Only the admin can reopen a month'; end if;
  delete from closed_months where mess_id = m and month = date_trunc('month', mon)::date;
end $$;

revoke execute on function close_month(uuid,date), reopen_month(uuid,date) from public, anon;
grant execute on function close_month(uuid,date), reopen_month(uuid,date) to authenticated;

create function block_closed() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; d date;
begin
  foreach r in array array[
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end]
  loop
    continue when r is null;
    if tg_table_name = 'expense_shares' then
      select spent_on into d from expenses where id = (r->>'expense_id')::uuid;
    else
      d := coalesce(r->>'spent_on', r->>'paid_on', r->>'meal_date')::date;
    end if;
    if exists (select 1 from closed_months where mess_id = (r->>'mess_id')::uuid
               and month = date_trunc('month', d)::date) then
      -- 23503 also makes member removal fall back to "left" instead of failing
      raise exception 'That month is closed' using errcode = '23503';
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke execute on function block_closed() from public, anon, authenticated;

create trigger closed_lock before insert or update or delete on expenses for each row execute function block_closed();
create trigger closed_lock before insert or update or delete on expense_shares for each row execute function block_closed();
create trigger closed_lock before insert or update or delete on deposits for each row execute function block_closed();
create trigger closed_lock before insert or update or delete on meals for each row execute function block_closed();

-- a closed month keeps the guest rate it was closed with
do $$
declare f text := pg_get_functiondef('public.hisab(uuid,date)'::regprocedure);
  a text := '(select guest_rate from messes where id = m)';
  rate text := 'coalesce((select c.guest_rate from closed_months c, p where c.mess_id = m and c.month = p.s), (select guest_rate from messes where id = m))';
begin
  if position(a in f) = 0 or position('ms.guest_rate' in f) = 0 then raise exception 'hisab text not found'; end if;
  f := replace(f, a, '__RATE__');
  f := replace(f, 'ms.guest_rate', '__RATE__');
  f := replace(f, '__RATE__', rate);
  execute f;
end $$;
