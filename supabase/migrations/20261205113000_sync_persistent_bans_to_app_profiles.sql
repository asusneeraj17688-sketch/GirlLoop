-- Keep the account profile's ban flags synchronized with the authoritative moderation row.
-- This ensures all server-only social RPCs enforce persistent bans consistently.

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
  where app_user_id = new.app_user_id;

  return new;
end;
$function$;

drop trigger if exists girlloop_sync_moderation_profile
  on public.girlloop_account_moderation;

create trigger girlloop_sync_moderation_profile
after insert or update of is_banned, reason
on public.girlloop_account_moderation
for each row
execute function public.gl_sync_moderation_profile();

revoke execute on function public.gl_sync_moderation_profile() from public, anon, authenticated;
grant execute on function public.gl_sync_moderation_profile() to service_role;
