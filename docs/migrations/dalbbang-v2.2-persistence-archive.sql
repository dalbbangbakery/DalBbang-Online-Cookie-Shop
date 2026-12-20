-- DalBbang v2.2: persistent checkout is browser-side; this migration adds safe admin archive controls.
-- Run once in Supabase SQL Editor after v2.1. Re-runnable and non-destructive.
-- Orders and vouchers are archived (soft delete), not physically removed.

alter table public.orders add column if not exists archived_at timestamptz;
alter table public.orders add column if not exists archived_by uuid references auth.users(id) on delete set null;
alter table public.promos add column if not exists deleted_at timestamptz;
alter table public.promos add column if not exists deleted_by uuid references auth.users(id) on delete set null;

create index if not exists orders_archived_at_idx on public.orders(archived_at, created_at desc);
create index if not exists promos_deleted_at_idx on public.promos(deleted_at);

-- Existing admin update policies already restrict these changes to active team members.
-- Do not grant anon access to these fields or tables.
