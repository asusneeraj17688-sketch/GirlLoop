-- Durable app accounts and sessions for the existing server-side auth flow.
-- Password hashes and session token hashes are never exposed to browser roles.

create table if not exists public.girlloop_app_accounts (
  app_user_id uuid primary key,
  email text unique,
  username text not null,
  password_hash text,
  is_guest boolean not null default false,
  profile_data jsonb not null check (jsonb_typeof(profile_data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint girlloop_app_accounts_email_normalized
    check (email is null or email = lower(btrim(email))),
  constraint girlloop_app_accounts_identity_shape
    check (
      (is_guest and email is null and password_hash is null)
      or
      (not is_guest and email is not null and password_hash is not null and char_length(password_hash) > 0)
    ),
  constraint girlloop_app_accounts_profile_id_matches
    check (profile_data->>'id' = app_user_id::text)
);

create index if not exists girlloop_app_accounts_username_idx
  on public.girlloop_app_accounts (lower(username));
create index if not exists girlloop_app_accounts_updated_idx
  on public.girlloop_app_accounts (updated_at desc);

create table if not exists public.girlloop_app_sessions (
  token_hash text primary key
    check (token_hash ~ '^[a-f0-9]{64}$'),
  app_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists girlloop_app_sessions_user_idx
  on public.girlloop_app_sessions (app_user_id, expires_at desc);
create index if not exists girlloop_app_sessions_expiry_idx
  on public.girlloop_app_sessions (expires_at);

alter table public.girlloop_app_accounts enable row level security;
alter table public.girlloop_app_sessions enable row level security;

revoke all on public.girlloop_app_accounts from public, anon, authenticated;
revoke all on public.girlloop_app_sessions from public, anon, authenticated;
grant all on public.girlloop_app_accounts to service_role;
grant all on public.girlloop_app_sessions to service_role;
