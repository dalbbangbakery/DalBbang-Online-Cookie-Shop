-- DalBbang v2.4.2 Checkout Stability Fix
-- Adds pickup time and enforces the 45-minute lead time on the server.
-- Run once in Supabase SQL Editor. Existing orders and member accounts are preserved.

alter table public.orders add column if not exists scheduled_time time;

-- Remove old RPC overload so PostgREST resolves the updated signature.
drop function if exists public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text);
drop function if exists public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time);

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
  p_payment_method text default 'qris',
  p_scheduled_time time default null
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
    raise exception 'Pilih tanggal pengambilan hari ini atau setelahnya.';
  end if;
  if p_scheduled_time is null then
    raise exception 'Pilih jam pengambilan.';
  end if;
  if (p_scheduled_date + p_scheduled_time) < ((now() at time zone 'Asia/Jakarta') + interval '45 minutes') then
    raise exception 'Waktu pengambilan minimal 45 menit dari waktu pemesanan.';
  end if;
  if extract(minute from p_scheduled_time)::integer % 15 <> 0 then
    raise exception 'Jam pengambilan harus menggunakan interval 15 menit.';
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
    scheduled_date,scheduled_time,fulfillment_type,shipping_carrier,payment_status,payment_proof_path,payment_method,order_status
  ) values (
    v_order_code,trim(p_customer_name),trim(p_customer_phone),coalesce(trim(p_customer_address),''),coalesce(p_order_note,''),
    p_items,v_subtotal,v_discount,v_total,v_code,p_scheduled_date,p_scheduled_time,p_fulfillment_type,nullif(p_shipping_carrier,''),
    v_payment_status,null,p_payment_method,'pending_confirmation'
  );
  return jsonb_build_object('success',true,'order_code',v_order_code,'subtotal',v_subtotal,'discount',v_discount,
    'total',v_total,'promo_code',v_code,'payment_status',v_payment_status,'payment_method',p_payment_method);
end;
$$;
revoke all on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time) from public;
grant execute on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time) to anon, authenticated;


-- Member checkout wrapper: associates the created order with the authenticated MoonBbies user.
drop function if exists public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text);
drop function if exists public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time);

create or replace function public.create_member_order_with_promo(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_order_note text,
  p_items jsonb,
  p_promo_code text,
  p_scheduled_date date,
  p_fulfillment_type text,
  p_shipping_carrier text,
  p_payment_proof_path text,
  p_payment_method text,
  p_scheduled_time time
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_updated integer;
begin
  if auth.uid() is null then raise exception 'Login MoonBbies diperlukan untuk checkout member.'; end if;
  v_result := public.create_order_with_promo(
    p_customer_name,p_customer_phone,p_customer_address,p_order_note,p_items,
    p_promo_code,p_scheduled_date,p_fulfillment_type,p_shipping_carrier,
    p_payment_proof_path,p_payment_method,p_scheduled_time
  );
  update public.orders
    set member_user_id=auth.uid()
    where order_code=v_result->>'order_code' and member_user_id is null;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then raise exception 'Pesanan berhasil dibuat tetapi akun MoonBbies belum terhubung. Hubungi admin dengan Order ID %.', v_result->>'order_code'; end if;
  return v_result;
end;
$$;

revoke all on function public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time) from public;
grant execute on function public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text,time) to authenticated;
