-- Use Supabase Cron to reconcile the durable in-app notification outbox.
-- This replaces the always-on Render worker for the current reconciliation-only
-- behavior. Notifications are created atomically with their outbox rows; this
-- scheduled function verifies the recipient-scoped record and acknowledges the
-- outbox event. It does not send push, email, or external realtime notifications.

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create or replace function public.gl_notification_outbox_reconcile_cron(
  p_batch_size integer default 25,
  p_lease_seconds integer default 300
) returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job record;
  v_notification_id uuid;
  v_error_code text;
  v_processed integer := 0;
begin
  for v_job in
    select *
    from public.gl_notification_outbox_claim(p_batch_size, p_lease_seconds)
  loop
    v_notification_id := null;
    v_error_code := 'INVALID_NOTIFICATION_REFERENCE';

    if coalesce(v_job.payload ->> 'notificationId', '') ~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_notification_id := (v_job.payload ->> 'notificationId')::uuid;
    end if;

    if v_notification_id is not null and exists (
      select 1
      from public.girlloop_notifications n
      where n.id = v_notification_id
        and n.recipient_user_id = v_job.recipient_user_id
    ) then
      perform public.gl_notification_outbox_ack(v_job.id, v_job.lease_token);
    else
      if v_notification_id is not null then
        v_error_code := 'NOTIFICATION_RECORD_MISSING';
      end if;

      perform public.gl_notification_outbox_retry(
        v_job.id,
        v_job.lease_token,
        v_error_code
      );
    end if;

    v_processed := v_processed + 1;
  end loop;

  return v_processed;
end;
$function$;

revoke all on function public.gl_notification_outbox_reconcile_cron(integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.gl_notification_outbox_reconcile_cron(integer, integer)
  to postgres;

select cron.schedule(
  'girlloop-notification-outbox-reconcile',
  '* * * * *',
  'select public.gl_notification_outbox_reconcile_cron(25, 300);'
);
