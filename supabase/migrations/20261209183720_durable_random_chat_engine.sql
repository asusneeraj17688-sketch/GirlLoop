-- Durable, atomic Random Chat text sessions for the existing GirlLoop app-account identity.
-- This migration is local-only until an authorized operator reviews and applies it.
-- All access is server-only through the Supabase service-role client. No Supabase Auth profiles.
-- Public launch remains blocked in application code until independent reviews are complete.

create table if not exists public.girlloop_random_chat_queue (
  app_user_id uuid primary key
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  preferred_gender text not null default 'any'
    check (preferred_gender in ('any','male','female','gay','lesbian','both')),
  preferred_age_range text not null default 'any'
    check (preferred_age_range in ('any','18-22','23-27','28-35','36+')),
  search_attempts integer not null default 0 check (search_attempts between 0 and 10000),
  joined_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp()
);
create index if not exists girlloop_random_chat_queue_fifo_idx
  on public.girlloop_random_chat_queue (joined_at, last_seen_at);

create table if not exists public.girlloop_random_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_a_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  user_b_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  status text not null default 'connected' check (status in ('connected','ended')),
  started_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  end_reason text check (end_reason is null or char_length(end_reason) <= 80),
  constraint girlloop_random_chat_sessions_no_self check (user_a_id <> user_b_id),
  constraint girlloop_random_chat_sessions_ended_shape check (
    (status = 'connected' and ended_at is null)
    or (status = 'ended' and ended_at is not null)
  )
);
create index if not exists girlloop_random_chat_sessions_user_a_idx
  on public.girlloop_random_chat_sessions (user_a_id, started_at desc);
create index if not exists girlloop_random_chat_sessions_user_b_idx
  on public.girlloop_random_chat_sessions (user_b_id, started_at desc);

-- A participant row is the authoritative active-session membership.
-- Its primary key guarantees one active random session per app account across all app instances.
create table if not exists public.girlloop_random_chat_participants (
  app_user_id uuid primary key
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  session_id uuid not null
    references public.girlloop_random_chat_sessions(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  unique (session_id, app_user_id)
);
create index if not exists girlloop_random_chat_participants_session_idx
  on public.girlloop_random_chat_participants (session_id, app_user_id);

create table if not exists public.girlloop_random_chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references public.girlloop_random_chat_sessions(id) on delete cascade,
  sender_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists girlloop_random_chat_messages_history_idx
  on public.girlloop_random_chat_messages (session_id, created_at, id);

create table if not exists public.girlloop_random_chat_skip_exclusions (
  app_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  excluded_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  expires_at timestamptz not null,
  primary key (app_user_id, excluded_user_id),
  constraint girlloop_random_chat_skip_exclusions_no_self check (app_user_id <> excluded_user_id)
);
create index if not exists girlloop_random_chat_skip_exclusions_expiry_idx
  on public.girlloop_random_chat_skip_exclusions (expires_at);

create table if not exists public.girlloop_random_chat_skip_events (
  id bigint generated always as identity primary key,
  app_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists girlloop_random_chat_skip_events_user_time_idx
  on public.girlloop_random_chat_skip_events (app_user_id, created_at desc);

-- Durable per-recipient event log for SSE polling across independent Render instances.
create table if not exists public.girlloop_random_chat_events (
  id bigint generated always as identity primary key,
  recipient_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete cascade,
  event_type text not null check (event_type in (
    'random-chat:matched','random-chat:message','random-chat:ended'
  )),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists girlloop_random_chat_events_recipient_idx
  on public.girlloop_random_chat_events (recipient_user_id, id);

alter table public.girlloop_random_chat_queue enable row level security;
alter table public.girlloop_random_chat_sessions enable row level security;
alter table public.girlloop_random_chat_participants enable row level security;
alter table public.girlloop_random_chat_messages enable row level security;
alter table public.girlloop_random_chat_skip_exclusions enable row level security;
alter table public.girlloop_random_chat_skip_events enable row level security;
alter table public.girlloop_random_chat_events enable row level security;

revoke all on public.girlloop_random_chat_queue from public, anon, authenticated;
revoke all on public.girlloop_random_chat_sessions from public, anon, authenticated;
revoke all on public.girlloop_random_chat_participants from public, anon, authenticated;
revoke all on public.girlloop_random_chat_messages from public, anon, authenticated;
revoke all on public.girlloop_random_chat_skip_exclusions from public, anon, authenticated;
revoke all on public.girlloop_random_chat_skip_events from public, anon, authenticated;
revoke all on public.girlloop_random_chat_events from public, anon, authenticated;
grant all on public.girlloop_random_chat_queue to service_role;
grant all on public.girlloop_random_chat_sessions to service_role;
grant all on public.girlloop_random_chat_participants to service_role;
grant all on public.girlloop_random_chat_messages to service_role;
grant all on public.girlloop_random_chat_skip_exclusions to service_role;
grant all on public.girlloop_random_chat_skip_events to service_role;
grant all on public.girlloop_random_chat_events to service_role;
grant usage, select on sequence public.girlloop_random_chat_skip_events_id_seq to service_role;
grant usage, select on sequence public.girlloop_random_chat_events_id_seq to service_role;

create or replace function public.gl_random_chat_profile_eligible(p_profile jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_verified_at timestamptz;
begin
  if p_profile is null
    or coalesce(p_profile->>'ageGroup','') <> 'adult'
    or coalesce(p_profile->>'ageVerified','false') <> 'true'
    or coalesce(p_profile->>'ageVerificationSource','') <> 'independent_provider'
    or coalesce(p_profile->>'accountStatus','active') <> 'active'
    or coalesce(p_profile->>'isBanned','false') = 'true'
    or coalesce(p_profile->>'chatRestricted','false') = 'true' then
    return false;
  end if;
  begin
    v_verified_at := nullif(p_profile->>'ageVerifiedAt','')::timestamptz;
  exception when others then
    return false;
  end;
  return v_verified_at is not null and v_verified_at <= statement_timestamp();
end;
$function$;

create or replace function public.gl_random_chat_is_premium(p_profile jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_expires_at timestamptz;
begin
  if coalesce(p_profile->>'isPremium','false') <> 'true'
    or coalesce(p_profile->>'premiumStatus','') <> 'active' then
    return false;
  end if;
  begin
    v_expires_at := nullif(p_profile->>'premiumExpiresAt','')::timestamptz;
  exception when others then
    return false;
  end;
  return v_expires_at is null or v_expires_at > statement_timestamp();
end;
$function$;

create or replace function public.gl_random_chat_age_matches(p_age integer, p_range text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $function$
  select case p_range
    when 'any' then true
    when '18-22' then coalesce(p_age,0) between 18 and 22
    when '23-27' then coalesce(p_age,0) between 23 and 27
    when '28-35' then coalesce(p_age,0) between 28 and 35
    when '36+' then coalesce(p_age,0) >= 36
    else false
  end;
$function$;

create or replace function public.gl_random_chat_emit(
  p_recipient uuid,
  p_type text,
  p_payload jsonb
) returns void
language sql
security definer
set search_path = ''
as $function$
  insert into public.girlloop_random_chat_events (recipient_user_id, event_type, payload)
  values (p_recipient, p_type, p_payload);
$function$;

create or replace function public.gl_random_chat_session_json(p_session_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'id', s.id,
    'userAId', s.user_a_id,
    'userBId', s.user_b_id,
    'status', s.status,
    'startedAt', s.started_at,
    'endedAt', s.ended_at,
    'endReason', s.end_reason,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'sessionId', m.session_id,
        'senderId', m.sender_user_id,
        'body', m.body,
        'createdAt', m.created_at
      ) order by m.created_at, m.id)
      from public.girlloop_random_chat_messages m
      where m.session_id = s.id
    ), '[]'::jsonb)
  )
  from public.girlloop_random_chat_sessions s
  where s.id = p_session_id;
$function$;

-- All queue/session transitions take one transaction-scoped advisory lock. This intentionally
-- serializes the short matchmaking critical section across every Render instance.
create or replace function public.gl_random_chat_try_match(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current public.girlloop_random_chat_queue%rowtype;
  v_candidate record;
  v_candidate_queue public.girlloop_random_chat_queue%rowtype;
  v_session_id uuid;
  v_session jsonb;
  v_current_profile jsonb;
  v_current_premium boolean;
  v_current_gender text;
  v_current_age integer;
  v_candidate_profile jsonb;
begin
  select q.* into v_current
  from public.girlloop_random_chat_queue q
  where q.app_user_id = p_user_id
  for update;
  if not found then
    return jsonb_build_object('status','searching','session',null);
  end if;

  select a.profile_data into v_current_profile
  from public.girlloop_app_accounts a
  where a.app_user_id = p_user_id;
  if not public.gl_random_chat_profile_eligible(v_current_profile) then
    delete from public.girlloop_random_chat_queue where app_user_id = p_user_id;
    raise exception using errcode = '42501', message = 'Independent age assurance is required.';
  end if;
  v_current_premium := public.gl_random_chat_is_premium(v_current_profile);
  v_current_gender := coalesce(v_current_profile->>'gender','');
  v_current_age := nullif(v_current_profile->>'ageYears','')::integer;

  -- Do not create a second live match if the participant row already exists.
  if exists (
    select 1 from public.girlloop_random_chat_participants p where p.app_user_id = p_user_id
  ) then
    return jsonb_build_object('status','matched','session', public.gl_random_chat_session_json((
      select p.session_id from public.girlloop_random_chat_participants p
      where p.app_user_id = p_user_id
    )));
  end if;

  for v_candidate in
    select q.app_user_id, q.joined_at
    from public.girlloop_random_chat_queue q
    where q.app_user_id <> p_user_id
    order by q.joined_at asc, q.app_user_id asc
  loop
    -- Lock both account rows in a stable order before checking blocks or eligibility.
    -- Block and moderation writes also lock these account rows, so a concurrent block
    -- cannot slip between the bilateral block check and session creation.
    perform a.app_user_id
    from public.girlloop_app_accounts a
    where a.app_user_id in (p_user_id, v_candidate.app_user_id)
    order by a.app_user_id
    for update;

    -- Account locks precede queue locks. Block/moderation transactions use the same
    -- account-first ordering; they cannot race a successful stranger match.
    select q.* into v_candidate_queue
    from public.girlloop_random_chat_queue q
    where q.app_user_id = v_candidate.app_user_id
    for update;
    if not found then continue; end if;
    select q.* into v_current
    from public.girlloop_random_chat_queue q
    where q.app_user_id = p_user_id
    for update;
    if not found then continue; end if;

    select a.profile_data into v_current_profile
    from public.girlloop_app_accounts a
    where a.app_user_id = p_user_id;
    select a.profile_data into v_candidate_profile
    from public.girlloop_app_accounts a
    where a.app_user_id = v_candidate.app_user_id;
    if not public.gl_random_chat_profile_eligible(v_current_profile) then
      delete from public.girlloop_random_chat_queue where app_user_id = p_user_id;
      raise exception using errcode = '42501', message = 'Independent age assurance is required.';
    end if;
    if not public.gl_random_chat_profile_eligible(v_candidate_profile) then
      delete from public.girlloop_random_chat_queue where app_user_id = v_candidate.app_user_id;
      continue;
    end if;

    -- Premium is evaluated from the freshly locked server profile for both participants.
    -- Expired entitlements lose advanced filters immediately; basic age-separated matching remains.
    if not public.gl_random_chat_is_premium(v_current_profile) then
      v_current.preferred_gender := 'any';
      v_current.preferred_age_range := 'any';
    end if;
    if not public.gl_random_chat_is_premium(v_candidate_profile) then
      v_candidate_queue.preferred_gender := 'any';
      v_candidate_queue.preferred_age_range := 'any';
    end if;

    if exists (
      select 1 from public.girlloop_random_chat_participants p
      where p.app_user_id in (p_user_id, v_candidate.app_user_id)
    ) then
      continue;
    end if;
    if exists (
      select 1 from public.girlloop_user_blocks b
      where (b.blocker_user_id = p_user_id and b.blocked_user_id = v_candidate.app_user_id)
         or (b.blocker_user_id = v_candidate.app_user_id and b.blocked_user_id = p_user_id)
    ) then
      continue;
    end if;
    if exists (
      select 1 from public.girlloop_random_chat_skip_exclusions x
      where x.expires_at > clock_timestamp()
        and ((x.app_user_id = p_user_id and x.excluded_user_id = v_candidate.app_user_id)
          or (x.app_user_id = v_candidate.app_user_id and x.excluded_user_id = p_user_id))
    ) then
      continue;
    end if;

    -- Premium gender preference is attempted first. After two unsuccessful queue heartbeats,
    -- that user's gender preference relaxes to any eligible adult. Age-range filters remain.
    if v_current.preferred_gender <> 'any'
      and v_current.search_attempts < 2
      and coalesce(v_candidate_profile->>'gender','') <> v_current.preferred_gender then
      continue;
    end if;
    if v_candidate_queue.preferred_gender <> 'any'
      and v_candidate_queue.search_attempts < 2
      and v_current_gender <> v_candidate_queue.preferred_gender then
      continue;
    end if;
    if not public.gl_random_chat_age_matches(
      nullif(v_candidate_profile->>'ageYears','')::integer,
      v_current.preferred_age_range
    ) then
      continue;
    end if;
    if not public.gl_random_chat_age_matches(
      v_current_age,
      v_candidate_queue.preferred_age_range
    ) then
      continue;
    end if;

    insert into public.girlloop_random_chat_sessions (user_a_id, user_b_id)
    values (p_user_id, v_candidate.app_user_id)
    returning id into v_session_id;

    begin
      insert into public.girlloop_random_chat_participants (app_user_id, session_id)
      values (p_user_id, v_session_id), (v_candidate.app_user_id, v_session_id);
    exception when unique_violation then
      delete from public.girlloop_random_chat_sessions where id = v_session_id;
      continue;
    end;

    delete from public.girlloop_random_chat_queue
    where app_user_id in (p_user_id, v_candidate.app_user_id);
    v_session := public.gl_random_chat_session_json(v_session_id);
    perform public.gl_random_chat_emit(
      p_user_id, 'random-chat:matched',
      jsonb_build_object('type','random-chat:matched','session',v_session)
    );
    perform public.gl_random_chat_emit(
      v_candidate.app_user_id, 'random-chat:matched',
      jsonb_build_object('type','random-chat:matched','session',v_session)
    );
    return jsonb_build_object('status','matched','session',v_session);
  end loop;

  return jsonb_build_object('status','searching','session',null);
end;
$function$;

create or replace function public.gl_random_chat_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session record;
  v_count integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  delete from public.girlloop_random_chat_queue q
  where q.last_seen_at < clock_timestamp() - interval '35 seconds'
     or exists (
       select 1 from public.girlloop_app_accounts a
       where a.app_user_id = q.app_user_id
         and not public.gl_random_chat_profile_eligible(a.profile_data)
     );

  for v_session in
    select s.id, s.user_a_id, s.user_b_id,
      case
        when exists (
          select 1 from public.girlloop_user_blocks bl
          where (bl.blocker_user_id = s.user_a_id and bl.blocked_user_id = s.user_b_id)
             or (bl.blocker_user_id = s.user_b_id and bl.blocked_user_id = s.user_a_id)
        ) then 'user_blocked'
        when not public.gl_random_chat_profile_eligible(a.profile_data)
          or not public.gl_random_chat_profile_eligible(b.profile_data) then 'access_revoked'
        else 'abandoned'
      end as close_reason
    from public.girlloop_random_chat_sessions s
    join public.girlloop_app_accounts a on a.app_user_id = s.user_a_id
    join public.girlloop_app_accounts b on b.app_user_id = s.user_b_id
    where s.status = 'connected'
      and (
        exists (
          select 1 from public.girlloop_random_chat_participants p
          where p.session_id = s.id
            and p.last_seen_at < clock_timestamp() - interval '90 seconds'
        )
        or exists (
          select 1 from public.girlloop_user_blocks bl
          where (bl.blocker_user_id = s.user_a_id and bl.blocked_user_id = s.user_b_id)
             or (bl.blocker_user_id = s.user_b_id and bl.blocked_user_id = s.user_a_id)
        )
        or not public.gl_random_chat_profile_eligible(a.profile_data)
        or not public.gl_random_chat_profile_eligible(b.profile_data)
      )
    for update of s
  loop
    update public.girlloop_random_chat_sessions
    set status = 'ended', ended_at = clock_timestamp(), end_reason = v_session.close_reason
    where id = v_session.id and status = 'connected';
    delete from public.girlloop_random_chat_participants where session_id = v_session.id;
    perform public.gl_random_chat_emit(
      v_session.user_a_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason',v_session.close_reason)
    );
    perform public.gl_random_chat_emit(
      v_session.user_b_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason',v_session.close_reason)
    );
    v_count := v_count + 1;
  end loop;

  delete from public.girlloop_random_chat_skip_exclusions
  where expires_at <= clock_timestamp();
  delete from public.girlloop_random_chat_sessions
  where status = 'ended' and ended_at < clock_timestamp() - interval '7 days';
  delete from public.girlloop_random_chat_events
  where created_at < clock_timestamp() - interval '2 days';
  delete from public.girlloop_random_chat_skip_events
  where created_at < clock_timestamp() - interval '2 days';
  return v_count;
end;
$function$;

create or replace function public.gl_random_chat_end_for_user(
  p_app_user_id uuid,
  p_reason text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session record;
  v_reason text := case when p_reason in ('user_blocked','access_revoked','disconnected','skipped','abandoned','peer_unavailable') then p_reason else 'ended' end;
begin
  -- Do not acquire queue rows after holding an app-account row. Matchmaking rechecks
  -- this account under its stable account-pair lock and cleanup drops ineligible entries.
  select s.id, s.user_a_id, s.user_b_id, s.status
    into v_session
  from public.girlloop_random_chat_sessions s
  join public.girlloop_random_chat_participants p on p.session_id = s.id
  where p.app_user_id = p_app_user_id and s.status = 'connected'
  for update of s, p;
  if not found then return; end if;

  update public.girlloop_random_chat_sessions
  set status = 'ended', ended_at = clock_timestamp(), end_reason = v_reason
  where id = v_session.id and status = 'connected';
  delete from public.girlloop_random_chat_participants where session_id = v_session.id;
  perform public.gl_random_chat_emit(
    v_session.user_a_id, 'random-chat:ended',
    jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason',v_reason)
  );
  perform public.gl_random_chat_emit(
    v_session.user_b_id, 'random-chat:ended',
    jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason',v_reason)
  );
end;
$function$;

create or replace function public.gl_random_chat_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session record;
begin
  -- The blocking RPC locks both app accounts before inserting the block. Do not
  -- acquire the matchmaking advisory lock here; matching uses account-first locks.
  for v_session in
    select s.id, s.user_a_id, s.user_b_id
    from public.girlloop_random_chat_sessions s
    where s.status = 'connected'
      and ((s.user_a_id = new.blocker_user_id and s.user_b_id = new.blocked_user_id)
        or (s.user_a_id = new.blocked_user_id and s.user_b_id = new.blocker_user_id))
    for update
  loop
    update public.girlloop_random_chat_sessions
    set status = 'ended', ended_at = clock_timestamp(), end_reason = 'user_blocked'
    where id = v_session.id and status = 'connected';
    delete from public.girlloop_random_chat_participants where session_id = v_session.id;
    perform public.gl_random_chat_emit(
      v_session.user_a_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason','user_blocked')
    );
    perform public.gl_random_chat_emit(
      v_session.user_b_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session.id,'reason','user_blocked')
    );
  end loop;
  return new;
end;
$function$;

create or replace function public.gl_random_chat_on_account_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.gl_random_chat_profile_eligible(new.profile_data) then
    -- The profile update already holds this account row; keep lock ordering account-first.
    perform public.gl_random_chat_end_for_user(new.app_user_id, 'access_revoked');
  end if;
  return new;
end;
$function$;

drop trigger if exists girlloop_random_chat_end_on_block on public.girlloop_user_blocks;
create trigger girlloop_random_chat_end_on_block
after insert on public.girlloop_user_blocks
for each row execute function public.gl_random_chat_on_block();

drop trigger if exists girlloop_random_chat_end_on_account_restriction on public.girlloop_app_accounts;
create trigger girlloop_random_chat_end_on_account_restriction
after update of profile_data on public.girlloop_app_accounts
for each row execute function public.gl_random_chat_on_account_profile_update();

create or replace function public.gl_random_chat_join(
  p_app_user_id uuid,
  p_preferred_gender text default 'any',
  p_preferred_age_range text default 'any'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_premium boolean;
  v_session_id uuid;
  v_existing public.girlloop_random_chat_participants%rowtype;
  v_result jsonb;
begin
  if p_app_user_id is null
    or p_preferred_gender is null
    or p_preferred_gender not in ('any','male','female','gay','lesbian','both')
    or p_preferred_age_range is null
    or p_preferred_age_range not in ('any','18-22','23-27','28-35','36+') then
    raise exception using errcode = '22023', message = 'Choose valid Random Chat preferences.';
  end if;
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  perform public.gl_random_chat_cleanup();

  select a.profile_data into v_profile
  from public.girlloop_app_accounts a
  where a.app_user_id = p_app_user_id;
  if not found or not public.gl_random_chat_profile_eligible(v_profile) then
    raise exception using errcode = '42501', message = 'Independent age assurance is required.';
  end if;
  v_premium := public.gl_random_chat_is_premium(v_profile);
  if not v_premium and (p_preferred_gender <> 'any' or p_preferred_age_range <> 'any') then
    raise exception using errcode = '42501', message = 'Advanced matching preferences require active Premium.';
  end if;

  select p.* into v_existing
  from public.girlloop_random_chat_participants p
  where p.app_user_id = p_app_user_id;
  if found then
    return jsonb_build_object(
      'status','matched',
      'session',public.gl_random_chat_session_json(v_existing.session_id)
    );
  end if;

  insert into public.girlloop_random_chat_queue (
    app_user_id, preferred_gender, preferred_age_range, search_attempts, joined_at, last_seen_at
  ) values (
    p_app_user_id, p_preferred_gender, p_preferred_age_range, 0, clock_timestamp(), clock_timestamp()
  )
  on conflict (app_user_id) do update
    set preferred_gender = excluded.preferred_gender,
        preferred_age_range = excluded.preferred_age_range,
        last_seen_at = clock_timestamp();

  v_result := public.gl_random_chat_try_match(p_app_user_id);
  return v_result;
end;
$function$;

create or replace function public.gl_random_chat_heartbeat(p_app_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_participant public.girlloop_random_chat_participants%rowtype;
  v_result jsonb;
  v_waiting boolean := false;
  v_queue_count integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  perform public.gl_random_chat_cleanup();
  select a.profile_data into v_profile
  from public.girlloop_app_accounts a
  where a.app_user_id = p_app_user_id;
  if not found or not public.gl_random_chat_profile_eligible(v_profile) then
    delete from public.girlloop_random_chat_queue where app_user_id = p_app_user_id;
    raise exception using errcode = '42501', message = 'Independent age assurance is required.';
  end if;

  select p.* into v_participant
  from public.girlloop_random_chat_participants p
  where p.app_user_id = p_app_user_id
  for update;
  if found then
    update public.girlloop_random_chat_participants
    set last_seen_at = clock_timestamp()
    where app_user_id = p_app_user_id;
    v_result := jsonb_build_object(
      'waiting',false,
      'session',public.gl_random_chat_session_json(v_participant.session_id)
    );
    return v_result;
  end if;

  update public.girlloop_random_chat_queue
  set last_seen_at = clock_timestamp(), search_attempts = least(search_attempts + 1, 10000)
  where app_user_id = p_app_user_id;
  v_waiting := found;
  v_result := public.gl_random_chat_try_match(p_app_user_id);
  select count(*) into v_queue_count from public.girlloop_random_chat_queue;
  return jsonb_build_object(
    'waiting', case when v_result->>'status' = 'matched' then false else v_waiting end,
    'queueCount', v_queue_count,
    'session', v_result->'session'
  );
end;
$function$;

create or replace function public.gl_random_chat_active(p_app_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_session_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  perform public.gl_random_chat_cleanup();
  select a.profile_data into v_profile
  from public.girlloop_app_accounts a where a.app_user_id = p_app_user_id;
  if not public.gl_random_chat_profile_eligible(v_profile) then
    raise exception using errcode = '42501', message = 'Independent age assurance is required.';
  end if;
  select p.session_id into v_session_id
  from public.girlloop_random_chat_participants p
  where p.app_user_id = p_app_user_id
  for update;
  if v_session_id is null then return null; end if;
  update public.girlloop_random_chat_participants
  set last_seen_at = clock_timestamp()
  where app_user_id = p_app_user_id;
  return public.gl_random_chat_session_json(v_session_id);
end;
$function$;

create or replace function public.gl_random_chat_leave(p_app_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session_id uuid;
  v_session record;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  delete from public.girlloop_random_chat_queue where app_user_id = p_app_user_id;
  select p.session_id into v_session_id
  from public.girlloop_random_chat_participants p
  where p.app_user_id = p_app_user_id
  for update;
  if v_session_id is null then return true; end if;

  select s.user_a_id, s.user_b_id into v_session
  from public.girlloop_random_chat_sessions s
  where s.id = v_session_id and s.status = 'connected'
  for update;
  if found then
    update public.girlloop_random_chat_sessions
    set status = 'ended', ended_at = clock_timestamp(), end_reason = 'disconnected'
    where id = v_session_id;
    delete from public.girlloop_random_chat_participants where session_id = v_session_id;
    perform public.gl_random_chat_emit(
      v_session.user_a_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session_id,'reason','disconnected')
    );
    perform public.gl_random_chat_emit(
      v_session.user_b_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',v_session_id,'reason','disconnected')
    );
  end if;
  return true;
end;
$function$;

create or replace function public.gl_random_chat_end(
  p_app_user_id uuid,
  p_session_id uuid,
  p_reason text default 'ended'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session record;
  v_reason text := case when p_reason in ('ended','disconnected','skipped','user_blocked','abandoned','access_revoked','peer_unavailable')
    then p_reason else 'ended' end;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  if p_session_id is null then
    raise exception using errcode = '22023', message = 'A valid chat session is required.';
  end if;
  select s.id, s.user_a_id, s.user_b_id, s.status into v_session
  from public.girlloop_random_chat_sessions s
  join public.girlloop_random_chat_participants p on p.session_id = s.id
  where s.id = p_session_id and p.app_user_id = p_app_user_id
  for update of s, p;
  if not found then
    raise exception using errcode = '42501', message = 'You are not a participant in this chat.';
  end if;
  if v_session.status = 'connected' then
    update public.girlloop_random_chat_sessions
    set status = 'ended', ended_at = clock_timestamp(), end_reason = v_reason
    where id = p_session_id;
    delete from public.girlloop_random_chat_participants where session_id = p_session_id;
    perform public.gl_random_chat_emit(
      v_session.user_a_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',p_session_id,'reason',v_reason)
    );
    perform public.gl_random_chat_emit(
      v_session.user_b_id, 'random-chat:ended',
      jsonb_build_object('type','random-chat:ended','sessionId',p_session_id,'reason',v_reason)
    );
  end if;
  return jsonb_build_object('ok',true);
end;
$function$;

drop function if exists public.gl_random_chat_next(uuid, uuid);

create or replace function public.gl_random_chat_next(
  p_app_user_id uuid,
  p_session_id uuid default null,
  p_preferred_gender text default 'any',
  p_preferred_age_range text default 'any'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_peer_id uuid;
  v_premium boolean;
  v_recent_free_skips integer;
  v_skip_count integer;
  v_preferred_gender text;
  v_preferred_age_range text;
  v_result jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  perform public.gl_random_chat_cleanup();
  select a.profile_data into v_profile
  from public.girlloop_app_accounts a where a.app_user_id = p_app_user_id;
  if not found or not public.gl_random_chat_profile_eligible(v_profile) then
    raise exception using errcode = '42501', message = 'Independent age assurance is required.';
  end if;
  if p_preferred_gender is null
    or p_preferred_gender not in ('any','male','female','gay','lesbian','both')
    or p_preferred_age_range is null
    or p_preferred_age_range not in ('any','18-22','23-27','28-35','36+') then
    raise exception using errcode = '22023', message = 'Choose valid Random Chat preferences.';
  end if;
  v_premium := public.gl_random_chat_is_premium(v_profile);
  v_preferred_gender := case when v_premium then p_preferred_gender else 'any' end;
  v_preferred_age_range := case when v_premium then p_preferred_age_range else 'any' end;

  select case when s.user_a_id = p_app_user_id then s.user_b_id else s.user_a_id end
    into v_peer_id
  from public.girlloop_random_chat_sessions s
  join public.girlloop_random_chat_participants p on p.session_id = s.id
  where p.app_user_id = p_app_user_id
    and (p_session_id is null or s.id = p_session_id)
    and s.status = 'connected'
  for update of s, p;

  if p_session_id is not null and v_peer_id is null then
    raise exception using errcode = 'P0002', message = 'Active chat session not found.';
  end if;

  if not v_premium then
    select count(*) into v_recent_free_skips
    from public.girlloop_random_chat_skip_events e
    where e.app_user_id = p_app_user_id
      and e.created_at > clock_timestamp() - interval '24 hours';
    if v_recent_free_skips >= 10 then
      raise exception using errcode = 'P0001', message = 'Free skip allowance reached. Premium includes unlimited skips.';
    end if;
  end if;

  if v_peer_id is not null then
    insert into public.girlloop_random_chat_skip_exclusions (app_user_id, excluded_user_id, expires_at)
    values
      (p_app_user_id, v_peer_id, clock_timestamp() + interval '10 minutes'),
      (v_peer_id, p_app_user_id, clock_timestamp() + interval '10 minutes')
    on conflict (app_user_id, excluded_user_id) do update
      set expires_at = excluded.expires_at;
    perform public.gl_random_chat_end(p_app_user_id, (
      select p.session_id from public.girlloop_random_chat_participants p
      where p.app_user_id = p_app_user_id
    ), 'skipped');
  end if;

  insert into public.girlloop_random_chat_skip_events (app_user_id)
  values (p_app_user_id);
  v_skip_count := coalesce(nullif(v_profile->>'chatSkipCount','')::integer,0) + 1;
  update public.girlloop_app_accounts
  set profile_data = jsonb_set(profile_data, '{chatSkipCount}', to_jsonb(v_skip_count), true),
      updated_at = clock_timestamp()
  where app_user_id = p_app_user_id;

  insert into public.girlloop_random_chat_queue (
    app_user_id, preferred_gender, preferred_age_range, search_attempts, joined_at, last_seen_at
  ) values (
    p_app_user_id, v_preferred_gender, v_preferred_age_range, 0, clock_timestamp(), clock_timestamp()
  )
  on conflict (app_user_id) do update set last_seen_at = clock_timestamp();

  v_result := public.gl_random_chat_try_match(p_app_user_id);
  return v_result || jsonb_build_object(
    'chatSkipCount', v_skip_count,
    'showPremiumPromo', (not v_premium and v_skip_count > 0 and mod(v_skip_count,10) = 0),
    'skipMessage', null,
    'skipDurationMs', 3200
  );
end;
$function$;

create or replace function public.gl_random_chat_send_message(
  p_app_user_id uuid,
  p_session_id uuid,
  p_body text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session record;
  v_peer_profile jsonb;
  v_sender_profile jsonb;
  v_message public.girlloop_random_chat_messages%rowtype;
  v_payload jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  if p_body is null or char_length(btrim(p_body)) < 1 or char_length(btrim(p_body)) > 2000 then
    raise exception using errcode = '22023', message = 'Message must be 1-2000 characters.';
  end if;

  select s.id, s.user_a_id, s.user_b_id, s.status
  into v_session
  from public.girlloop_random_chat_sessions s
  join public.girlloop_random_chat_participants p on p.session_id = s.id
  where s.id = p_session_id and p.app_user_id = p_app_user_id
  for update of s, p;
  if not found or v_session.status <> 'connected' then
    raise exception using errcode = '42501', message = 'This chat session is no longer active.';
  end if;

  select profile_data into v_sender_profile
  from public.girlloop_app_accounts where app_user_id = p_app_user_id;
  if not public.gl_random_chat_profile_eligible(v_sender_profile) then
    raise exception using errcode = '42501', message = 'Your Random Chat access is no longer eligible.';
  end if;
  if v_session.user_a_id = p_app_user_id then
    select profile_data into v_peer_profile from public.girlloop_app_accounts where app_user_id = v_session.user_b_id;
  else
    select profile_data into v_peer_profile from public.girlloop_app_accounts where app_user_id = v_session.user_a_id;
  end if;
  if not public.gl_random_chat_profile_eligible(v_peer_profile) then
    raise exception using errcode = '42501', message = 'The other participant is no longer eligible.';
  end if;
  if exists (
    select 1 from public.girlloop_user_blocks b
    where (b.blocker_user_id = v_session.user_a_id and b.blocked_user_id = v_session.user_b_id)
       or (b.blocker_user_id = v_session.user_b_id and b.blocked_user_id = v_session.user_a_id)
  ) then
    raise exception using errcode = '42501', message = 'Messaging is unavailable with this user.';
  end if;

  insert into public.girlloop_random_chat_messages (session_id, sender_user_id, body)
  values (p_session_id, p_app_user_id, btrim(p_body))
  returning * into v_message;
  update public.girlloop_random_chat_participants
  set last_seen_at = clock_timestamp()
  where app_user_id = p_app_user_id;
  v_payload := jsonb_build_object(
    'type','random-chat:message',
    'message',jsonb_build_object(
      'id',v_message.id,
      'sessionId',v_message.session_id,
      'senderId',v_message.sender_user_id,
      'body',v_message.body,
      'createdAt',v_message.created_at
    )
  );
  perform public.gl_random_chat_emit(v_session.user_a_id, 'random-chat:message', v_payload);
  perform public.gl_random_chat_emit(v_session.user_b_id, 'random-chat:message', v_payload);
  delete from public.girlloop_random_chat_messages m
  where m.session_id = p_session_id
    and m.id not in (
      select recent.id
      from public.girlloop_random_chat_messages recent
      where recent.session_id = p_session_id
      order by recent.created_at desc, recent.id desc
      limit 200
    );
  return v_payload->'message';
end;
$function$;

-- Match and block transactions share this lock first, then take account rows in
-- stable UUID order. This closes the insert-trigger race without changing the RPC contract.
create or replace function public.gl_user_block(
  p_blocker_user_id uuid,
  p_blocked_user_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result public.girlloop_user_blocks;
begin
  if p_blocker_user_id is null or p_blocked_user_id is null
    or p_blocker_user_id = p_blocked_user_id then
    raise exception using errcode = '22023', message = 'Invalid block target.';
  end if;

  perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')::bigint);
  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (p_blocker_user_id, p_blocked_user_id)
  order by app_user_id
  for update;

  if (select count(*)
      from public.girlloop_app_accounts
      where app_user_id in (p_blocker_user_id, p_blocked_user_id)) <> 2 then
    raise exception using errcode = 'P0002', message = 'User not found.';
  end if;

  insert into public.girlloop_user_blocks (blocker_user_id, blocked_user_id)
  values (p_blocker_user_id, p_blocked_user_id)
  on conflict (blocker_user_id, blocked_user_id)
  do update set created_at = excluded.created_at
  returning * into v_result;

  delete from public.girlloop_friendships
  where user_low_id = least(p_blocker_user_id, p_blocked_user_id)
    and user_high_id = greatest(p_blocker_user_id, p_blocked_user_id);

  return to_jsonb(v_result);
end;
$function$;

-- Each RPC is callable only with the backend service-role credential.
revoke all on function public.gl_random_chat_profile_eligible(jsonb) from public, anon, authenticated;
revoke all on function public.gl_random_chat_is_premium(jsonb) from public, anon, authenticated;
revoke all on function public.gl_random_chat_age_matches(integer,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_emit(uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.gl_random_chat_session_json(uuid) from public, anon, authenticated;
revoke all on function public.gl_random_chat_try_match(uuid) from public, anon, authenticated;
revoke all on function public.gl_random_chat_cleanup() from public, anon, authenticated;
revoke all on function public.gl_random_chat_join(uuid,text,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_heartbeat(uuid) from public, anon, authenticated;
revoke all on function public.gl_random_chat_active(uuid) from public, anon, authenticated;
revoke all on function public.gl_random_chat_leave(uuid) from public, anon, authenticated;
revoke all on function public.gl_random_chat_end(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_next(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_send_message(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_end_for_user(uuid,text) from public, anon, authenticated;
revoke all on function public.gl_random_chat_on_block() from public, anon, authenticated;
revoke all on function public.gl_random_chat_on_account_profile_update() from public, anon, authenticated;
grant execute on function public.gl_random_chat_profile_eligible(jsonb) to service_role;
grant execute on function public.gl_random_chat_is_premium(jsonb) to service_role;
grant execute on function public.gl_random_chat_age_matches(integer,text) to service_role;
grant execute on function public.gl_random_chat_emit(uuid,text,jsonb) to service_role;
grant execute on function public.gl_random_chat_session_json(uuid) to service_role;
grant execute on function public.gl_random_chat_try_match(uuid) to service_role;
grant execute on function public.gl_random_chat_cleanup() to service_role;
grant execute on function public.gl_random_chat_join(uuid,text,text) to service_role;
grant execute on function public.gl_random_chat_heartbeat(uuid) to service_role;
grant execute on function public.gl_random_chat_active(uuid) to service_role;
grant execute on function public.gl_random_chat_leave(uuid) to service_role;
grant execute on function public.gl_random_chat_end(uuid,uuid,text) to service_role;
grant execute on function public.gl_random_chat_next(uuid,uuid,text,text) to service_role;
grant execute on function public.gl_random_chat_send_message(uuid,uuid,text) to service_role;
grant execute on function public.gl_random_chat_end_for_user(uuid,text) to service_role;

comment on table public.girlloop_random_chat_queue is
  'Service-only FIFO queue for independently age-verified adult random text chat accounts.';
comment on table public.girlloop_random_chat_participants is
  'Unique active session membership; primary key enforces at most one active random session per app account.';
comment on table public.girlloop_random_chat_events is
  'Per-recipient durable event stream for cross-instance authenticated SSE delivery.';
