-- DalBbang promo + order database
-- Run this entire file once in Supabase Dashboard > SQL Editor.
-- Then create/manage promo rows in Table Editor > public.promos.

create table if not exists public.products (
  id text primary key,
  name text not null,
  unit_price integer not null check (unit_price >= 0),
  active boolean not null default true
);

create table if not exists public.promos (
  id bigint generated always as identity primary key,
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value integer not null check (discount_value > 0),
  max_uses integer not null check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  min_subtotal integer not null default 0 check (min_subtotal >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100)
);

create table if not exists public.orders (
  id bigint generated always as identity primary key,
  order_code text not null unique,
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null,
  order_note text not null default '',
  items jsonb not null,
  subtotal integer not null,
  discount integer not null default 0,
  total integer not null,
  promo_code text,
  created_at timestamptz not null default now()
);

create unique index if not exists promos_code_ci_idx on public.promos (lower(code));
create index if not exists orders_created_at_idx on public.orders (created_at desc);

-- Product prices are calculated on the server, not trusted from the browser.
insert into public.products (id,name,unit_price) values
('original-cookie','Original Cookie',18000),
('kleponmoon','KleponMoon',20000),
('lemoonie-puff','LeMoonie Puff',20000),
('milky-moon','Milky Moon',23000),
('midnight-berry','Midnight Berry',23000),
('moonlit-earl','Moonlit Earl',23000),
('nutterly-crunch','Nutterly Crunch',23000),
('berry-harvest','Berry Harvest',23000),
('tiramicoos','Tiramicoo’s',23000),
('cavana-krakana','Cavana Krakana',28000),
('velvimoon-crush','VelviMoon Crush',25000),
('matchijeuu','Matchijeuu',25000),
('cookie-moonster','Cookie Moonster',25000),
('smores-moon','S’Mores Moon',25000),
('moonlight-noir','Moonlight Noir',25000),
('lilac-halaya','Lilac Halaya',25000)
on conflict (id) do update set name=excluded.name, unit_price=excluded.unit_price, active=true;

alter table public.products enable row level security;
alter table public.promos enable row level security;
alter table public.orders enable row level security;
-- Intentionally no anon table policies. Browser can only call the safe RPC functions below.

create or replace function public.preview_promo(p_code text, p_subtotal integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_p public.promos%rowtype;
begin
  select * into v_p from public.promos
  where lower(code)=lower(trim(p_code)) and active=true;
  if not found then return jsonb_build_object('valid',false,'message','Kode promo tidak ditemukan atau sedang tidak aktif.'); end if;
  if now() < v_p.starts_at then return jsonb_build_object('valid',false,'message','Kode promo belum berlaku.'); end if;
  if v_p.expires_at is not null and now() > v_p.expires_at then return jsonb_build_object('valid',false,'message','Masa berlaku kode promo sudah habis.'); end if;
  if v_p.used_count >= v_p.max_uses then return jsonb_build_object('valid',false,'message','Kuota kode promo sudah habis.'); end if;
  if coalesce(p_subtotal,0) < v_p.min_subtotal then
    return jsonb_build_object('valid',false,'message','Minimum belanja untuk promo ini adalah Rp'||to_char(v_p.min_subtotal,'FM999G999G999'));
  end if;
  return jsonb_build_object('valid',true,'discount_type',v_p.discount_type,'discount_value',v_p.discount_value);
end;
$$;

create or replace function public.create_order_with_promo(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_order_note text,
  p_items jsonb,
  p_promo_code text default null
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
  v_order_code text := 'DB-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  v_item_count integer;
  v_matched_count integer;
begin
  if trim(coalesce(p_customer_name,''))='' or trim(coalesce(p_customer_phone,''))='' or trim(coalesce(p_customer_address,''))='' then
    raise exception 'Nama, nomor WhatsApp, dan alamat wajib diisi.';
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
  from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true;

  if v_code is not null then
    select * into v_p from public.promos
    where lower(code)=lower(v_code) for update;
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
  insert into public.orders(order_code,customer_name,customer_phone,customer_address,order_note,items,subtotal,discount,total,promo_code)
  values(v_order_code,trim(p_customer_name),trim(p_customer_phone),trim(p_customer_address),coalesce(p_order_note,''),p_items,v_subtotal,v_discount,v_total,v_code);

  return jsonb_build_object('success',true,'order_code',v_order_code,'subtotal',v_subtotal,'discount',v_discount,'total',v_total,'promo_code',v_code);
end;
$$;

revoke all on function public.preview_promo(text,integer) from public;
revoke all on function public.create_order_with_promo(text,text,text,text,jsonb,text) from public;
grant execute on function public.preview_promo(text,integer) to anon, authenticated;
grant execute on function public.create_order_with_promo(text,text,text,text,jsonb,text) to anon, authenticated;

-- Example promo codes. Uncomment, edit, and run separately to create them:
-- insert into public.promos(code,discount_type,discount_value,max_uses,min_subtotal,expires_at)
-- values ('DALBBANG10','percent',10,50,50000,'2027-12-31 23:59:59+07');
-- insert into public.promos(code,discount_type,discount_value,max_uses,min_subtotal,expires_at)
-- values ('HEMAT10000','fixed',10000,20,75000,'2027-12-31 23:59:59+07');
