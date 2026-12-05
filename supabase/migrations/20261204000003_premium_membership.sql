-- GirlLoop Migration 3: ₹99/month Premium Membership, Payment Verification, Priority Support & Admin Controls
-- Safe & idempotent: preserves all existing profiles, records, and safety policies.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS premium_status text NOT NULL DEFAULT 'free'
    CHECK (premium_status IN ('free', 'pending', 'active', 'expired', 'revoked')),
  ADD COLUMN IF NOT EXISTS premium_activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS premium_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS premium_auto_renew boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS chat_theme text NOT NULL DEFAULT 'default'
    CHECK (chat_theme IN ('default', 'royal-gold', 'midnight-violet', 'aurora-blue')),
  ADD COLUMN IF NOT EXISTS profile_theme text NOT NULL DEFAULT 'default'
    CHECK (profile_theme IN ('default', 'gold-aura', 'velvet-purple', 'sapphire-glow')),
  ADD COLUMN IF NOT EXISTS preferred_languages text[] NOT NULL DEFAULT ARRAY['English']::text[];

-- 1. Singleton Admin-Managed Premium Settings (default ₹99/month)
CREATE TABLE IF NOT EXISTS public.premium_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  price_inr integer NOT NULL DEFAULT 99 CHECK (price_inr >= 1),
  duration_days integer NOT NULL DEFAULT 30 CHECK (duration_days BETWEEN 1 AND 365),
  upi_id text NOT NULL DEFAULT 'girlloop.pay@upi',
  payee_name text NOT NULL DEFAULT 'GirlLoop Membership',
  premium_enabled boolean NOT NULL DEFAULT true,
  feature_flags jsonb NOT NULL DEFAULT '{
    "advancedMatching": true,
    "interestConnections": true,
    "advancedFilters": true,
    "priorityConnections": true,
    "premiumBadge": true,
    "exclusiveChatThemes": true,
    "enhancedProfileCustomization": true,
    "prioritySupport": true
  }'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.premium_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 2. Payment Verification Requests (real UTR submission -> Admin verification)
CREATE TABLE IF NOT EXISTS public.premium_payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  utr_number text NOT NULL CHECK (char_length(utr_number) BETWEEN 10 AND 24),
  amount_inr integer NOT NULL CHECK (amount_inr >= 1),
  kind text NOT NULL DEFAULT 'subscription' CHECK (kind IN ('subscription', 'renewal')),
  payment_app text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_premium_requests_user ON public.premium_payment_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_premium_requests_status ON public.premium_payment_requests(status, created_at DESC);

-- 3. Priority / Membership Support Tickets
CREATE TABLE IF NOT EXISTS public.premium_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_priority boolean NOT NULL DEFAULT false,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 120),
  message text NOT NULL CHECK (char_length(message) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_reply text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Helper: check whether user has an active unexpired Premium membership
CREATE OR REPLACE FUNCTION public.has_active_premium(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid
      AND p.premium_status = 'active'
      AND p.premium_expires_at IS NOT NULL
      AND p.premium_expires_at > now()
      AND p.is_banned = false
  );
$$;

-- Enable RLS
ALTER TABLE public.premium_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_support_tickets ENABLE ROW LEVEL SECURITY;

-- Settings policies: authenticated read, admin write
DROP POLICY IF EXISTS ps_select ON public.premium_settings;
CREATE POLICY ps_select ON public.premium_settings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS ps_admin_update ON public.premium_settings;
CREATE POLICY ps_admin_update ON public.premium_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Payment requests policies: users create & read their own; admins read/review all
DROP POLICY IF EXISTS ppr_select ON public.premium_payment_requests;
CREATE POLICY ppr_select ON public.premium_payment_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS ppr_insert ON public.premium_payment_requests;
CREATE POLICY ppr_insert ON public.premium_payment_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ppr_admin_update ON public.premium_payment_requests;
CREATE POLICY ppr_admin_update ON public.premium_payment_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Support tickets policies
DROP POLICY IF EXISTS pst_select ON public.premium_support_tickets;
CREATE POLICY pst_select ON public.premium_support_tickets
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS pst_insert ON public.premium_support_tickets;
CREATE POLICY pst_insert ON public.premium_support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS pst_admin_update ON public.premium_support_tickets;
CREATE POLICY pst_admin_update ON public.premium_support_tickets
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));
