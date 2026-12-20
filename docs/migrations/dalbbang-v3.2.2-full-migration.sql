-- DalBbang v3.2.2 Full Migration
-- Mailbox trash/restore and 30-day retention. Additive; existing messages are preserved.
begin;

alter table public.moonbbie_mailbox_messages
  add column if not exists trashed_at timestamptz;
create index if not exists moonbbie_mailbox_retention_idx
  on public.moonbbie_mailbox_messages(trashed_at,created_at);

-- Move Inbox messages older than 30 days to Trash and permanently delete Trash older than 30 days.
create or replace function public.maintain_moonbbie_mailbox()
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare v_trashed integer:=0; v_deleted integer:=0;
begin
  update public.moonbbie_mailbox_messages
     set trashed_at=now()
   where trashed_at is null and created_at <= now()-interval '30 days';
  get diagnostics v_trashed=row_count;

  delete from public.moonbbie_mailbox_messages
   where trashed_at is not null and trashed_at <= now()-interval '30 days';
  get diagnostics v_deleted=row_count;

  return jsonb_build_object('moved_to_trash',v_trashed,'permanently_deleted',v_deleted);
end;
$$;
revoke all on function public.maintain_moonbbie_mailbox() from public;
grant execute on function public.maintain_moonbbie_mailbox() to authenticated;

create or replace function public.trash_moonbbie_mailbox_message(p_message_id bigint)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  update public.moonbbie_mailbox_messages set trashed_at=now()
   where id=p_message_id and user_id=auth.uid() and trashed_at is null;
  return found;
end; $$;

create or replace function public.restore_moonbbie_mailbox_message(p_message_id bigint)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  update public.moonbbie_mailbox_messages set trashed_at=null
   where id=p_message_id and user_id=auth.uid() and trashed_at is not null
     and trashed_at > now()-interval '30 days';
  return found;
end; $$;

create or replace function public.trash_moonbbie_mailbox_messages(p_message_ids jsonb)
returns integer language plpgsql security definer set search_path=public as $$
declare v_count integer:=0;
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  if jsonb_typeof(coalesce(p_message_ids,'[]'::jsonb))<>'array' then raise exception 'Daftar pesan tidak valid.'; end if;
  update public.moonbbie_mailbox_messages m set trashed_at=now()
   where m.user_id=auth.uid() and m.trashed_at is null
     and m.id in (select value::bigint from jsonb_array_elements_text(p_message_ids));
  get diagnostics v_count=row_count;
  return v_count;
end; $$;

create or replace function public.restore_moonbbie_mailbox_messages(p_message_ids jsonb)
returns integer language plpgsql security definer set search_path=public as $$
declare v_count integer:=0;
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  if jsonb_typeof(coalesce(p_message_ids,'[]'::jsonb))<>'array' then raise exception 'Daftar pesan tidak valid.'; end if;
  update public.moonbbie_mailbox_messages m set trashed_at=null
   where m.user_id=auth.uid() and m.trashed_at is not null
     and m.trashed_at > now()-interval '30 days'
     and m.id in (select value::bigint from jsonb_array_elements_text(p_message_ids));
  get diagnostics v_count=row_count;
  return v_count;
end; $$;

create or replace function public.empty_moonbbie_mailbox_trash()
returns integer language plpgsql security definer set search_path=public as $$
declare v_count integer:=0;
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu.'; end if;
  delete from public.moonbbie_mailbox_messages where user_id=auth.uid() and trashed_at is not null;
  get diagnostics v_count=row_count;
  return v_count;
end; $$;

revoke all on function public.trash_moonbbie_mailbox_message(bigint) from public;
revoke all on function public.restore_moonbbie_mailbox_message(bigint) from public;
revoke all on function public.trash_moonbbie_mailbox_messages(jsonb) from public;
revoke all on function public.restore_moonbbie_mailbox_messages(jsonb) from public;
revoke all on function public.empty_moonbbie_mailbox_trash() from public;
grant execute on function public.trash_moonbbie_mailbox_message(bigint) to authenticated;
grant execute on function public.restore_moonbbie_mailbox_message(bigint) to authenticated;
grant execute on function public.trash_moonbbie_mailbox_messages(jsonb) to authenticated;
grant execute on function public.restore_moonbbie_mailbox_messages(jsonb) to authenticated;
grant execute on function public.empty_moonbbie_mailbox_trash() to authenticated;

-- Use Supabase pg_cron when enabled. Mailbox page also invokes maintenance on open as fallback.
do $$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    begin
      if exists(select 1 from cron.job where jobname='dalbbang-mailbox-retention') then
        perform cron.unschedule((select jobid from cron.job where jobname='dalbbang-mailbox-retention' limit 1));
      end if;
      perform cron.schedule('dalbbang-mailbox-retention','17 3 * * *','select public.maintain_moonbbie_mailbox();');
    exception when others then
      raise notice 'pg_cron schedule was not installed; mailbox cleanup will run when a member opens Mailbox. Detail: %',sqlerrm;
    end;
  else
    raise notice 'pg_cron is not enabled; mailbox cleanup will run when a member opens Mailbox.';
  end if;
end $$;

create or replace function public.send_moonbbie_mail_campaign(
  p_title text,
  p_body text,
  p_message_type text default 'announcement',
  p_audience_type text default 'all',
  p_user_ids jsonb default '[]'::jsonb,
  p_reward_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_campaign_id bigint;
  v_count integer := 0;
  v_code text := nullif(upper(trim(coalesce(p_reward_code,''))),'');
  v_type text := coalesce(p_message_type,'announcement');
begin
  if auth.uid() is null or not public.is_dalbbang_admin() then
    raise exception 'Hanya Admin/Owner DalBbang yang dapat mengirim Mail.';
  end if;
  if not public.is_dalbbang_owner() and not public.has_dalbbang_permission('mail.send') then
    raise exception 'Staff belum memiliki permission mail.send.';
  end if;
  if (v_type='voucher' or v_code is not null) and not public.is_dalbbang_owner()
     and not public.has_dalbbang_permission('mail.voucher.send') then
    raise exception 'Staff belum memiliki permission mail.voucher.send.';
  end if;
  if length(trim(coalesce(p_title,''))) not between 1 and 120 then
    raise exception 'Judul pesan wajib diisi (maksimal 120 karakter).';
  end if;
  if length(trim(coalesce(p_body,''))) not between 1 and 2000 then
    raise exception 'Isi pesan wajib diisi (maksimal 2.000 karakter).';
  end if;
  if p_audience_type not in ('all','selected') then
    raise exception 'Target penerima tidak valid.';
  end if;
  if v_type not in ('announcement','voucher','special_offer','birthday','membership') then
    raise exception 'Jenis pesan tidak valid.';
  end if;
  if v_type='voucher' and v_code is null then raise exception 'Masukkan kode voucher.'; end if;
  if v_code is not null then
    if not exists(select 1 from public.promos p where upper(p.code)=v_code and p.active=true
      and (p.starts_at is null or p.starts_at<=now())
      and (p.expires_at is null or p.expires_at>now()) and p.used_count<p.max_uses) then
      raise exception 'Voucher tidak ditemukan, tidak aktif, kedaluwarsa, atau kuotanya habis.';
    end if;
  end if;

  insert into public.moonbbie_mail_campaigns(created_by,title,body,message_type,audience_type,reward_code)
  values(auth.uid(),trim(p_title),trim(p_body),v_type,p_audience_type,v_code)
  returning id into v_campaign_id;

  if p_audience_type='all' then
    insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,reward_code,campaign_id)
    select p.user_id,v_type,trim(p_title),trim(p_body),v_code,v_campaign_id
      from public.moonbbie_profiles p
     where p.user_id is not null
    on conflict do nothing;
    get diagnostics v_count=row_count;
  else
    if jsonb_typeof(coalesce(p_user_ids,'[]'::jsonb))<>'array' then
      raise exception 'Daftar penerima tidak valid.';
    end if;
    insert into public.moonbbie_mailbox_messages(user_id,message_type,title,body,reward_code,campaign_id)
    select distinct p.user_id,v_type,trim(p_title),trim(p_body),v_code,v_campaign_id
      from public.moonbbie_profiles p
      join lateral jsonb_array_elements_text(coalesce(p_user_ids,'[]'::jsonb)) x(user_id)
        on p.user_id::text=x.user_id
    on conflict do nothing;
    get diagnostics v_count=row_count;
    if v_count=0 then raise exception 'Tidak ada MoonBbie valid dalam pilihan penerima.'; end if;
  end if;

  update public.moonbbie_mail_campaigns set recipient_count=v_count where id=v_campaign_id;
  return jsonb_build_object('success',true,'campaign_id',v_campaign_id,'recipient_count',v_count);
end;
$$;

revoke all on function public.send_moonbbie_mail_campaign(text,text,text,text,jsonb,text) from public;
grant execute on function public.send_moonbbie_mail_campaign(text,text,text,text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
