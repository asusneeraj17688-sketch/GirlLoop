-- Disable backend access to the dormant stranger-chat engine.
-- Public API routes already return HTTP 410 SAFE_MODE_DISABLED. This is a
-- second, database-level guard: the application service_role can no longer
-- invoke stranger-chat RPCs or read/write their private tables.
-- Keep the objects and data history intact; do not drop tables or functions.
-- SECURITY DEFINER owners, PostgreSQL triggers, and Friends-only call tables
-- are not changed by this migration.

do $migration$
declare
  v_object record;
begin
  for v_object in
    select c.oid::regclass as object_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relname like 'girlloop_random_chat_%'
  loop
    execute format(
      'revoke all privileges on table %s from public, anon, authenticated, service_role',
      v_object.object_name
    );
  end loop;

  for v_object in
    select p.oid::regprocedure as function_signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'gl_random_chat_%'
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated, service_role',
      v_object.function_signature
    );
  end loop;
end
$migration$;
