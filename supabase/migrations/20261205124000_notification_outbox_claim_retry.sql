-- Stage 7C: safe, concurrent outbox claiming and bounded retry primitives.
-- A worker must use the returned lease_token for every acknowledgement.
-- These RPCs are server-only; no browser role may claim or mutate jobs.

alter table public.girlloop_notification_outbox
  add column if not exists lease_token uuid;

create index if not exists girlloop_notification_outbox_expired_lease_idx
  on public.girlloop_notification_outbox (locked_at)
  where status = 'processing';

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

create or replace function public.gl_notification_outbox_ack(
  p_outbox_id uuid,
  p_lease_token uuid
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  update public.girlloop_notification_outbox
  set status = 'delivered',
      delivered_at = now(),
      locked_at = null,
      lease_token = null,
      last_error_code = null,
      updated_at = now()
  where id = p_outbox_id
    and status = 'processing'
    and lease_token = p_lease_token;

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

create or replace function public.gl_notification_outbox_retry(
  p_outbox_id uuid,
  p_lease_token uuid,
  p_error_code text default 'DELIVERY_FAILED'
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_attempts integer;
  v_updated integer;
  v_delay_seconds integer;
begin
  select o.attempts into v_attempts
  from public.girlloop_notification_outbox o
  where o.id = p_outbox_id
    and o.status = 'processing'
    and o.lease_token = p_lease_token
  for update;

  if not found then
    return false;
  end if;

  -- Exponential backoff capped at one hour; after ten claims the row is terminal.
  v_delay_seconds := least(3600, 15 * power(2, least(greatest(v_attempts - 1, 0), 8))::integer);

  update public.girlloop_notification_outbox
  set status = 'failed',
      available_at = case when v_attempts >= 10
        then now() + interval '100 years'
        else now() + make_interval(secs => v_delay_seconds)
      end,
      locked_at = null,
      lease_token = null,
      last_error_code = left(coalesce(nullif(btrim(p_error_code), ''), 'DELIVERY_FAILED'), 80),
      updated_at = now()
  where id = p_outbox_id
    and status = 'processing'
    and lease_token = p_lease_token;

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.gl_notification_outbox_claim(integer,integer)
  from public, anon, authenticated;
revoke all on function public.gl_notification_outbox_ack(uuid,uuid)
  from public, anon, authenticated;
revoke all on function public.gl_notification_outbox_retry(uuid,uuid,text)
  from public, anon, authenticated;

grant execute on function public.gl_notification_outbox_claim(integer,integer) to service_role;
grant execute on function public.gl_notification_outbox_ack(uuid,uuid) to service_role;
grant execute on function public.gl_notification_outbox_retry(uuid,uuid,text) to service_role;
