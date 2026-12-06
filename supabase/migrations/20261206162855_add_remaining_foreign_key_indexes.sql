-- Add indexes for the four remaining foreign-key columns flagged by Supabase.
-- Additive only: no RLS, grants, data, or application behavior is changed.
-- These staging tables are currently empty; keep the migration transactional.

create index if not exists girlloop_referrals_reward_ledger_id_idx
  on public.girlloop_referrals (reward_ledger_id);

create index if not exists girlloop_referrals_reversal_ledger_id_idx
  on public.girlloop_referrals (reversal_ledger_id);

create index if not exists girlloop_website_settings_updated_by_user_id_idx
  on public.girlloop_website_settings (updated_by_user_id);

create index if not exists girlloop_website_settings_history_changed_by_user_id_idx
  on public.girlloop_website_settings_history (changed_by_user_id);
