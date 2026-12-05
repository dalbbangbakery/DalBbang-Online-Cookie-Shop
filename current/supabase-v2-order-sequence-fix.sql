-- DalBbang: repair missing daily order sequence table
-- Run this in Supabase SQL Editor. Safe to run more than once.
-- It repairs: relation "public.order_daily_sequences" does not exist.

create table if not exists public.order_daily_sequences (
  order_date date primary key,
  last_number integer not null check (last_number > 0)
);

alter table public.order_daily_sequences enable row level security;
revoke all on table public.order_daily_sequences from anon, authenticated;

-- The existing SECURITY DEFINER checkout RPC uses this table to allocate
-- order codes atomically (DBYYYYMMDD-001, -002, ...).
