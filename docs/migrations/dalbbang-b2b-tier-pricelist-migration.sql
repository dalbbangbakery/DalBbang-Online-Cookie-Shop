-- DalBbang B2B four-tier wholesale pricing migration
-- Run once in Supabase SQL Editor AFTER the B2B Partner Portal v1.0 migration.
-- SKU is internal metadata; the partner-facing frontend never displays it.

alter table public.b2b_pricelist
  add column if not exists sku text,
  add column if not exists starter_price integer,
  add column if not exists plus_price integer,
  add column if not exists bulk_price integer,
  add column if not exists super_bulk_price integer;

create unique index if not exists b2b_pricelist_sku_uidx
  on public.b2b_pricelist(sku) where sku is not null;

-- Replace the v1.0 visibility condition (which depended on the old single unit_price).
drop policy if exists "b2b partner read published pricelist" on public.b2b_pricelist;
create policy "b2b partner read published pricelist" on public.b2b_pricelist
for select to authenticated using (
  public.b2b_is_admin()
  or (
    active = true and starter_price is not null and plus_price is not null
    and bulk_price is not null and super_bulk_price is not null
    and exists (select 1 from public.b2b_partners p
                where p.user_id = auth.uid() and p.status = 'approved')
  )
);

-- Seed the approved master wholesale prices in SKU order.
insert into public.b2b_pricelist
  (product_id,sku,starter_price,plus_price,bulk_price,super_bulk_price,active)
values
 ('original-cookie','CK001',15000,14000,13000,12000,true),
 ('kleponmoon','CK002',13000,12000,11000,10000,true),
 ('lemoonie-puff','CK003',13000,12000,11000,10000,true),
 ('velvimoon-crush','CK004',19000,18000,17000,16000,true),
 ('matchijeuu','CK005',18000,17000,16000,15000,true),
 ('cookie-moonster','CK006',15000,14000,13000,12000,true),
 ('milky-moon','CK007',16000,15000,14000,13000,true),
 ('smores-moon','CK008',15000,14000,13000,12000,true),
 ('moonlight-noir','CK009',18000,17000,16000,15000,true),
 ('midnight-berry','CK010',16000,15000,14000,13000,true),
 ('moonlit-earl','CK011',15000,14000,13000,12000,true),
 ('cavana-krakana','CK012',16000,15000,14000,13000,true),
 ('nutterly-crunch','CK013',17000,16000,15000,14000,true),
 ('berry-harvest','CK014',18000,17000,16000,15000,true),
 ('tiramicoos','CK015',17000,16000,15000,14000,true),
 ('lilac-halaya','CK016',15000,14000,13000,12000,true)
on conflict (product_id) do update set
 sku=excluded.sku,
 starter_price=excluded.starter_price,
 plus_price=excluded.plus_price,
 bulk_price=excluded.bulk_price,
 super_bulk_price=excluded.super_bulk_price,
 active=excluded.active,
 updated_at=now();

-- Recalculate every order from the current approved four-tier pricelist.
-- Tier is selected by quantity per SKU: 5-15 Starter, 20-45 Plus,
-- 50-95 Bulk, 100+ Super Bulk. Quantities must be multiples of five.
-- MOQ is 35 pcs per order. Inventory is not deducted here.
create or replace function public.b2b_place_order(p_items jsonb, p_notes text default '')
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_partner public.b2b_partners%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_price public.b2b_pricelist%rowtype;
  v_qty integer;
  v_unit_price integer;
  v_tier text;
  v_subtotal integer := 0;
  v_total_qty integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_order public.b2b_orders%rowtype;
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  select * into v_partner from public.b2b_partners where user_id = auth.uid() for share;
  if not found or v_partner.status <> 'approved' then
    raise exception 'Akun B2B belum disetujui atau sedang tidak aktif.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang masih kosong.';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'Terlalu banyak jenis produk.'; end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 5 or v_qty > 10000 or mod(v_qty,5) <> 0 then
      raise exception 'Jumlah setiap varian minimal 5 pcs dan harus kelipatan 5.';
    end if;
    select * into v_product from public.products
      where id = v_item->>'product_id' and active = true;
    if not found then raise exception 'Produk tidak tersedia: %', v_item->>'product_id'; end if;
    select * into v_price from public.b2b_pricelist
      where product_id = v_product.id and active = true;
    if not found then raise exception 'Pricelist belum tersedia untuk %.', v_product.name; end if;

    if v_qty <= 15 then v_tier := 'Starter'; v_unit_price := v_price.starter_price;
    elsif v_qty <= 45 then v_tier := 'Plus'; v_unit_price := v_price.plus_price;
    elsif v_qty <= 95 then v_tier := 'Bulk'; v_unit_price := v_price.bulk_price;
    else v_tier := 'Super Bulk'; v_unit_price := v_price.super_bulk_price;
    end if;
    if v_unit_price is null or v_unit_price <= 0 then
      raise exception 'Harga tier % belum tersedia untuk %.', v_tier, v_product.name;
    end if;

    v_total_qty := v_total_qty + v_qty;
    v_subtotal := v_subtotal + (v_unit_price * v_qty);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id',v_product.id,'name',v_product.name,
      'quantity',v_qty,'tier',v_tier,'unit_price',v_unit_price,
      'line_total',v_unit_price*v_qty
    ));
  end loop;

  if v_total_qty < 35 then
    raise exception 'Minimum total pesanan adalah 35 pcs. Jumlah saat ini % pcs.', v_total_qty;
  end if;

  insert into public.b2b_orders
    (partner_user_id,business_name,contact_name,phone,items,subtotal,total,notes)
  values
    (auth.uid(),v_partner.business_name,v_partner.contact_name,v_partner.phone,
     v_items,v_subtotal,v_subtotal,left(coalesce(p_notes,''),1500))
  returning * into v_order;

  update public.b2b_orders
    set order_code = 'DBB2B-' || to_char(v_order.created_at at time zone 'Asia/Jakarta','YYYYMMDD')
                     || '-' || lpad(v_order.id::text,4,'0')
    where id = v_order.id returning * into v_order;

  return jsonb_build_object('id',v_order.id,'order_code',v_order.order_code,
    'subtotal',v_order.subtotal,'total',v_order.total,'total_quantity',v_total_qty,'status',v_order.status);
end;
$$;

revoke all on function public.b2b_place_order(jsonb,text) from public;
grant execute on function public.b2b_place_order(jsonb,text) to authenticated;

-- Quick verification: should return all 16 SKUs in ascending order.
select sku, product_id, starter_price, plus_price, bulk_price, super_bulk_price
from public.b2b_pricelist order by sku;
