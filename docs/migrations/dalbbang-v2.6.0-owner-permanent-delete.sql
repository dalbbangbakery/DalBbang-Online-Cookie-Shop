-- DalBbang v2.6.0 — Owner-only permanent deletion of archived orders
-- Run in Supabase SQL Editor. Does not create an audit/deletion-log record.
-- A deleted order is physically removed and therefore excluded from monthly recap.
-- Existing member account/profile remains. Points awarded specifically for this order
-- are reversed and the corresponding ledger row is deleted.

create or replace function public.owner_permanently_delete_archived_order(
  p_order_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
  v_points integer := 0;
begin
  if auth.uid() is null or not public.is_dalbbang_owner() then
    raise exception 'Hanya Owner DalBbang yang dapat menghapus pesanan permanen.'
      using errcode = '42501';
  end if;

  select *
    into v_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan atau sudah dihapus.';
  end if;

  if v_order.archived_at is null then
    raise exception 'Hanya pesanan yang sudah diarsipkan yang dapat dihapus permanen.';
  end if;

  -- Reverse points awarded by this specific order before deleting its ledger row.
  select coalesce(sum(points), 0)::integer
    into v_points
    from public.moonbbie_points_ledger
   where order_id = v_order.id;

  if v_points > 0 and v_order.member_user_id is not null then
    update public.moonbbie_profiles
       set points_balance = greatest(0, points_balance - v_points),
           updated_at = now()
     where user_id = v_order.member_user_id;
  end if;

  -- The ledger has an ON DELETE RESTRICT FK, so remove the order-linked ledger row first.
  delete from public.moonbbie_points_ledger
   where order_id = v_order.id;

  delete from public.orders
   where id = v_order.id;

  return jsonb_build_object(
    'success', true,
    'message', 'Pesanan ' || v_order.order_code || ' berhasil dihapus permanen.'
  );
end;
$function$;

revoke all on function public.owner_permanently_delete_archived_order(bigint) from public;
grant execute on function public.owner_permanently_delete_archived_order(bigint) to authenticated;

notify pgrst, 'reload schema';
