-- DalBbang v2.3.3: order visibility + voucher visibility + archive metadata compatibility
-- Run once in Supabase SQL Editor. Safe to re-run; does not delete orders, promos, or members.

-- Ensure archive metadata exists because the admin UI filters active and archived records separately.
alter table public.orders add column if not exists archived_at timestamptz;
alter table public.orders add column if not exists archived_by uuid references auth.users(id) on delete set null;
alter table public.promos add column if not exists deleted_at timestamptz;
alter table public.promos add column if not exists deleted_by uuid references auth.users(id) on delete set null;

create index if not exists orders_archived_at_idx on public.orders(archived_at, created_at desc);
create index if not exists promos_deleted_at_idx on public.promos(deleted_at);

-- Reassert least-privilege access: active team accounts can read orders and manage promos.
alter table public.orders enable row level security;
alter table public.promos enable row level security;
grant select, update on public.orders to authenticated;
grant select, insert, update, delete on public.promos to authenticated;
grant usage, select on sequence public.promos_id_seq to authenticated;

drop policy if exists "Admins read orders" on public.orders;
create policy "Admins read orders" on public.orders
  for select to authenticated using (public.is_dalbbang_admin());
drop policy if exists "Admins update orders" on public.orders;
create policy "Admins update orders" on public.orders
  for update to authenticated using (public.is_dalbbang_admin()) with check (public.is_dalbbang_admin());
drop policy if exists "Admins manage promos" on public.promos;
create policy "Admins manage promos" on public.promos
  for all to authenticated using (public.is_dalbbang_admin()) with check (public.is_dalbbang_admin());

notify pgrst, 'reload schema';
