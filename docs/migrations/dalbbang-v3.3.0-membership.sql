-- DalBbang v3.3.0 MoonBbie Membership foundation
-- Additive migration. Run after v3.2.3 Hotfix 2B. Backup database first.
begin;

alter table public.moonbbie_profiles
  add column if not exists birth_date date,
  add column if not exists membership_level text not null default 'new_moon'
    check (membership_level in ('new_moon','crescent_moon','half_moon','full_moon')),
  add column if not exists membership_quarter text,
  add column if not exists points_fractional_carry numeric(8,4) not null default 0;

alter table public.moonbbie_points_ledger
  add column if not exists base_points numeric(12,4),
  add column if not exists multiplier numeric(5,2) not null default 1,
  add column if not exists expires_at timestamptz;

create table if not exists public.moonbbie_membership_settings (
  id boolean primary key default true check (id),
  crescent_threshold integer not null default 300000 check(crescent_threshold>=0),
  half_threshold integer not null default 750000 check(half_threshold>=0),
  full_threshold integer not null default 1500000 check(full_threshold>=0),
  new_multiplier numeric(5,2) not null default 1,
  crescent_multiplier numeric(5,2) not null default 1.25,
  half_multiplier numeric(5,2) not null default 1.5,
  full_multiplier numeric(5,2) not null default 2,
  moonshop_cookie_cost integer not null default 200 check(moonshop_cookie_cost>0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.moonbbie_membership_settings(id) values(true) on conflict(id) do nothing;

create table if not exists public.moonbbie_quarterly_spending (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  quarter_start date not null,
  quarter_end date not null,
  eligible_spending integer not null default 0 check(eligible_spending>=0),
  updated_at timestamptz not null default now(),
  unique(user_id,quarter_start)
);
create table if not exists public.moonbbie_membership_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  old_level text,
  new_level text not null,
  quarter_start date not null,
  eligible_spending integer not null default 0,
  change_reason text not null default 'quarterly_evaluation',
  actor_user_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.moonbbie_point_lots (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_ledger_id bigint references public.moonbbie_points_ledger(id) on delete set null,
  points_total integer not null check(points_total>0),
  points_remaining integer not null check(points_remaining>=0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists moonbbie_point_lots_fifo_idx on public.moonbbie_point_lots(user_id,expires_at,created_at) where points_remaining>0;
create table if not exists public.moonbbie_birthday_vouchers (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  birth_year integer not null,
  voucher_code text not null unique,
  selected_product_id text,
  selected_product_name text,
  status text not null default 'available' check(status in ('available','used','expired')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_order_code text,
  unique(user_id,birth_year)
);
create index if not exists moonbbie_birthday_voucher_user_idx on public.moonbbie_birthday_vouchers(user_id,status,expires_at);

alter table public.moonbbie_membership_settings enable row level security;
alter table public.moonbbie_quarterly_spending enable row level security;
alter table public.moonbbie_membership_history enable row level security;
alter table public.moonbbie_point_lots enable row level security;
alter table public.moonbbie_birthday_vouchers enable row level security;

drop policy if exists "members read own quarterly spending" on public.moonbbie_quarterly_spending;
create policy "members read own quarterly spending" on public.moonbbie_quarterly_spending for select to authenticated using(user_id=auth.uid() or public.is_dalbbang_admin());
drop policy if exists "members read own membership history" on public.moonbbie_membership_history;
create policy "members read own membership history" on public.moonbbie_membership_history for select to authenticated using(user_id=auth.uid() or public.is_dalbbang_admin());
drop policy if exists "members read own birthday vouchers" on public.moonbbie_birthday_vouchers;
create policy "members read own birthday vouchers" on public.moonbbie_birthday_vouchers for select to authenticated using(user_id=auth.uid() or public.is_dalbbang_admin());
grant select on public.moonbbie_quarterly_spending,public.moonbbie_membership_history,public.moonbbie_birthday_vouchers to authenticated;
revoke all on public.moonbbie_point_lots from anon,authenticated;
revoke insert,update,delete on public.moonbbie_membership_settings,public.moonbbie_quarterly_spending,public.moonbbie_membership_history,public.moonbbie_birthday_vouchers from anon,authenticated;

create or replace function public.set_moonbbie_birth_date(p_birth_date date)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_old date;
begin
 if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
 if p_birth_date is null or p_birth_date>current_date or p_birth_date<date '1920-01-01' then raise exception 'Tanggal lahir tidak valid.'; end if;
 select birth_date into v_old from public.moonbbie_profiles where user_id=auth.uid() for update;
 if not found then raise exception 'Profil MoonBbie tidak ditemukan.'; end if;
 if v_old is not null and v_old<>p_birth_date then raise exception 'Tanggal lahir hanya dapat diubah melalui persetujuan Owner.'; end if;
 update public.moonbbie_profiles set birth_date=p_birth_date,updated_at=now() where user_id=auth.uid();
 return jsonb_build_object('success',true,'birth_date',p_birth_date);
end $$;
revoke all on function public.set_moonbbie_birth_date(date) from public;
grant execute on function public.set_moonbbie_birth_date(date) to authenticated;

create or replace function public.record_moonbbie_eligible_spending()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_start date; v_end date; v_delta integer;
begin
 if new.payment_status='verified' and old.payment_status is distinct from 'verified' and new.member_user_id is not null then
   v_start:=date_trunc('quarter',new.created_at at time zone 'Asia/Jakarta')::date;
   v_end:=(v_start+interval '3 months')::date;
   v_delta:=greatest(0,new.total);
   insert into public.moonbbie_quarterly_spending(user_id,quarter_start,quarter_end,eligible_spending)
   values(new.member_user_id,v_start,v_end,v_delta)
   on conflict(user_id,quarter_start) do update set eligible_spending=public.moonbbie_quarterly_spending.eligible_spending+excluded.eligible_spending,updated_at=now();
 end if;
 return new;
end $$;
drop trigger if exists trg_record_moonbbie_eligible_spending on public.orders;
create trigger trg_record_moonbbie_eligible_spending after update of payment_status on public.orders for each row execute function public.record_moonbbie_eligible_spending();

create or replace function public.evaluate_moonbbie_memberships(p_quarter_start date default (date_trunc('quarter',current_date)-interval '3 months')::date)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; v_spend integer; v_new text; v_old text; v_count integer:=0; v_end date;
begin
 if not public.is_dalbbang_admin() then raise exception 'Akses Admin diperlukan.'; end if;
 if p_quarter_start<>date_trunc('quarter',p_quarter_start)::date then raise exception 'Tanggal awal kuartal tidak valid.'; end if;
 v_end:=(p_quarter_start+interval '3 months')::date;
 for r in select user_id,membership_level from public.moonbbie_profiles loop
   select coalesce(eligible_spending,0) into v_spend from public.moonbbie_quarterly_spending where user_id=r.user_id and quarter_start=p_quarter_start;
   v_spend:=coalesce(v_spend,0); v_old:=r.membership_level;
   select case when v_spend>=full_threshold then 'full_moon' when v_spend>=half_threshold then 'half_moon' when v_spend>=crescent_threshold then 'crescent_moon' else 'new_moon' end into v_new from public.moonbbie_membership_settings where id=true;
   if v_new is distinct from v_old then
     update public.moonbbie_profiles set membership_level=v_new,membership_quarter=to_char(v_end,'YYYY')||'-Q'||extract(quarter from v_end)::int,updated_at=now() where user_id=r.user_id;
     insert into public.moonbbie_membership_history(user_id,old_level,new_level,quarter_start,eligible_spending,change_reason) values(r.user_id,v_old,v_new,p_quarter_start,v_spend,'quarterly_evaluation');
     insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key) values(r.user_id,'membership','Membership kamu diperbarui','Level MoonBbie kamu sekarang: '||replace(initcap(v_new),'_',' ')||'.','membership:'||p_quarter_start||':'||v_new) on conflict do nothing;
   end if;
   v_count:=v_count+1;
 end loop;
 return jsonb_build_object('success',true,'members_evaluated',v_count,'quarter_start',p_quarter_start);
end $$;
revoke all on function public.evaluate_moonbbie_memberships(date) from public;
grant execute on function public.evaluate_moonbbie_memberships(date) to authenticated;

-- Birthday issuance job: schedule this function daily at 00:01 Asia/Jakarta using Supabase Cron.
create or replace function public.issue_moonbbie_birthday_rewards()
returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; v_code text; v_count integer:=0; v_now timestamptz:=now(); v_today date:=(now() at time zone 'Asia/Jakarta')::date; v_exp timestamptz;
begin
 v_exp:=((v_today+1)::timestamp at time zone 'Asia/Jakarta')-interval '1 second';
 for r in select p.user_id,p.birth_date,p.membership_level from public.moonbbie_profiles p where p.birth_date is not null and extract(month from p.birth_date)=extract(month from v_today) and extract(day from p.birth_date)=extract(day from v_today) and p.membership_level in ('half_moon','full_moon') loop
   v_code:='BDAY-'||upper(substr(replace(r.user_id::text,'-',''),1,8))||'-'||to_char(v_today,'YYYY');
   insert into public.moonbbie_birthday_vouchers(user_id,birth_year,voucher_code,expires_at) values(r.user_id,extract(year from v_today)::int,v_code,v_exp) on conflict(user_id,birth_year) do nothing;
   if found then
     insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key) values(r.user_id,'birthday','Happy Birthday, MoonBbie!','Ada Birthday Free Cookie spesial untukmu di My Backpack. Voucher berlaku sampai pukul 23.59 WIB hari ini.','birthday:'||to_char(v_today,'YYYY-MM-DD')) on conflict do nothing;
     v_count:=v_count+1;
   end if;
 end loop;
 update public.moonbbie_birthday_vouchers set status='expired' where status='available' and expires_at<=v_now;
 return jsonb_build_object('success',true,'issued',v_count,'date',v_today);
end $$;
revoke all on function public.issue_moonbbie_birthday_rewards() from public;

-- Daily expiry processor for individual point lots. Run daily after point-lot backfill is complete.
create or replace function public.expire_moonbbie_points()
returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; v_total integer:=0;
begin
 for r in select user_id,sum(points_remaining)::int expired from public.moonbbie_point_lots where points_remaining>0 and expires_at<=now() group by user_id loop
   update public.moonbbie_point_lots set points_remaining=0 where user_id=r.user_id and points_remaining>0 and expires_at<=now();
   update public.moonbbie_profiles set points_balance=greatest(0,points_balance-r.expired),updated_at=now() where user_id=r.user_id;
   insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key) values(r.user_id,'membership','Moon Points expired',r.expired||' Moon Points telah kedaluwarsa. Cek riwayat Moon Points untuk detailnya.','points-expired:'||to_char(now() at time zone 'UTC','YYYY-MM-DD')) on conflict do nothing;
   v_total:=v_total+r.expired;
 end loop;
 return jsonb_build_object('success',true,'expired_points',v_total);
end $$;
revoke all on function public.expire_moonbbie_points() from public;


-- Multiplier-aware earning with fractional carry and 12-month individual expiry.
create or replace function public.award_moonbbie_points_on_payment()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_base numeric(12,4); v_multiplier numeric(5,2); v_carry numeric(8,4); v_exact numeric(14,4); v_points integer; v_inserted integer; v_level text;
begin
 if new.payment_status='verified' and old.payment_status is distinct from 'verified' and new.member_user_id is not null then
   select membership_level,points_fractional_carry into v_level,v_carry from public.moonbbie_profiles where user_id=new.member_user_id for update;
   v_level:=coalesce(v_level,'new_moon'); v_carry:=coalesce(v_carry,0);
   select case v_level when 'full_moon' then full_multiplier when 'half_moon' then half_multiplier when 'crescent_moon' then crescent_multiplier else new_multiplier end into v_multiplier from public.moonbbie_membership_settings where id=true;
   v_base:=floor(greatest(0,new.total)::numeric/1000);
   v_exact:=v_base*coalesce(v_multiplier,1)+v_carry;
   v_points:=floor(v_exact)::integer;
   if v_points>0 then
     insert into public.moonbbie_points_ledger(user_id,order_id,order_code,points,amount_basis,base_points,multiplier,expires_at)
     values(new.member_user_id,new.id,new.order_code,v_points,greatest(0,new.total),v_base,coalesce(v_multiplier,1),now()+interval '12 months')
     on conflict(order_id) do nothing;
     get diagnostics v_inserted=row_count;
     if v_inserted>0 then
       update public.moonbbie_profiles set points_balance=points_balance+v_points,points_fractional_carry=v_exact-v_points,updated_at=now() where user_id=new.member_user_id;
       insert into public.moonbbie_point_lots(user_id,source_ledger_id,points_total,points_remaining,expires_at)
       select new.member_user_id,id,v_points,v_points,now()+interval '12 months' from public.moonbbie_points_ledger where order_id=new.id
       on conflict do nothing;
     end if;
   else
     update public.moonbbie_profiles set points_fractional_carry=v_exact,updated_at=now() where user_id=new.member_user_id;
   end if;
 end if;
 return new;
end $$;

commit;

-- IMPORTANT RELEASE NOTES:
-- 1) Existing balances/ledger are preserved. Existing point lots require a one-time FIFO backfill
--    based on ledger rows before enabling expiry; legacy manual adjustments need admin review.
-- 2) Point-award multiplier and 200 MP redemption RPC are deliberately not silently replaced here;
--    deploy the paired application patch after reviewing current production RPC definitions.
-- 3) Schedule issue_moonbbie_birthday_rewards() daily at 00:01 Asia/Jakarta and
--    expire_moonbbie_points() daily using Supabase Cron/pg_cron after backfill and UI release.
-- 4) Run evaluate_moonbbie_memberships('YYYY-MM-DD') after each quarter closes.
