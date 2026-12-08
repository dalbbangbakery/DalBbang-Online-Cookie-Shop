-- DalBbang v3.2.3 Hotfix 2: Verified Product Reviews + Moon Shop Redemption
-- Additive migration. Run once in Supabase SQL Editor after Hotfix 1.
begin;

create table if not exists public.moonbbie_product_reviews (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 order_id bigint not null references public.orders(id) on delete cascade,
 product_id text not null,
 product_name text not null,
 rating integer not null check (rating between 1 and 5),
 review_text text not null check (length(trim(review_text)) between 3 and 1000),
 photo_path text,
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 moderation_note text,
 moderated_by uuid references auth.users(id) on delete set null,
 moderated_at timestamptz,
 created_at timestamptz not null default now(),
 unique(user_id,order_id,product_id)
);
create index if not exists moonbbie_reviews_product_status_idx on public.moonbbie_product_reviews(product_id,status,created_at desc);
create index if not exists moonbbie_reviews_user_idx on public.moonbbie_product_reviews(user_id,created_at desc);
alter table public.moonbbie_product_reviews enable row level security;
grant select on public.moonbbie_product_reviews to anon,authenticated;
drop policy if exists "Members read own reviews and admins read all" on public.moonbbie_product_reviews;
drop policy if exists "Public sees approved reviews and members see own" on public.moonbbie_product_reviews;
create policy "Public sees approved reviews and members see own" on public.moonbbie_product_reviews
 for select to anon,authenticated using (status='approved' or (auth.uid() is not null and (user_id=auth.uid() or public.is_dalbbang_admin())));

create or replace function public.submit_moonbbie_product_review(
 p_order_id bigint,p_product_id text,p_product_name text,p_rating integer,p_review_text text,p_photo_path text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_order public.orders%rowtype; v_item jsonb;
begin
 if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
 if p_rating not between 1 and 5 then raise exception 'Rating harus 1 sampai 5.'; end if;
 if length(trim(coalesce(p_review_text,''))) not between 3 and 1000 then raise exception 'Review wajib 3–1.000 karakter.'; end if;
 select * into v_order from public.orders where id=p_order_id and member_user_id=auth.uid() for share;
 if not found or v_order.payment_status<>'verified' or v_order.order_status<>'completed' then
   raise exception 'Review hanya tersedia untuk pesanan selesai dengan pembayaran terverifikasi.';
 end if;
 select x into v_item from jsonb_array_elements(coalesce(v_order.items,'[]'::jsonb)) x
  where coalesce(x->>'product_id',x->>'id',x->>'productId')=p_product_id limit 1;
 if v_item is null then raise exception 'Produk tidak ditemukan pada pesanan ini.'; end if;
 if p_photo_path is not null and split_part(p_photo_path,'/',1)<>auth.uid()::text then raise exception 'Path foto tidak valid.'; end if;
 insert into public.moonbbie_product_reviews(user_id,order_id,product_id,product_name,rating,review_text,photo_path)
 values(auth.uid(),p_order_id,p_product_id,left(trim(p_product_name),120),p_rating,trim(p_review_text),p_photo_path)
 on conflict(user_id,order_id,product_id) do nothing;
 if not found then raise exception 'Kamu sudah mengirim review untuk produk ini pada pesanan tersebut.'; end if;
 return jsonb_build_object('success',true,'status','pending');
end $$;
revoke all on function public.submit_moonbbie_product_review(bigint,text,text,integer,text,text) from public;
grant execute on function public.submit_moonbbie_product_review(bigint,text,text,integer,text,text) to authenticated;

create or replace function public.moderate_moonbbie_product_review(p_review_id bigint,p_decision text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not public.is_dalbbang_admin() then raise exception 'Hanya Admin DalBbang yang dapat memoderasi review.'; end if;
 if not public.is_dalbbang_owner() and not public.has_dalbbang_permission('reviews.moderate') then raise exception 'Staff belum memiliki permission reviews.moderate.'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Keputusan moderasi tidak valid.'; end if;
 update public.moonbbie_product_reviews set status=p_decision,moderated_by=auth.uid(),moderated_at=now()
 where id=p_review_id and status='pending';
 if not found then raise exception 'Review tidak ditemukan atau sudah dimoderasi.'; end if;
 insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
 select user_id,'membership',
   case p_decision when 'approved' then 'Review kamu dipublikasikan!' else 'Review kamu belum dapat dipublikasikan' end,
   case p_decision when 'approved' then 'Terima kasih sudah berbagi pengalaman dengan DalBbang. Review kamu sudah disetujui dan tampil di halaman produk.' else 'Review kamu belum disetujui oleh tim DalBbang. Kamu tetap bisa menghubungi admin jika membutuhkan penjelasan.' end,
   'product-review:'||id||':'||p_decision
 from public.moonbbie_product_reviews where id=p_review_id
 on conflict do nothing;
 return jsonb_build_object('success',true,'status',p_decision);
end $$;
revoke all on function public.moderate_moonbbie_product_review(bigint,text) from public;
grant execute on function public.moderate_moonbbie_product_review(bigint,text) to authenticated;

create table if not exists public.moonbbie_point_redemptions (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 reward_key text not null default 'free_cookie',
 reward_name text not null default 'Free Cookie',
 points_spent integer not null default 500 check(points_spent=500),
 status text not null default 'pending' check(status in ('pending','approved','fulfilled','rejected')),
 points_refunded boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 approved_at timestamptz,
 approved_by uuid references auth.users(id) on delete set null,
 fulfilled_at timestamptz,
 fulfilled_by uuid references auth.users(id) on delete set null,
 rejected_at timestamptz,
 rejected_by uuid references auth.users(id) on delete set null
);
-- The initial v3.2.3 migration already created this table with reward_code/reward_name.
-- Add only the lifecycle/audit columns required by this Hotfix; preserve existing rows.
alter table public.moonbbie_point_redemptions
 add column if not exists reward_key text not null default 'free_cookie',
 add column if not exists points_refunded boolean not null default false,
 add column if not exists approved_at timestamptz,
 add column if not exists approved_by uuid references auth.users(id) on delete set null,
 add column if not exists fulfilled_at timestamptz,
 add column if not exists fulfilled_by uuid references auth.users(id) on delete set null,
 add column if not exists rejected_at timestamptz,
 add column if not exists rejected_by uuid references auth.users(id) on delete set null;

create index if not exists moonbbie_redemptions_user_idx on public.moonbbie_point_redemptions(user_id,created_at desc);
create index if not exists moonbbie_redemptions_status_idx on public.moonbbie_point_redemptions(status,created_at);
alter table public.moonbbie_point_redemptions enable row level security;
grant select on public.moonbbie_point_redemptions to authenticated;
drop policy if exists "Members read own redemptions and admins read all" on public.moonbbie_point_redemptions;
create policy "Members read own redemptions and admins read all" on public.moonbbie_point_redemptions
 for select to authenticated using(user_id=auth.uid() or public.is_dalbbang_admin());

create or replace function public.redeem_moonbbie_free_cookie()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_balance integer; v_id bigint;
begin
 if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
 select points_balance into v_balance from public.moonbbie_profiles where user_id=auth.uid() for update;
 if not found then raise exception 'Profil MoonBbies tidak ditemukan.'; end if;
 if v_balance<500 then raise exception 'Moon Points belum cukup. Kamu membutuhkan 500 MP.'; end if;
 update public.moonbbie_profiles set points_balance=points_balance-500,updated_at=now() where user_id=auth.uid();
 insert into public.moonbbie_point_redemptions(user_id,reward_key,reward_name,points_spent)
 values(auth.uid(),'free_cookie','Free Cookie',500) returning id into v_id;
 insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
 values(auth.uid(),'membership','Redemption diterima!','Permintaan Free Cookie kamu sudah diterima. Tim DalBbang akan memprosesnya.','moonshop-redemption:'||v_id)
 on conflict do nothing;
 return jsonb_build_object('success',true,'redemption_id',v_id,'points_spent',500,'balance_after',v_balance-500);
end $$;
revoke all on function public.redeem_moonbbie_free_cookie() from public;
grant execute on function public.redeem_moonbbie_free_cookie() to authenticated;

create or replace function public.admin_update_moonbbie_redemption(p_redemption_id bigint,p_action text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v public.moonbbie_point_redemptions%rowtype;
begin
 if auth.uid() is null or not public.is_dalbbang_admin() then raise exception 'Hanya Admin DalBbang yang dapat mengelola redemption.'; end if;
 if not public.is_dalbbang_owner() and not public.has_dalbbang_permission('moonshop.manage') then raise exception 'Staff belum memiliki permission moonshop.manage.'; end if;
 select * into v from public.moonbbie_point_redemptions where id=p_redemption_id for update;
 if not found then raise exception 'Redemption tidak ditemukan.'; end if;
 if p_action='approved' and v.status='pending' then
  update public.moonbbie_point_redemptions set status='approved',approved_at=now(),approved_by=auth.uid(),updated_at=now() where id=v.id;
 elsif p_action='fulfilled' and v.status='approved' then
  update public.moonbbie_point_redemptions set status='fulfilled',fulfilled_at=now(),fulfilled_by=auth.uid(),updated_at=now() where id=v.id;
 elsif p_action='rejected' and v.status in ('pending','approved') and not v.points_refunded then
  update public.moonbbie_profiles set points_balance=points_balance+v.points_spent,updated_at=now() where user_id=v.user_id;
  update public.moonbbie_point_redemptions set status='rejected',points_refunded=true,rejected_at=now(),rejected_by=auth.uid(),updated_at=now() where id=v.id;
 else raise exception 'Aksi tidak sesuai dengan status redemption saat ini.'; end if;
 insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,event_key)
 values(v.user_id,'membership',
  case p_action when 'approved' then 'Redemption disetujui' when 'fulfilled' then 'Free Cookie siap dinikmati!' else 'Redemption ditolak' end,
  case p_action when 'approved' then 'Permintaan Free Cookie kamu disetujui. Tim DalBbang akan mengatur pemberiannya.' when 'fulfilled' then 'Free Cookie reward kamu sudah ditandai diberikan. Terima kasih sudah menjadi MoonBbie!' else 'Permintaan redemption ditolak. 500 Moon Points sudah dikembalikan ke saldo kamu.' end,
  'moonshop-redemption-status:'||v.id||':'||p_action)
 on conflict do nothing;
 return jsonb_build_object('success',true,'status',p_action,'points_refunded',p_action='rejected');
end $$;
revoke all on function public.admin_update_moonbbie_redemption(bigint,text) from public;
grant execute on function public.admin_update_moonbbie_redemption(bigint,text) to authenticated;

-- Permission keys are exposed in the Owner-controlled Staff & Permissions UI.
-- No Staff access is granted by default.

-- Private storage bucket for review photos. Each uploader can write only into their own UUID folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('moonbbie-reviews','moonbbie-reviews',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "MoonBbies upload own review photos" on storage.objects;
create policy "MoonBbies upload own review photos" on storage.objects for insert to authenticated
 with check(bucket_id='moonbbie-reviews' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "MoonBbies read own review photos and admins read all" on storage.objects;
create policy "MoonBbies read own review photos and admins read all" on storage.objects for select to authenticated
 using(bucket_id='moonbbie-reviews' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_dalbbang_admin()));

notify pgrst,'reload schema';
commit;
