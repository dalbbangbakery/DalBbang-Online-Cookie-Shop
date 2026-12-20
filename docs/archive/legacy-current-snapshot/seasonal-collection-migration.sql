-- DalBbang Seasonal Collection + voucher exclusion. Run once in Supabase SQL Editor.
alter table public.products add column if not exists is_seasonal boolean not null default false;
insert into public.products(id,name,unit_price,active,is_seasonal)
values ('frosty-choco','Frosty Choco',20000,true,true)
on conflict(id) do update set name=excluded.name,unit_price=excluded.unit_price,active=true,is_seasonal=true;

create or replace function public.preview_promo(p_code text,p_subtotal integer,p_discountable_subtotal integer default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_p public.promos%rowtype; v_eligible integer:=coalesce(p_discountable_subtotal,p_subtotal,0);
begin
 select * into v_p from public.promos where lower(code)=lower(trim(p_code)) and active=true;
 if not found then return jsonb_build_object('valid',false,'message','Kode promo tidak ditemukan atau sedang tidak aktif.'); end if;
 if now()<v_p.starts_at then return jsonb_build_object('valid',false,'message','Kode promo belum berlaku.'); end if;
 if v_p.expires_at is not null and now()>v_p.expires_at then return jsonb_build_object('valid',false,'message','Masa berlaku kode promo sudah habis.'); end if;
 if v_p.used_count>=v_p.max_uses then return jsonb_build_object('valid',false,'message','Kuota kode promo sudah habis.'); end if;
 if coalesce(p_subtotal,0)<v_p.min_subtotal then return jsonb_build_object('valid',false,'message','Minimum belanja promo belum terpenuhi.'); end if;
 return jsonb_build_object('valid',true,'discount_type',v_p.discount_type,'discount_value',v_p.discount_value,'discountable_subtotal',v_eligible);
end; $$;
revoke all on function public.preview_promo(text,integer,integer) from public;
grant execute on function public.preview_promo(text,integer,integer) to anon,authenticated;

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
  v_discountable integer;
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
    if v_product.id='frosty-choco' and ((now() at time zone 'Asia/Jakarta')::date < date '2026-12-01' or (now() at time zone 'Asia/Jakarta')::date > date '2026-12-31') then
      raise exception 'Frosty Choco hanya tersedia selama Desember 2026.';
    end if;
    if v_product.stock is not null and v_product.stock < v_qty then
      raise exception 'Stok % tidak mencukupi. Sisa stok: %.', v_product.name, v_product.stock;
    end if;
  end loop;

  select sum(p.unit_price*(x->>'quantity')::integer)::integer,
         sum(case when coalesce(p.is_seasonal,false) then 0 else p.unit_price*(x->>'quantity')::integer end)::integer
    into v_subtotal,v_discountable
    from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true;
  if v_code is not null then
    select * into v_p from public.promos where lower(code)=lower(v_code) for update;
    if not found or not v_p.active then raise exception 'Kode promo tidak ditemukan atau tidak aktif.'; end if;
    if now() < v_p.starts_at then raise exception 'Kode promo belum berlaku.'; end if;
    if v_p.expires_at is not null and now() > v_p.expires_at then raise exception 'Masa berlaku kode promo sudah habis.'; end if;
    if v_p.used_count >= v_p.max_uses then raise exception 'Kuota kode promo sudah habis.'; end if;
    if v_subtotal < v_p.min_subtotal then raise exception 'Minimum belanja promo belum terpenuhi.'; end if;
    if v_p.discount_type='percent' then v_discount := floor(v_discountable * v_p.discount_value / 100.0)::integer;
    else v_discount := v_p.discount_value; end if;
    v_discount := least(v_discountable,greatest(0,v_discount));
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

