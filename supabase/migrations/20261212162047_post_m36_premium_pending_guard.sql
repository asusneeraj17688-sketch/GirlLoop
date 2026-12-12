-- Post-M36: prevent concurrent pending Premium UTR requests for one account.
-- This is additive and preserves all existing Premium request history and entitlements.

create unique index if not exists girlloop_premium_utr_one_pending_per_user_idx
  on public.girlloop_premium_utr_requests (app_user_id)
  where status = 'pending';

create or replace function public.gl_premium_submit_utr(
  p_user_id uuid, p_utr text, p_amount_inr integer, p_kind text, p_payment_app text
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_account public.girlloop_app_accounts%rowtype;
  v_request public.girlloop_premium_utr_requests%rowtype;
  v_pending_request_id uuid;
  v_profile jsonb;
  v_utr text := upper(btrim(coalesce(p_utr, '')));
begin
  if p_utr is null or v_utr !~ '^[A-Z0-9]{10,24}$' then
    raise exception 'Invalid UTR reference' using errcode = '22023';
  end if;
  if p_amount_inr is null or p_amount_inr < 1 then
    raise exception 'Invalid premium amount' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('girlloop:payment-utr:' || v_utr, 0)
  );
  if exists (
    select 1
    from public.girlloop_wallet_credit_requests r
    where substring(upper(r.reason) from '^UPI UTR: ([A-Z0-9]{10,24}) \|') = v_utr
  ) or exists (
    select 1
    from public.girlloop_premium_utr_requests r
    where upper(r.utr_number) = v_utr
  ) then
    raise exception using errcode = 'P0001', message = 'This UTR / transaction reference has already been submitted.';
  end if;

  -- Serialize requests for the same account, even when concurrent submissions
  -- use different UTR values and therefore acquire different UTR advisory locks.
  select * into v_account
  from public.girlloop_app_accounts
  where app_user_id = p_user_id
  for update;

  if not found or v_account.is_guest then
    raise exception 'Registered account required' using errcode = '42501';
  end if;

  select r.id into v_pending_request_id
  from public.girlloop_premium_utr_requests r
  where r.app_user_id = p_user_id
    and r.status = 'pending'
  order by r.created_at desc
  limit 1
  for update;

  if v_pending_request_id is not null then
    raise exception using
      errcode = 'P0001',
      message = 'A Premium payment request is already pending for this account.';
  end if;

  insert into public.girlloop_premium_utr_requests
    (app_user_id,user_email,username,utr_number,amount_inr,kind,payment_app)
  values
    (p_user_id,coalesce(v_account.email,''),v_account.username,v_utr,p_amount_inr,
     case when p_kind = 'renewal' then 'renewal' else 'subscription' end,
     left(coalesce(nullif(trim(p_payment_app),''),'UPI'),40))
  returning * into v_request;

  v_profile := v_account.profile_data;
  if coalesce(v_profile->>'premiumStatus','free') <> 'active'
     or nullif(v_profile->>'premiumExpiresAt','') is null
     or (v_profile->>'premiumExpiresAt')::timestamptz <= now() then
    v_profile := jsonb_set(v_profile,'{premiumStatus}','"pending"'::jsonb,true);
    update public.girlloop_app_accounts set profile_data=v_profile,updated_at=now()
     where app_user_id=p_user_id;
  end if;
  return jsonb_build_object('request',to_jsonb(v_request),'user',v_profile);
end;
$function$;

-- Existing table RLS and server-side access boundaries remain unchanged.
