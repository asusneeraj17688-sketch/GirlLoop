-- Durable friend-call timeouts and stale-heartbeat cleanup.
-- Match the existing in-memory call lifecycle, but make cleanup survive restarts.

alter table public.girlloop_call_sessions
  add column if not exists ring_timeout_seconds integer not null default 35
  check (ring_timeout_seconds between 15 and 90);

create or replace function public.gl_call_start(
  p_caller_user_id uuid,
  p_callee_user_id uuid,
  p_call_type text,
  p_ring_timeout_seconds integer
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_locked integer := 0;
  v_call public.girlloop_call_sessions;
begin
  if p_caller_user_id is null or p_callee_user_id is null
    or p_caller_user_id = p_callee_user_id then
    raise exception using errcode = '22023', message = 'Choose another account to call.';
  end if;

  if p_call_type not in ('audio', 'video') then
    raise exception using errcode = '22023', message = 'Call type must be audio or video.';
  end if;

  if p_ring_timeout_seconds is null or p_ring_timeout_seconds < 15 or p_ring_timeout_seconds > 90 then
    raise exception using errcode = '22023', message = 'Ring timeout must be between 15 and 90 seconds.';
  end if;

  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (p_caller_user_id, p_callee_user_id)
  order by app_user_id
  for update;
  get diagnostics v_locked = row_count;

  if v_locked <> 2 then
    raise exception using errcode = 'P0002', message = 'Friend account not found.';
  end if;

  if not public.gl_call_pair_authorized(p_caller_user_id, p_callee_user_id) then
    raise exception using errcode = '42501',
      message = 'Calls require an active, accepted friend in the same age group.';
  end if;

  if exists (
    select 1
    from public.girlloop_call_sessions c
    where c.status in ('calling','ringing','connecting','connected','reconnecting')
      and (
        c.caller_user_id in (p_caller_user_id, p_callee_user_id)
        or c.callee_user_id in (p_caller_user_id, p_callee_user_id)
      )
  ) then
    raise exception using errcode = '55000', message = 'One of the participants already has an active call.';
  end if;

  insert into public.girlloop_call_sessions (
    caller_user_id,
    callee_user_id,
    call_type,
    status,
    ring_timeout_seconds
  )
  values (
    p_caller_user_id,
    p_callee_user_id,
    p_call_type,
    'calling',
    p_ring_timeout_seconds
  )
  returning * into v_call;

  return to_jsonb(v_call);
end;
$function$;

-- Keep the prior three-argument RPC available to older application instances
-- while they are being replaced during a rolling deploy.
create or replace function public.gl_call_start(
  p_caller_user_id uuid,
  p_callee_user_id uuid,
  p_call_type text
) returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select public.gl_call_start(
    p_caller_user_id,
    p_callee_user_id,
    p_call_type,
    35
  );
$function$;

-- Mark timed-out ringing calls as missed, and calls with a silent participant
-- as failed. Lock participant accounts first, then the call row, matching the
-- lock order used by call start/transitions and social-safety triggers.
create or replace function public.gl_call_cleanup_stale_sessions(
  p_user_id uuid default null,
  p_limit integer default 200
) returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_candidate record;
  v_call public.girlloop_call_sessions;
  v_locked integer;
  v_caller_name text;
  v_ended integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception using errcode = '22023', message = 'Cleanup limit must be between 1 and 500.';
  end if;

  for v_candidate in
    select c.id, c.caller_user_id, c.callee_user_id
    from public.girlloop_call_sessions c
    where c.status in ('calling','ringing','connecting','connected','reconnecting')
      and (
        p_user_id is null
        or c.caller_user_id = p_user_id
        or c.callee_user_id = p_user_id
      )
      and (
        (
          c.status in ('calling','ringing')
          and c.started_at + make_interval(secs => c.ring_timeout_seconds) <= now()
        )
        or
        (
          c.status in ('connecting','connected','reconnecting')
          and (
            c.caller_last_seen_at <= now() - interval '45 seconds'
            or coalesce(c.callee_last_seen_at, '-infinity'::timestamptz)
              <= now() - interval '45 seconds'
          )
        )
      )
    order by c.updated_at asc
    limit p_limit
  loop
    perform 1
    from public.girlloop_app_accounts a
    where a.app_user_id in (v_candidate.caller_user_id, v_candidate.callee_user_id)
    order by a.app_user_id
    for update;
    get diagnostics v_locked = row_count;

    if v_locked <> 2 then
      continue;
    end if;

    select c.* into v_call
    from public.girlloop_call_sessions c
    where c.id = v_candidate.id
    for update skip locked;

    if not found then
      continue;
    end if;

    if v_call.status in ('calling','ringing')
      and v_call.started_at + make_interval(secs => v_call.ring_timeout_seconds) <= now() then

      update public.girlloop_call_sessions
      set status = 'missed',
          ended_at = now(),
          duration_seconds = 0,
          end_reason = 'ring_timeout',
          updated_at = now()
      where id = v_call.id;

      select coalesce(nullif(a.profile_data ->> 'username', ''), 'A friend')
        into v_caller_name
      from public.girlloop_app_accounts a
      where a.app_user_id = v_call.caller_user_id;

      begin
        perform public.gl_notification_create(
          v_call.callee_user_id,
          case when v_call.call_type = 'video'
            then 'missed_video_call'
            else 'missed_audio_call'
          end,
          'Missed ' || v_call.call_type || ' call',
          'You missed a ' || v_call.call_type || ' call from ' || coalesce(v_caller_name, 'A friend') || '.',
          null,
          jsonb_build_object(
            'callId', v_call.id,
            'callerId', v_call.caller_user_id,
            'callType', v_call.call_type
          ),
          'missed-call:' || v_call.id::text
        );
      exception when others then
        raise warning 'Persistent missed-call notification failed (%).', SQLSTATE;
      end;

      v_ended := v_ended + 1;

    elsif v_call.status in ('connecting','connected','reconnecting')
      and (
        v_call.caller_last_seen_at <= now() - interval '45 seconds'
        or coalesce(v_call.callee_last_seen_at, '-infinity'::timestamptz)
          <= now() - interval '45 seconds'
      ) then

      update public.girlloop_call_sessions
      set status = 'failed',
          ended_at = now(),
          duration_seconds = case
            when answered_at is null then 0
            else greatest(1, floor(extract(epoch from (now() - answered_at)))::integer)
          end,
          end_reason = 'abandoned_session_cleanup',
          updated_at = now()
      where id = v_call.id;

      v_ended := v_ended + 1;
    end if;
  end loop;

  return v_ended;
end;
$function$;

-- A stale call is also expired on the next authenticated transition, so a
-- heartbeat cannot revive a session that should already have been closed.
create or replace function public.gl_call_transition(
  p_actor_user_id uuid,
  p_call_id uuid,
  p_action text,
  p_end_reason text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_caller_user_id uuid;
  v_callee_user_id uuid;
  v_locked integer := 0;
  v_call public.girlloop_call_sessions;
  v_final_status text;
  v_reason text;
  v_caller_name text;
begin
  if p_actor_user_id is null or p_call_id is null then
    raise exception using errcode = '22023', message = 'A call and participant are required.';
  end if;

  select caller_user_id, callee_user_id
    into v_caller_user_id, v_callee_user_id
  from public.girlloop_call_sessions
  where id = p_call_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Call session not found.';
  end if;

  if p_actor_user_id <> v_caller_user_id and p_actor_user_id <> v_callee_user_id then
    raise exception using errcode = '42501', message = 'You are not a participant in this call.';
  end if;

  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (v_caller_user_id, v_callee_user_id)
  order by app_user_id
  for update;
  get diagnostics v_locked = row_count;

  if v_locked <> 2 then
    raise exception using errcode = 'P0002', message = 'Call participant account not found.';
  end if;

  select * into v_call
  from public.girlloop_call_sessions
  where id = p_call_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Call session not found.';
  end if;

  if v_call.status in ('calling','ringing')
    and v_call.started_at + make_interval(secs => v_call.ring_timeout_seconds) <= now() then
    update public.girlloop_call_sessions
    set status = 'missed',
        ended_at = now(),
        duration_seconds = 0,
        end_reason = 'ring_timeout',
        updated_at = now()
    where id = p_call_id
    returning * into v_call;

    select coalesce(nullif(a.profile_data ->> 'username', ''), 'A friend')
      into v_caller_name
    from public.girlloop_app_accounts a
    where a.app_user_id = v_call.caller_user_id;

    begin
      perform public.gl_notification_create(
        v_call.callee_user_id,
        case when v_call.call_type = 'video'
          then 'missed_video_call'
          else 'missed_audio_call'
        end,
        'Missed ' || v_call.call_type || ' call',
        'You missed a ' || v_call.call_type || ' call from ' || coalesce(v_caller_name, 'A friend') || '.',
        null,
        jsonb_build_object(
          'callId', v_call.id,
          'callerId', v_call.caller_user_id,
          'callType', v_call.call_type
        ),
        'missed-call:' || v_call.id::text
      );
    exception when others then
      raise warning 'Persistent missed-call notification failed (%).', SQLSTATE;
    end;

    return to_jsonb(v_call);
  end if;

  if v_call.status in ('connecting','connected','reconnecting')
    and (
      v_call.caller_last_seen_at <= now() - interval '45 seconds'
      or coalesce(v_call.callee_last_seen_at, '-infinity'::timestamptz)
        <= now() - interval '45 seconds'
    ) then
    update public.girlloop_call_sessions
    set status = 'failed',
        ended_at = now(),
        duration_seconds = case
          when answered_at is null then 0
          else greatest(1, floor(extract(epoch from (now() - answered_at)))::integer)
        end,
        end_reason = 'abandoned_session_cleanup',
        updated_at = now()
    where id = p_call_id
    returning * into v_call;
    return to_jsonb(v_call);
  end if;

  if v_call.status in ('calling','ringing','connecting','connected','reconnecting')
    and not public.gl_call_pair_authorized(v_call.caller_user_id, v_call.callee_user_id) then
    update public.girlloop_call_sessions
    set status = 'failed',
        ended_at = now(),
        end_reason = 'authorization_revoked',
        updated_at = now()
    where id = p_call_id
    returning * into v_call;
    return to_jsonb(v_call);
  end if;

  if p_action = 'ringing' then
    if p_actor_user_id <> v_call.callee_user_id then
      raise exception using errcode = '42501', message = 'Only the recipient can acknowledge ringing.';
    end if;
    if v_call.status = 'calling' then
      update public.girlloop_call_sessions
      set status = 'ringing',
          callee_last_seen_at = now(),
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'accept' then
    if p_actor_user_id <> v_call.callee_user_id then
      raise exception using errcode = '42501', message = 'Only the recipient can accept this call.';
    end if;
    if v_call.status not in ('calling','ringing') then
      raise exception using errcode = '55000', message = 'Call can no longer be accepted.';
    end if;
    update public.girlloop_call_sessions
    set status = 'connecting',
        callee_last_seen_at = now(),
        updated_at = now()
    where id = p_call_id
    returning * into v_call;

  elsif p_action = 'decline' then
    if p_actor_user_id <> v_call.callee_user_id then
      raise exception using errcode = '42501', message = 'Only the recipient can decline this call.';
    end if;
    if v_call.status in ('calling','ringing','connecting','connected','reconnecting') then
      update public.girlloop_call_sessions
      set status = 'declined',
          ended_at = now(),
          end_reason = 'declined_by_callee',
          duration_seconds = case
            when answered_at is null then 0
            else greatest(1, floor(extract(epoch from (now() - answered_at)))::integer)
          end,
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'end' then
    if v_call.status in ('calling','ringing','connecting','connected','reconnecting') then
      v_final_status := case
        when p_actor_user_id = v_call.caller_user_id and v_call.status in ('calling','ringing')
          then 'missed'
        else 'ended'
      end;
      v_reason := case
        when p_end_reason in ('hangup','network_failure','timeout','caller_cancelled','remote_hangup')
          then p_end_reason
        when v_final_status = 'missed' then 'caller_cancelled'
        else 'hangup'
      end;
      update public.girlloop_call_sessions
      set status = v_final_status,
          ended_at = now(),
          end_reason = v_reason,
          duration_seconds = case
            when answered_at is null then 0
            else greatest(1, floor(extract(epoch from (now() - answered_at)))::integer)
          end,
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'heartbeat' then
    if v_call.status in ('calling','ringing','connecting','connected','reconnecting') then
      update public.girlloop_call_sessions
      set caller_last_seen_at = case when p_actor_user_id = caller_user_id then now() else caller_last_seen_at end,
          callee_last_seen_at = case when p_actor_user_id = callee_user_id then now() else callee_last_seen_at end,
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'reconnecting' then
    if v_call.status in ('connected','connecting') then
      update public.girlloop_call_sessions
      set status = 'reconnecting',
          caller_last_seen_at = case when p_actor_user_id = caller_user_id then now() else caller_last_seen_at end,
          callee_last_seen_at = case when p_actor_user_id = callee_user_id then now() else callee_last_seen_at end,
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'connected' then
    if v_call.status in ('connecting','reconnecting','connected') then
      update public.girlloop_call_sessions
      set status = 'connected',
          answered_at = coalesce(answered_at, now()),
          caller_last_seen_at = case when p_actor_user_id = caller_user_id then now() else caller_last_seen_at end,
          callee_last_seen_at = case when p_actor_user_id = callee_user_id then now() else callee_last_seen_at end,
          updated_at = now()
      where id = p_call_id
      returning * into v_call;
    end if;

  else
    raise exception using errcode = '22023', message = 'Unsupported call action.';
  end if;

  return to_jsonb(v_call);
end;
$function$;

revoke all on function public.gl_call_start(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.gl_call_start(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.gl_call_cleanup_stale_sessions(uuid, integer) from public, anon, authenticated;
revoke all on function public.gl_call_transition(uuid, uuid, text, text) from public, anon, authenticated;

grant execute on function public.gl_call_start(uuid, uuid, text, integer) to service_role;
grant execute on function public.gl_call_start(uuid, uuid, text) to service_role;
grant execute on function public.gl_call_cleanup_stale_sessions(uuid, integer) to service_role, postgres;
grant execute on function public.gl_call_transition(uuid, uuid, text, text) to service_role;

do $schedule$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'girlloop-call-stale-session-cleanup'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'girlloop-call-stale-session-cleanup',
    '* * * * *',
    'select public.gl_call_cleanup_stale_sessions(null, 200);'
  );
end;
$schedule$;
