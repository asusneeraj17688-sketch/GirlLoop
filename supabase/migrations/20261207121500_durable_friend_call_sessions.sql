-- Durable friend-only call sessions and short-lived WebRTC signaling.
-- This migration uses the app's UUID identity store, not Supabase Auth profiles.
-- Tables and RPCs are server-only. Random stranger chat/video remains disabled.

create table if not exists public.girlloop_call_sessions (
  id uuid primary key default gen_random_uuid(),
  caller_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  callee_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  status text not null default 'calling'
    check (status in ('calling','ringing','connecting','connected','reconnecting','declined','missed','busy','ended','failed')),
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  end_reason text,
  caller_last_seen_at timestamptz not null default now(),
  callee_last_seen_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint girlloop_call_sessions_no_self check (caller_user_id <> callee_user_id),
  constraint girlloop_call_sessions_end_state check (
    (status in ('declined','missed','busy','ended','failed') and ended_at is not null)
    or (status in ('calling','ringing','connecting','connected','reconnecting') and ended_at is null)
  )
);

create index if not exists girlloop_call_sessions_caller_history_idx
  on public.girlloop_call_sessions (caller_user_id, started_at desc);
create index if not exists girlloop_call_sessions_callee_history_idx
  on public.girlloop_call_sessions (callee_user_id, started_at desc);
create index if not exists girlloop_call_sessions_active_caller_idx
  on public.girlloop_call_sessions (caller_user_id, updated_at desc)
  where status in ('calling','ringing','connecting','connected','reconnecting');
create index if not exists girlloop_call_sessions_active_callee_idx
  on public.girlloop_call_sessions (callee_user_id, updated_at desc)
  where status in ('calling','ringing','connecting','connected','reconnecting');

create table if not exists public.girlloop_call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.girlloop_call_sessions(id) on delete cascade,
  sender_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  recipient_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  signal_type text not null
    check (signal_type in ('offer','answer','ice-candidate','ringing','renegotiate','media-state','hangup')),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  constraint girlloop_call_signals_no_self check (sender_user_id <> recipient_user_id)
);

create index if not exists girlloop_call_signals_recipient_cursor_idx
  on public.girlloop_call_signals (recipient_user_id, id asc);
create index if not exists girlloop_call_signals_retention_idx
  on public.girlloop_call_signals (created_at);

alter table public.girlloop_call_sessions enable row level security;
alter table public.girlloop_call_signals enable row level security;

revoke all on public.girlloop_call_sessions from public, anon, authenticated;
revoke all on public.girlloop_call_signals from public, anon, authenticated;
grant all on public.girlloop_call_sessions to service_role;
grant all on public.girlloop_call_signals to service_role;
grant usage, select on sequence public.girlloop_call_signals_id_seq to service_role;

-- This predicate is used only after the caller has locked both account rows.
-- It deliberately requires an accepted friendship, matching age group, active
-- accounts, no call restrictions, and no block in either direction.
create or replace function public.gl_call_pair_authorized(
  p_first_user_id uuid,
  p_second_user_id uuid
) returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select coalesce(
    p_first_user_id is not null
    and p_second_user_id is not null
    and p_first_user_id <> p_second_user_id
    and exists (
      select 1
      from public.girlloop_app_accounts a
      join public.girlloop_app_accounts b
        on b.app_user_id = p_second_user_id
      where a.app_user_id = p_first_user_id
        and lower(coalesce(a.profile_data ->> 'isBanned', 'false')) not in ('true','1')
        and lower(coalesce(b.profile_data ->> 'isBanned', 'false')) not in ('true','1')
        and lower(coalesce(a.profile_data ->> 'accountStatus', 'active')) = 'active'
        and lower(coalesce(b.profile_data ->> 'accountStatus', 'active')) = 'active'
        and lower(coalesce(a.profile_data ->> 'callRestricted', 'false')) not in ('true','1')
        and lower(coalesce(b.profile_data ->> 'callRestricted', 'false')) not in ('true','1')
        and coalesce(a.profile_data ->> 'ageGroup', '') <> ''
        and a.profile_data ->> 'ageGroup' = b.profile_data ->> 'ageGroup'
        and exists (
          select 1
          from public.girlloop_friendships f
          where f.user_low_id = least(p_first_user_id, p_second_user_id)
            and f.user_high_id = greatest(p_first_user_id, p_second_user_id)
            and f.status = 'accepted'
        )
        and not exists (
          select 1
          from public.girlloop_user_blocks bl
          where (bl.blocker_user_id = p_first_user_id and bl.blocked_user_id = p_second_user_id)
             or (bl.blocker_user_id = p_second_user_id and bl.blocked_user_id = p_first_user_id)
        )
    ),
    false
  );
$function$;

-- Account row locks serialize call creation against other starts, blocks,
-- friendship changes, and moderation updates. This prevents a participant
-- from entering two active calls through concurrent requests.
create or replace function public.gl_call_start(
  p_caller_user_id uuid,
  p_callee_user_id uuid,
  p_call_type text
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
    status
  )
  values (
    p_caller_user_id,
    p_callee_user_id,
    p_call_type,
    'calling'
  )
  returning * into v_call;

  return to_jsonb(v_call);
end;
$function$;

-- Every transition locks accounts before the call row and rechecks the
-- accepted-friend authorization. This is the same lock order as gl_call_start.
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

-- Persist signaling only between the two participants of an active,
-- currently-authorized friend call. The API also validates SDP and ICE shape.
create or replace function public.gl_call_signal_create(
  p_call_id uuid,
  p_sender_user_id uuid,
  p_signal_type text,
  p_payload jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_caller_user_id uuid;
  v_callee_user_id uuid;
  v_recipient_user_id uuid;
  v_locked integer := 0;
  v_call public.girlloop_call_sessions;
  v_signal public.girlloop_call_signals;
begin
  if p_call_id is null or p_sender_user_id is null then
    raise exception using errcode = '22023', message = 'A call and sender are required.';
  end if;

  if p_signal_type not in ('offer','answer','ice-candidate','ringing','renegotiate','media-state','hangup') then
    raise exception using errcode = '22023', message = 'Unsupported call signal type.';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
    or octet_length(p_payload::text) > 65536 then
    raise exception using errcode = '22023', message = 'Call signal payload is invalid or too large.';
  end if;

  select caller_user_id, callee_user_id
    into v_caller_user_id, v_callee_user_id
  from public.girlloop_call_sessions
  where id = p_call_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Call session not found.';
  end if;

  if p_sender_user_id <> v_caller_user_id and p_sender_user_id <> v_callee_user_id then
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

  if not public.gl_call_pair_authorized(v_call.caller_user_id, v_call.callee_user_id) then
    raise exception using errcode = '42501', message = 'Call authorization is no longer valid.';
  end if;

  if v_call.status not in ('calling','ringing','connecting','connected','reconnecting')
    and p_signal_type <> 'hangup' then
    raise exception using errcode = '55000', message = 'Call is no longer active.';
  end if;

  v_recipient_user_id := case
    when p_sender_user_id = v_call.caller_user_id then v_call.callee_user_id
    else v_call.caller_user_id
  end;

  insert into public.girlloop_call_signals (
    call_id,
    sender_user_id,
    recipient_user_id,
    signal_type,
    payload
  )
  values (
    p_call_id,
    p_sender_user_id,
    v_recipient_user_id,
    p_signal_type,
    p_payload
  )
  returning * into v_signal;

  update public.girlloop_call_sessions
  set caller_last_seen_at = case when p_sender_user_id = caller_user_id then now() else caller_last_seen_at end,
      callee_last_seen_at = case when p_sender_user_id = callee_user_id then now() else callee_last_seen_at end,
      updated_at = now()
  where id = p_call_id;

  return to_jsonb(v_signal);
end;
$function$;

create or replace function public.gl_call_signals_after(
  p_recipient_user_id uuid,
  p_after_id bigint default 0,
  p_limit integer default 50
) returns setof public.girlloop_call_signals
language sql
stable
security invoker
set search_path = ''
as $function$
  select s.*
  from public.girlloop_call_signals s
  where s.recipient_user_id = p_recipient_user_id
    and s.id > coalesce(p_after_id, 0)
  order by s.id asc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$function$;

create or replace function public.gl_call_end_for_pair(
  p_first_user_id uuid,
  p_second_user_id uuid
) returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_ended integer := 0;
begin
  update public.girlloop_call_sessions
  set status = 'failed',
      ended_at = now(),
      end_reason = 'authorization_revoked',
      updated_at = now()
  where status in ('calling','ringing','connecting','connected','reconnecting')
    and (
      (caller_user_id = p_first_user_id and callee_user_id = p_second_user_id)
      or (caller_user_id = p_second_user_id and callee_user_id = p_first_user_id)
    );
  get diagnostics v_ended = row_count;
  return v_ended;
end;
$function$;

create or replace function public.gl_call_end_on_block()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  perform public.gl_call_end_for_pair(new.blocker_user_id, new.blocked_user_id);
  return new;
end;
$function$;

create or replace function public.gl_call_end_on_friendship_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_first_user_id uuid;
  v_second_user_id uuid;
begin
  if tg_op = 'DELETE' then
    v_first_user_id := old.user_low_id;
    v_second_user_id := old.user_high_id;
  else
    if new.status = 'accepted' then
      return new;
    end if;
    v_first_user_id := new.user_low_id;
    v_second_user_id := new.user_high_id;
  end if;

  if not exists (
    select 1
    from public.girlloop_friendships f
    where f.user_low_id = v_first_user_id
      and f.user_high_id = v_second_user_id
      and f.status = 'accepted'
  ) then
    perform public.gl_call_end_for_pair(v_first_user_id, v_second_user_id);
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create or replace function public.gl_call_end_on_account_restriction()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if lower(coalesce(new.profile_data ->> 'isBanned', 'false')) in ('true','1')
    or lower(coalesce(new.profile_data ->> 'accountStatus', 'active')) <> 'active'
    or lower(coalesce(new.profile_data ->> 'callRestricted', 'false')) in ('true','1') then
    update public.girlloop_call_sessions
    set status = 'failed',
        ended_at = now(),
        end_reason = 'authorization_revoked',
        updated_at = now()
    where status in ('calling','ringing','connecting','connected','reconnecting')
      and (caller_user_id = new.app_user_id or callee_user_id = new.app_user_id);
  end if;
  return new;
end;
$function$;

drop trigger if exists girlloop_call_end_on_block on public.girlloop_user_blocks;
create trigger girlloop_call_end_on_block
after insert on public.girlloop_user_blocks
for each row execute function public.gl_call_end_on_block();

drop trigger if exists girlloop_call_end_on_friendship_change on public.girlloop_friendships;
create trigger girlloop_call_end_on_friendship_change
after update of status or delete on public.girlloop_friendships
for each row execute function public.gl_call_end_on_friendship_change();

drop trigger if exists girlloop_call_end_on_account_restriction on public.girlloop_app_accounts;
create trigger girlloop_call_end_on_account_restriction
after update of profile_data on public.girlloop_app_accounts
for each row execute function public.gl_call_end_on_account_restriction();

create or replace function public.gl_call_signal_prune()
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_deleted integer := 0;
begin
  delete from public.girlloop_call_signals
  where created_at < now() - interval '24 hours';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$function$;

revoke all on function public.gl_call_pair_authorized(uuid, uuid) from public, anon, authenticated;
revoke all on function public.gl_call_start(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.gl_call_transition(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.gl_call_signal_create(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.gl_call_signals_after(uuid, bigint, integer) from public, anon, authenticated;
revoke all on function public.gl_call_end_for_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function public.gl_call_end_on_block() from public, anon, authenticated;
revoke all on function public.gl_call_end_on_friendship_change() from public, anon, authenticated;
revoke all on function public.gl_call_end_on_account_restriction() from public, anon, authenticated;
revoke all on function public.gl_call_signal_prune() from public, anon, authenticated, service_role;

grant execute on function public.gl_call_pair_authorized(uuid, uuid) to service_role;
grant execute on function public.gl_call_start(uuid, uuid, text) to service_role;
grant execute on function public.gl_call_transition(uuid, uuid, text, text) to service_role;
grant execute on function public.gl_call_signal_create(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.gl_call_signals_after(uuid, bigint, integer) to service_role;
grant execute on function public.gl_call_end_for_pair(uuid, uuid) to service_role;
grant execute on function public.gl_call_end_on_block() to service_role;
grant execute on function public.gl_call_end_on_friendship_change() to service_role;
grant execute on function public.gl_call_end_on_account_restriction() to service_role;
grant execute on function public.gl_call_signal_prune() to postgres;

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule(
  'girlloop-call-signal-prune',
  '*/15 * * * *',
  'select public.gl_call_signal_prune();'
);
