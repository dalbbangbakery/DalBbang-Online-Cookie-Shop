-- DalBbang v2.1: admin dashboard, inventory, QRIS/Cash and order confirmation
-- Run once in Supabase SQL Editor AFTER the previously installed DalBbang v2 migrations.
-- Safe to re-run. Does not delete existing orders, products, promos or order sequences.

-- Inventory: NULL means stock tracking has not been configured yet (available, not decremented).
alter table public.products add column if not exists stock integer;
alter table public.products add column if not exists updated_at timestamptz not null default now();
alter table public.products drop constraint if exists products_stock_check;
alter table public.products add constraint products_stock_check check (stock is null or stock >= 0);

-- Order workflow and payment method.
alter table public.orders add column if not exists payment_method text not null default 'qris';
alter table public.orders add column if not exists order_status text;
-- Existing orders predate this workflow; mark them historical so confirming them cannot deduct today's stock.
update public.orders set order_status='completed' where order_status is null;
alter table public.orders alter column order_status set default 'pending_confirmation';
alter table public.orders alter column order_status set not null;
alter table public.orders add column if not exists confirmed_at timestamptz;
alter table public.orders add column if not exists confirmed_by uuid;
alter table public.orders add column if not exists payment_updated_at timestamptz;

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check check (payment_method in ('qris','cash'));
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders add constraint orders_order_status_check check (order_status in ('pending_confirmation','confirmed','rejected','completed'));
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check check (payment_status in ('unpaid','pending_verification','verified','rejected'));

-- Staff directory. Create Auth users first in Supabase Authentication > Users,
-- then add each Auth UUID to this table (instructions in README).
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null default 'staff' check (role in ('owner','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;

-- Explicit grants are still constrained by the RLS policies below.
grant select on public.products to anon, authenticated;
grant update on public.products to authenticated;
grant select, update on public.orders to authenticated;
grant select, insert, update, delete on public.admin_users to authenticated;

create or replace function public.is_dalbbang_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users au
    where au.user_id = auth.uid() and au.active = true
  );
$$;

create or replace function public.is_dalbbang_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users au
    where au.user_id = auth.uid() and au.active = true and au.role = 'owner'
  );
$$;

-- RLS policies: public can read active product catalog/inventory only.
drop policy if exists "Public can read active products" on public.products;
create policy "Public can read active products" on public.products
  for select to anon, authenticated using (active = true or public.is_dalbbang_admin());
drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products" on public.products
  for all to authenticated using (public.is_dalbbang_admin()) with check (public.is_dalbbang_admin());

-- Admin-only promo management from the dashboard.
grant select, insert, update, delete on public.promos to authenticated;
grant usage, select on sequence public.promos_id_seq to authenticated;
drop policy if exists "Admins manage promos" on public.promos;
create policy "Admins manage promos" on public.promos
  for all to authenticated using (public.is_dalbbang_admin()) with check (public.is_dalbbang_admin());

drop policy if exists "Admins read orders" on public.orders;
create policy "Admins read orders" on public.orders
  for select to authenticated using (public.is_dalbbang_admin());
drop policy if exists "Admins update orders" on public.orders;
create policy "Admins update orders" on public.orders
  for update to authenticated using (public.is_dalbbang_admin()) with check (public.is_dalbbang_admin());

drop policy if exists "Staff can read own admin profile" on public.admin_users;
create policy "Staff can read own admin profile" on public.admin_users
  for select to authenticated using (user_id = auth.uid() or public.is_dalbbang_owner());
drop policy if exists "Owners manage admin team" on public.admin_users;
create policy "Owners manage admin team" on public.admin_users
  for all to authenticated using (public.is_dalbbang_owner()) with check (public.is_dalbbang_owner());

-- Public, read-only inventory endpoint for the storefront. No customer access to table writes.
create or replace function public.public_product_inventory()
returns table(id text, stock integer, active boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.stock, p.active from public.products p where p.active = true order by p.name;
$$;
revoke all on function public.public_product_inventory() from public;
grant execute on function public.public_product_inventory() to anon, authenticated;

-- Rebuild order creation RPC with explicit payment method and stock pre-check.
drop function if exists public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text);
drop function if exists public.create_order_with_promo(text,text,text,text,jsonb,text);
create or replace function public.create_order_with_promo(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_order_note text,
  p_items jsonb,
  p_promo_code text default null,
  p_scheduled_date date default null,
  p_fulfillment_type text default 'local_delivery',
  p_shipping_carrier text default null,
  p_payment_proof_path text default null,
  p_payment_method text default 'qris'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subtotal integer;
  v_discount integer := 0;
  v_total integer;
  v_p public.promos%rowtype;
  v_code text := nullif(upper(trim(coalesce(p_promo_code,''))),'');
  v_order_code text;
  v_seq integer;
  v_item_count integer;
  v_matched_count integer;
  v_order_date date := (now() at time zone 'Asia/Jakarta')::date;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_payment_status text;
begin
  if trim(coalesce(p_customer_name,''))='' or trim(coalesce(p_customer_phone,''))='' then
    raise exception 'Nama dan nomor WhatsApp wajib diisi.';
  end if;
  if p_scheduled_date is null or p_scheduled_date < v_order_date then
    raise exception 'Pilih tanggal pemesanan hari ini atau setelahnya.';
  end if;
  if p_fulfillment_type not in ('local_delivery','pickup','out_of_town') then
    raise exception 'Pilihan pengiriman tidak valid.';
  end if;
  if p_fulfillment_type in ('local_delivery','out_of_town') and trim(coalesce(p_customer_address,''))='' then
    raise exception 'Alamat lengkap wajib diisi untuk pengiriman.';
  end if;
  if p_fulfillment_type='out_of_town' and coalesce(p_shipping_carrier,'') not in ('jnt','shopee') then
    raise exception 'Pilih J&T atau Shopee untuk pengiriman luar kota.';
  end if;
  if p_payment_method not in ('qris','cash') then raise exception 'Metode pembayaran tidak valid.'; end if;
  if p_payment_method='cash' and p_fulfillment_type='out_of_town' then
    raise exception 'Pembayaran cash hanya tersedia untuk pickup dan delivery lokal.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Keranjang masih kosong.'; end if;

  select count(*) into v_item_count from jsonb_array_elements(p_items) x
    where coalesce((x->>'quantity')::integer,0) between 1 and 99;
  select count(*) into v_matched_count from jsonb_array_elements(p_items) x
    join public.products p on p.id=x->>'id' and p.active=true
    where coalesce((x->>'quantity')::integer,0) between 1 and 99;
  if v_item_count <> jsonb_array_length(p_items) or v_matched_count <> jsonb_array_length(p_items) then
    raise exception 'Ada produk atau jumlah pesanan yang tidak valid.';
  end if;

  -- Pre-check available finite stock. Actual deduction happens only on admin confirmation.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id=v_item->>'id' and active=true;
    if v_product.stock is not null and v_product.stock < v_qty then
      raise exception 'Stok % tidak mencukupi. Sisa stok: %.', v_product.name, v_product.stock;
    end if;
  end loop;

  select sum(p.unit_price*(x->>'quantity')::integer)::integer into v_subtotal
    from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true;
  if v_code is not null then
    select * into v_p from public.promos where lower(code)=lower(v_code) for update;
    if not found or not v_p.active then raise exception 'Kode promo tidak ditemukan atau tidak aktif.'; end if;
    if now() < v_p.starts_at then raise exception 'Kode promo belum berlaku.'; end if;
    if v_p.expires_at is not null and now() > v_p.expires_at then raise exception 'Masa berlaku kode promo sudah habis.'; end if;
    if v_p.used_count >= v_p.max_uses then raise exception 'Kuota kode promo sudah habis.'; end if;
    if v_subtotal < v_p.min_subtotal then raise exception 'Minimum belanja promo belum terpenuhi.'; end if;
    if v_p.discount_type='percent' then v_discount := floor(v_subtotal * v_p.discount_value / 100.0)::integer;
    else v_discount := v_p.discount_value; end if;
    v_discount := least(v_subtotal,greatest(0,v_discount));
    update public.promos set used_count=used_count+1 where id=v_p.id;
  end if;
  v_total := greatest(0,v_subtotal-v_discount);
  insert into public.order_daily_sequences(order_date,last_number) values (v_order_date,1)
    on conflict (order_date) do update set last_number=public.order_daily_sequences.last_number+1
    returning last_number into v_seq;
  v_order_code := 'DB'||to_char(v_order_date,'YYYYMMDD')||'-'||lpad(v_seq::text,3,'0');
  v_payment_status := case when p_payment_method='cash' then 'unpaid' else 'pending_verification' end;
  insert into public.orders(
    order_code,customer_name,customer_phone,customer_address,order_note,items,subtotal,discount,total,promo_code,
    scheduled_date,fulfillment_type,shipping_carrier,payment_status,payment_proof_path,payment_method,order_status
  ) values (
    v_order_code,trim(p_customer_name),trim(p_customer_phone),coalesce(trim(p_customer_address),''),coalesce(p_order_note,''),
    p_items,v_subtotal,v_discount,v_total,v_code,p_scheduled_date,p_fulfillment_type,nullif(p_shipping_carrier,''),
    v_payment_status,null,p_payment_method,'pending_confirmation'
  );
  return jsonb_build_object('success',true,'order_code',v_order_code,'subtotal',v_subtotal,'discount',v_discount,
    'total',v_total,'promo_code',v_code,'payment_status',v_payment_status,'payment_method',p_payment_method);
end;
$$;
revoke all on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text) from public;
grant execute on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text) to anon, authenticated;

-- Admin-only confirmation: atomically checks and deducts finite stock exactly once.
create or replace function public.admin_confirm_order(p_order_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
begin
  if not public.is_dalbbang_admin() then raise exception 'Akses admin diperlukan.'; end if;
  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if v_order.order_status <> 'pending_confirmation' then raise exception 'Pesanan ini sudah diproses sebelumnya.'; end if;
  for v_item in select value from jsonb_array_elements(v_order.items) loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id=v_item->>'id' for update;
    if not found or not v_product.active then raise exception 'Produk % sudah tidak aktif.', v_item->>'id'; end if;
    if v_product.stock is not null and v_product.stock < v_qty then
      raise exception 'Stok % tidak mencukupi. Sisa stok: %.', v_product.name, v_product.stock;
    end if;
  end loop;
  for v_item in select value from jsonb_array_elements(v_order.items) loop
    v_qty := (v_item->>'quantity')::integer;
    update public.products set stock=stock-v_qty,updated_at=now()
      where id=v_item->>'id' and stock is not null;
  end loop;
  update public.orders set order_status='confirmed',confirmed_at=now(),confirmed_by=auth.uid()
    where id=p_order_id;
  return jsonb_build_object('success',true,'order_code',v_order.order_code,'message','Pesanan dikonfirmasi dan stok diperbarui.');
end;
$$;
revoke all on function public.admin_confirm_order(bigint) from public;
grant execute on function public.admin_confirm_order(bigint) to authenticated;

-- Admin may update product inventory and order/payment statuses through RLS-protected REST.
create index if not exists orders_order_status_idx on public.orders(order_status,created_at desc);
create index if not exists orders_scheduled_date_idx on public.orders(scheduled_date);
