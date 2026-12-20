-- DalBbang v2.7.2: explicit contributor name + optional Instagram handle
-- Run once in Supabase SQL Editor after v2.7.0 community migration.
begin;

alter table public.moonbbie_community_entries
  add column if not exists instagram_username text;

alter table public.moonbbie_community_entries
  drop constraint if exists moonbbie_community_instagram_check;

alter table public.moonbbie_community_entries
  add constraint moonbbie_community_instagram_check
  check (
    instagram_username is null
    or instagram_username ~ '^[A-Za-z0-9._]{1,30}$'
  );

-- Remove the old RPC signature so PostgREST cannot resolve an outdated overload.
drop function if exists public.submit_moonbbie_community_entry(text,smallint,text,text);

create or replace function public.submit_moonbbie_community_entry(
  p_display_name text,
  p_instagram_username text,
  p_entry_type text,
  p_rating smallint,
  p_message text,
  p_image_path text
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_name text;
  v_instagram text;
  v_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Login MoonBbies diperlukan.';
  end if;

  v_name := trim(coalesce(p_display_name,''));
  if length(v_name) not between 2 and 60 then
    raise exception 'Nama wajib diisi (2–60 karakter).';
  end if;

  v_instagram := nullif(trim(both '@' from trim(coalesce(p_instagram_username,''))), '');
  if v_instagram is not null and (
    length(v_instagram) > 30 or v_instagram !~ '^[A-Za-z0-9._]+$'
  ) then
    raise exception 'Username Instagram hanya boleh berisi huruf, angka, titik, atau underscore (maks. 30 karakter).';
  end if;

  if p_entry_type not in ('testimonial','gallery') then
    raise exception 'Jenis kontribusi tidak valid.';
  end if;

  if p_entry_type='testimonial' then
    if p_rating is null or p_rating not between 1 and 5 then
      raise exception 'Pilih rating 1 sampai 5.';
    end if;
    if length(trim(coalesce(p_message,''))) not between 5 and 1000 then
      raise exception 'Testimoni harus 5–1.000 karakter.';
    end if;
    if p_image_path is not null then
      raise exception 'Testimoni tidak menerima file gambar.';
    end if;
  else
    if p_image_path is null or length(p_image_path)>500 then
      raise exception 'Upload foto galeri terlebih dahulu.';
    end if;
    if split_part(p_image_path,'/',1) <> auth.uid()::text then
      raise exception 'Path foto tidak sesuai akun.';
    end if;
    if length(trim(coalesce(p_message,'')))>300 then
      raise exception 'Keterangan maksimal 300 karakter.';
    end if;
    if p_rating is not null then
      raise exception 'Galeri tidak menggunakan rating.';
    end if;
  end if;

  insert into public.moonbbie_community_entries(
    user_id,entry_type,display_name,instagram_username,rating,message,image_path
  )
  values(
    auth.uid(),p_entry_type,v_name,v_instagram,p_rating,
    nullif(trim(coalesce(p_message,'')),''),p_image_path
  )
  returning id into v_id;

  return jsonb_build_object(
    'success',true,
    'entry_id',v_id,
    'message','Kontribusi dikirim dan menunggu moderasi DalBbang.'
  );
end;
$function$;

revoke all on function public.submit_moonbbie_community_entry(text,text,text,smallint,text,text) from public;
grant execute on function public.submit_moonbbie_community_entry(text,text,text,smallint,text,text) to authenticated;

commit;
