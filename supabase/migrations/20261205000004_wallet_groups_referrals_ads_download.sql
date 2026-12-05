-- GirlLoop Extension: Wallet Ledger, Payment Orders/Webhooks, Premium & User Groups,
-- Referrals, Real Active User Analytics, Advertisements, App Download Settings, and Admin Audit Logs.
-- Safe to run idempotently on Supabase Postgres.

-- 1. Profile and Premium Settings extensions
alter table if exists public.profiles
  add column if not exists referral_code text,
  add column if not exists referred_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists last_active_at timestamptz not null default now(),
  add column if not exists preferred_match_gender text not null default 'any',
  add column if not exists preferred_match_age_range text not null default 'any';

create unique index if not exists idx_profiles_referral_code_unique
  on public.profiles (referral_code)
  where referral_code is not null;

create index if not exists idx_profiles_last_active_at
  on public.profiles (last_active_at desc);

alter table if exists public.premium_settings
  add column if not exists qr_image_url text;

-- 2. Server-authoritative Wallets & Ledger
create table if not exists public.wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance_inr numeric(12, 2) not null default 0 check (balance_inr >= 0),
  total_credited_inr numeric(12, 2) not null default 0 check (total_credited_inr >= 0),
  total_debited_inr numeric(12, 2) not null default 0 check (total_debited_inr >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('credit', 'debit', 'refund')),
  purpose text not null check (
    purpose in ('topup_gateway', 'topup_upi', 'premium_purchase', 'group_entry', 'group_creation', 'referral_reward', 'admin_adjustment', 'refund')
  ),
  amount_inr numeric(12, 2) not null check (amount_inr > 0),
  status text not null check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  reference_id text not null,
  idempotency_key text,
  utr_number text,
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_wallet_tx_reference_unique
  on public.wallet_transactions (reference_id);

create unique index if not exists idx_wallet_tx_idempotency_unique
  on public.wallet_transactions (idempotency_key)
  where idempotency_key is not null;

create unique index if not exists idx_wallet_tx_utr_unique
  on public.wallet_transactions (utr_number)
  where utr_number is not null and status in ('pending', 'succeeded');

create index if not exists idx_wallet_tx_user_created
  on public.wallet_transactions (user_id, created_at desc);

-- 3. Payment Orders & Verified Webhook Events (anti-replay)
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('test_gateway', 'upi_manual')),
  purpose text not null check (purpose in ('wallet_topup', 'premium_subscription')),
  amount_inr numeric(12, 2) not null check (amount_inr >= 99),
  currency text not null default 'INR',
  status text not null check (status in ('created', 'pending_verification', 'paid', 'failed', 'refunded')),
  provider_order_id text not null unique,
  provider_payment_id text,
  utr_number text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_webhook_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now()
);

-- 4. Atomic Wallet Credit/Debit SQL RPC (never trusts client balance)
create or replace function public.apply_wallet_ledger_entry(
  p_user_id uuid,
  p_kind text,
  p_purpose text,
  p_amount_inr numeric,
  p_reference_id text,
  p_idempotency_key text default null,
  p_description text default '',
  p_metadata jsonb default '{}'::jsonb
)
returns table (
  transaction_id uuid,
  new_balance_inr numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_tx uuid;
  v_balance numeric(12,2);
  v_tx_id uuid;
begin
  if p_amount_inr is null or p_amount_inr <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  if p_idempotency_key is not null then
    select id into v_existing_tx
    from public.wallet_transactions
    where idempotency_key = p_idempotency_key;
    if v_existing_tx is not null then
      select balance_inr into v_balance from public.wallets where user_id = p_user_id;
      return query select v_existing_tx, coalesce(v_balance, 0);
      return;
    end if;
  end if;

  insert into public.wallets (user_id, balance_inr)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select balance_inr into v_balance
  from public.wallets
  where user_id = p_user_id
  for update;

  if p_kind = 'debit' then
    if v_balance < p_amount_inr then
      raise exception 'INSUFFICIENT_BALANCE';
    end if;
    update public.wallets
    set balance_inr = balance_inr - p_amount_inr,
        total_debited_inr = total_debited_inr + p_amount_inr,
        updated_at = now()
    where user_id = p_user_id
    returning balance_inr into v_balance;
  elsif p_kind in ('credit', 'refund') then
    update public.wallets
    set balance_inr = balance_inr + p_amount_inr,
        total_credited_inr = total_credited_inr + p_amount_inr,
        updated_at = now()
    where user_id = p_user_id
    returning balance_inr into v_balance;
  else
    raise exception 'INVALID_KIND';
  end if;

  insert into public.wallet_transactions (
    user_id, kind, purpose, amount_inr, status, reference_id, idempotency_key, description, metadata
  ) values (
    p_user_id, p_kind, p_purpose, p_amount_inr, 'succeeded', p_reference_id, p_idempotency_key, p_description, p_metadata
  ) returning id into v_tx_id;

  return query select v_tx_id, v_balance;
end;
$$;

-- 5. Premium Official Groups & User-Created Groups
create table if not exists public.premium_groups (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  name text not null,
  description text not null,
  category text not null,
  cover_image_url text,
  rules text[] not null default array[]::text[],
  is_official boolean not null default false,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  entry_fee_inr numeric(10, 2) not null default 15 check (entry_fee_inr >= 0),
  creation_fee_inr numeric(10, 2) not null default 0 check (creation_fee_inr >= 0 and creation_fee_inr <= 10),
  owner_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'pending_review', 'suspended', 'deleted')),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.group_memberships (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.premium_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  age_space text not null check (age_space in ('teen', 'adult')),
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'active' check (status in ('active', 'pending', 'declined', 'removed', 'left')),
  paid_fee_inr numeric(10, 2) not null default 0,
  wallet_tx_id uuid references public.wallet_transactions(id) on delete set null,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists idx_group_memberships_user on public.group_memberships (user_id, status);
create index if not exists idx_group_memberships_group on public.group_memberships (group_id, status, age_space);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.premium_groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  age_space text not null check (age_space in ('teen', 'adult')),
  body text not null,
  deleted_by uuid references public.profiles(id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_group_messages_group_space_time
  on public.group_messages (group_id, age_space, created_at desc);

create table if not exists public.group_reports (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.premium_groups(id) on delete cascade,
  message_id uuid references public.group_messages(id) on delete set null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text not null default '',
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Seed 5 official ₹15 groups idempotently
insert into public.premium_groups (slug, name, description, category, is_official, visibility, entry_fee_inr, rules, status, is_enabled)
values
  ('girls-community', 'Girls Community', 'Verified supportive circle for conversations, self-care, friendships, and safe community vibes.', 'Community', true, 'public', 15, array['Respect everyone and keep spaces welcoming', 'Never share private contact details or pressure peers', 'Zero harassment or hate speech'], 'active', true),
  ('gaming-community', 'Gaming Community', 'Squad up, talk RPGs, cozy sims, esports, and casual co-op sessions.', 'Gaming', true, 'public', 15, array['Keep squad invites safe and friendly', 'No toxic trash talk or cheating links', 'Use spoiler tags for new releases'], 'active', true),
  ('music-entertainment', 'Music & Entertainment', 'Share playlists, concerts, films, K-pop releases, and late-night soundtracks.', 'Entertainment', true, 'public', 15, array['Share music & movie picks respectfully', 'No pirated streams or suspicious links', 'Celebrate diverse tastes'], 'active', true),
  ('coding-technology', 'Coding & Technology', 'Build apps, trade debugging tips, learn UI design, and explore tech careers.', 'Technology', true, 'public', 15, array['Keep advice constructive for beginners', 'No malicious scripts or phishing links', 'Credit open-source creators'], 'active', true),
  ('study-learning', 'Study & Learning', 'Co-study accountability, exam prep, language practice, and productivity tips.', 'Education', true, 'public', 15, array['Keep rooms focused and encouraging', 'Never trade exam answers or cheating services', 'Stay kind during study sprints'], 'active', true)
on conflict (slug) do nothing;

-- 6. Referral & ₹20 Reward System (Anti-fraud unique per referred user)
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references public.profiles(id) on delete cascade,
  referred_user_id uuid not null references public.profiles(id) on delete cascade unique,
  referral_code text not null,
  status text not null default 'pending' check (status in ('pending', 'qualified', 'rewarded', 'reversed', 'rejected')),
  reward_amount_inr numeric(10, 2) not null default 20,
  qualifying_payment_ref text,
  wallet_tx_id uuid references public.wallet_transactions(id) on delete set null,
  reversed_reason text,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  reversed_at timestamptz,
  check (referrer_user_id <> referred_user_id)
);

-- 7. Advertisements & Settings
create table if not exists public.ad_settings (
  id integer primary key default 1 check (id = 1),
  ads_enabled boolean not null default true,
  provider_mode text not null default 'custom_sponsor' check (provider_mode in ('custom_sponsor', 'adsense_env', 'gam_env')),
  updated_at timestamptz not null default now()
);

insert into public.ad_settings (id, ads_enabled, provider_mode)
values (1, true, 'custom_sponsor')
on conflict (id) do nothing;

create table if not exists public.ad_placements (
  id uuid primary key default gen_random_uuid(),
  slot text not null check (slot in ('homepage_banner', 'dashboard_card', 'groups_page')),
  title text not null,
  description text not null,
  cta_label text not null default 'Learn more',
  target_url text not null,
  image_url text,
  provider_placement_id text,
  audience text not null default 'all_safe' check (audience in ('all_safe', 'adult_only')),
  is_enabled boolean not null default true,
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. App Download Settings
create table if not exists public.app_download_settings (
  id integer primary key default 1 check (id = 1),
  version text not null default '1.0.0',
  release_notes text not null default 'Official GirlLoop Android release with fast voice, video, wallet & communities.',
  install_instructions text not null default 'Download from the verified store link or scan the QR code on your Android device.',
  announcement text not null default 'Android APK & Play Store release coming soon.',
  download_url text,
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.app_download_settings (id)
values (1)
on conflict (id) do nothing;

-- 9. Admin Audit Logs
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.profiles(id) on delete set null,
  admin_label text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created
  on public.admin_audit_logs (created_at desc);

-- 10. Row-Level Security Policies
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payment_orders enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.premium_groups enable row level security;
alter table public.group_memberships enable row level security;
alter table public.group_messages enable row level security;
alter table public.group_reports enable row level security;
alter table public.referrals enable row level security;
alter table public.ad_settings enable row level security;
alter table public.ad_placements enable row level security;
alter table public.app_download_settings enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Read policies (writes go through server service role or atomic RPC)
drop policy if exists "Users read own wallet" on public.wallets;
create policy "Users read own wallet" on public.wallets
  for select using (auth.uid() = user_id);

drop policy if exists "Users read own wallet tx" on public.wallet_transactions;
create policy "Users read own wallet tx" on public.wallet_transactions
  for select using (auth.uid() = user_id);

drop policy if exists "Users read own orders" on public.payment_orders;
create policy "Users read own orders" on public.payment_orders
  for select using (auth.uid() = user_id);

drop policy if exists "Anyone reads active groups" on public.premium_groups;
create policy "Anyone reads active groups" on public.premium_groups
  for select using (status = 'active' and is_enabled = true);

drop policy if exists "Users read own memberships" on public.group_memberships;
create policy "Users read own memberships" on public.group_memberships
  for select using (auth.uid() = user_id);

drop policy if exists "Members read age-isolated group messages" on public.group_messages;
create policy "Members read age-isolated group messages" on public.group_messages
  for select using (
    deleted_at is null
    and exists (
      select 1 from public.group_memberships gm
      where gm.group_id = group_messages.group_id
        and gm.user_id = auth.uid()
        and gm.status = 'active'
        and gm.age_space = group_messages.age_space
    )
  );

drop policy if exists "Users read own referrals" on public.referrals;
create policy "Users read own referrals" on public.referrals
  for select using (auth.uid() = referrer_user_id or auth.uid() = referred_user_id);

drop policy if exists "Public reads ad settings" on public.ad_settings;
create policy "Public reads ad settings" on public.ad_settings
  for select using (true);

drop policy if exists "Public reads active ad placements" on public.ad_placements;
create policy "Public reads active ad placements" on public.ad_placements
  for select using (is_enabled = true);

drop policy if exists "Public reads app download settings" on public.app_download_settings;
create policy "Public reads app download settings" on public.app_download_settings
  for select using (true);
