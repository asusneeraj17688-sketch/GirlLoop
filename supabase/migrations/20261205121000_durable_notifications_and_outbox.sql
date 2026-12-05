-- Durable in-app notifications and transactional delivery outbox.
-- All reads/writes are server-only through the Supabase service-role client.
-- Do not add browser-role policies to these tables.

create table if not exists public.girlloop_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  notification_type text not null check (notification_type in (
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
  )),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  target_url text check (target_url is null or (
    left(target_url, 1) = '/'
    and left(target_url, 2) <> '//'
    and char_length(target_url) <= 2048
  )),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists girlloop_notifications_recipient_history_idx
  on public.girlloop_notifications (recipient_user_id, created_at desc, id desc);
create index if not exists girlloop_notifications_unread_idx
  on public.girlloop_notifications (recipient_user_id, created_at desc)
  where read_at is null;

create table if not exists public.girlloop_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  event_type text not null check (char_length(btrim(event_type)) between 1 and 80),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  dedupe_key text not null unique
    check (char_length(btrim(dedupe_key)) between 1 and 200),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'delivered', 'failed')),
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 100),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  delivered_at timestamptz,
  last_error_code text check (last_error_code is null or char_length(last_error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint girlloop_notification_outbox_delivery_state check (
    (status = 'delivered' and delivered_at is not null)
    or (status <> 'delivered' and delivered_at is null)
  )
);

create index if not exists girlloop_notification_outbox_ready_idx
  on public.girlloop_notification_outbox (available_at, created_at)
  where status in ('pending', 'failed');
create index if not exists girlloop_notification_outbox_recipient_idx
  on public.girlloop_notification_outbox (recipient_user_id, created_at desc);

alter table public.girlloop_notifications enable row level security;
alter table public.girlloop_notification_outbox enable row level security;

revoke all on public.girlloop_notifications from public, anon, authenticated;
revoke all on public.girlloop_notification_outbox from public, anon, authenticated;
grant all on public.girlloop_notifications to service_role;
grant all on public.girlloop_notification_outbox to service_role;
