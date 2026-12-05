-- DalBbang Website v2: scheduled orders + fulfillment + QRIS proof upload
-- Run this migration AFTER the original supabase-setup.sql.

alter table public.orders
  add column if not exists scheduled_date date,
  add column if not exists fulfillment_type text not null default 'local_delivery'
    check (fulfillment_type in ('local_delivery','pickup','out_of_town')),
  add column if not exists shipping_carrier text,
  add column if not exists payment_status text not null default 'pending_verification'
    check (payment_status in ('pending_verification','verified','rejected')),
  add column if not exists payment_proof_path text;

create table if not exists public.order_daily_sequences (
  order_date date primary key,
  last_number integer not null check (last_number > 0)
);
alter table public.order_daily_sequences enable row level security;

-- Private bucket: customers may upload proof images; public listing/reading is disabled.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs','payment-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false, file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "DalBbang customers upload payment proofs" on storage.objects;
create policy "DalBbang customers upload payment proofs"
on storage.objects for insert to anon, authenticated
with check (bucket_id = 'payment-proofs');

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
  p_payment_proof_path text default null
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
begin
  if trim(coalesce(p_customer_name,''))='' or trim(coalesce(p_customer_phone,''))='' then
    raise exception 'Nama dan nomor WhatsApp wajib diisi.';
  end if;
  if p_scheduled_date is null or p_scheduled_date < (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Pilih tanggal pemesanan hari ini atau setelahnya.';
  end if;
  if p_fulfillment_type not in ('local_delivery','pickup','out_of_town') then
    raise exception 'Pilihan pengiriman tidak valid.';
  end if;
  if p_fulfillment_type in ('local_delivery','out_of_town')
     and trim(coalesce(p_customer_address,''))='' then
    raise exception 'Alamat lengkap wajib diisi untuk pengiriman.';
  end if;
  if p_fulfillment_type='out_of_town'
     and coalesce(p_shipping_carrier,'') not in ('jnt','shopee') then
    raise exception 'Pilih J&T atau Shopee untuk pengiriman luar kota.';
  end if;
  if trim(coalesce(p_payment_proof_path,''))='' then
    raise exception 'Bukti pembayaran QRIS wajib diunggah.';
  end if;
  if p_payment_proof_path not like '%.jpg'
     and p_payment_proof_path not like '%.jpeg'
     and p_payment_proof_path not like '%.png'
     and p_payment_proof_path not like '%.webp' then
    raise exception 'Format bukti pembayaran tidak didukung.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Keranjang masih kosong.';
  end if;

  select count(*) into v_item_count from jsonb_array_elements(p_items) x
  where coalesce((x->>'quantity')::integer,0) between 1 and 99;
  select count(*) into v_matched_count
  from jsonb_array_elements(p_items) x
  join public.products p on p.id=x->>'id' and p.active=true
  where coalesce((x->>'quantity')::integer,0) between 1 and 99;
  if v_item_count <> jsonb_array_length(p_items) or v_matched_count <> jsonb_array_length(p_items) then
    raise exception 'Ada produk atau jumlah pesanan yang tidak valid.';
  end if;

  select sum(p.unit_price*(x->>'quantity')::integer)::integer into v_subtotal
  from jsonb_array_elements(p_items) x
  join public.products p on p.id=x->>'id' and p.active=true;

  if v_code is not null then
    select * into v_p from public.promos where lower(code)=lower(v_code) for update;
    if not found or not v_p.active then raise exception 'Kode promo tidak ditemukan atau tidak aktif.'; end if;
    if now() < v_p.starts_at then raise exception 'Kode promo belum berlaku.'; end if;
    if v_p.expires_at is not null and now() > v_p.expires_at then raise exception 'Masa berlaku kode promo sudah habis.'; end if;
    if v_p.used_count >= v_p.max_uses then raise exception 'Kuota kode promo sudah habis.'; end if;
    if v_subtotal < v_p.min_subtotal then raise exception 'Minimum belanja promo belum terpenuhi.'; end if;
    if v_p.discount_type='percent' then
      v_discount := floor(v_subtotal * v_p.discount_value / 100.0)::integer;
    else
      v_discount := v_p.discount_value;
    end if;
    v_discount := least(v_subtotal,greatest(0,v_discount));
    update public.promos set used_count=used_count+1 where id=v_p.id;
  end if;

  v_total := greatest(0,v_subtotal-v_discount);
  insert into public.order_daily_sequences(order_date,last_number)
  values (v_order_date,1)
  on conflict (order_date) do update
    set last_number=public.order_daily_sequences.last_number+1
  returning last_number into v_seq;
  v_order_code := 'DB'||to_char(v_order_date,'YYYYMMDD')||'-'||lpad(v_seq::text,3,'0');

  insert into public.orders(
    order_code,customer_name,customer_phone,customer_address,order_note,
    items,subtotal,discount,total,promo_code,scheduled_date,
    fulfillment_type,shipping_carrier,payment_status,payment_proof_path
  ) values (
    v_order_code,trim(p_customer_name),trim(p_customer_phone),
    coalesce(trim(p_customer_address),''),coalesce(p_order_note,''),
    p_items,v_subtotal,v_discount,v_total,v_code,p_scheduled_date,
    p_fulfillment_type,nullif(p_shipping_carrier,''),'pending_verification',p_payment_proof_path
  );

  return jsonb_build_object(
    'success',true,'order_code',v_order_code,'subtotal',v_subtotal,
    'discount',v_discount,'total',v_total,'promo_code',v_code,
    'payment_status','pending_verification'
  );
end;
$$;

revoke all on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text) from public;
grant execute on function public.create_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text) to anon, authenticated;
