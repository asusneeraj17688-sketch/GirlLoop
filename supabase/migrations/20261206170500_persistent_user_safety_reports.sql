-- Persist user safety reports and moderator decisions across restarts and instances.
create table if not exists public.girlloop_user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  reporter_username text not null check (char_length(reporter_username) between 1 and 48),
  reported_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  reported_username text not null check (char_length(reported_username) between 1 and 48),
  source text not null check (source in ('friend_call', 'random_video', 'profile')),
  call_id text check (call_id is null or char_length(call_id) <= 120),
  call_type text check (call_type is null or call_type in ('audio', 'video', 'random_video')),
  reason text not null check (char_length(btrim(reason)) between 1 and 120),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open'
    check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 500),
  reviewed_by_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists girlloop_user_reports_queue_idx
  on public.girlloop_user_reports (status, created_at desc);
create index if not exists girlloop_user_reports_target_idx
  on public.girlloop_user_reports (reported_user_id, created_at desc);
create index if not exists girlloop_user_reports_reporter_idx
  on public.girlloop_user_reports (reporter_user_id, created_at desc);

alter table public.girlloop_user_reports enable row level security;
revoke all on public.girlloop_user_reports from public, anon, authenticated;
grant all on public.girlloop_user_reports to service_role;

create or replace function public.gl_user_report_create(
  p_reporter_user_id uuid,
  p_reported_user_id uuid,
  p_source text,
  p_call_id text,
  p_call_type text,
  p_reason text,
  p_details text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_reporter_profile jsonb;
  v_reported_profile jsonb;
  v_report public.girlloop_user_reports;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_details text := coalesce(p_details, '');
begin
  if p_reporter_user_id is null or p_reported_user_id is null
    or p_reporter_user_id = p_reported_user_id then
    raise exception using errcode = '22023', message = 'Choose another account to report.';
  end if;

  if p_source is null or p_source not in ('friend_call', 'random_video', 'profile') then
    raise exception using errcode = '22023', message = 'Invalid report source.';
  end if;

  if v_reason = '' or char_length(v_reason) > 120 then
    raise exception using errcode = '22023', message = 'Please provide a short report reason.';
  end if;

  if char_length(v_details) > 1000
    or (p_call_id is not null and char_length(p_call_id) > 120)
    or (p_call_type is not null and p_call_type not in ('audio', 'video', 'random_video')) then
    raise exception using errcode = '22023', message = 'Report details are invalid or too long.';
  end if;

  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (p_reporter_user_id, p_reported_user_id)
  order by app_user_id
  for update;

  select profile_data into v_reporter_profile
  from public.girlloop_app_accounts
  where app_user_id = p_reporter_user_id;

  select profile_data into v_reported_profile
  from public.girlloop_app_accounts
  where app_user_id = p_reported_user_id;

  if v_reporter_profile is null or v_reported_profile is null then
    raise exception using errcode = 'P0002', message = 'Reported account not found.';
  end if;

  if coalesce((v_reporter_profile->>'isBanned')::boolean, false)
    or coalesce(v_reporter_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot submit a safety report.';
  end if;

  insert into public.girlloop_user_reports (
    reporter_user_id, reporter_username, reported_user_id, reported_username,
    source, call_id, call_type, reason, details
  ) values (
    p_reporter_user_id,
    left(coalesce(v_reporter_profile->>'username', 'Member'), 48),
    p_reported_user_id,
    left(coalesce(v_reported_profile->>'username', 'Member'), 48),
    p_source,
    nullif(btrim(coalesce(p_call_id, '')), ''),
    p_call_type,
    v_reason,
    v_details
  )
  returning * into v_report;

  return to_jsonb(v_report);
end;
$function$;

create or replace function public.gl_user_report_review(
  p_report_id uuid,
  p_actor_user_id uuid,
  p_status text,
  p_admin_notes text,
  p_restrict_calls boolean,
  p_restrict_random_video boolean,
  p_ban_user boolean
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor_profile jsonb;
  v_actor_email text;
  v_report public.girlloop_user_reports;
  v_target public.girlloop_app_accounts;
  v_notes text := left(coalesce(p_admin_notes, ''), 500);
  v_reason text;
begin
  if p_report_id is null or p_actor_user_id is null then
    raise exception using errcode = '22023', message = 'A valid report and reviewer are required.';
  end if;

  if p_status is null or p_status not in ('open', 'reviewed', 'dismissed', 'action_taken') then
    raise exception using errcode = '22023', message = 'Invalid report status.';
  end if;

  select profile_data into v_actor_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id
  for update;

  if v_actor_profile is null
    or coalesce(v_actor_profile->>'role', 'user') not in ('admin', 'super_admin', 'moderator') then
    raise exception using errcode = '42501', message = 'Moderator access is required.';
  end if;
  v_actor_email := lower(btrim(coalesce(v_actor_profile->>'email', '')));

  select * into v_report
  from public.girlloop_user_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Safety report not found.';
  end if;

  if v_report.reported_user_id is not null then
    select * into v_target
    from public.girlloop_app_accounts
    where app_user_id = v_report.reported_user_id
    for update;

    if found then
      if p_restrict_calls or p_restrict_random_video then
        update public.girlloop_app_accounts
        set profile_data = profile_data || jsonb_build_object(
          'callRestricted', case
            when p_restrict_calls then true
            else coalesce((profile_data->>'callRestricted')::boolean, false)
          end,
          'randomVideoRestricted', case
            when p_restrict_calls or p_restrict_random_video then true
            else coalesce((profile_data->>'randomVideoRestricted')::boolean, false)
          end,
          'moderationReason', case
            when v_notes <> '' then v_notes
            else 'Restricted after a safety report review.'
          end
        ),
        updated_at = now()
        where app_user_id = v_report.reported_user_id;
      end if;

      if p_ban_user then
        v_reason := coalesce(nullif(v_notes, ''), v_report.reason, 'Account banned after a safety report.');
        if v_target.email is not null then
          insert into public.girlloop_account_moderation (
            user_email, app_user_id, username, is_banned, reason, banned_by_email, banned_at
          ) values (
            lower(btrim(v_target.email)), v_target.app_user_id::text,
            left(v_target.username, 48), true, left(v_reason, 300),
            nullif(v_actor_email, ''), now()
          )
          on conflict (user_email) do update set
            app_user_id = excluded.app_user_id,
            username = excluded.username,
            is_banned = true,
            reason = excluded.reason,
            banned_by_email = excluded.banned_by_email,
            banned_at = now(),
            updated_at = now();
        else
          update public.girlloop_app_accounts
          set profile_data = profile_data || jsonb_build_object(
            'isBanned', true,
            'accountStatus', 'banned',
            'moderationReason', left(v_reason, 300)
          ),
          updated_at = now()
          where app_user_id = v_report.reported_user_id;
        end if;
      end if;
    end if;
  end if;

  update public.girlloop_user_reports
  set status = p_status,
      admin_notes = v_notes,
      reviewed_by_user_id = p_actor_user_id,
      reviewed_at = now()
  where id = p_report_id
  returning * into v_report;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (
    coalesce(nullif(v_actor_email, ''), 'unknown'),
    'user_safety_report_reviewed',
    coalesce(v_target.email, v_report.reported_username),
    jsonb_build_object(
      'reportId', v_report.id,
      'status', v_report.status,
      'restrictCalls', coalesce(p_restrict_calls, false),
      'restrictRandomVideo', coalesce(p_restrict_random_video, false),
      'banUser', coalesce(p_ban_user, false)
    )
  );

  return to_jsonb(v_report);
end;
$function$;

revoke execute on function public.gl_user_report_create(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.gl_user_report_review(uuid,uuid,text,text,boolean,boolean,boolean) from public, anon, authenticated;
grant execute on function public.gl_user_report_create(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.gl_user_report_review(uuid,uuid,text,text,boolean,boolean,boolean) to service_role;
