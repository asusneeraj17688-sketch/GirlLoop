-- GirlLoop Super Admin Control Center, Voluntary Profile Identity, Notifications & Website Settings

-- 1. Extend profiles with voluntary profile identity (distinct from sexual orientation),
--    hierarchical RBAC roles, moderation lifecycle status, chat skip counter, and notification preferences.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_identity text
    CHECK (profile_identity IN ('male', 'female', 'transgender', 'non_binary', 'prefer_not_to_say', 'self_described')),
  ADD COLUMN IF NOT EXISTS profile_identity_custom text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS show_identity_on_profile boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'temp_blocked', 'banned')),
  ADD COLUMN IF NOT EXISTS suspended_until timestamptz,
  ADD COLUMN IF NOT EXISTS moderation_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS moderation_notes text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS chat_restricted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS group_restricted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS chat_skip_count integer NOT NULL DEFAULT 0 CHECK (chat_skip_count >= 0),
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{
    "directMessages": true,
    "friendRequests": true,
    "friendOnline": true,
    "groups": true,
    "premium": true,
    "wallet": true,
    "referrals": true,
    "reports": true,
    "announcements": true,
    "showMessagePreview": false
  }'::jsonb;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin', 'admin', 'moderator', 'support_agent', 'user'));

-- 2. Extend notifications table for full in-app notification coverage & clickable deep links
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS target_url text,
  ADD COLUMN IF NOT EXISTS sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (
    type IN (
      'missed_audio_call',
      'missed_video_call',
      'friend_request',
      'friend_accepted',
      'direct_message',
      'friend_online',
      'group_join',
      'group_invite',
      'premium_approved',
      'premium_expiring',
      'wallet_credit',
      'wallet_debit',
      'referral_reward',
      'report_reviewed',
      'announcement',
      'system',
      'moderation'
    )
  );

-- 3. Centralized Website Settings + Version History (for Edit / Save / Preview / Rollback)
CREATE TABLE IF NOT EXISTS public.website_settings (
  section text PRIMARY KEY,
  published_value jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.website_settings_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL REFERENCES public.website_settings(section) ON DELETE CASCADE,
  version integer NOT NULL,
  value jsonb NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by_label text NOT NULL DEFAULT 'Admin',
  change_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS website_settings_history_section_idx
  ON public.website_settings_history (section, version DESC);

-- Helper role checks (SECURITY DEFINER avoids infinite RLS recursion on profiles)
CREATE OR REPLACE FUNCTION public.is_girlloop_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('super_admin', 'admin')
      AND is_banned = false
      AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_girlloop_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
      AND is_banned = false
      AND account_status = 'active'
  );
$$;

ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public settings readable by all except sensitive bank secrets" ON public.website_settings;
CREATE POLICY "Public settings readable by all except sensitive bank secrets"
  ON public.website_settings FOR SELECT
  USING (section <> 'payments_bank' OR public.is_girlloop_admin());

DROP POLICY IF EXISTS "Admins manage website settings" ON public.website_settings;
CREATE POLICY "Admins manage website settings"
  ON public.website_settings FOR ALL
  USING (public.is_girlloop_admin())
  WITH CHECK (public.is_girlloop_admin());

DROP POLICY IF EXISTS "Admins view settings history" ON public.website_settings_history;
CREATE POLICY "Admins view settings history"
  ON public.website_settings_history FOR SELECT
  USING (public.is_girlloop_admin());

DROP POLICY IF EXISTS "Admins insert settings history" ON public.website_settings_history;
CREATE POLICY "Admins insert settings history"
  ON public.website_settings_history FOR INSERT
  WITH CHECK (public.is_girlloop_admin());

INSERT INTO public.website_settings (section, published_value)
VALUES
  ('branding', '{"appName":"GirlLoop","tagline":"Safe conversations, voice & video calling, and real friendships.","footerText":"GirlLoop · Built for safe conversations and real friendships.","contactEmail":"support@girlloop.app","primaryColor":"#2563eb","secondaryColor":"#6d28d9","buttonColor":"#2563eb","accentColor":"#60a5fa"}'::jsonb),
  ('chat_experience', '{"skipMessagesEnabled":true,"skipMessagesRotation":"random","skipDurationMs":3200,"skipMessages":["Keep exploring! Your next connection might be someone who shares your interests."],"promoEnabled":true,"promoEveryNSkips":5,"promoTitle":"Looking for more personalized connections?","promoBody":"Upgrade to GirlLoop Premium to unlock advanced interest discovery, matching preferences, and priority placement."}'::jsonb),
  ('referral_config', '{"enabled":true,"rewardAmountInr":20}'::jsonb),
  ('group_config', '{"officialEntryFeeInr":15,"userCreationFeeInr":10,"maxUserEntryFeeInr":10,"allowUserGroupCreation":true}'::jsonb),
  ('download_maintenance', '{"maintenanceMode":false,"maintenanceMessage":"GirlLoop is undergoing scheduled maintenance. Please check back shortly.","androidAppEnabled":true}'::jsonb)
ON CONFLICT (section) DO NOTHING;
