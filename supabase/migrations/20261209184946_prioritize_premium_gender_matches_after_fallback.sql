-- Preserve the preferred Premium gender as a priority after general fallback.
-- The age-range filter and server-side entitlement checks remain unchanged.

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

  -- Keep the preferred gender as a soft priority after broad fallback.
  -- The seeker's requested category ranks first; the candidate's own Premium
  -- preference is the secondary tie-breaker. Age ranges remain strict below.
  for v_candidate in
    select q.app_user_id, q.joined_at
    from public.girlloop_random_chat_queue q
    join public.girlloop_app_accounts candidate_account
      on candidate_account.app_user_id = q.app_user_id
    where q.app_user_id <> p_user_id
    order by
      case
        when v_current_premium
          and v_current.search_attempts >= 2
          and v_current.preferred_gender <> 'any'
          and coalesce(candidate_account.profile_data->>'gender','') = v_current.preferred_gender
        then 0 else 1
      end asc,
      case
        when public.gl_random_chat_is_premium(candidate_account.profile_data)
          and q.preferred_gender <> 'any'
          and v_current_gender = q.preferred_gender
        then 0 else 1
      end asc,
      q.joined_at asc,
      q.app_user_id asc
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
