-- DalBbang MoonBbies registration repair (non-destructive)
-- Fixes the frontend RPC signature mismatch and adds the missing phone_number column.
-- Safe to run more than once. Does not delete users, profiles, orders, points, or vouchers.

alter table public.moonbbie_profiles
  add column if not exists phone_number text;

create or replace function public.ensure_moonbbie_profile(
  p_display_name text,
  p_phone_number text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(trim(coalesce(p_display_name, '')), 80);
  v_phone text := left(trim(coalesce(p_phone_number, '')), 30);
begin
  if auth.uid() is null then
    raise exception 'Sesi login tidak ditemukan. Silakan login ulang.';
  end if;
  if v_name = '' then v_name := 'MoonBbie'; end if;
  if v_phone = '' then
    raise exception 'Nomor WhatsApp wajib diisi.';
  end if;

  insert into public.moonbbie_profiles(user_id, display_name, phone_number)
  values (auth.uid(), v_name, v_phone)
  on conflict (user_id) do update
    set display_name = excluded.display_name,
        phone_number = excluded.phone_number,
        updated_at = now();

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.ensure_moonbbie_profile(text, text) from public;
grant execute on function public.ensure_moonbbie_profile(text, text) to authenticated;

notify pgrst, 'reload schema';
