-- Supabase migration (applied in filename order; do not edit after applying): 20261223000022_backup_schema_rls.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- 20261223000022_backup_schema_rls.sql
-- Authenticated role-matrix audit (2026-12-23): every public table has RLS
-- and every backup/snapshot schema is already deny-all for anon/authenticated
-- (no schema USAGE, no table grants). The only inconsistency was six metadata
-- tables in sec03_gating_backup_20261222 (baseline, column_grants,
-- function_defs, indexes, policies, table_grants) with RLS disabled, unlike
-- the other backup tables (RLS enabled, no policies = deny-all).
-- This enables RLS on any backup-schema table that lacks it. It is a no-op
-- on a fresh database with no backup schemas, and idempotent.
-- Pre-change RLS state was snapshotted live into the deny-all schema
-- role_matrix_backup_20261223.backup_rls_state_before (196 rows) before
-- applying; that snapshot schema is an operational artifact, not recreated
-- here.

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename
    from pg_tables
    where schemaname like '%backup%'
      and not rowsecurity
  loop
    execute format(
      'alter table %I.%I enable row level security',
      r.schemaname, r.tablename
    );
  end loop;
end $$;
