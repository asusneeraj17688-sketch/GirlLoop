create or replace function public.gl_sync_moderation_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  update public.girlloop_app_accounts
  set profile_data = coalesce(profile_data, '{}'::jsonb) ||
      jsonb_build_object(
        'isBanned', new.is_banned,
        'accountStatus', case when new.is_banned then 'banned' else 'active' end,
        'moderationReason', case when new.is_banned then new.reason else '' end
      ),
      updated_at = now()
  where app_user_id = new.app_user_id::uuid;

  return new;
end;
$function$;

revoke execute on function public.gl_sync_moderation_profile() from public, anon, authenticated;
grant execute on function public.gl_sync_moderation_profile() to service_role;