-- DalBbang v2.8.0 — MoonBbies Loyalty & Mailbox
-- Prerequisite: v2.7.0 + v2.7.2 community migrations and v2.4.4 12-parameter checkout RPC.
-- Uses a private per-member reward ledger. The shared campaign code is NOT inserted into public.promos.

begin;

create table if not exists public.moonbbie_reward_entitlements (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  entry_id bigint not null unique references public.moonbbie_community_entries(id) on delete restrict,
  reward_code text not null default 'THANKSFORTHEREVIEW'
    check (reward_code='THANKSFORTHEREVIEW'),
  discount_amount integer not null default 5000
    check (discount_amount=5000),
  status text not null default 'available'
    check (status in ('available','redeemed','expired')),
  expires_at timestamptz not null,
  redeemed_order_code text,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists moonbbie_reward_available_idx
  on public.moonbbie_reward_entitlements(user_id,status,expires_at);

create table if not exists public.moonbbie_mailbox_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  message_type text not null default 'system',
  title text not null,
  body text not null,
  reward_id bigint unique references public.moonbbie_reward_entitlements(id) on delete set null,
  reward_code text,
  discount_amount integer,
  expires_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists moonbbie_mailbox_user_idx
  on public.moonbbie_mailbox_messages(user_id,created_at desc);

alter table public.moonbbie_reward_entitlements enable row level security;
alter table public.moonbbie_mailbox_messages enable row level security;

grant select on public.moonbbie_reward_entitlements to authenticated;
grant select on public.moonbbie_mailbox_messages to authenticated;
revoke insert,update,delete on public.moonbbie_reward_entitlements from anon,authenticated;
revoke insert,update,delete on public.moonbbie_mailbox_messages from anon,authenticated;

create policy "MoonBbies read own reward entitlements"
on public.moonbbie_reward_entitlements for select to authenticated
using (user_id=auth.uid() or public.is_dalbbang_admin());

create policy "MoonBbies read own mailbox"
on public.moonbbie_mailbox_messages for select to authenticated
using (user_id=auth.uid() or public.is_dalbbang_admin());

create or replace function public.mark_moonbbie_mailbox_read(p_message_id bigint)
returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_count integer;
begin
  if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
  update public.moonbbie_mailbox_messages
     set read_at=coalesce(read_at,now())
   where id=p_message_id and user_id=auth.uid();
  get diagnostics v_count=row_count;
  if v_count=0 then raise exception 'Pesan tidak ditemukan.'; end if;
  return jsonb_build_object('success',true);
end;
$function$;

revoke all on function public.mark_moonbbie_mailbox_read(bigint) from public;
grant execute on function public.mark_moonbbie_mailbox_read(bigint) to authenticated;

create or replace function public.moderate_moonbbie_community_entry(
  p_entry_id bigint,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_entry public.moonbbie_community_entries%rowtype;
  v_reward_id bigint;
  v_expiry timestamptz;
begin
  if auth.uid() is null or not public.is_dalbbang_admin() then
    raise exception 'Hanya admin DalBbang yang dapat memoderasi kontribusi.'
      using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Keputusan moderasi tidak valid.';
  end if;

  select * into v_entry
    from public.moonbbie_community_entries
   where id=p_entry_id
   for update;
  if not found then raise exception 'Kontribusi tidak ditemukan.'; end if;
  if v_entry.status <> 'pending' then raise exception 'Kontribusi sudah dimoderasi.'; end if;

  update public.moonbbie_community_entries
     set status=p_decision,
         moderation_note=left(coalesce(p_note,''),500),
         moderated_at=now(),
         moderated_by=auth.uid()
   where id=p_entry_id;

  if p_decision='approved' then
    -- Preserve legacy rewards; a member can receive only one community reward in total.
    if not exists (
         select 1 from public.moonbbie_community_rewards
          where user_id=v_entry.user_id
       )
       and not exists (
         select 1 from public.moonbbie_reward_entitlements
          where user_id=v_entry.user_id
       ) then
      v_expiry := now() + interval '30 days';

      insert into public.moonbbie_reward_entitlements(
        user_id,entry_id,reward_code,discount_amount,status,expires_at
      )
      values(
        v_entry.user_id,v_entry.id,'THANKSFORTHEREVIEW',5000,'available',v_expiry
      )
      on conflict (user_id) do nothing
      returning id into v_reward_id;

      if v_reward_id is not null then
        insert into public.moonbbie_mailbox_messages(
          user_id,message_type,title,body,reward_id,reward_code,discount_amount,expires_at
        )
        values(
          v_entry.user_id,
          'community_reward',
          'Your review reward is here!',
          'Terima kasih sudah berbagi cerita atau foto bersama DalBbang. Kontribusimu sudah disetujui! Gunakan kode THANKSFORTHEREVIEW untuk mendapatkan diskon Rp5.000. Voucher berlaku 30 hari dan hanya bisa digunakan satu kali oleh akun ini.',
          v_reward_id,
          'THANKSFORTHEREVIEW',
          5000,
          v_expiry
        );
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'success',true,
    'status',p_decision,
    'voucher_issued',v_reward_id is not null,
    'message',case
      when p_decision='approved' and v_reward_id is not null then 'Kontribusi disetujui. Reward Rp5.000 dikirim ke Mailbox MoonBbies!'
      when p_decision='approved' then 'Kontribusi disetujui. Akun ini sudah pernah menerima reward komunitas.'
      else 'Kontribusi ditolak.'
    end
  );
end;
$function$;

revoke all on function public.moderate_moonbbie_community_entry(bigint,text,text) from public;
grant execute on function public.moderate_moonbbie_community_entry(bigint,text,text) to authenticated;

create or replace function public.preview_promo(p_code text, p_subtotal integer)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_p public.promos%rowtype;
  v_reward public.moonbbie_reward_entitlements%rowtype;
  v_code text := upper(trim(coalesce(p_code,'')));
begin
  if v_code='THANKSFORTHEREVIEW' then
    if auth.uid() is null then
      return jsonb_build_object('valid',false,'message','Login MoonBbies diperlukan untuk memakai voucher review.');
    end if;
    select * into v_reward
      from public.moonbbie_reward_entitlements
     where user_id=auth.uid()
       and status='available'
       and expires_at>now();
    if not found then
      return jsonb_build_object('valid',false,'message','Voucher review belum tersedia, sudah digunakan, atau sudah kedaluwarsa untuk akun ini.');
    end if;
    return jsonb_build_object('valid',true,'discount_type','fixed','discount_value',5000);
  end if;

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

revoke all on function public.preview_promo(text,integer) from public;
grant execute on function public.preview_promo(text,integer) to anon,authenticated;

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
  v_reward_id bigint;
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
    if v_code = 'THANKSFORTHEREVIEW' then
      if auth.uid() is null then
        raise exception 'Voucher review hanya bisa digunakan oleh akun MoonBbies penerima.';
      end if;
      select id into v_reward_id
        from public.moonbbie_reward_entitlements
       where user_id=auth.uid()
         and status='available'
         and expires_at > now()
       for update;
      if not found then
        raise exception 'Voucher THANKSFORTHEREVIEW tidak tersedia, sudah digunakan, atau sudah kedaluwarsa untuk akun ini.';
      end if;
      v_discount := least(v_subtotal,5000);
    else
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

  if v_reward_id is not null then
    update public.moonbbie_reward_entitlements
       set status='redeemed',
           redeemed_order_code=v_order_code,
           redeemed_at=now()
     where id=v_reward_id and user_id=auth.uid() and status='available';
    if not found then
      raise exception 'Voucher review gagal dikunci. Silakan coba checkout kembali.';
    end if;
  end if;

  return jsonb_build_object('success',true,'order_code',v_order_code,'subtotal',v_subtotal,'discount',v_discount,
    'total',v_total,'promo_code',v_code,'payment_status',v_payment_status,'payment_method',p_payment_method);
end;
$$;

-- Keep the existing 12-parameter member wrapper, which delegates to the protected checkout RPC.
notify pgrst, 'reload schema';
commit;
