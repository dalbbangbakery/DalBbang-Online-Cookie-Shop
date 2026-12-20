-- DalBbang v2.7.0 — MoonBbies Community foundation
-- Prerequisite: v2.3 MoonBbies membership + existing public.promos table.
-- Adds customer testimonials/gallery submissions, admin moderation and one Rp5.000
-- promo reward per member, valid for 30 days. Does not alter checkout RPCs.

begin;

create table if not exists public.moonbbie_community_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('testimonial','gallery')),
  display_name text not null,
  rating smallint,
  message text,
  image_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  moderation_note text,
  created_at timestamptz not null default now(),
  moderated_at timestamptz,
  moderated_by uuid references auth.users(id) on delete set null,
  constraint community_entry_content_check check (
    (entry_type='testimonial' and rating between 1 and 5 and length(trim(coalesce(message,''))) between 5 and 1000)
    or
    (entry_type='gallery' and image_path is not null and length(trim(coalesce(message,''))) <= 300)
  )
);

create index if not exists moonbbie_community_public_idx
  on public.moonbbie_community_entries(status, entry_type, created_at desc);
create index if not exists moonbbie_community_user_idx
  on public.moonbbie_community_entries(user_id, created_at desc);

create table if not exists public.moonbbie_community_rewards (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  entry_id bigint not null unique references public.moonbbie_community_entries(id) on delete restrict,
  promo_id bigint not null unique references public.promos(id) on delete restrict,
  promo_code text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.moonbbie_community_entries enable row level security;
alter table public.moonbbie_community_rewards enable row level security;

grant select on public.moonbbie_community_entries to anon, authenticated;
grant select on public.moonbbie_community_rewards to authenticated;

drop policy if exists "Public read approved community entries" on public.moonbbie_community_entries;
create policy "Public read approved community entries"
on public.moonbbie_community_entries for select to anon, authenticated
using (status='approved' or user_id=auth.uid() or public.is_dalbbang_admin());

drop policy if exists "Members read own community reward" on public.moonbbie_community_rewards;
create policy "Members read own community reward"
on public.moonbbie_community_rewards for select to authenticated
using (user_id=auth.uid() or public.is_dalbbang_admin());

-- Members submit through RPC only; no direct browser writes to moderation/reward fields.
revoke insert, update, delete on public.moonbbie_community_entries from anon, authenticated;
revoke insert, update, delete on public.moonbbie_community_rewards from anon, authenticated;

-- Public gallery uploads use a private bucket. Store only object paths in entries;
-- render images via short-lived signed URLs from an authenticated/admin client.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('moonbbie-community','moonbbie-community',false,5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public=false, file_size_limit=5242880,
    allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "MoonBbies upload own community images" on storage.objects;
create policy "MoonBbies upload own community images"
on storage.objects for insert to authenticated
with check (
  bucket_id='moonbbie-community'
  and (storage.foldername(name))[1]=auth.uid()::text
);

drop policy if exists "MoonBbies read own community images" on storage.objects;
create policy "MoonBbies read own community images"
on storage.objects for select to authenticated
using (
  bucket_id='moonbbie-community'
  and ((storage.foldername(name))[1]=auth.uid()::text or public.is_dalbbang_admin())
);

create or replace function public.submit_moonbbie_community_entry(
  p_entry_type text,
  p_rating smallint default null,
  p_message text default null,
  p_image_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_name text;
  v_id bigint;
begin
  if auth.uid() is null then raise exception 'Login MoonBbies diperlukan.'; end if;
  if p_entry_type not in ('testimonial','gallery') then raise exception 'Jenis kontribusi tidak valid.'; end if;
  select display_name into v_name from public.moonbbie_profiles where user_id=auth.uid();
  if coalesce(trim(v_name),'')='' then raise exception 'Profil MoonBbies belum lengkap.'; end if;

  if p_entry_type='testimonial' then
    if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pilih rating 1 sampai 5.'; end if;
    if length(trim(coalesce(p_message,''))) not between 5 and 1000 then raise exception 'Testimoni harus 5–1.000 karakter.'; end if;
    if p_image_path is not null then raise exception 'Testimoni tidak menerima file gambar.'; end if;
  else
    if p_image_path is null or length(p_image_path)>500 then raise exception 'Upload foto galeri terlebih dahulu.'; end if;
    if split_part(p_image_path,'/',1) <> auth.uid()::text then raise exception 'Path foto tidak sesuai akun.'; end if;
    if length(trim(coalesce(p_message,'')))>300 then raise exception 'Keterangan maksimal 300 karakter.'; end if;
    if p_rating is not null then raise exception 'Galeri tidak menggunakan rating.'; end if;
  end if;

  insert into public.moonbbie_community_entries(user_id,entry_type,display_name,rating,message,image_path)
  values(auth.uid(),p_entry_type,v_name,p_rating,nullif(trim(coalesce(p_message,'')),''),p_image_path)
  returning id into v_id;

  return jsonb_build_object('success',true,'entry_id',v_id,'message','Kontribusi dikirim dan menunggu moderasi DalBbang.');
end;
$function$;

revoke all on function public.submit_moonbbie_community_entry(text,smallint,text,text) from public;
grant execute on function public.submit_moonbbie_community_entry(text,smallint,text,text) to authenticated;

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
  v_code text;
  v_expiry timestamptz;
  v_promo_id bigint;
begin
  if auth.uid() is null or not public.is_dalbbang_admin() then
    raise exception 'Hanya admin DalBbang yang dapat memoderasi kontribusi.'
      using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'Keputusan moderasi tidak valid.'; end if;

  select * into v_entry from public.moonbbie_community_entries
   where id=p_entry_id for update;
  if not found then raise exception 'Kontribusi tidak ditemukan.'; end if;
  if v_entry.status <> 'pending' then raise exception 'Kontribusi sudah dimoderasi.'; end if;

  update public.moonbbie_community_entries
     set status=p_decision,
         moderation_note=left(coalesce(p_note,''),500),
         moderated_at=now(),
         moderated_by=auth.uid()
   where id=p_entry_id;

  if p_decision='approved' then
    -- One reward across either contribution type, per member.
    if not exists(select 1 from public.moonbbie_community_rewards where user_id=v_entry.user_id) then
      v_code := 'MOON5-' || upper(substr(encode(gen_random_bytes(6),'hex'),1,10));
      v_expiry := now() + interval '30 days';

      insert into public.promos(code,discount_type,discount_value,max_uses,used_count,min_subtotal,starts_at,expires_at,active)
      values(v_code,'fixed',5000,1,0,0,now(),v_expiry,true)
      returning id into v_promo_id;

      insert into public.moonbbie_community_rewards(user_id,entry_id,promo_id,promo_code,expires_at)
      values(v_entry.user_id,v_entry.id,v_promo_id,v_code,v_expiry);
    end if;
  end if;

  return jsonb_build_object(
    'success',true,
    'status',p_decision,
    'voucher_issued',exists(select 1 from public.moonbbie_community_rewards where entry_id=v_entry.id),
    'message',case when p_decision='approved' then 'Kontribusi disetujui.' else 'Kontribusi ditolak.' end
  );
end;
$function$;

revoke all on function public.moderate_moonbbie_community_entry(bigint,text,text) from public;
grant execute on function public.moderate_moonbbie_community_entry(bigint,text,text) to authenticated;

notify pgrst, 'reload schema';
commit;
