-- One-time, allowlisted initial Super Admin bootstrap.
-- This RPC runs as the service_role caller (SECURITY INVOKER), stores the
-- account + hashed session + audit marker in one transaction, and cannot be
-- called by anon/authenticated roles.

CREATE UNIQUE INDEX IF NOT EXISTS girlloop_admin_initial_bootstrap_once_idx
  ON public.girlloop_admin_audit (action)
  WHERE action = 'initial_admin_bootstrap';

CREATE OR REPLACE FUNCTION public.gl_admin_bootstrap_once(
  p_app_user_id uuid,
  p_email text,
  p_username text,
  p_password_hash text,
  p_profile_data jsonb,
  p_session_token_hash text,
  p_expires_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_email text := lower(btrim(p_email));
BEGIN
  IF p_app_user_id IS NULL
    OR p_email IS NULL
    OR v_email = ''
    OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    OR p_username IS NULL
    OR pg_catalog.char_length(pg_catalog.btrim(p_username)) < 2
    OR pg_catalog.char_length(pg_catalog.btrim(p_username)) > 24
    OR p_password_hash IS NULL
    OR p_password_hash !~ '^[0-9a-f]{32}:[0-9a-f]{128}$'
    OR p_session_token_hash IS NULL
    OR p_session_token_hash !~ '^[0-9a-f]{64}$'
    OR p_expires_at IS NULL
    OR p_expires_at <= pg_catalog.now()
    OR p_expires_at > pg_catalog.now() + interval '8 days'
    OR p_profile_data IS NULL
    OR pg_catalog.jsonb_typeof(p_profile_data) IS DISTINCT FROM 'object'
    OR p_profile_data ->> 'id' IS DISTINCT FROM p_app_user_id::text
    OR pg_catalog.lower(p_profile_data ->> 'email') IS DISTINCT FROM v_email
    OR p_profile_data ->> 'username' IS DISTINCT FROM p_username
    OR p_profile_data ->> 'role' IS DISTINCT FROM 'super_admin'
    OR p_profile_data ->> 'isGuest' IS DISTINCT FROM 'false'
    OR p_profile_data ->> 'ageVerified' IS DISTINCT FROM 'false'
    OR p_profile_data ->> 'ageGroup' IS DISTINCT FROM 'teen'
  THEN
    RAISE EXCEPTION 'Invalid initial administrator bootstrap payload'
      USING ERRCODE = '22023';
  END IF;

  -- Serializes concurrent calls even when they arrive on different web workers.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('girlloop_admin_bootstrap_v1', 0)
  );

  IF EXISTS (
    SELECT 1
    FROM public.girlloop_admin_audit
    WHERE action = 'initial_admin_bootstrap'
  ) OR EXISTS (
    SELECT 1
    FROM public.girlloop_app_accounts
    WHERE profile_data ->> 'role' IN ('admin', 'super_admin')
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.girlloop_app_accounts (
    app_user_id,
    email,
    username,
    password_hash,
    is_guest,
    profile_data
  ) VALUES (
    p_app_user_id,
    v_email,
    btrim(p_username),
    p_password_hash,
    false,
    p_profile_data
  );

  INSERT INTO public.girlloop_app_sessions (
    token_hash,
    app_user_id,
    expires_at
  ) VALUES (
    p_session_token_hash,
    p_app_user_id,
    p_expires_at
  );

  INSERT INTO public.girlloop_admin_audit (
    actor_email,
    action,
    target_email,
    details
  ) VALUES (
    v_email,
    'initial_admin_bootstrap',
    v_email,
    '{"source":"one-time-allowlisted-bootstrap"}'::jsonb
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.gl_admin_bootstrap_once(
  uuid, text, text, text, jsonb, text, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.gl_admin_bootstrap_once(
  uuid, text, text, text, jsonb, text, timestamptz
) TO service_role;
