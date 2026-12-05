-- Durable friendships, blocks, and accepted-friend direct messages.
-- The app uses its own UUID identity records, not Supabase Auth UUIDs from profiles.
-- All access is server-only; the browser roles receive no table or function privileges.

create table if not exists public.girlloop_friendships (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  addressee_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  user_low_id uuid generated always as (least(requester_user_id, addressee_user_id)) stored,
  user_high_id uuid generated always as (greatest(requester_user_id, addressee_user_id)) stored,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint girlloop_friendships_no_self check (requester_user_id <> addressee_user_id),
  constraint girlloop_friendships_unique_pair unique (user_low_id, user_high_id)
);

create index if not exists girlloop_friendships_requester_idx
  on public.girlloop_friendships (requester_user_id, status, created_at desc);
create index if not exists girlloop_friendships_addressee_idx
  on public.girlloop_friendships (addressee_user_id, status, created_at desc);

create table if not exists public.girlloop_user_blocks (
  blocker_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  blocked_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint girlloop_user_blocks_no_self check (blocker_user_id <> blocked_user_id),
  primary key (blocker_user_id, blocked_user_id)
);
create index if not exists girlloop_user_blocks_blocked_idx
  on public.girlloop_user_blocks (blocked_user_id, created_at desc);

create table if not exists public.girlloop_direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  recipient_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint girlloop_direct_messages_no_self check (sender_user_id <> recipient_user_id)
);
create index if not exists girlloop_dm_sender_history_idx
  on public.girlloop_direct_messages (sender_user_id, recipient_user_id, created_at desc);
create index if not exists girlloop_dm_recipient_history_idx
  on public.girlloop_direct_messages (recipient_user_id, sender_user_id, created_at desc);

alter table public.girlloop_friendships enable row level security;
alter table public.girlloop_user_blocks enable row level security;
alter table public.girlloop_direct_messages enable row level security;

revoke all on public.girlloop_friendships from public, anon, authenticated;
revoke all on public.girlloop_user_blocks from public, anon, authenticated;
revoke all on public.girlloop_direct_messages from public, anon, authenticated;
grant all on public.girlloop_friendships to service_role;
grant all on public.girlloop_user_blocks to service_role;
grant all on public.girlloop_direct_messages to service_role;

create or replace function public.gl_friend_request(
  p_requester_user_id uuid,
  p_addressee_user_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_requester_profile jsonb;
  v_addressee_profile jsonb;
  v_friendship public.girlloop_friendships;
begin
  if p_requester_user_id is null or p_addressee_user_id is null
    or p_requester_user_id = p_addressee_user_id then
    raise exception using errcode = '22023', message = 'Choose another account.';
  end if;

  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (p_requester_user_id, p_addressee_user_id)
  order by app_user_id
  for update;

  select profile_data into v_requester_profile
  from public.girlloop_app_accounts
  where app_user_id = p_requester_user_id;

  select profile_data into v_addressee_profile
  from public.girlloop_app_accounts
  where app_user_id = p_addressee_user_id;

  if v_requester_profile is null or v_addressee_profile is null then
    raise exception using errcode = 'P0002', message = 'User not found.';
  end if;

  if coalesce((v_requester_profile->>'isBanned')::boolean, false)
    or coalesce((v_addressee_profile->>'isBanned')::boolean, false)
    or coalesce(v_requester_profile->>'accountStatus', 'active') <> 'active'
    or coalesce(v_addressee_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot send or receive friend requests.';
  end if;

  if coalesce(v_requester_profile->>'ageGroup', '') = ''
    or coalesce(v_requester_profile->>'ageGroup', '') <> coalesce(v_addressee_profile->>'ageGroup', '') then
    raise exception using errcode = '42501', message = 'Teens and adults use separate spaces and cannot connect.';
  end if;

  if exists (
    select 1 from public.girlloop_user_blocks b
    where (b.blocker_user_id = p_requester_user_id and b.blocked_user_id = p_addressee_user_id)
       or (b.blocker_user_id = p_addressee_user_id and b.blocked_user_id = p_requester_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Cannot send a request to a blocked account.';
  end if;

  select * into v_friendship
  from public.girlloop_friendships
  where user_low_id = least(p_requester_user_id, p_addressee_user_id)
    and user_high_id = greatest(p_requester_user_id, p_addressee_user_id)
  for update;

  if found then
    if v_friendship.status = 'accepted' then
      raise exception using errcode = '23505', message = 'You are already friends.';
    elsif v_friendship.status = 'pending' then
      if v_friendship.requester_user_id = p_addressee_user_id
        and v_friendship.addressee_user_id = p_requester_user_id then
        update public.girlloop_friendships
        set status = 'accepted', updated_at = now()
        where id = v_friendship.id
        returning * into v_friendship;
      else
        raise exception using errcode = '55000', message = 'Friend request already pending.';
      end if;
    else
      update public.girlloop_friendships
      set requester_user_id = p_requester_user_id,
          addressee_user_id = p_addressee_user_id,
          status = 'pending',
          created_at = now(),
          updated_at = now()
      where id = v_friendship.id
      returning * into v_friendship;
    end if;
  else
    insert into public.girlloop_friendships (requester_user_id, addressee_user_id, status)
    values (p_requester_user_id, p_addressee_user_id, 'pending')
    returning * into v_friendship;
  end if;

  return to_jsonb(v_friendship);
end;
$function$;

create or replace function public.gl_friend_respond(
  p_friendship_id uuid,
  p_actor_user_id uuid,
  p_action text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_friendship public.girlloop_friendships;
  v_actor_profile jsonb;
begin
  if p_action not in ('accept','decline') then
    raise exception using errcode = '22023', message = 'Choose accept or decline.';
  end if;

  select profile_data into v_actor_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id;

  if v_actor_profile is null
    or coalesce((v_actor_profile->>'isBanned')::boolean, false)
    or coalesce(v_actor_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot respond to the request.';
  end if;

  select * into v_friendship
  from public.girlloop_friendships
  where id = p_friendship_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Friend request not found.';
  end if;
  if v_friendship.addressee_user_id <> p_actor_user_id then
    raise exception using errcode = '42501', message = 'Only the recipient can respond to this request.';
  end if;
  if v_friendship.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This request was already handled.';
  end if;

  update public.girlloop_friendships
  set status = case when p_action = 'accept' then 'accepted' else 'declined' end,
      updated_at = now()
  where id = p_friendship_id
  returning * into v_friendship;

  return to_jsonb(v_friendship);
end;
$function$;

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

  if not exists (select 1 from public.girlloop_app_accounts where app_user_id = p_blocker_user_id)
    or not exists (select 1 from public.girlloop_app_accounts where app_user_id = p_blocked_user_id) then
    raise exception using errcode = 'P0002', message = 'User not found.';
  end if;

  insert into public.girlloop_user_blocks (blocker_user_id, blocked_user_id)
  values (p_blocker_user_id, p_blocked_user_id)
  on conflict (blocker_user_id, blocked_user_id) do update set created_at = excluded.created_at
  returning * into v_result;

  return to_jsonb(v_result);
end;
$function$;

create or replace function public.gl_user_unblock(
  p_blocker_user_id uuid,
  p_blocked_user_id uuid
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  delete from public.girlloop_user_blocks
  where blocker_user_id = p_blocker_user_id
    and blocked_user_id = p_blocked_user_id;
  return found;
end;
$function$;

create or replace function public.gl_direct_message_send(
  p_sender_user_id uuid,
  p_recipient_user_id uuid,
  p_body text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_sender_profile jsonb;
  v_recipient_profile jsonb;
  v_message public.girlloop_direct_messages;
begin
  if p_sender_user_id is null or p_recipient_user_id is null
    or p_sender_user_id = p_recipient_user_id then
    raise exception using errcode = '22023', message = 'Invalid message recipient.';
  end if;

  if p_body is null or char_length(btrim(p_body)) < 1 or char_length(p_body) > 2000 then
    raise exception using errcode = '22023', message = 'Message must be 1–2000 characters.';
  end if;

  select profile_data into v_sender_profile
  from public.girlloop_app_accounts
  where app_user_id = p_sender_user_id;

  select profile_data into v_recipient_profile
  from public.girlloop_app_accounts
  where app_user_id = p_recipient_user_id;

  if v_sender_profile is null or v_recipient_profile is null then
    raise exception using errcode = 'P0002', message = 'Friend not found.';
  end if;

  if coalesce((v_sender_profile->>'isBanned')::boolean, false)
    or coalesce((v_recipient_profile->>'isBanned')::boolean, false)
    or coalesce(v_sender_profile->>'accountStatus', 'active') <> 'active'
    or coalesce(v_recipient_profile->>'accountStatus', 'active') <> 'active' then
    raise exception using errcode = '42501', message = 'This account cannot send or receive messages.';
  end if;

  if coalesce((v_sender_profile->>'chatRestricted')::boolean, false) then
    raise exception using errcode = '42501', message = 'Your chat access is restricted by moderation.';
  end if;

  if coalesce(v_sender_profile->>'ageGroup', '') = ''
    or coalesce(v_sender_profile->>'ageGroup', '') <> coalesce(v_recipient_profile->>'ageGroup', '') then
    raise exception using errcode = '42501', message = 'Age-group separation prevents this message.';
  end if;

  if not exists (
    select 1 from public.girlloop_friendships f
    where f.user_low_id = least(p_sender_user_id, p_recipient_user_id)
      and f.user_high_id = greatest(p_sender_user_id, p_recipient_user_id)
      and f.status = 'accepted'
  ) then
    raise exception using errcode = '42501', message = 'Only accepted friends can message each other.';
  end if;

  if exists (
    select 1 from public.girlloop_user_blocks b
    where (b.blocker_user_id = p_sender_user_id and b.blocked_user_id = p_recipient_user_id)
       or (b.blocker_user_id = p_recipient_user_id and b.blocked_user_id = p_sender_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Messaging is unavailable with this user.';
  end if;

  insert into public.girlloop_direct_messages (sender_user_id, recipient_user_id, body)
  values (p_sender_user_id, p_recipient_user_id, btrim(p_body))
  returning * into v_message;

  return to_jsonb(v_message);
end;
$function$;

revoke execute on function public.gl_friend_request(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_friend_respond(uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.gl_user_block(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_user_unblock(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_direct_message_send(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.gl_friend_request(uuid,uuid) to service_role;
grant execute on function public.gl_friend_respond(uuid,uuid,text) to service_role;
grant execute on function public.gl_user_block(uuid,uuid) to service_role;
grant execute on function public.gl_user_unblock(uuid,uuid) to service_role;
grant execute on function public.gl_direct_message_send(uuid,uuid,text) to service_role;
