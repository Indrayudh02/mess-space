-- Self-hosting: change the project address in the cron job at the end.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table push_subs (
  endpoint text primary key check (endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com)/'),
  member_id uuid not null references members on delete cascade,
  p256dh text not null,
  auth text not null,
  lang text not null default 'en' check (lang in ('en','bn'))
);
create table push_sent (
  member_id uuid not null references members on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, key)
);
create table push_config (
  id boolean primary key default true check (id),
  secret text not null default gen_random_uuid()::text,
  vapid jsonb
);
insert into push_config default values;
-- no policies: only the server can read or write these
alter table push_subs enable row level security;
alter table push_sent enable row level security;
alter table push_config enable row level security;
revoke all on push_subs, push_sent, push_config from anon, authenticated;

create function push_key() returns text language sql stable security definer set search_path = public as
$$ select vapid->>'publicKey' from push_config $$;

create function save_push(m uuid, endpoint text, p256dh text, auth text, lang text) returns void
language plpgsql security definer set search_path = public as $$
declare who uuid := my_member(m);
begin
  if who is null then raise exception 'Not a member of this mess'; end if;
  insert into push_subs values (save_push.endpoint, who, save_push.p256dh, save_push.auth, save_push.lang)
  on conflict on constraint push_subs_pkey do update
    set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang;
end $$;

create function delete_push(sub text) returns void
language sql security definer set search_path = public as
$$ delete from push_subs where endpoint = sub
   and member_id in (select id from members where user_id = auth.uid()) $$;

revoke execute on function push_key(), save_push(uuid,text,text,text,text), delete_push(text) from public, anon;
grant execute on function push_key(), save_push(uuid,text,text,text,text), delete_push(text) to authenticated;

-- everything that should be sent right now (India time) and has not been yet
create function push_due() returns table (member_id uuid, key text, code text, a text, b text)
language sql stable security definer set search_path = public as $$
with t as (select now() at time zone 'Asia/Kolkata' as at),
d as (select at, at::date as today, at::time between '06:00' and '22:00' as daytime from t),
who as (
  select mb.* from members mb where mb.left_on is null
    and exists (select 1 from push_subs s where s.member_id = mb.id)),
home as (
  select w.* from who w, d where not exists
    (select 1 from away x where x.member_id = w.id and d.today between x.from_date and x.to_date)),
managers as (
  select w.id, w.mess_id from who w, d where w.is_admin or exists (select 1 from months mo
    where mo.mess_id = w.mess_id and mo.manager_id = w.id and mo.month = date_trunc('month', d.today)::date)),
turns as (
  select distinct on (r.mess_id, r.kind) r.kind, q.id
  from rotations r
  cross join lateral unnest(r.queue) with ordinality q(id, n)
  join members mb on mb.id = q.id and mb.left_on is null
  cross join d
  where not exists (select 1 from away x where x.member_id = q.id and d.today between x.from_date and x.to_date)
  order by r.mess_id, r.kind, (q.n - 1 - r.pos % cardinality(r.queue) + cardinality(r.queue)) % cardinality(r.queue)),
due as (
  select h.id as member_id, 'cut-' || d.today || '-' || c.slot as key, 'cutoff' as code, c.slot as a, null::text as b
  from home h join messes ms on ms.id = h.mess_id cross join d
  cross join lateral (values ('lunch', ms.lunch_cutoff), ('dinner', ms.dinner_cutoff)) c(slot, cut)
  where (d.today + c.cut) > d.at and (d.today + c.cut) - d.at <= interval '1 hour'
  union all
  select w.id, 'turn-' || d.today || '-' || u.kind, 'turn', u.kind, null
  from turns u join who w on w.id = u.id cross join d where d.daytime
  union all
  select w.id, 'off-' || d.today || '-' || l.staff || '-' || l.shift, 'off', l.staff, l.shift
  from who w join staff_leave l on l.mess_id = w.mess_id cross join d
  where l.leave_date = d.today and d.daytime
  union all
  select g.id, 'dep-' || p.id, 'deposit', null, null
  from managers g join deposits p on p.mess_id = g.mess_id and not p.approved
  union all
  select g.id, 'exp-' || x.id, 'expense', null, null
  from managers g join expenses x on x.mess_id = g.mess_id and not x.approved)
select due.* from due where not exists
  (select 1 from push_sent s where s.member_id = due.member_id and s.key = due.key)
$$;
revoke execute on function push_due() from public, anon, authenticated;
grant execute on function push_due() to service_role;

select cron.schedule('mess-push', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://rtkijdxraibdhmqgqwmn.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select secret from public.push_config)),
    body := '{}'::jsonb)
$cron$);
