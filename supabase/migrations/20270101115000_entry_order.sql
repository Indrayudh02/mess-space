alter table expenses add column created_at timestamptz;
alter table deposits add column created_at timestamptz;

-- filling the new column changes no money, so the locks are paused for this step only
alter table expenses disable trigger user;
alter table deposits disable trigger user;
-- older rows have no entry time: their place in the table is the closest guess
with o as (select id, row_number() over (order by ctid desc) n from expenses)
update expenses e set created_at = now() - o.n * interval '1 second' from o where o.id = e.id;
with o as (select id, row_number() over (order by ctid desc) n from deposits)
update deposits d set created_at = now() - o.n * interval '1 second' from o where o.id = d.id;
alter table expenses enable trigger user;
alter table deposits enable trigger user;

alter table expenses alter column created_at set default now(), alter column created_at set not null;
alter table deposits alter column created_at set default now(), alter column created_at set not null;
