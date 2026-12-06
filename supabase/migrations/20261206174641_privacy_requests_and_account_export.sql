-- Minimal, private intake records for authenticated privacy requests.
-- The app server accesses this table with the Supabase service_role only.
create table if not exists public.girlloop_privacy_requests (
  id uuid primary key default gen_random_uuid(),
  app_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  request_type text not null
    check (request_type in ('access_export', 'deletion')),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'in_review', 'completed', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only one active request of each type per account; closed requests remain auditable.
create unique index if not exists girlloop_privacy_requests_one_active_idx
  on public.girlloop_privacy_requests (app_user_id, request_type)
  where app_user_id is not null and status in ('pending_review', 'in_review');

create index if not exists girlloop_privacy_requests_review_queue_idx
  on public.girlloop_privacy_requests (status, created_at asc);

create index if not exists girlloop_privacy_requests_account_history_idx
  on public.girlloop_privacy_requests (app_user_id, created_at desc)
  where app_user_id is not null;

alter table public.girlloop_privacy_requests enable row level security;
revoke all privileges on table public.girlloop_privacy_requests from public, anon, authenticated;
grant select, insert, update on table public.girlloop_privacy_requests to service_role;
