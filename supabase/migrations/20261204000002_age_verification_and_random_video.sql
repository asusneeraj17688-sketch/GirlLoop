-- GirlLoop Migration 2: Age Verification, Random Video Chat (Adult-Only), & Moderation Controls
-- Safe & idempotent: extends existing schema without deleting or resetting any records.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS age_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS age_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS random_video_restricted boolean NOT NULL DEFAULT false;

-- 1. Random Video Chat Queue (adults only)
CREATE TABLE IF NOT EXISTS public.random_video_queue (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Random Video Chat Sessions (adults only)
CREATE TABLE IF NOT EXISTS public.random_video_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'connecting' CHECK (
    status IN ('connecting', 'connected', 'reconnecting', 'ended', 'failed')
  ),
  started_at timestamptz NOT NULL DEFAULT now(),
  connected_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer NOT NULL DEFAULT 0,
  end_reason text,
  caller_last_seen_at timestamptz NOT NULL DEFAULT now(),
  callee_last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT random_video_no_self CHECK (caller_id <> callee_id)
);

-- 3. Random Video Signaling
CREATE TABLE IF NOT EXISTS public.random_video_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.random_video_sessions(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  signal_type text NOT NULL CHECK (
    signal_type IN ('offer', 'answer', 'ice-candidate', 'renegotiate', 'media-state', 'hangup')
  ),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Age Correction / Support Requests
CREATE TABLE IF NOT EXISTS public.age_support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_age_group text NOT NULL CHECK (current_age_group IN ('teen', 'adult')),
  requested_age_group text NOT NULL CHECK (requested_age_group IN ('teen', 'adult')),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'rejected')),
  admin_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- 5. Extend app_calling_settings with Random Video & Moderation flags
ALTER TABLE public.app_calling_settings
  ADD COLUMN IF NOT EXISTS random_video_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS min_age integer NOT NULL DEFAULT 13,
  ADD COLUMN IF NOT EXISTS strict_age_separation boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS filter_offensive_language boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS block_strangers_links boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_restrict_threshold integer NOT NULL DEFAULT 3;

-- Helper: verify adult eligibility for Random Video Chat
CREATE OR REPLACE FUNCTION public.can_use_random_video(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid
      AND p.age_verified = true
      AND p.age_group = 'adult'
      AND p.is_banned = false
      AND p.call_restricted = false
      AND p.random_video_restricted = false
  )
  AND EXISTS (
    SELECT 1 FROM public.app_calling_settings s
    WHERE s.id = 1 AND s.random_video_enabled = true
  );
$$;

-- Enable RLS
ALTER TABLE public.random_video_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.random_video_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.random_video_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.age_support_requests ENABLE ROW LEVEL SECURITY;

-- Queue RLS: only eligible verified adults can join/manage their own queue entry
DROP POLICY IF EXISTS rvq_select ON public.random_video_queue;
CREATE POLICY rvq_select ON public.random_video_queue
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS rvq_insert ON public.random_video_queue;
CREATE POLICY rvq_insert ON public.random_video_queue
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.can_use_random_video(auth.uid()));

DROP POLICY IF EXISTS rvq_delete ON public.random_video_queue;
CREATE POLICY rvq_delete ON public.random_video_queue
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- Sessions RLS: only adult participants or admin
DROP POLICY IF EXISTS rvs_select ON public.random_video_sessions;
CREATE POLICY rvs_select ON public.random_video_sessions
  FOR SELECT TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS rvs_update ON public.random_video_sessions;
CREATE POLICY rvs_update ON public.random_video_sessions
  FOR UPDATE TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()));

-- Signals RLS: only active participants in the session
DROP POLICY IF EXISTS rvsig_select ON public.random_video_signals;
CREATE POLICY rvsig_select ON public.random_video_signals
  FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS rvsig_insert ON public.random_video_signals;
CREATE POLICY rvsig_insert ON public.random_video_signals
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.random_video_sessions s
      WHERE s.id = session_id
        AND (
          (s.caller_id = auth.uid() AND s.callee_id = recipient_id)
          OR (s.callee_id = auth.uid() AND s.caller_id = recipient_id)
        )
    )
  );

-- Age Support Requests RLS
DROP POLICY IF EXISTS age_req_select ON public.age_support_requests;
CREATE POLICY age_req_select ON public.age_support_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS age_req_insert ON public.age_support_requests;
CREATE POLICY age_req_insert ON public.age_support_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS age_req_update_admin ON public.age_support_requests;
CREATE POLICY age_req_update_admin ON public.age_support_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Enable Realtime on random video tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.random_video_sessions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.random_video_signals;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
