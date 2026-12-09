-- DalBbang v3.3.0 | Phase 4 Final Migration
-- Moon Shop 200 MP + UUID idempotency + FIFO allocation/refund.
-- Apply after Phase 1-3 and after taking a Supabase backup.
-- Deploy this SQL before the matching frontend patch.
--
-- Existing RPC signatures are retained for compatibility:
--   redeem_moonbbie_free_cookie(text) remains as a wrapper.
-- New frontend calls redeem_moonbbie_free_cookie(text, uuid).
-- Historical redemption rows and reward codes are not rewritten.

BEGIN;

ALTER TABLE public.moonbbie_point_redemptions
  ADD COLUMN IF NOT EXISTS request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS moonbbie_point_redemptions_request_id_uidx
  ON public.moonbbie_point_redemptions(request_id)
  WHERE request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.moonbbie_redemption_lot_allocations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  redemption_id bigint NOT NULL REFERENCES public.moonbbie_point_redemptions(id) ON DELETE RESTRICT,
  point_lot_id bigint NOT NULL REFERENCES public.moonbbie_point_lots(id) ON DELETE RESTRICT,
  points_allocated integer NOT NULL CHECK (points_allocated > 0),
  points_refunded integer NOT NULL DEFAULT 0 CHECK (points_refunded >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT moonbbie_redemption_allocation_refund_lte_allocated
    CHECK (points_refunded <= points_allocated),
  CONSTRAINT moonbbie_redemption_lot_once UNIQUE (redemption_id, point_lot_id)
);

CREATE INDEX IF NOT EXISTS moonbbie_redemption_allocations_redemption_idx
  ON public.moonbbie_redemption_lot_allocations(redemption_id);

ALTER TABLE public.moonbbie_redemption_lot_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moonbbie_redemption_lot_allocations FROM anon, authenticated;

-- Redemption RPC with explicit request UUID. Repeated request IDs return the
-- original redemption and do not deduct points again.
CREATE OR REPLACE FUNCTION public.redeem_moonbbie_free_cookie(
  p_product_id text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.moonbbie_profiles%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_existing public.moonbbie_point_redemptions%ROWTYPE;
  v_redemption_id bigint;
  v_cost integer;
  v_remaining integer;
  v_take integer;
  v_available bigint;
  v_lot RECORD;
  v_balance_after integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Login MoonBbies diperlukan.';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Request ID wajib tersedia.';
  END IF;
  IF NULLIF(trim(COALESCE(p_product_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Pilih cookie yang ingin ditukar.';
  END IF;


  SELECT *
    INTO v_product
    FROM public.products
   WHERE id = p_product_id
     AND active = true
     AND (stock IS NULL OR stock > 0)
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cookie yang dipilih sedang tidak tersedia.';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.moonbbie_profiles
   WHERE user_id = v_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil MoonBbies tidak ditemukan.';
  END IF;

  -- Idempotency check. If the same request is retried, return its original result.
  SELECT *
    INTO v_existing
    FROM public.moonbbie_point_redemptions
   WHERE request_id = p_request_id
     AND user_id = v_user_id;
  IF FOUND THEN
    IF v_existing.selected_product_id IS DISTINCT FROM p_product_id THEN
      RAISE EXCEPTION 'Request ID sudah digunakan untuk produk berbeda.';
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'redemption_id', v_existing.id,
      'points_spent', v_existing.points_spent,
      'status', v_existing.status
    );
  END IF;

  SELECT moonshop_cookie_cost
    INTO v_cost
    FROM public.moonbbie_membership_settings
   WHERE id = true;
  v_cost := COALESCE(v_cost, 200);

  IF v_cost <> 200 THEN
    RAISE EXCEPTION 'Konfigurasi Free Cookie harus 200 MP. Hubungi Admin.';
  END IF;
  IF v_profile.points_balance < v_cost THEN
    RAISE EXCEPTION 'Moon Points belum cukup. Kamu membutuhkan % MP.', v_cost;
  END IF;

  SELECT COALESCE(SUM(points_remaining), 0)
    INTO v_available
    FROM public.moonbbie_point_lots
   WHERE user_id = v_user_id
     AND points_remaining > 0
     AND expires_at > now();
  IF v_available < v_cost THEN
    RAISE EXCEPTION 'FIFO lots aktif tidak mencukupi. Saldo perlu direkonsiliasi sebelum redemption.';
  END IF;

  INSERT INTO public.moonbbie_point_redemptions(
    user_id, reward_key, reward_code, reward_name,
    points_spent, status, selected_product_id, selected_product_name, request_id
  )
  VALUES(
    v_user_id, 'free_cookie', 'FREE_COOKIE_200', 'Free Cookie',
    v_cost, 'pending', v_product.id, v_product.name, p_request_id
  )
  RETURNING id INTO v_redemption_id;

  v_remaining := v_cost;
  FOR v_lot IN
    SELECT id, points_remaining
      FROM public.moonbbie_point_lots
     WHERE user_id = v_user_id
       AND points_remaining > 0
       AND expires_at > now()
     ORDER BY expires_at ASC, created_at ASC, id ASC
     FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := LEAST(v_remaining, v_lot.points_remaining);

    UPDATE public.moonbbie_point_lots
       SET points_remaining = points_remaining - v_take
     WHERE id = v_lot.id;

    INSERT INTO public.moonbbie_redemption_lot_allocations(
      redemption_id, point_lot_id, points_allocated
    )
    VALUES(v_redemption_id, v_lot.id, v_take);

    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'FIFO allocation tidak lengkap. Redemption dibatalkan.';
  END IF;

  UPDATE public.moonbbie_profiles
     SET points_balance = points_balance - v_cost,
         updated_at = now()
   WHERE user_id = v_user_id
  RETURNING points_balance INTO v_balance_after;

  INSERT INTO public.moonbbie_mailbox_messages(
    user_id, message_type, title, body, event_key
  )
  VALUES(
    v_user_id, 'membership', 'Permintaan Moon Shop diterima',
    'Permintaan Free Cookie: ' || v_product.name ||
      ' sudah diterima. Setelah disetujui Admin, reward akan masuk ke My Backpack.',
    'moonshop-redemption:' || v_redemption_id
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'redemption_id', v_redemption_id,
    'points_spent', v_cost,
    'selected_product_id', v_product.id,
    'selected_product_name', v_product.name,
    'balance_after', v_balance_after,
    'status', 'pending'
  );
END;
$function$;

-- Backward-compatible one-argument wrapper for older deployed frontend builds.
CREATE OR REPLACE FUNCTION public.redeem_moonbbie_free_cookie(p_product_id text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.redeem_moonbbie_free_cookie(p_product_id, gen_random_uuid());
$function$;

REVOKE ALL ON FUNCTION public.redeem_moonbbie_free_cookie(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_moonbbie_free_cookie(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_moonbbie_free_cookie(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_moonbbie_free_cookie(text) TO authenticated;

-- Admin approval/rejection preserves the existing permission checks and mailbox.
-- Rejection restores exactly the allocated amounts to their original FIFO lots.
CREATE OR REPLACE FUNCTION public.admin_update_moonbbie_redemption(
  p_redemption_id bigint,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v public.moonbbie_point_redemptions%ROWTYPE;
  v_allocation RECORD;
  v_has_allocations boolean := false;
  v_refund_total integer := 0;
  v_balance_after integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_dalbbang_admin() THEN
    RAISE EXCEPTION 'Hanya Admin DalBbang yang dapat mengelola redemption.';
  END IF;
  IF NOT public.is_dalbbang_owner()
     AND NOT public.has_dalbbang_permission('moonshop.manage') THEN
    RAISE EXCEPTION 'Staff belum memiliki permission moonshop.manage.';
  END IF;

  SELECT *
    INTO v
    FROM public.moonbbie_point_redemptions
   WHERE id = p_redemption_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Redemption tidak ditemukan.';
  END IF;

  IF p_action = 'approved' AND v.status = 'pending'
     AND v.selected_product_id IS NOT NULL THEN
    UPDATE public.moonbbie_point_redemptions
       SET status = 'approved',
           approved_at = now(),
           approved_by = auth.uid(),
           updated_at = now()
     WHERE id = v.id;

  ELSIF p_action = 'rejected'
        AND v.status IN ('pending', 'approved')
        AND NOT v.points_refunded THEN

    -- New redemptions have allocation rows. Legacy rows without allocations
    -- retain the historical balance-only refund path.
    FOR v_allocation IN
      SELECT a.id, a.point_lot_id, a.points_allocated, a.points_refunded
        FROM public.moonbbie_redemption_lot_allocations a
       WHERE a.redemption_id = v.id
       ORDER BY a.id
       FOR UPDATE
    LOOP
      v_has_allocations := true;
      IF v_allocation.points_refunded < v_allocation.points_allocated THEN
        UPDATE public.moonbbie_point_lots
           SET points_remaining = points_remaining +
               (v_allocation.points_allocated - v_allocation.points_refunded)
         WHERE id = v_allocation.point_lot_id;

        v_refund_total := v_refund_total +
          (v_allocation.points_allocated - v_allocation.points_refunded);

        UPDATE public.moonbbie_redemption_lot_allocations
           SET points_refunded = points_allocated
         WHERE id = v_allocation.id;
      END IF;
    END LOOP;

    IF v_has_allocations THEN
      IF v_refund_total <> v.points_spent THEN
        RAISE EXCEPTION 'Jumlah FIFO refund (%) tidak sama dengan poin redemption (%).',
          v_refund_total, v.points_spent;
      END IF;
    ELSE
      v_refund_total := v.points_spent;
    END IF;

    UPDATE public.moonbbie_profiles
       SET points_balance = points_balance + v_refund_total,
           updated_at = now()
     WHERE user_id = v.user_id
    RETURNING points_balance INTO v_balance_after;

    UPDATE public.moonbbie_point_redemptions
       SET status = 'rejected',
           points_refunded = true,
           rejected_at = now(),
           rejected_by = auth.uid(),
           updated_at = now()
     WHERE id = v.id;

  ELSE
    RAISE EXCEPTION 'Aksi tidak sesuai dengan status redemption saat ini.';
  END IF;

  INSERT INTO public.moonbbie_mailbox_messages(
    user_id, message_type, title, body, event_key
  )
  VALUES(
    v.user_id,
    'membership',
    CASE p_action
      WHEN 'approved' THEN 'Reward masuk ke My Backpack!'
      ELSE 'Redemption ditolak'
    END,
    CASE p_action
      WHEN 'approved' THEN
        'Free Cookie pilihanmu (' || COALESCE(v.selected_product_name, 'Cookie') ||
        ') sudah disetujui dan siap digunakan di checkout.'
      ELSE
        'Permintaan redemption ditolak. ' || v_refund_total ||
        ' Moon Points sudah dikembalikan ke saldo kamu dan FIFO lots asal.'
    END,
    'moonshop-redemption-status:' || v.id || ':' || p_action
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'status', p_action,
    'points_refunded', p_action = 'rejected',
    'refund_amount', CASE WHEN p_action = 'rejected' THEN v_refund_total ELSE 0 END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_moonbbie_redemption(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_moonbbie_redemption(bigint, text) TO authenticated;

COMMIT;

-- Verification: expected 2 redeem signatures, allocation table, request index.
SELECT p.oid::regprocedure AS function_signature,
       pg_get_function_result(p.oid) AS return_type,
       p.prosecdef AS security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('redeem_moonbbie_free_cookie', 'admin_update_moonbbie_redemption')
ORDER BY p.proname, p.oid::regprocedure::text;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'moonbbie_point_redemptions'
  AND column_name = 'request_id';

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname = 'moonbbie_point_redemptions_request_id_uidx';

SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name = 'moonbbie_redemption_lot_allocations';
