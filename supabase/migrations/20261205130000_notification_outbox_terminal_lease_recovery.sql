-- Stage 7D: close the final lease-expiry edge case.
-- A worker that crashes on its tenth claim must not leave a processing row forever.

create or replace function public.gl_notification_outbox_claim(
  p_batch_size integer default 25,
  p_lease_seconds integer default 300
) returns setof public.girlloop_notification_outbox
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 100
    or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception using errcode = '22023', message = 'Invalid outbox claim limits.';
  end if;

  update public.girlloop_notification_outbox
  set status = 'failed',
      available_at = now() + interval '100 years',
      locked_at = null,
      lease_token = null,
      last_error_code = 'MAX_ATTEMPTS_LEASE_EXPIRED',
      updated_at = now()
  where status = 'processing'
    and attempts >= 10
    and locked_at < now() - make_interval(secs => p_lease_seconds);

  return query
  with candidates as (
    select o.id
    from public.girlloop_notification_outbox o
    where o.attempts < 10
      and (
        (o.status in ('pending', 'failed') and o.available_at <= now())
        or (o.status = 'processing'
          and o.locked_at < now() - make_interval(secs => p_lease_seconds))
      )
    order by o.available_at asc, o.created_at asc, o.id asc
    for update skip locked
    limit p_batch_size
  )
  update public.girlloop_notification_outbox o
  set status = 'processing',
      attempts = o.attempts + 1,
      locked_at = now(),
      lease_token = gen_random_uuid(),
      updated_at = now()
  from candidates c
  where o.id = c.id
  returning o.*;
end;
$function$;

revoke all on function public.gl_notification_outbox_claim(integer,integer)
  from public, anon, authenticated;
grant execute on function public.gl_notification_outbox_claim(integer,integer) to service_role;
