alter table staff_leave add column shift text not null default 'day' check (shift in ('lunch','dinner','day'));
alter table messes add column carry_from date not null default '2027-01-01';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qr','qr',true,2097152,array['image/png','image/jpeg','image/webp']);
create policy qr_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'qr' and exists (select 1 from public.messes ms
    where ms.id::text = (storage.foldername(objects.name))[1]
      and public.can_manage(ms.id, (now() at time zone 'Asia/Kolkata')::date)));

-- each member's balance carried in from earlier months (from carry_from onwards)
create function opening(m uuid, mon date)
returns table (member_id uuid, amount numeric)
language sql stable set search_path = public as $$
  select h.member_id, sum(h.balance)
  from messes ms
  cross join lateral generate_series(date_trunc('month', ms.carry_from),
    date_trunc('month', mon) - interval '1 month', interval '1 month') g
  cross join lateral hisab(m, g::date) h
  where ms.id = m
  group by h.member_id
$$;
revoke execute on function opening(uuid,date) from public, anon;
grant execute on function opening(uuid,date) to authenticated;
