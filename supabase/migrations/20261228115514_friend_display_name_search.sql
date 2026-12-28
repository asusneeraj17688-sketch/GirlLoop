-- Optional public display names and indexed same-age friend-prefix search.
-- Backward compatible: existing profiles without displayName continue to match by username.
-- The function remains service-role-only; the API emits PublicUserSummary, never contact fields.

create index if not exists girlloop_app_accounts_display_name_prefix_idx
  on public.girlloop_app_accounts (
    lower(coalesce(profile_data ->> 'displayName', '')) text_pattern_ops
  )
  where is_guest = false;

create or replace function public.gl_search_friend_accounts(
  p_viewer_user_id uuid,
  p_query text,
  p_limit integer default 20,
  p_offset integer default 0
) returns setof public.girlloop_app_accounts
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_viewer_age_group text;
  v_prefix text := lower(btrim(coalesce(p_query, '')));
  v_page_size integer := least(greatest(coalesce(p_limit, 20), 1), 51);
  v_page_offset integer := least(greatest(coalesce(p_offset, 0), 0), 5000);
begin
  if p_viewer_user_id is null then
    raise exception using errcode = '22023', message = 'Viewer account is required.';
  end if;

  if char_length(v_prefix) < 2 or char_length(v_prefix) > 40 then
    raise exception using errcode = '22023', message = 'Search query must contain 2-40 characters.';
  end if;

  select account.profile_data ->> 'ageGroup'
  into v_viewer_age_group
  from public.girlloop_app_accounts as account
  where account.app_user_id = p_viewer_user_id
    and account.is_guest = false
    and coalesce(account.profile_data ->> 'accountStatus', 'active') = 'active'
    and not coalesce((account.profile_data ->> 'isBanned')::boolean, false);

  if v_viewer_age_group is null or v_viewer_age_group not in ('teen', 'adult') then
    raise exception using errcode = '42501', message = 'This account cannot search for friends.';
  end if;

  -- Treat SQL wildcard characters as ordinary query characters.
  v_prefix := replace(v_prefix, E'\\', E'\\\\');
  v_prefix := replace(v_prefix, '%', E'\\%');
  v_prefix := replace(v_prefix, '_', E'\\_');

  return query
  select account.*
  from public.girlloop_app_accounts as account
  where account.app_user_id <> p_viewer_user_id
    and account.is_guest = false
    and coalesce(account.profile_data ->> 'role', 'member') <> 'super_admin'
    and coalesce(account.profile_data ->> 'ageGroup', '') = v_viewer_age_group
    and coalesce(account.profile_data ->> 'accountStatus', 'active') = 'active'
    and not coalesce((account.profile_data ->> 'isBanned')::boolean, false)
    and (
      lower(account.username) like v_prefix || '%' escape E'\\'
      or lower(coalesce(account.profile_data ->> 'displayName', '')) like v_prefix || '%' escape E'\\'
    )
    and not exists (
      select 1
      from public.girlloop_account_moderation as moderation
      where moderation.app_user_id = account.app_user_id::text
        and moderation.is_banned
    )
    and not exists (
      select 1
      from public.girlloop_user_blocks as user_block
      where (user_block.blocker_user_id = p_viewer_user_id
        and user_block.blocked_user_id = account.app_user_id)
        or (user_block.blocker_user_id = account.app_user_id
        and user_block.blocked_user_id = p_viewer_user_id)
    )
  order by lower(account.username), account.app_user_id
  limit v_page_size
  offset v_page_offset;
end;
$function$;

revoke all on function public.gl_search_friend_accounts(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.gl_search_friend_accounts(uuid, text, integer, integer)
  to service_role;
