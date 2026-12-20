-- DalBbang v3.2.3 Hotfix 1: Wishlist Cookies
-- Additive migration. Does not modify existing customer, order, or points data.
create table if not exists public.moonbbie_wishlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  product_name text not null,
  created_at timestamptz not null default now(),
  constraint moonbbie_wishlist_user_product_unique unique (user_id, product_id)
);

create index if not exists moonbbie_wishlist_user_created_idx
  on public.moonbbie_wishlist (user_id, created_at desc);

alter table public.moonbbie_wishlist enable row level security;

drop policy if exists "MoonBbies can read own wishlist" on public.moonbbie_wishlist;
create policy "MoonBbies can read own wishlist"
  on public.moonbbie_wishlist for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "MoonBbies can add to own wishlist" on public.moonbbie_wishlist;
create policy "MoonBbies can add to own wishlist"
  on public.moonbbie_wishlist for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "MoonBbies can remove from own wishlist" on public.moonbbie_wishlist;
create policy "MoonBbies can remove from own wishlist"
  on public.moonbbie_wishlist for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, delete on public.moonbbie_wishlist to authenticated;
