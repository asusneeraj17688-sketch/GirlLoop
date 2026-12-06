-- Revalidate relationship safety on acceptance and serialize block/message operations.
-- The service-role API invokes these functions; browser roles remain denied.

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
  v_requester_user_id uuid;
  v_addressee_user_id uuid;
  v_requester_profile jsonb;
  v_addressee_profile jsonb;
begin
  if p_action not in ('accept', 'decline') then
    raise exception using errcode = '22023', message = 'Choose accept or decline.';
  end if;

  if p_friendship_id is null or p_actor_user_id is null then
    raise exception using errcode = '22023', message = 'A valid friend request is required.';
  end if;

  -- Read identifiers first, then lock both accounts in a consistent order.
  select requester_user_id, addressee_user_id
    into v_requester_user_id, v_addressee_user_id
  from public.girlloop_friendships
  where id = p_friendship_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Friend request not found.';
  end if;

  if v_addressee_user_id <> p_actor_user_id then
    raise exception using errcode = '42501', message = 'Only the recipient can respond to this request.';
  end if;

  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (v_requester_user_id, v_addressee_user_id)
  order by app_user_id
  for update;

  -- Re-read after acquiring account locks: a concurrent block may have removed it.
  select * into v_friendship
  from public.girlloop_friendships
  where id = p_friendship_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Friend request is no longer available.';
  end if;
  if v_friendship.addressee_user_id <> p_actor_user_id then
    raise exception using errcode = '42501', message = 'Only the recipient can respond to this request.';
  end if;
  if v_friendship.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This request was already handled.';
  end if;

  if p_action = 'accept' then
    select profile_data into v_requester_profile
    from public.girlloop_app_accounts
    where app_user_id = v_friendship.requester_user_id;

    select profile_data into v_addressee_profile
    from public.girlloop_app_accounts
    where app_user_id = v_friendship.addressee_user_id;

    if v_requester_profile is null or v_addressee_profile is null then
      raise exception using errcode = 'P0002', message = 'A friend account no longer exists.';
    end if;

    if coalesce((v_requester_profile->>'isBanned')::boolean, false)
      or coalesce((v_addressee_profile->>'isBanned')::boolean, false)
      or coalesce(v_requester_profile->>'accountStatus', 'active') <> 'active'
      or coalesce(v_addressee_profile->>'accountStatus', 'active') <> 'active' then
      raise exception using errcode = '42501', message = 'This account cannot accept the friend request.';
    end if;

    if coalesce(v_requester_profile->>'ageGroup', '') = ''
      or coalesce(v_requester_profile->>'ageGroup', '') <> coalesce(v_addressee_profile->>'ageGroup', '') then
      raise exception using errcode = '42501', message = 'Teens and adults use separate spaces and cannot connect.';
    end if;

    if exists (
      select 1
      from public.girlloop_user_blocks b
      where (b.blocker_user_id = v_friendship.requester_user_id
          and b.blocked_user_id = v_friendship.addressee_user_id)
         or (b.blocker_user_id = v_friendship.addressee_user_id
          and b.blocked_user_id = v_friendship.requester_user_id)
    ) then
      raise exception using errcode = '42501', message = 'A blocked account cannot become a friend.';
    end if;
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

  -- Serialize with friend requests, acceptances, and message sends.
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

  -- A block removes an existing friendship or pending request. Message history
  -- is retained, but the accepted-friend check prevents further access/sending.
  delete from public.girlloop_friendships
  where user_low_id = least(p_blocker_user_id, p_blocked_user_id)
    and user_high_id = greatest(p_blocker_user_id, p_blocked_user_id);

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
  if p_blocker_user_id is null or p_blocked_user_id is null
    or p_blocker_user_id = p_blocked_user_id then
    raise exception using errcode = '22023', message = 'Invalid block target.';
  end if;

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

  -- The same ordered account locks used by block operations prevent a message
  -- from racing past a block that has already committed.
  perform 1
  from public.girlloop_app_accounts
  where app_user_id in (p_sender_user_id, p_recipient_user_id)
  order by app_user_id
  for update;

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
    select 1
    from public.girlloop_friendships f
    where f.user_low_id = least(p_sender_user_id, p_recipient_user_id)
      and f.user_high_id = greatest(p_sender_user_id, p_recipient_user_id)
      and f.status = 'accepted'
  ) then
    raise exception using errcode = '42501', message = 'Only accepted friends can message each other.';
  end if;

  if exists (
    select 1
    from public.girlloop_user_blocks b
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

revoke execute on function public.gl_friend_respond(uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.gl_user_block(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_user_unblock(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.gl_direct_message_send(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.gl_friend_respond(uuid,uuid,text) to service_role;
grant execute on function public.gl_user_block(uuid,uuid) to service_role;
grant execute on function public.gl_user_unblock(uuid,uuid) to service_role;
grant execute on function public.gl_direct_message_send(uuid,uuid,text) to service_role;
