-- Spike S1 fixture (local Postgres 16 only; synthetic rows, no customer data).
-- Run as a superuser against a throwaway database.
create role spike_app login password 'spike_app_local_only' nosuperuser nobypassrls;
create table spike_items (tenant_id text not null, id serial primary key, name text not null);
insert into spike_items (tenant_id, name) select 'org_a', 'a' || g from generate_series(1, 50) g;
insert into spike_items (tenant_id, name) select 'org_b', 'b' || g from generate_series(1, 30) g;
alter table spike_items enable row level security;
alter table spike_items force row level security;
create policy tenant_isolation on spike_items
  using (tenant_id = current_setting('app.tenant_id', true))
  with check (tenant_id = current_setting('app.tenant_id', true));
grant select, insert on spike_items to spike_app;
grant usage on sequence spike_items_id_seq to spike_app;
