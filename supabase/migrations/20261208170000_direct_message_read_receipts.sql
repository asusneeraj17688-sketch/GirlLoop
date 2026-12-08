-- Friend-to-friend direct-message read receipts.
-- Staging migration file only: this commit does not apply it to any Supabase project.

alter table public.girlloop_direct_messages
  add column if not exists read_at timestamptz;

create index if not exists girlloop_direct_messages_unread_recipient_idx
  on public.girlloop_direct_messages (recipient_user_id, sender_user_id, created_at desc)
  where read_at is null;

create or replace function public.gl_direct_message_mark_read(
  p_viewer_user_id uuid,
  p_friend_user_id uuid
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_low uuid;
  v_high uuid;
  v_count integer;
  v_viewer_profile jsonb;
  v_friend_profile jsonb;
begin
  if p_viewer_user_id is null or p_friend_user_id is null
     or p_viewer_user_id = p_friend_user_id then
    raise exception using errcode = '22023', message = 'Invalid conversation.';
  end if;

  select profile_data into v_viewer_profile
    from public.girlloop_app_accounts
    where app_user_id = p_viewer_user_id;
  select profile_data into v_friend_profile
    from public.girlloop_app_accounts
    where app_user_id = p_friend_user_id;

  if v_viewer_profile is null or v_friend_profile is null
     or coalesce((v_viewer_profile->>'isBanned')::boolean, false)
     or coalesce((v_friend_profile->>'isBanned')::boolean, false)
     or coalesce(v_viewer_profile->>'accountStatus', 'active') <> 'active'
     or coalesce(v_friend_profile->>'accountStatus', 'active') <> 'active'
     or coalesce(v_viewer_profile->>'ageGroup', '') = ''
     or coalesce(v_viewer_profile->>'ageGroup', '') <> coalesce(v_friend_profile->>'ageGroup', '') then
    raise exception using errcode = '42501', message = 'This conversation is unavailable for the current account status or age space.';
  end if;

  v_low := least(p_viewer_user_id, p_friend_user_id);
  v_high := greatest(p_viewer_user_id, p_friend_user_id);

  if not exists (
    select 1 from public.girlloop_friendships f
    where f.user_low_id = v_low and f.user_high_id = v_high and f.status = 'accepted'
  ) or exists (
    select 1 from public.girlloop_user_blocks b
    where (b.blocker_user_id = p_viewer_user_id and b.blocked_user_id = p_friend_user_id)
       or (b.blocker_user_id = p_friend_user_id and b.blocked_user_id = p_viewer_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Only unblocked accepted friends can mark messages read.';
  end if;

  update public.girlloop_direct_messages
    set read_at = coalesce(read_at, pg_catalog.now())
    where recipient_user_id = p_viewer_user_id
      and sender_user_id = p_friend_user_id
      and read_at is null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.gl_direct_message_mark_read(uuid, uuid) from public, anon, authenticated;
grant execute on function public.gl_direct_message_mark_read(uuid, uuid) to service_role;
