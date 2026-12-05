-- Durable, age-separated community groups for the persistent GirlLoop app identity model.
-- Groups are free in this release stage. Paid group fees stay disabled until an audited
-- wallet/group transaction and product policy for teen accounts are implemented.

create table if not exists public.girlloop_groups (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  name text not null check (char_length(btrim(name)) between 3 and 48),
  description text not null check (char_length(btrim(description)) between 10 and 280),
  category text not null default 'Community',
  cover_image_url text,
  rules text[] not null default array[]::text[],
  is_official boolean not null default false,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  age_space text not null check (age_space in ('teen', 'adult')),
  entry_fee_inr integer not null default 0 check (entry_fee_inr = 0),
  creation_fee_inr integer not null default 0 check (creation_fee_inr = 0),
  owner_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  status text not null default 'active' check (status in ('active', 'pending_review', 'suspended', 'deleted')),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists girlloop_groups_age_status_idx
  on public.girlloop_groups (age_space, status, is_enabled, is_official);
create index if not exists girlloop_groups_owner_idx
  on public.girlloop_groups (owner_user_id, updated_at desc);

create table if not exists public.girlloop_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.girlloop_groups(id) on delete cascade,
  user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  age_space text not null check (age_space in ('teen', 'adult')),
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'active' check (status in ('active', 'pending', 'declined', 'removed', 'left')),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index if not exists girlloop_group_members_user_idx
  on public.girlloop_group_members (user_id, status, updated_at desc);
create index if not exists girlloop_group_members_group_idx
  on public.girlloop_group_members (group_id, age_space, status, joined_at);

create table if not exists public.girlloop_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.girlloop_groups(id) on delete cascade,
  sender_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  age_space text not null check (age_space in ('teen', 'adult')),
  body text not null check (char_length(btrim(body)) between 1 and 1200),
  deleted_by_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists girlloop_group_messages_history_idx
  on public.girlloop_group_messages (group_id, age_space, created_at desc)
  where deleted_at is null;

create table if not exists public.girlloop_group_reports (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.girlloop_groups(id) on delete cascade,
  message_id uuid references public.girlloop_group_messages(id) on delete set null,
  reporter_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 140),
  details text not null default '' check (char_length(details) <= 800),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 400),
  reviewed_by_user_id uuid references public.girlloop_app_accounts(app_user_id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists girlloop_group_reports_queue_idx
  on public.girlloop_group_reports (status, created_at desc);
create index if not exists girlloop_group_reports_group_idx
  on public.girlloop_group_reports (group_id, created_at desc);
create unique index if not exists girlloop_group_reports_one_open_message_report
  on public.girlloop_group_reports (group_id, reporter_user_id, message_id)
  where message_id is not null and status = 'open';

alter table public.girlloop_groups enable row level security;
alter table public.girlloop_group_members enable row level security;
alter table public.girlloop_group_messages enable row level security;
alter table public.girlloop_group_reports enable row level security;

revoke all on public.girlloop_groups from public, anon, authenticated;
revoke all on public.girlloop_group_members from public, anon, authenticated;
revoke all on public.girlloop_group_messages from public, anon, authenticated;
revoke all on public.girlloop_group_reports from public, anon, authenticated;
grant all on public.girlloop_groups to service_role;
grant all on public.girlloop_group_members to service_role;
grant all on public.girlloop_group_messages to service_role;
grant all on public.girlloop_group_reports to service_role;

-- Each official community is provisioned separately for teen and adult spaces.
insert into public.girlloop_groups
  (slug, name, description, category, rules, is_official, visibility, age_space, status, is_enabled)
select
  seed.slug || '-' || spaces.age_space,
  seed.name,
  seed.description,
  seed.category,
  seed.rules,
  true,
  'public',
  spaces.age_space,
  'active',
  true
from (values
  ('girls-community', 'Girls Community', 'A moderated space for supportive, respectful community conversations.', 'Community',
    array['Respect every member', 'Do not share private contact details', 'Report harassment or unsafe content']),
  ('gaming-community', 'Gaming Community', 'Discuss games, game design, esports, and friendly co-op ideas.', 'Gaming',
    array['Keep discussions friendly', 'Do not post suspicious links', 'Respect game and community rules']),
  ('music-entertainment', 'Music & Entertainment', 'Share music discoveries, films, shows, and creative recommendations.', 'Entertainment',
    array['Be respectful about different tastes', 'Do not share pirated streams', 'Mark spoilers clearly']),
  ('coding-technology', 'Coding & Technology', 'Learn programming, app development, debugging, and design together.', 'Technology',
    array['Keep technical advice constructive', 'No phishing or harmful scripts', 'Credit other creators']),
  ('study-learning', 'Study & Learning', 'A moderated place for study support, exam preparation, and learning goals.', 'Education',
    array['No cheating services or exam leaks', 'Support other learners respectfully', 'Keep posts relevant'])
) as seed(slug, name, description, category, rules)
cross join (values ('teen'), ('adult')) as spaces(age_space)
on conflict (slug) do nothing;

create or replace function public.gl_group_create(
  p_owner_user_id uuid,
  p_name text,
  p_description text,
  p_category text,
  p_visibility text,
  p_cover_image_url text,
  p_rules text[]
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_age_space text;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_description text := btrim(coalesce(p_description, ''));
  v_rules text[];
  v_group public.girlloop_groups;
begin
  if p_owner_user_id is null then
    raise exception using errcode = '22023', message = 'A registered account is required.';
  end if;

  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_owner_user_id and is_guest = false
  for update;

  if not found or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active'
    or coalesce((v_profile->>'groupRestricted')::boolean, false) then
    raise exception using errcode = '42501', message = 'This account cannot create groups.';
  end if;

if not coalesce((v_profile->>'ageVerified')::boolean, false)
    or not (
      (v_profile->>'ageGroup' = 'teen'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 13 and 17)
      or
      (v_profile->>'ageGroup' = 'adult'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 18 and 120)
    ) then
    raise exception using errcode = '42501', message = 'Enter your age to access age-separated groups.';
  end if;

  v_age_space := v_profile->>'ageGroup';
  if coalesce(v_age_space, '') not in ('teen', 'adult') then
    raise exception using errcode = '42501', message = 'A valid age space is required.';
  end if;
  if char_length(v_name) < 3 or char_length(v_name) > 48
    or char_length(v_description) < 10 or char_length(v_description) > 280 then
    raise exception using errcode = '22023', message = 'Group name or description is invalid.';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'private') then
    raise exception using errcode = '22023', message = 'Group visibility is invalid.';
  end if;
  if p_cover_image_url is not null and (
    char_length(p_cover_image_url) > 2048
    or p_cover_image_url !~ '^https://'
  ) then
    raise exception using errcode = '22023', message = 'Group cover image URL is invalid.';
  end if;

  select coalesce(array_agg(rule order by ordinal), array[]::text[])
  into v_rules
  from (
    select left(btrim(item.rule), 160) as rule, item.ordinal
    from unnest(coalesce(p_rules, array[]::text[])) with ordinality as item(rule, ordinal)
    where char_length(btrim(item.rule)) > 0
    order by item.ordinal
    limit 6
  ) as cleaned_rules;

  if cardinality(v_rules) = 0 then
    v_rules := array['Be respectful and keep discussions safe and friendly.'];
  end if;

  insert into public.girlloop_groups
    (name, description, category, cover_image_url, rules, is_official, visibility,
     age_space, entry_fee_inr, creation_fee_inr, owner_user_id, status, is_enabled)
  values
    (v_name, v_description, left(btrim(coalesce(p_category, 'Community')), 48),
     p_cover_image_url, v_rules, false, p_visibility, v_age_space, 0, 0,
     p_owner_user_id, 'active', true)
  returning * into v_group;

  insert into public.girlloop_group_members (group_id, user_id, age_space, role, status)
  values (v_group.id, p_owner_user_id, v_age_space, 'owner', 'active');

  return to_jsonb(v_group);
end;
$function$;

create or replace function public.gl_group_join(
  p_user_id uuid,
  p_group_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_group public.girlloop_groups;
  v_member public.girlloop_group_members;
  v_status text;
begin
  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_user_id and is_guest = false
  for update;
  if not found or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active'
    or coalesce((v_profile->>'groupRestricted')::boolean, false) then
    raise exception using errcode = '42501', message = 'This account cannot join groups.';
  end if;

  select * into v_group from public.girlloop_groups where id = p_group_id for update;
  if not found or v_group.status <> 'active' or not v_group.is_enabled then
    raise exception using errcode = 'P0002', message = 'Group not found or unavailable.';
  end if;
if not coalesce((v_profile->>'ageVerified')::boolean, false)
    or not (
      (v_profile->>'ageGroup' = 'teen'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 13 and 17)
      or
      (v_profile->>'ageGroup' = 'adult'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 18 and 120)
    ) then
    raise exception using errcode = '42501', message = 'Enter your age to access age-separated groups.';
  end if;

  if v_group.age_space <> coalesce(v_profile->>'ageGroup', '') then
    raise exception using errcode = '42501', message = 'This group is not available in your age space.';
  end if;

  select * into v_member
  from public.girlloop_group_members
  where group_id = p_group_id and user_id = p_user_id
  for update;

  if found and v_member.status in ('active', 'pending') then
    v_status := v_member.status;
  else
    v_status := case when v_group.visibility = 'private' and v_group.owner_user_id <> p_user_id
      then 'pending' else 'active' end;
    insert into public.girlloop_group_members
      (group_id, user_id, age_space, role, status, joined_at, updated_at)
    values (p_group_id, p_user_id, v_group.age_space, 'member', v_status, now(), now())
    on conflict (group_id, user_id) do update
      set age_space = excluded.age_space, role = 'member', status = excluded.status,
          joined_at = now(), updated_at = now()
    returning * into v_member;
  end if;

  return jsonb_build_object('group', to_jsonb(v_group), 'status', v_status);
end;
$function$;

create or replace function public.gl_group_leave(
  p_user_id uuid,
  p_group_id uuid
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_group public.girlloop_groups;
begin
  select * into v_group from public.girlloop_groups where id = p_group_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Group not found.';
  end if;
  if v_group.owner_user_id = p_user_id then
    raise exception using errcode = '22023', message = 'Group owners cannot leave their own group.';
  end if;

  update public.girlloop_group_members
  set status = 'left', updated_at = now()
  where group_id = p_group_id and user_id = p_user_id and status in ('active', 'pending');
  return found;
end;
$function$;

create or replace function public.gl_group_send_message(
  p_sender_user_id uuid,
  p_group_id uuid,
  p_body text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_group public.girlloop_groups;
  v_message public.girlloop_group_messages;
begin
  if char_length(btrim(coalesce(p_body, ''))) < 1 or char_length(p_body) > 1200 then
    raise exception using errcode = '22023', message = 'Message must be 1–1200 characters.';
  end if;

  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_sender_user_id and is_guest = false;
  if not found or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active'
    or coalesce((v_profile->>'groupRestricted')::boolean, false) then
    raise exception using errcode = '42501', message = 'This account cannot post in groups.';
  end if;

  select * into v_group
  from public.girlloop_groups
  where id = p_group_id
  for update;
  if not found or v_group.status <> 'active' or not v_group.is_enabled then
    raise exception using errcode = 'P0002', message = 'Group not found or currently paused.';
  end if;
if not coalesce((v_profile->>'ageVerified')::boolean, false)
    or not (
      (v_profile->>'ageGroup' = 'teen'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 13 and 17)
      or
      (v_profile->>'ageGroup' = 'adult'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 18 and 120)
    ) then
    raise exception using errcode = '42501', message = 'Enter your age to access age-separated groups.';
  end if;

  if v_group.age_space <> coalesce(v_profile->>'ageGroup', '') then
    raise exception using errcode = '42501', message = 'This group is not available in your age space.';
  end if;

  if not exists (
    select 1 from public.girlloop_group_members m
    where m.group_id = p_group_id and m.user_id = p_sender_user_id
      and m.age_space = v_group.age_space and m.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Only active group members can post.';
  end if;

  insert into public.girlloop_group_messages (group_id, sender_user_id, age_space, body)
  values (p_group_id, p_sender_user_id, v_group.age_space, btrim(p_body))
  returning * into v_message;

  return to_jsonb(v_message);
end;
$function$;

create or replace function public.gl_group_report(
  p_reporter_user_id uuid,
  p_group_id uuid,
  p_message_id uuid,
  p_reason text,
  p_details text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_group public.girlloop_groups;
  v_report public.girlloop_group_reports;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_details text := left(btrim(coalesce(p_details, '')), 800);
begin
  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_reporter_user_id and is_guest = false;
  if not found or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot submit a report.';
  end if;

  select * into v_group from public.girlloop_groups where id = p_group_id;
if not coalesce((v_profile->>'ageVerified')::boolean, false)
    or not (
      (v_profile->>'ageGroup' = 'teen'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 13 and 17)
      or
      (v_profile->>'ageGroup' = 'adult'
        and coalesce(nullif(v_profile->>'ageYears', '')::integer, 0) between 18 and 120)
    ) then
    raise exception using errcode = '42501', message = 'Enter your age to access age-separated groups.';
  end if;

  if not found or v_group.age_space <> coalesce(v_profile->>'ageGroup', '') then
    raise exception using errcode = 'P0002', message = 'Group not found.';
  end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 140 then
    raise exception using errcode = '22023', message = 'Please enter a brief report reason.';
  end if;
  if not exists (
    select 1 from public.girlloop_group_members
    where group_id = p_group_id and user_id = p_reporter_user_id
      and age_space = v_group.age_space and status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Join the group before submitting a report.';
  end if;
  if p_message_id is not null and not exists (
    select 1 from public.girlloop_group_messages
    where id = p_message_id and group_id = p_group_id and age_space = v_group.age_space
  ) then
    raise exception using errcode = '22023', message = 'The reported message does not belong to this group.';
  end if;

  insert into public.girlloop_group_reports
    (group_id, message_id, reporter_user_id, reason, details)
  values (p_group_id, p_message_id, p_reporter_user_id, v_reason, v_details)
  returning * into v_report;

  return to_jsonb(v_report);
end;
$function$;

create or replace function public.gl_group_moderate(
  p_actor_user_id uuid,
  p_group_id uuid,
  p_action text,
  p_target_user_id uuid,
  p_message_id uuid
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_group public.girlloop_groups;
  v_actor_profile jsonb;
  v_target public.girlloop_group_members;
  v_actor_role text;
begin
  select profile_data into v_actor_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id and is_guest = false;
  if not found or coalesce((v_actor_profile->>'isBanned')::boolean, false)
    or coalesce(v_actor_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot moderate groups.';
  end if;
  v_actor_role := coalesce(v_actor_profile->>'role', 'user');

  select * into v_group from public.girlloop_groups where id = p_group_id for update;
  if not found or v_group.status = 'deleted' then
    raise exception using errcode = 'P0002', message = 'Group not found.';
  end if;
  if v_group.owner_user_id <> p_actor_user_id and v_actor_role not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'Only the group owner or an administrator can moderate.';
  end if;

  if p_action = 'delete_message' then
    if p_message_id is null then
      raise exception using errcode = '22023', message = 'Message identifier is required.';
    end if;
    update public.girlloop_group_messages
    set deleted_at = now(), deleted_by_user_id = p_actor_user_id
    where id = p_message_id and group_id = p_group_id and deleted_at is null;
    return found;
  end if;

  if p_target_user_id is null or p_target_user_id = v_group.owner_user_id then
    raise exception using errcode = '22023', message = 'A valid group member is required.';
  end if;
  select * into v_target
  from public.girlloop_group_members
  where group_id = p_group_id and user_id = p_target_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Group member not found.';
  end if;

  if p_action = 'approve_member' then
    update public.girlloop_group_members set status = 'active', updated_at = now()
    where id = v_target.id and status = 'pending';
  elsif p_action = 'decline_member' then
    update public.girlloop_group_members set status = 'declined', updated_at = now()
    where id = v_target.id and status = 'pending';
  elsif p_action = 'remove_member' then
    update public.girlloop_group_members set status = 'removed', updated_at = now()
    where id = v_target.id and status in ('active', 'pending');
  else
    raise exception using errcode = '22023', message = 'Unsupported group moderation action.';
  end if;
  return found;
end;
$function$;

create or replace function public.gl_group_admin_update(
  p_actor_user_id uuid,
  p_group_id uuid,
  p_is_enabled boolean,
  p_status text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_group public.girlloop_groups;
begin
  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id and is_guest = false;
  if not found
    or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active'
    or coalesce(v_profile->>'role', 'user') not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if p_status is not null and p_status not in ('active', 'pending_review', 'suspended', 'deleted') then
    raise exception using errcode = '22023', message = 'Invalid group status.';
  end if;

  update public.girlloop_groups
  set is_enabled = coalesce(p_is_enabled, is_enabled),
      status = coalesce(p_status, status),
      updated_at = now()
  where id = p_group_id
  returning * into v_group;
  if not found then
    raise exception using errcode = 'P0002', message = 'Group not found.';
  end if;
  return to_jsonb(v_group);
end;
$function$;

create or replace function public.gl_group_review_report(
  p_actor_user_id uuid,
  p_report_id uuid,
  p_status text,
  p_admin_notes text,
  p_suspend_group boolean
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_report public.girlloop_group_reports;
begin
  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id and is_guest = false;
  if not found or coalesce(v_profile->>'role', 'user') not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if coalesce(p_status, '') not in ('open', 'reviewed', 'dismissed', 'action_taken') then
    raise exception using errcode = '22023', message = 'Invalid report status.';
  end if;

  update public.girlloop_group_reports
  set status = p_status,
      admin_notes = left(btrim(coalesce(p_admin_notes, '')), 400),
      reviewed_by_user_id = p_actor_user_id,
      reviewed_at = now()
  where id = p_report_id
  returning * into v_report;
  if not found then
    raise exception using errcode = 'P0002', message = 'Group report not found.';
  end if;

  if coalesce(p_suspend_group, false) then
    update public.girlloop_groups
    set status = 'suspended', is_enabled = false, updated_at = now()
    where id = v_report.group_id;
  end if;

  return to_jsonb(v_report);
end;
$function$;

revoke execute on function public.gl_group_create(uuid,text,text,text,text,text,text[]) from public, anon, authenticated;
revoke execute on function public.gl_group_join(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_group_leave(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_group_send_message(uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.gl_group_report(uuid,uuid,uuid,text,text) from public, anon, authenticated;
revoke execute on function public.gl_group_moderate(uuid,uuid,text,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_group_admin_update(uuid,uuid,boolean,text) from public, anon, authenticated;
revoke execute on function public.gl_group_review_report(uuid,uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.gl_group_create(uuid,text,text,text,text,text,text[]) to service_role;
grant execute on function public.gl_group_join(uuid,uuid) to service_role;
grant execute on function public.gl_group_leave(uuid,uuid) to service_role;
grant execute on function public.gl_group_send_message(uuid,uuid,text) to service_role;
grant execute on function public.gl_group_report(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.gl_group_moderate(uuid,uuid,text,uuid,uuid) to service_role;
grant execute on function public.gl_group_admin_update(uuid,uuid,boolean,text) to service_role;
grant execute on function public.gl_group_review_report(uuid,uuid,text,text,boolean) to service_role;
