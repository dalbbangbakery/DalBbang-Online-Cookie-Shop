-- DalBbang v3.2.0 Hotfix 2: secure address-save RPC
begin;
create or replace function public.save_moonbbie_address(
 p_address_id bigint default null,p_label text default '',p_recipient_name text default '',
 p_phone_number text default '',p_full_address text default '',p_is_default boolean default false
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user_id uuid:=auth.uid(); v_id bigint;
begin
 if v_user_id is null then raise exception 'Sesi login tidak valid. Silakan login ulang.'; end if;
 if length(trim(coalesce(p_label,''))) not between 1 and 40 then raise exception 'Label alamat wajib diisi (maksimal 40 karakter).'; end if;
 if length(trim(coalesce(p_recipient_name,''))) not between 1 and 80 then raise exception 'Nama penerima wajib diisi.'; end if;
 if length(trim(coalesce(p_phone_number,''))) not between 5 and 30 then raise exception 'Nomor WhatsApp tidak valid.'; end if;
 if length(trim(coalesce(p_full_address,''))) not between 5 and 500 then raise exception 'Alamat lengkap wajib diisi.'; end if;
 if p_address_id is null then
  insert into public.moonbbie_addresses(user_id,label,recipient_name,phone_number,full_address,is_default)
  values(v_user_id,trim(p_label),trim(p_recipient_name),trim(p_phone_number),trim(p_full_address),coalesce(p_is_default,false))
  returning id into v_id;
 else
  update public.moonbbie_addresses set label=trim(p_label),recipient_name=trim(p_recipient_name),
   phone_number=trim(p_phone_number),full_address=trim(p_full_address),is_default=coalesce(p_is_default,false),updated_at=now()
   where id=p_address_id and user_id=v_user_id returning id into v_id;
  if v_id is null then raise exception 'Alamat tidak ditemukan atau bukan milik akun ini.'; end if;
 end if;
 return jsonb_build_object('success',true,'id',v_id);
end; $$;
revoke all on function public.save_moonbbie_address(bigint,text,text,text,text,boolean) from public;
grant execute on function public.save_moonbbie_address(bigint,text,text,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
