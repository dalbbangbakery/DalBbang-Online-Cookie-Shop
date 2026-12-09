-- DalBbang v3.2.3 Hotfix 2B: My Backpack + Persistent Rewards
-- Additive migration. Run once AFTER Hotfix 2 SQL has succeeded.
begin;

-- Extend the existing redemption row into the durable reward entitlement.
alter table public.moonbbie_point_redemptions
  add column if not exists selected_product_id text,
  add column if not exists selected_product_name text,
  add column if not exists used_order_code text,
  add column if not exists used_at timestamptz;

-- Existing 500 MP redemptions remain intact. New redemptions cost 150 MP.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid='public.moonbbie_point_redemptions'::regclass
      and contype='c'
      and (pg_get_constraintdef(oid) ilike '%points_spent%' or pg_get_constraintdef(oid) ilike '%status%')
  loop
    execute format('alter table public.moonbbie_point_redemptions drop constraint %I',c.conname);
  end loop;
end $$;
alter table public.moonbbie_point_redemptions
  alter column points_spent set default 150;
alter table public.moonbbie_point_redemptions
  add constraint moonbbie_point_redemptions_points_spent_positive check(points_spent>0),
  add constraint moonbbie_point_redemptions_status_check check(status in ('pending','approved','fulfilled','rejected','used'));

create index if not exists moonbbie_backpack_ready_idx
  on public.moonbbie_point_redemptions(user_id,status,created_at desc);

-- Replace the previous 500 MP no-argument RPC with a product-selecting 150 MP RPC.
drop function if exists public.redeem_moonbbie_free_cookie();
create or replace function public.redeem_moonbbie_free_cookie(p_product_id text)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_balance integer;
  v_product public.products%rowtype;
  v_id bigint;
begin
  if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
  if nullif(trim(coalesce(p_product_id,'')),'') is null then raise exception 'Pilih cookie yang ingin ditukar.'; end if;
  select * into v_product from public.products
   where id=p_product_id and active=true and (stock is null or stock>0);
  if not found then raise exception 'Cookie yang dipilih sedang tidak tersedia.'; end if;
  select points_balance into v_balance from public.moonbbie_profiles where user_id=auth.uid() for update;
  if not found then raise exception 'Profil MoonBbies tidak ditemukan.'; end if;
  if v_balance<150 then raise exception 'Moon Points belum cukup. Kamu membutuhkan 150 MP.'; end if;

  update public.moonbbie_profiles
     set points_balance=points_balance-150,updated_at=now()
   where user_id=auth.uid();
  insert into public.moonbbie_point_redemptions(
    user_id,reward_key,reward_name,points_spent,status,selected_product_id,selected_product_name
  ) values(
    auth.uid(),'free_cookie','Free Cookie',150,'pending',v_product.id,v_product.name
  ) returning id into v_id;

  insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
  values(auth.uid(),'membership','Permintaan Moon Shop diterima',
    'Permintaan Free Cookie: '||v_product.name||' sudah diterima. Setelah disetujui Admin, reward akan masuk ke My Backpack.',
    'moonshop-redemption:'||v_id)
  on conflict do nothing;

  return jsonb_build_object('success',true,'redemption_id',v_id,'points_spent',150,
    'selected_product_id',v_product.id,'selected_product_name',v_product.name,'balance_after',v_balance-150);
end;
$$;
revoke all on function public.redeem_moonbbie_free_cookie(text) from public;
grant execute on function public.redeem_moonbbie_free_cookie(text) to authenticated;

-- Approval moves a reward to My Backpack (status=approved / Ready to Use).
-- Rejection refunds the exact points spent, once only.
create or replace function public.admin_update_moonbbie_redemption(p_redemption_id bigint,p_action text)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare v public.moonbbie_point_redemptions%rowtype;
begin
  if auth.uid() is null or not public.is_dalbbang_admin() then raise exception 'Hanya Admin DalBbang yang dapat mengelola redemption.'; end if;
  if not public.is_dalbbang_owner() and not public.has_dalbbang_permission('moonshop.manage') then raise exception 'Staff belum memiliki permission moonshop.manage.'; end if;
  select * into v from public.moonbbie_point_redemptions where id=p_redemption_id for update;
  if not found then raise exception 'Redemption tidak ditemukan.'; end if;

  if p_action='approved' and v.status='pending' and v.selected_product_id is not null then
    update public.moonbbie_point_redemptions set status='approved',approved_at=now(),approved_by=auth.uid(),updated_at=now() where id=v.id;
  elsif p_action='rejected' and v.status='pending' and not v.points_refunded then
    update public.moonbbie_profiles set points_balance=points_balance+v.points_spent,updated_at=now() where user_id=v.user_id;
    update public.moonbbie_point_redemptions set status='rejected',points_refunded=true,rejected_at=now(),rejected_by=auth.uid(),updated_at=now() where id=v.id;
  elsif p_action='rejected' and v.status='approved' and v.selected_product_id is null and not v.points_refunded then
    update public.moonbbie_profiles set points_balance=points_balance+v.points_spent,updated_at=now() where user_id=v.user_id;
    update public.moonbbie_point_redemptions set status='rejected',points_refunded=true,rejected_at=now(),rejected_by=auth.uid(),updated_at=now() where id=v.id;
  else
    raise exception 'Aksi tidak sesuai dengan status redemption saat ini.';
  end if;

  insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
  values(v.user_id,'membership',
    case p_action when 'approved' then 'Reward masuk ke My Backpack!' else 'Redemption ditolak' end,
    case p_action when 'approved' then 'Free Cookie pilihanmu ('||coalesce(v.selected_product_name,'Cookie')||') sudah disetujui dan siap digunakan di checkout.' else 'Permintaan redemption ditolak. '||v.points_spent||' Moon Points sudah dikembalikan ke saldo kamu.' end,
    'moonshop-redemption-status:'||v.id||':'||p_action)
  on conflict do nothing;

  return jsonb_build_object('success',true,'status',p_action,'points_refunded',p_action='rejected');
end;
$$;
revoke all on function public.admin_update_moonbbie_redemption(bigint,text) from public;
grant execute on function public.admin_update_moonbbie_redemption(bigint,text) to authenticated;

-- Secure checkout wrapper: one approved Backpack reward makes exactly one matching cookie free.
-- Order creation, price adjustment, and reward consumption are one database transaction.
create or replace function public.create_member_order_with_backpack_reward(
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
  p_scheduled_time time,
  p_backpack_reward_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_reward public.moonbbie_point_redemptions%rowtype;
  v_product public.products%rowtype;
  v_result jsonb;
  v_qty integer;
  v_rows integer;
begin
  if auth.uid() is null then raise exception 'Login MoonBbies diperlukan untuk menggunakan My Backpack.'; end if;
  if p_backpack_reward_id is null then raise exception 'Pilih reward dari My Backpack terlebih dahulu.'; end if;
  if nullif(trim(coalesce(p_promo_code,'')),'') is not null then
    raise exception 'Reward My Backpack tidak dapat digabung dengan kode promo. Hapus kode promo lalu checkout kembali.';
  end if;

  select * into v_reward from public.moonbbie_point_redemptions
   where id=p_backpack_reward_id and user_id=auth.uid() and status='approved'
   for update;
  if not found then raise exception 'Reward tidak tersedia, sudah digunakan, atau bukan milik akun ini.'; end if;

  select * into v_product from public.products
   where id=v_reward.selected_product_id and active=true;
  if not found then raise exception 'Cookie reward sudah tidak tersedia di katalog.'; end if;

  select coalesce(max((x->>'quantity')::integer),0) into v_qty
   from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) x
   where x->>'id'=v_reward.selected_product_id;
  if v_qty<1 then raise exception 'Tambahkan cookie pilihan reward ke keranjang terlebih dahulu.'; end if;
  if v_product.stock is not null and v_product.stock<1 then raise exception 'Stok cookie reward sedang habis.'; end if;

  v_result:=public.create_member_order_with_promo(
    p_customer_name,p_customer_phone,p_customer_address,p_order_note,p_items,
    null,p_scheduled_date,p_fulfillment_type,p_shipping_carrier,
    p_payment_proof_path,p_payment_method,p_scheduled_time
  );

  update public.orders
     set discount=coalesce(discount,0)+v_product.unit_price,
         total=greatest(0,total-v_product.unit_price)
   where order_code=v_result->>'order_code' and member_user_id=auth.uid();
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception 'Reward gagal diterapkan ke pesanan. Silakan coba kembali.'; end if;

  update public.moonbbie_point_redemptions
     set status='used',used_order_code=v_result->>'order_code',used_at=now(),updated_at=now()
   where id=v_reward.id and user_id=auth.uid() and status='approved';
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception 'Reward gagal dikunci. Pesanan dibatalkan otomatis, silakan coba kembali.'; end if;

  insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
  values(auth.uid(),'membership','Reward My Backpack digunakan',
    'Reward '||v_reward.selected_product_name||' telah digunakan pada pesanan '|| (v_result->>'order_code') ||'.',
    'moonshop-reward-used:'||v_reward.id)
  on conflict do nothing;

  return v_result||jsonb_build_object(
    'discount',coalesce((v_result->>'discount')::integer,0)+v_product.unit_price,
    'total',greatest(0,(v_result->>'total')::integer-v_product.unit_price),
    'backpack_reward_used',true,'backpack_reward_name',v_reward.selected_product_name
  );
end;
$$;
revoke all on function public.create_member_order_with_backpack_reward(text,text,text,text,jsonb,text,date,text,text,text,text,time,bigint) from public;
grant execute on function public.create_member_order_with_backpack_reward(text,text,text,text,jsonb,text,date,text,text,text,text,time,bigint) to authenticated;

notify pgrst,'reload schema';
commit;
