-- Atomically create a durable notification and its delivery-outbox event.
-- Function is callable only by the trusted server-side service_role client.

create or replace function public.gl_notification_create(
  p_recipient_user_id uuid,
  p_notification_type text,
  p_title text,
  p_body text,
  p_target_url text,
  p_metadata jsonb,
  p_dedupe_key text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_notification public.girlloop_notifications;
begin
  if p_recipient_user_id is null
    or p_notification_type is null
    or p_notification_type not in (
      'missed_audio_call','missed_video_call','friend_request','friend_accepted',
      'direct_message','friend_online','group_join','group_invite',
      'premium_approved','premium_expiring','wallet_credit','wallet_debit',
      'referral_reward','report_reviewed','announcement','system','moderation'
    )
    or char_length(btrim(coalesce(p_title, ''))) not between 1 and 160
    or char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000
    or char_length(btrim(coalesce(p_dedupe_key, ''))) not between 1 and 200
    or jsonb_typeof(coalesce(p_metadata, '{}'::jsonb)) <> 'object'
    or (p_target_url is not null and (
      left(p_target_url, 1) <> '/'
      or left(p_target_url, 2) = '//'
      or char_length(p_target_url) > 2048
    )) then
    raise exception using errcode = '22023', message = 'Invalid notification input.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_dedupe_key, 0));

  select n.* into v_notification
  from public.girlloop_notification_outbox o
  join public.girlloop_notifications n
    on n.id = (o.payload->>'notificationId')::uuid
  where o.dedupe_key = p_dedupe_key;
  if found then
    return to_jsonb(v_notification);
  end if;

  insert into public.girlloop_notifications (
    recipient_user_id, notification_type, title, body, target_url, metadata
  ) values (
    p_recipient_user_id, p_notification_type, btrim(p_title), btrim(p_body),
    p_target_url, coalesce(p_metadata, '{}'::jsonb)
  )
  returning * into v_notification;

  insert into public.girlloop_notification_outbox (
    recipient_user_id, event_type, payload, dedupe_key
  ) values (
    p_recipient_user_id,
    'notification.created',
    jsonb_build_object('notificationId', v_notification.id),
    p_dedupe_key
  );

  return to_jsonb(v_notification);
end;
$function$;

revoke all on function public.gl_notification_create(uuid,text,text,text,text,jsonb,text)
  from public, anon, authenticated;
grant execute on function public.gl_notification_create(uuid,text,text,text,text,jsonb,text)
  to service_role;
