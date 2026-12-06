create index if not exists girlloop_privacy_requests_reviewed_by_idx
  on public.girlloop_privacy_requests (reviewed_by_user_id)
  where reviewed_by_user_id is not null;

create index if not exists girlloop_privacy_request_events_request_fk_idx
  on public.girlloop_privacy_request_events (privacy_request_id)
  where privacy_request_id is not null;
