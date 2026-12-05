-- GirlLoop Migration: Optional Interests & Complete Real-Time Audio/Video Calling
-- Safe & idempotent: preserves existing tables and records, never resets data.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (interests are optional: default '{}', no minimum length constraint)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  username text UNIQUE,
  bio text NOT NULL DEFAULT '',
  avatar_url text,
  age_group text NOT NULL DEFAULT 'adult' CHECK (age_group IN ('teen', 'adult')),
  interests text[] NOT NULL DEFAULT '{}',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  call_restricted boolean NOT NULL DEFAULT false,
  is_banned boolean NOT NULL DEFAULT false,
  privacy_settings jsonb NOT NULL DEFAULT '{"dms":true,"online":false,"interests":true,"filter":true,"links":true}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS interests text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS call_restricted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS privacy_settings jsonb NOT NULL DEFAULT '{"dms":true,"online":false,"interests":true,"filter":true,"links":true}'::jsonb;

-- Ensure any legacy minimum-interests check constraint is removed without touching data
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%interests%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

-- 2. Friendships (accepted friends gate DMs and audio/video calls)
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friendships_no_self CHECK (requester_id <> addressee_id),
  CONSTRAINT friendships_pair_unique UNIQUE (requester_id, addressee_id)
);

-- 3. Blocked users
CREATE TABLE IF NOT EXISTS public.blocked_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blocked_no_self CHECK (blocker_id <> blocked_id),
  CONSTRAINT blocked_pair_unique UNIQUE (blocker_id, blocked_id)
);

-- 4. Direct messages (friends-only)
CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Call sessions
CREATE TABLE IF NOT EXISTS public.call_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_type text NOT NULL CHECK (call_type IN ('audio', 'video')),
  status text NOT NULL DEFAULT 'calling' CHECK (
    status IN ('calling', 'ringing', 'connecting', 'connected', 'reconnecting', 'declined', 'missed', 'busy', 'ended', 'failed')
  ),
  started_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer NOT NULL DEFAULT 0,
  end_reason text,
  caller_last_seen_at timestamptz NOT NULL DEFAULT now(),
  callee_last_seen_at timestamptz,
  CONSTRAINT call_no_self CHECK (caller_id <> callee_id)
);

-- 6. Call signaling messages (SDP offers/answers, ICE candidates, renegotiation)
CREATE TABLE IF NOT EXISTS public.call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  signal_type text NOT NULL CHECK (
    signal_type IN ('offer', 'answer', 'ice-candidate', 'ringing', 'renegotiate', 'media-state', 'hangup')
  ),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Call abuse reports
CREATE TABLE IF NOT EXISTS public.call_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_id uuid REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  call_type text CHECK (call_type IN ('audio', 'video')),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 120),
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'action_taken')),
  admin_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- 8. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Calling configuration (non-secret settings only; private TURN secrets live in env vars)
CREATE TABLE IF NOT EXISTS public.app_calling_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  audio_calling_enabled boolean NOT NULL DEFAULT true,
  video_calling_enabled boolean NOT NULL DEFAULT true,
  provider_mode text NOT NULL DEFAULT 'webrtc-stun-turn' CHECK (
    provider_mode IN ('webrtc-stun-only', 'webrtc-stun-turn', 'metered', 'twilio')
  ),
  stun_urls text[] NOT NULL DEFAULT ARRAY['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
  turn_urls text[] NOT NULL DEFAULT '{}',
  max_ring_seconds integer NOT NULL DEFAULT 35 CHECK (max_ring_seconds BETWEEN 15 AND 90),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

INSERT INTO public.app_calling_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Security helper functions
CREATE OR REPLACE FUNCTION public.is_admin(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = uid AND role = 'admin' AND is_banned = false
  );
$$;

CREATE OR REPLACE FUNCTION public.are_accepted_friends(u1 uuid, u2 uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE status = 'accepted'
      AND (
        (requester_id = u1 AND addressee_id = u2)
        OR (requester_id = u2 AND addressee_id = u1)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.are_blocked(u1 uuid, u2 uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.blocked_users
    WHERE (blocker_id = u1 AND blocked_id = u2)
       OR (blocker_id = u2 AND blocked_id = u1)
  );
$$;

CREATE OR REPLACE FUNCTION public.same_age_group(u1 uuid, u2 uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p1
    JOIN public.profiles p2 ON p1.age_group = p2.age_group
    WHERE p1.id = u1 AND p2.id = u2
  );
$$;

CREATE OR REPLACE FUNCTION public.can_call_user(caller uuid, callee uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT caller <> callee
    AND public.are_accepted_friends(caller, callee)
    AND public.same_age_group(caller, callee)
    AND NOT public.are_blocked(caller, callee)
    AND EXISTS (
      SELECT 1 FROM public.profiles p_caller
      WHERE p_caller.id = caller AND p_caller.is_banned = false AND p_caller.call_restricted = false
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p_callee
      WHERE p_callee.id = callee AND p_callee.is_banned = false AND p_callee.call_restricted = false
    );
$$;

-- Enable Row Level Security on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_calling_settings ENABLE ROW LEVEL SECURITY;

-- Profiles RLS: users read same age group (or own profile / admin), update own non-privileged fields
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_admin(auth.uid())
    OR (is_banned = false AND public.same_age_group(id, auth.uid()) AND NOT public.are_blocked(id, auth.uid()))
  );

DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND role = 'user' AND call_restricted = false AND is_banned = false);

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (
    public.is_admin(auth.uid())
    OR (
      id = auth.uid()
      AND role = (SELECT role FROM public.profiles WHERE id = auth.uid())
      AND call_restricted = (SELECT call_restricted FROM public.profiles WHERE id = auth.uid())
      AND is_banned = (SELECT is_banned FROM public.profiles WHERE id = auth.uid())
    )
  );

-- Friendships RLS: same age group only, involved users only
DROP POLICY IF EXISTS friendships_select ON public.friendships;
CREATE POLICY friendships_select ON public.friendships
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS friendships_insert ON public.friendships;
CREATE POLICY friendships_insert ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK (
    requester_id = auth.uid()
    AND public.same_age_group(requester_id, addressee_id)
    AND NOT public.are_blocked(requester_id, addressee_id)
  );

DROP POLICY IF EXISTS friendships_update ON public.friendships;
CREATE POLICY friendships_update ON public.friendships
  FOR UPDATE TO authenticated
  USING (addressee_id = auth.uid() OR requester_id = auth.uid())
  WITH CHECK (addressee_id = auth.uid() OR requester_id = auth.uid());

-- Blocked users RLS
DROP POLICY IF EXISTS blocked_select ON public.blocked_users;
CREATE POLICY blocked_select ON public.blocked_users
  FOR SELECT TO authenticated
  USING (blocker_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS blocked_insert ON public.blocked_users;
CREATE POLICY blocked_insert ON public.blocked_users
  FOR INSERT TO authenticated
  WITH CHECK (blocker_id = auth.uid());

DROP POLICY IF EXISTS blocked_delete ON public.blocked_users;
CREATE POLICY blocked_delete ON public.blocked_users
  FOR DELETE TO authenticated
  USING (blocker_id = auth.uid());

-- Direct messages RLS: accepted friends + same age group + not blocked
DROP POLICY IF EXISTS dm_select ON public.direct_messages;
CREATE POLICY dm_select ON public.direct_messages
  FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS dm_insert ON public.direct_messages;
CREATE POLICY dm_insert ON public.direct_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.are_accepted_friends(sender_id, recipient_id)
    AND public.same_age_group(sender_id, recipient_id)
    AND NOT public.are_blocked(sender_id, recipient_id)
  );

-- Call sessions RLS: strict friend + age group + block + restriction checks + admin settings toggle
DROP POLICY IF EXISTS calls_select ON public.call_sessions;
CREATE POLICY calls_select ON public.call_sessions
  FOR SELECT TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS calls_insert ON public.call_sessions;
CREATE POLICY calls_insert ON public.call_sessions
  FOR INSERT TO authenticated
  WITH CHECK (
    caller_id = auth.uid()
    AND public.can_call_user(caller_id, callee_id)
    AND EXISTS (
      SELECT 1 FROM public.app_calling_settings s
      WHERE s.id = 1
        AND ((call_type = 'audio' AND s.audio_calling_enabled = true)
          OR (call_type = 'video' AND s.video_calling_enabled = true))
    )
  );

DROP POLICY IF EXISTS calls_update ON public.call_sessions;
CREATE POLICY calls_update ON public.call_sessions
  FOR UPDATE TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (caller_id = auth.uid() OR callee_id = auth.uid() OR public.is_admin(auth.uid()));

-- Call signals RLS: only active participants of the call
DROP POLICY IF EXISTS signals_select ON public.call_signals;
CREATE POLICY signals_select ON public.call_signals
  FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS signals_insert ON public.call_signals;
CREATE POLICY signals_insert ON public.call_signals
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.call_sessions c
      WHERE c.id = call_id
        AND (
          (c.caller_id = auth.uid() AND c.callee_id = recipient_id)
          OR (c.callee_id = auth.uid() AND c.caller_id = recipient_id)
        )
    )
  );

-- Call reports RLS
DROP POLICY IF EXISTS reports_select ON public.call_reports;
CREATE POLICY reports_select ON public.call_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS reports_insert ON public.call_reports;
CREATE POLICY reports_insert ON public.call_reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_update_admin ON public.call_reports;
CREATE POLICY reports_update_admin ON public.call_reports
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Notifications RLS
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- App calling settings RLS: authenticated users can read feature flags, only admins can update
DROP POLICY IF EXISTS settings_select ON public.app_calling_settings;
CREATE POLICY settings_select ON public.app_calling_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS settings_update_admin ON public.app_calling_settings;
CREATE POLICY settings_update_admin ON public.app_calling_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Enable Realtime on call tables & messages & notifications
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.call_sessions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
