-- DalBbang v2.3: MoonBbies membership + points
-- Run once in Supabase SQL Editor AFTER v2.2 migrations.
-- Non-destructive: adds member tables/columns and RPCs; does not delete existing orders or accounts.
-- Rule: 1 Moon Point for each complete Rp1,000 of the discounted cookie total.
-- Points are awarded once, only when an admin changes payment_status to 'verified'.

alter table public.orders
  add column if not exists member_user_id uuid references auth.users(id) on delete set null;

create index if not exists orders_member_user_id_idx on public.orders(member_user_id, created_at desc);

create table if not exists public.moonbbie_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  phone_number text,
  points_balance integer not null default 0 check (points_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.moonbbie_points_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id bigint not null unique references public.orders(id) on delete restrict,
  order_code text not null,
  points integer not null check (points > 0),
  amount_basis integer not null check (amount_basis >= 0),
  created_at timestamptz not null default now()
);

create index if not exists moonbbie_ledger_user_created_idx
  on public.moonbbie_points_ledger(user_id, created_at desc);

alter table public.moonbbie_profiles enable row level security;
alter table public.moonbbie_points_ledger enable row level security;

grant select on public.moonbbie_profiles, public.moonbbie_points_ledger to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='moonbbie_profiles' and policyname='MoonBbies read own profile') then
    create policy "MoonBbies read own profile" on public.moonbbie_profiles
      for select to authenticated using (user_id = auth.uid() or public.is_dalbbang_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='moonbbie_points_ledger' and policyname='MoonBbies read own points ledger') then
    create policy "MoonBbies read own points ledger" on public.moonbbie_points_ledger
      for select to authenticated using (user_id = auth.uid() or public.is_dalbbang_admin());
  end if;
end $$;

-- Customers can create/update their own display name and WhatsApp number only through this trusted RPC.
alter table public.moonbbie_profiles add column if not exists phone_number text;
create or replace function public.ensure_moonbbie_profile(p_display_name text, p_phone_number text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_name text := left(trim(coalesce(p_display_name,'')),80);
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  if v_name = '' then v_name := 'MoonBbie'; end if;
  insert into public.moonbbie_profiles(user_id,display_name)
  values(auth.uid(),v_name)
  on conflict(user_id) do update
    set display_name=excluded.display_name, updated_at=now();
  return jsonb_build_object('success',true);
end;
$$;
revoke all on function public.ensure_moonbbie_profile(text) from public;
revoke all on function public.ensure_moonbbie_profile(text,text) from public;
grant execute on function public.ensure_moonbbie_profile(text,text) to authenticated;

-- Signed-in member checkout. The existing checkout RPC still calculates prices/discounts;
-- this wrapper associates the resulting order with the authenticated member.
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
  p_payment_method text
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
    p_payment_proof_path,p_payment_method
  );
  update public.orders
    set member_user_id=auth.uid()
    where order_code=v_result->>'order_code' and member_user_id is null;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then raise exception 'Pesanan berhasil dibuat tetapi akun MoonBbies belum terhubung. Hubungi admin dengan Order ID %.', v_result->>'order_code'; end if;
  return v_result;
end;
$$;
revoke all on function public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text) from public;
grant execute on function public.create_member_order_with_promo(text,text,text,text,jsonb,text,date,text,text,text,text) to authenticated;

-- Award points exactly once when admin verifies payment (QRIS or cash).
create or replace function public.award_moonbbie_points_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer;
  v_inserted integer;
  v_display_name text;
begin
  if new.payment_status = 'verified'
     and old.payment_status is distinct from 'verified'
     and new.member_user_id is not null then
    v_points := floor(greatest(0,new.total)::numeric / 1000)::integer;
    if v_points > 0 then
      select display_name into v_display_name
      from public.moonbbie_profiles where user_id=new.member_user_id;
      if not found then
        insert into public.moonbbie_profiles(user_id,display_name)
        values(new.member_user_id,coalesce(nullif(v_display_name,''),'MoonBbie'))
        on conflict(user_id) do nothing;
      end if;
      insert into public.moonbbie_points_ledger(user_id,order_id,order_code,points,amount_basis)
      values(new.member_user_id,new.id,new.order_code,v_points,greatest(0,new.total))
      on conflict(order_id) do nothing;
      get diagnostics v_inserted = row_count;
      if v_inserted > 0 then
        update public.moonbbie_profiles
          set points_balance=points_balance+v_points, updated_at=now()
          where user_id=new.member_user_id;
      end if;
    end if;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname='trg_award_moonbbie_points'
      and tgrelid='public.orders'::regclass
      and not tgisinternal
  ) then
    create trigger trg_award_moonbbie_points
    after update of payment_status on public.orders
    for each row execute function public.award_moonbbie_points_on_payment();
  end if;
end $$;

-- Prevent browser clients from changing member balances or ledger rows directly.
revoke insert, update, delete on public.moonbbie_profiles from anon, authenticated;
revoke insert, update, delete on public.moonbbie_points_ledger from anon, authenticated;

comment on table public.moonbbie_profiles is 'MoonBbies customer profile and current points balance; 1 point per complete Rp1,000 paid.';
comment on table public.moonbbie_points_ledger is 'Immutable audit ledger for MoonBbies points awarded after payment verification.';
