-- DalBbang v2.6.0 - Safe archive cleanup
-- Adds a soft-hide marker for archived orders. Does not DELETE order rows.
-- Monthly recap continues to include historical orders because its query is unchanged.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS archived_deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_deleted_by uuid;

NOTIFY pgrst, 'reload schema';
