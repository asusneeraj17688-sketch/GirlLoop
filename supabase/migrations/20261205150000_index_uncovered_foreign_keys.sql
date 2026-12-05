-- Cover the foreign keys highlighted by Supabase's database performance advisor.
-- These indexes are additive and do not alter RLS or grant browser-role access.
create index if not exists girlloop_group_messages_deleted_by_user_idx
  on public.girlloop_group_messages (deleted_by_user_id);

create index if not exists girlloop_group_messages_sender_user_idx
  on public.girlloop_group_messages (sender_user_id);

create index if not exists girlloop_group_reports_message_idx
  on public.girlloop_group_reports (message_id);

create index if not exists girlloop_group_reports_reporter_user_idx
  on public.girlloop_group_reports (reporter_user_id);

create index if not exists girlloop_group_reports_reviewed_by_user_idx
  on public.girlloop_group_reports (reviewed_by_user_id);

create index if not exists girlloop_wallet_ledger_request_idx
  on public.girlloop_wallet_ledger (request_id);
