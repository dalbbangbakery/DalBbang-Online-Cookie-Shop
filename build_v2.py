from pathlib import Path
import re, json, zipfile, shutil
root=Path('/mnt/data/dalbbang_work/current')

# 1) Supabase migration
migration=r'''-- DalBbang v2.1: admin dashboard, inventory, QRIS/Cash and order confirmation
-- Run once in Supabase SQL Editor AFTER the previously installed DalBbang v2 migrations.
-- Safe to re-run. Does not delete existing orders, products, promos or order sequences.

-- Inventory: NULL means stock tracking has not been configured yet (available, not decremented).
alter table public.products add column if not exists stock integer;
alter table public.products add column if not exists updated_at timestamptz not null default now();
alter table public.products drop constraint if exists products_stock_check;
alter table public.products add constraint products_stock_check check (stock is null or stock >= 0);

-- Order workflow and payment method.
alter table public.orders add column if not exists payment_method text not null default 'qris';
alter table public.orders add column if not exists order_status text not null default 'pending_confirmation';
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
'''
(root/'dalbbang-v2.1-admin-inventory-payment.sql').write_text(migration)

# 2) Storefront HTML: payment selector, download QRIS, admin link
p=root/'index.html'; s=p.read_text()
s=s.replace('<a href="#story">Our Story</a>\n      <button class="cart-button"', '<a href="#story">Our Story</a><a href="./admin.html" class="admin-nav-link">Admin</a>\n      <button class="cart-button"')
s=s.replace('<section class="payment-box"><p class="eyebrow">PAYMENT TIME</p><h4>Bayar dengan QRIS</h4><p>Scan QRIS resmi DalBbang menggunakan aplikasi pembayaran pilihanmu. Masukkan nominal sesuai total cookies di atas. Ongkir luar kota dikonfirmasi terpisah oleh admin.</p><img id="qrisImage" class="qris-image" src="./assets/qris-dalbbang.webp" alt="QRIS resmi DalBbang"><p class="payment-whatsapp-note">Setelah membayar, tekan tombol di bawah untuk membuka WhatsApp DalBbang. Detail pesanan akan terisi otomatis; lampirkan screenshot bukti pembayaran di chat WhatsApp.</p></section>', '''<section class="payment-box"><p class="eyebrow">PAYMENT TIME</p><h4>Pilih metode pembayaran</h4>
        <label class="payment-choice"><input type="radio" name="paymentMethod" value="qris" checked><span><b>QRIS</b><small>Scan dan bayar melalui mobile banking atau e-wallet.</small></span></label>
        <label class="payment-choice" id="cashChoice"><input type="radio" name="paymentMethod" value="cash"><span><b>Cash</b><small>Bayar saat self pickup atau delivery lokal.</small></span></label>
        <div id="qrisPaymentDetails"><p>Scan QRIS resmi DalBbang menggunakan aplikasi pembayaran pilihanmu. Masukkan nominal sesuai total cookies di atas. Ongkir luar kota dikonfirmasi terpisah oleh admin.</p><img id="qrisImage" class="qris-image" src="./assets/qris-dalbbang.webp" alt="QRIS resmi DalBbang"><a class="download-qris" href="./assets/qris-dalbbang.webp" download="QRIS-DalBbang.webp">↓ Download gambar QRIS</a><p class="payment-whatsapp-note">Setelah membayar, tekan tombol di bawah untuk membuka WhatsApp DalBbang. Lampirkan screenshot bukti pembayaran di chat WhatsApp.</p></div>
        <div id="cashPaymentDetails" class="payment-whatsapp-note" hidden>Pesanan cash akan dicatat sebagai Belum Dibayar. Siapkan pembayaran saat pickup atau saat pesanan delivery lokal diterima.</div></section>''')
s=s.replace('<script src="products.js"></script><script src="config.js"></script><script src="script.js"></script>', '<script src="products.js"></script><script src="config.js"></script><script src="script.js"></script>')
p.write_text(s)

# 3) storefront script modifications
p=root/'script.js'; s=p.read_text()
s=s.replace('let cart={}, activeFilter="all", appliedPromo=null;', '''let cart={}, activeFilter="all", appliedPromo=null;
const CHECKOUT_STORAGE_KEY="dalbbang_checkout_v21";
let inventoryReady=false;
function saveCheckoutState(){
  const form=$("#checkoutForm"); if(!form)return;
  const fields={}; new FormData(form).forEach((v,k)=>{fields[k]=v});
  const payment=document.querySelector('input[name="paymentMethod"]:checked');
  try{localStorage.setItem(CHECKOUT_STORAGE_KEY,JSON.stringify({cart,fields,paymentMethod:payment?.value||"qris",appliedPromo,checkoutOpen:!form.hidden}));}catch(e){}
}
function restoreCheckoutState(){
  try{const saved=JSON.parse(localStorage.getItem(CHECKOUT_STORAGE_KEY)||"null");if(!saved)return;
    if(saved.cart&&typeof saved.cart==="object")cart=saved.cart;
    if(saved.appliedPromo)appliedPromo=saved.appliedPromo;
    Object.entries(saved.fields||{}).forEach(([k,v])=>{const el=$(`[name="${CSS.escape(k)}"]`);if(el)el.value=v});
    const radio=document.querySelector(`input[name="paymentMethod"][value="${saved.paymentMethod||"qris"}"]`);if(radio)radio.checked=true;
    if(saved.checkoutOpen){$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;}
  }catch(e){}
}
function clearCheckoutState(){try{localStorage.removeItem(CHECKOUT_STORAGE_KEY)}catch(e){}}
''')
s=s.replace('''return `<article class="product-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy">${p.tag?`<span class="product-tag">${p.tag}</span>`:""}<span class="product-price">${money(p.price)}</span></div><div class="product-info"><h3>${p.name}</h3><p>${p.desc}</p>${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}">＋</button></div>`:`<button class="add-button" data-add="${p.id}"><span>＋</span> Add to cart</button>`}</div></article>`;''','''const soldOut=p.stock===0;const atLimit=Number.isInteger(p.stock)&&qty>=p.stock;
    return `<article class="product-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy">${p.tag?`<span class="product-tag">${p.tag}</span>`:""}<span class="product-price">${money(p.price)}</span></div><div class="product-info"><h3>${p.name}</h3><p>${p.desc}</p>${p.stock!==null&&p.stock!==undefined?`<small class="stock-note ${soldOut?"sold-out":""}">${soldOut?"Sold out":"Sisa stok: "+p.stock}</small>`:""}${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}" ${atLimit?"disabled":""}>＋</button></div>`:`<button class="add-button" data-add="${p.id}" ${soldOut?"disabled":""}><span>＋</span> ${soldOut?"Sold out":"Add to cart"}</button>`}</div></article>`;''')
s=s.replace('function changeQty(id,delta){cart[id]=(cart[id]||0)+delta;if(cart[id]<=0)delete cart[id];resetPromo();renderProducts();renderCart()}', '''function changeQty(id,delta){const p=products.find(x=>x.id===id);const next=(cart[id]||0)+delta;if(delta>0&&p&&Number.isInteger(p.stock)&&next>p.stock)return;cart[id]=next;if(cart[id]<=0)delete cart[id];resetPromo();renderProducts();renderCart();saveCheckoutState()}''')
s=s.replace('''$("#goCheckout").addEventListener("click",()=>{$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;$("#checkoutSubtotal").textContent=money(subtotalNow());$("#checkoutTotal").textContent=money(subtotalNow()-discountNow())});''','''$("#goCheckout").addEventListener("click",()=>{$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;$("#checkoutSubtotal").textContent=money(subtotalNow());$("#checkoutTotal").textContent=money(subtotalNow()-discountNow());saveCheckoutState()});''')
s=s.replace('''$("#backCart").addEventListener("click",()=>{$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=cartCount()>0;$("#cartFoot").hidden=false});''','''$("#backCart").addEventListener("click",()=>{$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=cartCount()>0;$("#cartFoot").hidden=false;saveCheckoutState()});''')
s=s.replace('''$("#promoInput").addEventListener("input",()=>{if(appliedPromo){appliedPromo=null;renderCart()}});''','''$("#promoInput").addEventListener("input",()=>{if(appliedPromo){appliedPromo=null;renderCart()}saveCheckoutState()});
$("#checkoutForm").addEventListener("input",saveCheckoutState);
$("#checkoutForm").addEventListener("change",saveCheckoutState);
function updatePaymentMethod(){const method=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";const isQris=method==="qris";$("#qrisPaymentDetails").hidden=!isQris;$("#cashPaymentDetails").hidden=isQris;const allowedCash=$("#fulfillmentType").value!=="out_of_town";$("#cashChoice").hidden=!allowedCash;if(!allowedCash&&method==="cash"){document.querySelector('input[name="paymentMethod"][value="qris"]').checked=true;$("#qrisPaymentDetails").hidden=false;$("#cashPaymentDetails").hidden=true;}const qris=document.querySelector('input[name="paymentMethod"]:checked')?.value==="qris";$("#submitOrder").disabled=qris&&!qrisImage.naturalWidth;$("#submitOrder").textContent=qris?"Lanjut ke WhatsApp untuk konfirmasi ↗":"Buat pesanan cash ↗";saveCheckoutState()}
document.querySelectorAll('input[name="paymentMethod"]').forEach(el=>el.addEventListener("change",updatePaymentMethod));''')
s=s.replace('''function updateFulfillmentFields(){const type=$("#fulfillmentType").value;const isPickup=type==="pickup";$("#addressField").hidden=isPickup;$("#customerAddress").required=!isPickup;$("#pickupInfo").hidden=!isPickup;$("#shippingField").hidden=type!=="out_of_town";$("#shippingCarrier").required=type==="out_of_town";updateShippingLink()}''','''function updateFulfillmentFields(){const type=$("#fulfillmentType").value;const isPickup=type==="pickup";$("#addressField").hidden=isPickup;$("#customerAddress").required=!isPickup;$("#pickupInfo").hidden=!isPickup;$("#shippingField").hidden=type!=="out_of_town";$("#shippingCarrier").required=type==="out_of_town";updateShippingLink();updatePaymentMethod()}''')
s=s.replace('''const qrisImage=$("#qrisImage");
function enableCheckout(){
  $("#submitOrder").disabled=false;
  $("#submitOrder").textContent="Lanjut ke WhatsApp untuk konfirmasi ↗";
}
qrisImage.addEventListener("load",enableCheckout);
qrisImage.addEventListener("error",()=>{
  $("#submitOrder").disabled=true;
  $("#submitOrder").textContent="QRIS belum dapat dimuat";
  $("#checkoutStatus").textContent="Gambar QRIS belum berhasil dimuat. Muat ulang halaman atau hubungi admin DalBbang.";
});
if(qrisImage.complete && qrisImage.naturalWidth)enableCheckout();''','''const qrisImage=$("#qrisImage");
function enableCheckout(){updatePaymentMethod()}
qrisImage.addEventListener("load",enableCheckout);
qrisImage.addEventListener("error",()=>{if(document.querySelector('input[name="paymentMethod"]:checked')?.value==="qris"){$("#submitOrder").disabled=true;$("#submitOrder").textContent="QRIS belum dapat dimuat";$("#checkoutStatus").textContent="Gambar QRIS belum berhasil dimuat. Muat ulang halaman atau hubungi admin DalBbang.";}});
if(qrisImage.complete && qrisImage.naturalWidth)enableCheckout();''')
s=s.replace('''      p_payment_proof_path:null
    });''','''      p_payment_proof_path:null,
      p_payment_method:document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris"
    });''')
s=s.replace('''    const msg=[
      "Halo DalBbang! Aku MoonBbie, mau konfirmasi pesanan.",''','''    const paymentMethod=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";
    const msg=[
      "Halo DalBbang! Aku MoonBbie, mau konfirmasi pesanan.",''')
s=s.replace('''      "Metode: "+fulfillmentLabel,
      ...(address?''','''      "Metode: "+fulfillmentLabel,
      "Pembayaran: "+(paymentMethod==="cash"?"Cash (bayar saat pickup/delivery lokal)":"QRIS (menunggu verifikasi)"),
      ...(address?''')
s=s.replace('''      "Status: Menunggu verifikasi pembayaran.",
      "Aku akan melampirkan screenshot bukti pembayaran QRIS di chat ini."
    ].join("\\n");''','''      "Status pesanan: Menunggu konfirmasi admin.",
      ...(paymentMethod==="qris"?["Status pembayaran: Menunggu verifikasi.","Aku akan melampirkan screenshot bukti pembayaran QRIS di chat ini."]:["Status pembayaran: Cash / Belum Dibayar."])
    ].join("\\n");''')
s=s.replace('''    cart={};appliedPromo=null;renderProducts();renderCart();
    window.location.href=wa;''','''    cart={};appliedPromo=null;clearCheckoutState();renderProducts();renderCart();
    window.location.href=wa;''')
s=s.replace('''if(!supabaseReady())setPromoFeedback("Promo code akan aktif setelah database Supabase disambungkan.");renderProducts();renderCart();''','''async function loadInventory(){try{const rows=await rpc("public_product_inventory",{});(rows||[]).forEach(row=>{const p=products.find(x=>x.id===row.id);if(p){p.stock=row.stock===null?null:Number(row.stock);p.active=row.active!==false;}});inventoryReady=true;renderProducts()}catch(e){console.warn("Inventory not loaded; storefront will use catalog defaults.",e)}}
restoreCheckoutState();
if(!supabaseReady())setPromoFeedback("Promo code akan aktif setelah database Supabase disambungkan.");renderProducts();renderCart();updatePaymentMethod();loadInventory();''')
p.write_text(s)

# 4) Admin page
admin_html=r'''<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#FEF4E8"><title>Admin DalBbang</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Jua&family=Nunito:wght@400;600;700;800;900&display=swap" rel="stylesheet"><link rel="stylesheet" href="admin.css"></head>
<body><header class="admin-header"><a href="./index.html" class="brand"><img src="./assets/logo-dalbbang.webp" alt=""><span>DalBbang <small>ADMIN</small></span></a><a href="./index.html" class="back-link">← Website</a></header>
<main class="admin-wrap"><section id="loginView" class="login-card"><p class="eyebrow">MOONBBIES MANAGEMENT</p><h1>Admin DalBbang</h1><p>Masuk menggunakan akun staf yang sudah didaftarkan oleh pemilik.</p><form id="loginForm"><label>Email<input name="email" type="email" autocomplete="username" required placeholder="admin@dalbbang.com"></label><label>Password<input name="password" type="password" autocomplete="current-password" required placeholder="Password"></label><button class="primary" type="submit">Masuk ke dashboard</button><p id="loginMessage" class="message" role="status"></p></form></section>
<section id="dashboardView" hidden><div class="welcome-row"><div><p class="eyebrow">DALBBANG BAKERY</p><h1>Dashboard</h1><p id="welcomeName">Selamat datang!</p></div><button id="logoutButton" class="secondary">Keluar</button></div>
<div class="summary-grid"><article><span>Pesanan menunggu</span><strong id="pendingCount">0</strong></article><article><span>Menunggu pembayaran</span><strong id="paymentCount">0</strong></article><article><span>Total pesanan</span><strong id="totalCount">0</strong></article></div>
<nav class="tabs"><button class="tab active" data-tab="orders">Pesanan</button><button class="tab" data-tab="stock">Stok cookies</button></nav>
<section id="ordersTab" class="panel"><div class="panel-heading"><div><h2>Pesanan masuk</h2><p>Konfirmasi pesanan akan mengurangi stok secara otomatis.</p></div><button id="refreshOrders" class="secondary">↻ Refresh</button></div><div id="ordersList" class="orders-list"><p class="muted">Memuat pesanan...</p></div></section>
<section id="stockTab" class="panel" hidden><div class="panel-heading"><div><h2>Stok cookies</h2><p>Isi jumlah stok lalu simpan. Kosongkan untuk stok belum dibatasi.</p></div><button id="refreshProducts" class="secondary">↻ Refresh</button></div><div id="productsList" class="products-list"><p class="muted">Memuat produk...</p></div></section>
<p id="dashboardMessage" class="message" role="status"></p></section></main>
<script src="config.js"></script><script src="admin.js"></script></body></html>'''
(root/'admin.html').write_text(admin_html)

admin_css=r'''*{box-sizing:border-box}body{margin:0;background:#fff8ef;color:#56380c;font-family:Nunito,Arial,sans-serif}.admin-header{height:76px;padding:0 max(22px,calc((100% - 1120px)/2));display:flex;align-items:center;justify-content:space-between;background:#fffdf9;border-bottom:1px solid #eee2d3}.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#56380c;font:25px Jua}.brand img{width:44px;height:44px;object-fit:contain}.brand small{font:800 10px Nunito;letter-spacing:2px;color:#a88754}.back-link{color:#896b40;font-weight:800;text-decoration:none}.admin-wrap{max-width:1120px;margin:36px auto;padding:0 20px}.login-card{max-width:440px;margin:70px auto;background:#fffdf8;border:1px solid #eadbc8;border-radius:22px;padding:30px;box-shadow:0 15px 45px #5d3b1010}.eyebrow{font-size:11px;letter-spacing:3px;font-weight:900;color:#a17b45}h1,h2{font-family:Jua;margin:0 0 8px}h1{font-size:38px}h2{font-size:25px}p{line-height:1.5;color:#8a7558}.login-card label{display:block;font-size:13px;font-weight:900;margin:16px 0}.login-card input{display:block;width:100%;padding:13px;border:1px solid #e2d1bc;border-radius:12px;margin-top:6px;font:600 14px Nunito;color:#56380c}.primary,.secondary,.tab,.order-actions button{border:0;border-radius:12px;padding:12px 17px;font:900 13px Nunito;cursor:pointer}.primary{width:100%;background:#5b3908;color:#fff8ef;margin-top:8px}.secondary{background:#f3e8d8;color:#674918}.message{font-size:13px;min-height:20px;color:#8a7558}.welcome-row,.panel-heading{display:flex;align-items:center;justify-content:space-between;gap:18px}.welcome-row{margin-bottom:24px}.welcome-row h1{font-size:42px}.welcome-row p{margin:0}.summary-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:24px}.summary-grid article{background:#fffdf8;border:1px solid #eadbc8;border-radius:16px;padding:18px}.summary-grid span{display:block;color:#907958;font-size:12px;font-weight:800}.summary-grid strong{font:32px Jua;display:block;margin-top:5px}.tabs{display:flex;gap:8px;margin:20px 0 12px}.tab{background:#f2e6d6;color:#78592c}.tab.active{background:#5b3908;color:#fff}.panel{background:#fffdf8;border:1px solid #eadbc8;border-radius:18px;padding:20px}.panel-heading{margin-bottom:18px}.panel-heading p{margin:0;font-size:12px}.orders-list,.products-list{display:grid;gap:12px}.order-card,.product-row{border:1px solid #eee1d1;border-radius:14px;padding:16px;background:#fff}.order-top{display:flex;justify-content:space-between;gap:12px}.order-code{font-weight:900}.pill{display:inline-block;border-radius:20px;padding:5px 9px;background:#f4ead9;color:#78592c;font-size:10px;font-weight:900}.pill.green{background:#e5f1df;color:#557644}.pill.red{background:#f8e3dd;color:#a34c34}.order-meta{font-size:12px;color:#8a7558;line-height:1.6;margin:10px 0}.order-items{font-size:13px;line-height:1.55;margin:8px 0}.order-total{font:22px Jua}.order-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.order-actions button{background:#f1e6d7;color:#634514}.order-actions .confirm{background:#5b3908;color:white}.order-actions .verify{background:#e7f0df;color:#496d36}.product-row{display:grid;grid-template-columns:1fr 110px 110px auto;gap:12px;align-items:center}.product-row b{display:block}.product-row small{color:#947e5e}.product-row input{width:100%;padding:10px;border:1px solid #e3d2be;border-radius:9px;font:700 13px Nunito;color:#56380c}.product-row button{border:0;border-radius:9px;background:#5b3908;color:#fff;padding:11px;font-weight:900;cursor:pointer}.muted{color:#a08c70}@media(max-width:650px){.admin-wrap{margin:22px auto}.summary-grid{grid-template-columns:1fr 1fr}.summary-grid article:last-child{grid-column:span 2}.panel{padding:14px}.panel-heading{align-items:flex-start}.product-row{grid-template-columns:1fr 90px}.product-row button{grid-column:span 2}.order-top{flex-direction:column}.welcome-row h1{font-size:34px}}'''
(root/'admin.css').write_text(admin_css)

admin_js=r'''const cfg=window.DALBBANG_CONFIG||{};const $=s=>document.querySelector(s);let accessToken=null,user=null,adminProfile=null;
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
async function api(path,{method="GET",body=null}={}){const res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+path,{method,headers:{"Content-Type":"application/json","apikey":cfg.supabaseAnonKey,"Authorization":"Bearer "+(accessToken||cfg.supabaseAnonKey),...(method==="GET"?{"Prefer":"count=exact"}:{"Prefer":"return=representation"})},body:body?JSON.stringify(body):undefined});const txt=await res.text();let data;try{data=txt?JSON.parse(txt):null}catch{data=txt}if(!res.ok)throw new Error(data?.message||data?.hint||data?.details||"Permintaan gagal ("+res.status+")");return data}
function showMessage(msg,kind=""){const el=$("#dashboardMessage");el.textContent=msg;el.className="message "+kind}
async function signIn(email,password){const res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+"/auth/v1/token?grant_type=password",{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.supabaseAnonKey},body:JSON.stringify({email,password})});const data=await res.json();if(!res.ok)throw new Error(data.msg||data.message||"Email atau password tidak cocok.");accessToken=data.access_token;user=data.user;const rows=await api("/rest/v1/admin_users?select=display_name,role,active&user_id=eq."+encodeURIComponent(user.id));if(!rows?.length||!rows[0].active)throw new Error("Akun ini belum diberi akses Dashboard DalBbang. Hubungi pemilik.");adminProfile=rows[0];sessionStorage.setItem("dalbbang_admin_session",JSON.stringify({accessToken,user,adminProfile}));}
function signOut(){accessToken=null;user=null;adminProfile=null;sessionStorage.removeItem("dalbbang_admin_session");$("#dashboardView").hidden=true;$("#loginView").hidden=false}
async function openDashboard(){ $("#loginView").hidden=true;$("#dashboardView").hidden=false;$("#welcomeName").textContent="Halo, "+adminProfile.display_name+" · "+adminProfile.role;await Promise.all([loadOrders(),loadProducts()]);}
function fmtDate(s){if(!s)return "—";return new Date(s).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})}
function statusLabel(s){return ({pending_confirmation:"Menunggu konfirmasi",confirmed:"Dikonfirmasi",rejected:"Ditolak",completed:"Selesai",unpaid:"Belum dibayar",pending_verification:"Menunggu verifikasi",verified:"Terverifikasi"})[s]||s}
async function loadOrders(){const list=$("#ordersList");list.innerHTML='<p class="muted">Memuat pesanan...</p>';try{const rows=await api("/rest/v1/orders?select=*&order=created_at.desc&limit=100");$("#pendingCount").textContent=rows.filter(x=>x.order_status==="pending_confirmation").length;$("#paymentCount").textContent=rows.filter(x=>["unpaid","pending_verification"].includes(x.payment_status)).length;$("#totalCount").textContent=rows.length;list.innerHTML=rows.length?rows.map(o=>{let items=[];try{items=Array.isArray(o.items)?o.items:JSON.parse(o.items)}catch{};const names=items.map(i=>(i.name||i.id)+" × "+i.quantity).join(" · ");return `<article class="order-card"><div class="order-top"><div><div class="order-code">${o.order_code}</div><small>${fmtDate(o.created_at)}</small></div><div><span class="pill ${o.order_status==="confirmed"?"green":o.order_status==="rejected"?"red":""}">${statusLabel(o.order_status)}</span></div></div><div class="order-meta"><b>${o.customer_name}</b> · ${o.customer_phone}<br>Tanggal pesanan: ${o.scheduled_date||"—"}<br>${o.fulfillment_type||"—"} ${o.shipping_carrier?"· "+o.shipping_carrier:""}<br>${o.customer_address||"Alamat tidak diperlukan (pickup)"}<br>Pembayaran: ${o.payment_method?.toUpperCase()||"QRIS"} · ${statusLabel(o.payment_status)}</div><div class="order-items">${names||"Detail produk tidak tersedia"}</div><div class="order-total">${money(o.total)}</div><div class="order-actions">${o.order_status==="pending_confirmation"?`<button class="confirm" data-confirm="${o.id}">Konfirmasi & kurangi stok</button><button data-reject="${o.id}">Tolak pesanan</button>`:""}${o.payment_method==="qris"&&o.payment_status!=="verified"?`<button class="verify" data-payment="${o.id}" data-value="verified">Tandai QRIS lunas</button>`:""}${o.payment_method==="cash"&&o.payment_status!=="verified"?`<button class="verify" data-payment="${o.id}" data-value="verified">Tandai cash diterima</button>`:""}${o.payment_status==="verified"?'<span class="pill green">Pembayaran beres</span>':""}${o.order_status==="confirmed"?`<button data-complete="${o.id}">Tandai selesai</button>`:""}</div></article>`}).join(""):'<p class="muted">Belum ada pesanan.</p>';}catch(e){list.innerHTML='<p class="message">'+e.message+'</p>';}}
async function loadProducts(){const list=$("#productsList");list.innerHTML='<p class="muted">Memuat produk...</p>';try{const rows=await api("/rest/v1/products?select=id,name,unit_price,stock,active&order=name.asc");list.innerHTML=rows.map(p=>`<div class="product-row"><div><b>${p.name}</b><small>${money(p.unit_price)} · ${p.active?"Aktif":"Nonaktif"}</small></div><label><small>Stok (kosong = tak dibatasi)</small><input type="number" min="0" step="1" data-stock="${p.id}" value="${p.stock===null?"":p.stock}" placeholder="∞"></label><label><small>Status</small><select data-active="${p.id}"><option value="true" ${p.active?"selected":""}>Aktif</option><option value="false" ${!p.active?"selected":""}>Nonaktif</option></select></label><button data-save-product="${p.id}">Simpan</button></div>`).join("");}catch(e){list.innerHTML='<p class="message">'+e.message+'</p>';}}
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;b.textContent="Memeriksa...";$("#loginMessage").textContent="";try{const d=new FormData(e.currentTarget);await signIn(d.get("email"),d.get("password"));await openDashboard()}catch(err){$("#loginMessage").textContent=err.message;signOut()}finally{b.disabled=false;b.textContent="Masuk ke dashboard"}});
$("#logoutButton").addEventListener("click",signOut);$("#refreshOrders").addEventListener("click",loadOrders);$("#refreshProducts").addEventListener("click",loadProducts);
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));$("#ordersTab").hidden=b.dataset.tab!=="orders";$("#stockTab").hidden=b.dataset.tab!=="stock";}));
$("#ordersList").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;try{b.disabled=true;if(b.dataset.confirm){const r=await api("/rest/v1/rpc/admin_confirm_order",{method:"POST",body:{p_order_id:Number(b.dataset.confirm)}});showMessage(r.message||"Pesanan dikonfirmasi.","success");await Promise.all([loadOrders(),loadProducts()]);}else if(b.dataset.reject){await api("/rest/v1/orders?id=eq."+b.dataset.reject,{method:"PATCH",body:{order_status:"rejected"}});showMessage("Pesanan ditolak.");await loadOrders();}else if(b.dataset.payment){await api("/rest/v1/orders?id=eq."+b.dataset.payment,{method:"PATCH",body:{payment_status:b.dataset.value,payment_updated_at:new Date().toISOString()}});showMessage("Status pembayaran diperbarui.");await loadOrders();}else if(b.dataset.complete){await api("/rest/v1/orders?id=eq."+b.dataset.complete,{method:"PATCH",body:{order_status:"completed"}});showMessage("Pesanan ditandai selesai.");await loadOrders();}}catch(err){showMessage(err.message,"error");}finally{b.disabled=false;}});
$("#productsList").addEventListener("click",async e=>{const b=e.target.closest("[data-save-product]");if(!b)return;const id=b.dataset.saveProduct;const stockInput=$(`[data-stock="${CSS.escape(id)}"]`);const activeInput=$(`[data-active="${CSS.escape(id)}"]`);const raw=stockInput.value.trim();if(raw!==""&&(!Number.isInteger(Number(raw))||Number(raw)<0)){showMessage("Stok harus angka bulat 0 atau lebih.","error");return;}b.disabled=true;try{await api("/rest/v1/products?id=eq."+encodeURIComponent(id),{method:"PATCH",body:{stock:raw===""?null:Number(raw),active:activeInput.value==="true",updated_at:new Date().toISOString()}});showMessage("Stok "+id+" berhasil diperbarui.","success");await loadProducts();}catch(err){showMessage(err.message,"error");}finally{b.disabled=false;}});
try{const saved=JSON.parse(sessionStorage.getItem("dalbbang_admin_session")||"null");if(saved?.accessToken){accessToken=saved.accessToken;user=saved.user;adminProfile=saved.adminProfile;openDashboard().catch(signOut)}}catch{}
'''
(root/'admin.js').write_text(admin_js)

# 5) append CSS
css=root/'styles.css'; cs=css.read_text()+r'''
/* DalBbang v2.1 inventory + checkout persistence */
.admin-nav-link{font-size:13px!important;opacity:.78}.stock-note{display:block;color:#8c795e;font-size:10px;font-weight:900;margin:8px 0 4px}.stock-note.sold-out{color:#b34b39}.add-button:disabled{opacity:.45;cursor:not-allowed}.product-qty button:disabled{opacity:.35;cursor:not-allowed}.payment-choice{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #eadbc8;border-radius:12px;background:#fffdf9;margin:9px 0;cursor:pointer}.payment-choice input{margin:3px 0 0;accent-color:#65420e}.payment-choice b,.payment-choice small{display:block}.payment-choice b{font:17px Jua;color:var(--brown)}.payment-choice small{font-size:11px;color:#8a7558;margin-top:2px}.download-qris{display:block;width:max-content;margin:0 auto 12px;padding:9px 13px;border-radius:30px;background:#f2e7d6;color:#69470f;font-size:12px;font-weight:900;text-decoration:none}
'''
css.write_text(cs)

# 6) update README
readme=(root/'README.md').read_text()+r'''

## DalBbang v2.1 — Admin, inventory, QRIS/Cash

This ZIP adds `admin.html` (team dashboard), `admin.js`, `admin.css`, and `dalbbang-v2.1-admin-inventory-payment.sql`.

### Before deploying
1. In Supabase SQL Editor, run `dalbbang-v2.1-admin-inventory-payment.sql` after the existing v2 migrations. It is designed to preserve existing orders and products.
2. In Supabase Dashboard → Authentication → Users, create an account for each owner/staff member (email + password). Do not share one password among the whole team.
3. Copy each Auth user's UUID. In SQL Editor, register the owner and staff using this pattern (replace UUID and display name):

```sql
insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-AUTH-USER-UUID-HERE', 'Nama Pemilik', 'owner', true);

insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-STAFF-UUID-HERE', 'Nama Staf', 'staff', true);
```

4. Upload the entire ZIP contents to the repository root, preserving `assets/`.
5. Open `https://YOUR-GITHUB-PAGES-URL/admin.html` and sign in with the created user.
6. In Dashboard → Stok cookies, enter the real stock for each product and save. Blank means stock is not tracked yet; `0` means Sold Out. Existing products start with blank stock intentionally because the real quantities are not known.

### Behavior
- Cash is available for local delivery and self pickup. Cash is blocked for out-of-town shipping.
- QRIS checkout shows the supplied static QRIS image and a download link. It is not dynamic QRIS; customer enters the order amount manually and sends proof in WhatsApp.
- Checkout form/cart/payment selection are saved in the browser while the customer navigates away or refreshes. Browser storage is device/browser-specific.
- Orders are created as `pending_confirmation`. No stock is deducted at checkout.
- When an authorized team member clicks **Konfirmasi & kurangi stok**, the database locks the order/products, checks all stock, deducts finite stock atomically, and confirms the order. Stock `NULL` means unlimited/unconfigured and is not deducted.
- QRIS payment status starts `pending_verification`; cash starts `unpaid`. Admin can mark payment verified after checking the actual payment/receipt.
- Team accounts must be registered in Supabase Auth and mapped to `public.admin_users`. Never expose the Supabase `service_role` key in frontend files.

### Notes
- Order ID remains `DBYYYYMMDD-001` and increments by order creation date in Asia/Jakarta.
- The admin page is a static frontend; authorization is enforced by Supabase Auth + RLS + SECURITY DEFINER functions, not by hiding the page URL.
- The SQL migration does not create login credentials. Owner/staff accounts must be created securely in Supabase Auth first.
'''
(root/'README.md').write_text(readme)

# 7) Build ZIP
out=Path('/mnt/data/DalBbang-Website-v2.1-Admin-Inventory.zip')
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=8) as z:
    for f in root.rglob('*'):
        if f.is_file(): z.write(f, f.relative_to(root))
print(out, out.stat().st_size)
