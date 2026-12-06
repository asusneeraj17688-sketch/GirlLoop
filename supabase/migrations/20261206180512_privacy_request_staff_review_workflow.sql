-- Add a staff-only triage queue for privacy requests.
-- This workflow records review ownership and escalation only; it never exports
-- additional data, marks a request fulfilled, or deletes/anonymizes an account.

alter table public.girlloop_privacy_requests
  add column assigned_to_user_id uuid
    references public.girlloop_app_accounts(app_user_id) on delete set null,
  add column reviewed_by_user_id uuid
    references public.girlloop_app_accounts(app_user_id) on delete set null,
  add column review_reason_code text,
  add column reviewed_at timestamptz;

alter table public.girlloop_privacy_requests
  drop constraint girlloop_privacy_requests_status_check;

alter table public.girlloop_privacy_requests
  add constraint girlloop_privacy_requests_status_check
  check (
    status in (
      'pending_review',
      'in_review',
      'awaiting_external_action',
      'completed',
      'rejected'
    )
  );

alter table public.girlloop_privacy_requests
  add constraint girlloop_privacy_requests_review_reason_check
  check (
    review_reason_code is null
    or review_reason_code in (
      'identity_verification_required',
      'retention_policy_review_required',
      'legal_hold_review_required',
      'external_fulfillment_required'
    )
  );

drop index if exists public.girlloop_privacy_requests_one_active_idx;

create unique index girlloop_privacy_requests_one_active_idx
  on public.girlloop_privacy_requests (app_user_id, request_type)
  where app_user_id is not null
    and status in ('pending_review', 'in_review', 'awaiting_external_action');

create index girlloop_privacy_requests_assignment_idx
  on public.girlloop_privacy_requests (assigned_to_user_id, status, updated_at desc)
  where assigned_to_user_id is not null;

create table public.girlloop_privacy_request_events (
  id uuid primary key default gen_random_uuid(),
  privacy_request_id uuid
    references public.girlloop_privacy_requests(id) on delete set null,
  request_id_snapshot uuid not null,
  requester_user_id_snapshot uuid,
  request_type text not null
    check (request_type in ('access_export', 'deletion')),
  action text not null
    check (action in ('claim', 'release', 'resume', 'await_external_action')),
  from_status text not null
    check (
      from_status in (
        'pending_review',
        'in_review',
        'awaiting_external_action',
        'completed',
        'rejected'
      )
    ),
  to_status text not null
    check (
      to_status in (
        'pending_review',
        'in_review',
        'awaiting_external_action',
        'completed',
        'rejected'
      )
    ),
  actor_user_id uuid
    references public.girlloop_app_accounts(app_user_id) on delete set null,
  reason_code text
    check (
      reason_code is null
      or reason_code in (
        'identity_verification_required',
        'retention_policy_review_required',
        'legal_hold_review_required',
        'external_fulfillment_required'
      )
    ),
  created_at timestamptz not null default now()
);

create index girlloop_privacy_request_events_history_idx
  on public.girlloop_privacy_request_events (request_id_snapshot, created_at desc);

create index girlloop_privacy_request_events_actor_idx
  on public.girlloop_privacy_request_events (actor_user_id, created_at desc)
  where actor_user_id is not null;

alter table public.girlloop_privacy_request_events enable row level security;
revoke all privileges on table public.girlloop_privacy_request_events
  from public, anon, authenticated;
grant select, insert on table public.girlloop_privacy_request_events to service_role;

create or replace function public.gl_privacy_request_review(
  p_request_id uuid,
  p_actor_user_id uuid,
  p_action text,
  p_reason_code text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor_profile jsonb;
  v_request public.girlloop_privacy_requests;
  v_previous_status text;
  v_next_status text;
  v_reason_code text := nullif(btrim(coalesce(p_reason_code, '')), '');
begin
  if p_request_id is null or p_actor_user_id is null then
    raise exception using errcode = '22023',
      message = 'A valid privacy request and reviewer are required.';
  end if;

  if p_action is null
    or p_action not in ('claim', 'release', 'resume', 'await_external_action') then
    raise exception using errcode = '22023', message = 'Invalid privacy review action.';
  end if;

  if v_reason_code is not null and v_reason_code not in (
    'identity_verification_required',
    'retention_policy_review_required',
    'legal_hold_review_required',
    'external_fulfillment_required'
  ) then
    raise exception using errcode = '22023', message = 'Invalid privacy review reason.';
  end if;

  if p_action = 'await_external_action' and v_reason_code is null then
    raise exception using errcode = '22023',
      message = 'Choose why this request needs external review.';
  end if;

  if p_action <> 'await_external_action' and v_reason_code is not null then
    raise exception using errcode = '22023',
      message = 'A review reason is only accepted when escalating externally.';
  end if;

  select profile_data into v_actor_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id
  for update;

  if v_actor_profile is null
    or coalesce(v_actor_profile->>'role', 'user') not in ('admin', 'super_admin')
    or coalesce((v_actor_profile->>'isBanned')::boolean, false)
    or coalesce(v_actor_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501',
      message = 'Privacy operations are restricted to active administrators.';
  end if;

  select * into v_request
  from public.girlloop_privacy_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Privacy request not found.';
  end if;

  if v_request.status in ('completed', 'rejected') then
    raise exception using errcode = '55000',
      message = 'This privacy request is already closed.';
  end if;

  v_previous_status := v_request.status;

  if p_action = 'claim' then
    if v_request.status <> 'pending_review'
      or v_request.assigned_to_user_id is not null then
      raise exception using errcode = '55000',
        message = 'This request is already assigned or is not awaiting review.';
    end if;
    v_next_status := 'in_review';

    update public.girlloop_privacy_requests
    set status = v_next_status,
        assigned_to_user_id = p_actor_user_id,
        reviewed_by_user_id = p_actor_user_id,
        review_reason_code = null,
        reviewed_at = now(),
        updated_at = now()
    where id = p_request_id
    returning * into v_request;

  elsif p_action = 'release' then
    if v_request.status <> 'in_review'
      or v_request.assigned_to_user_id is distinct from p_actor_user_id then
      raise exception using errcode = '42501',
        message = 'Only the assigned reviewer can release this request.';
    end if;
    v_next_status := 'pending_review';

    update public.girlloop_privacy_requests
    set status = v_next_status,
        assigned_to_user_id = null,
        reviewed_by_user_id = p_actor_user_id,
        review_reason_code = null,
        reviewed_at = now(),
        updated_at = now()
    where id = p_request_id
    returning * into v_request;

  elsif p_action = 'resume' then
    if v_request.status <> 'awaiting_external_action'
      or v_request.assigned_to_user_id is distinct from p_actor_user_id then
      raise exception using errcode = '42501',
        message = 'Only the assigned reviewer can resume this request.';
    end if;
    v_next_status := 'in_review';

    update public.girlloop_privacy_requests
    set status = v_next_status,
        reviewed_by_user_id = p_actor_user_id,
        review_reason_code = null,
        reviewed_at = now(),
        updated_at = now()
    where id = p_request_id
    returning * into v_request;

  else
    if v_request.status <> 'in_review'
      or v_request.assigned_to_user_id is distinct from p_actor_user_id then
      raise exception using errcode = '42501',
        message = 'Only the assigned reviewer can escalate this request.';
    end if;
    v_next_status := 'awaiting_external_action';

    update public.girlloop_privacy_requests
    set status = v_next_status,
        reviewed_by_user_id = p_actor_user_id,
        review_reason_code = v_reason_code,
        reviewed_at = now(),
        updated_at = now()
    where id = p_request_id
    returning * into v_request;
  end if;

  insert into public.girlloop_privacy_request_events (
    privacy_request_id,
    request_id_snapshot,
    requester_user_id_snapshot,
    request_type,
    action,
    from_status,
    to_status,
    actor_user_id,
    reason_code
  ) values (
    v_request.id,
    v_request.id,
    v_request.app_user_id,
    v_request.request_type,
    p_action,
    v_previous_status,
    v_next_status,
    p_actor_user_id,
    v_reason_code
  );

  return to_jsonb(v_request);
end;
$function$;

revoke all on function public.gl_privacy_request_review(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.gl_privacy_request_review(uuid, uuid, text, text)
  to service_role;
