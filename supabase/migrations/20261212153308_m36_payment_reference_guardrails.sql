-- M36: serialize cross-product UTR checks and require explicit manual payment verification.
-- This migration is additive: existing table layouts, balances, and prior requests are preserved.
-- It is scoped to the Staging release candidate and must be applied to Staging before deploying code that calls the new RPCs.

create index if not exists girlloop_wallet_credit_requests_utr_lookup_idx
  on public.girlloop_wallet_credit_requests
  ((substring(upper(reason) from '^UPI UTR: ([A-Z0-9]{10,24}) \|')));

create index if not exists girlloop_premium_utr_requests_utr_lookup_idx
  on public.girlloop_premium_utr_requests ((upper(utr_number)));

create or replace function public.gl_wallet_request_credit(
  p_user_email text, p_app_user_id text, p_username text, p_amount_inr bigint, p_reason text
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_email text := lower(btrim(p_user_email));
  v_utr text := substring(upper(coalesce(p_reason, '')) from '^UPI UTR: ([A-Z0-9]{10,24}) \|');
  v_request public.girlloop_wallet_credit_requests;
begin
  if v_email = '' or position('@' in v_email) < 2 then
    raise exception using errcode = '22023', message = 'A valid account email is required.';
  end if;
  if p_amount_inr is null or p_amount_inr < 1 or p_amount_inr > 50000 then
    raise exception using errcode = '22023', message = 'Credit request must be between ₹1 and ₹50,000.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 or char_length(btrim(coalesce(p_reason, ''))) > 160 then
    raise exception using errcode = '22023', message = 'Please provide a reason between 3 and 160 characters.';
  end if;

  -- Wallet and Premium UTR submissions share one lock namespace.
  -- The transaction-scoped lock closes the race between the two separate request tables.
  if coalesce(v_utr, '') <> '' then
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
  end if;

  insert into public.girlloop_wallet_accounts (user_email, app_user_id, username)
  values (v_email, p_app_user_id, left(btrim(p_username), 48))
  on conflict (user_email) do update
    set app_user_id = excluded.app_user_id, username = excluded.username, updated_at = now();

  insert into public.girlloop_wallet_credit_requests (user_email, app_user_id, username, amount_inr, reason)
  values (v_email, p_app_user_id, left(btrim(p_username), 48), p_amount_inr, btrim(p_reason))
  returning * into v_request;
  return to_jsonb(v_request);
exception when unique_violation then
  raise exception using errcode = '23505', message = 'You already have a pending wallet credit request.';
end;
$function$;

create or replace function public.gl_premium_submit_utr(
  p_user_id uuid, p_utr text, p_amount_inr integer, p_kind text, p_payment_app text
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_account public.girlloop_app_accounts%rowtype;
  v_request public.girlloop_premium_utr_requests%rowtype;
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

  select * into v_account from public.girlloop_app_accounts
   where app_user_id = p_user_id for update;
  if not found or v_account.is_guest then
    raise exception 'Registered account required' using errcode = '42501';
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

-- The API and admin UI explicitly attest that the external payment was checked.
-- These SECURITY INVOKER wrappers call the existing atomic review functions and cannot
-- independently credit balances or activate entitlements.
create or replace function public.gl_wallet_review_credit_request_verified(
  p_request_id uuid,
  p_approve boolean,
  p_admin_note text,
  p_admin_email text,
  p_payment_verified boolean
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_result jsonb;
  v_request public.girlloop_wallet_credit_requests%rowtype;
begin
  if p_approve and p_payment_verified is distinct from true then
    raise exception using errcode = '22023', message = 'Confirm that the payment was independently verified before approval.';
  end if;

  v_result := public.gl_wallet_review_credit_request(
    p_request_id, p_approve, p_admin_note, p_admin_email
  );

  if p_approve then
    select * into v_request
    from public.girlloop_wallet_credit_requests
    where id = p_request_id;

    insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
    values (
      lower(btrim(coalesce(p_admin_email, ''))),
      'wallet_credit_payment_manually_verified',
      v_request.user_email,
      jsonb_build_object(
        'requestId', v_request.id,
        'amountInr', v_request.amount_inr,
        'utrNumber', substring(upper(v_request.reason) from '^UPI UTR: ([A-Z0-9]{10,24}) \|'),
        'paymentVerified', true
      )
    );
  end if;

  return v_result;
end;
$function$;

create or replace function public.gl_premium_review_utr_verified(
  p_request_id uuid,
  p_status text,
  p_admin_notes text,
  p_extend_days integer,
  p_admin_email text,
  p_payment_verified boolean
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_result jsonb;
  v_request jsonb;
  v_referred_user_id uuid;
begin
  if p_status = 'approved' and p_payment_verified is distinct from true then
    raise exception using errcode = '22023', message = 'Confirm that the payment was independently verified before approval.';
  end if;

  v_result := public.gl_premium_review_utr(
    p_request_id, p_status, p_admin_notes, p_extend_days, p_admin_email
  );
  v_request := v_result->'request';

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (
    lower(btrim(coalesce(p_admin_email, ''))),
    case when p_status = 'approved'
      then 'premium_payment_manually_verified'
      else 'premium_payment_request_rejected'
    end,
    coalesce(v_request->>'user_email', ''),
    jsonb_build_object(
      'requestId', p_request_id,
      'amountInr', v_request->>'amount_inr',
      'utrNumber', v_request->>'utr_number',
      'status', p_status,
      'paymentVerified', coalesce(p_payment_verified, false),
      'adminNotes', left(coalesce(p_admin_notes, ''), 500)
    )
  );

  -- A signup referral is qualified only after the Premium request is approved.
  -- The existing reward RPC locks the referral, rechecks both accounts and the
  -- verified payment evidence, and posts the wallet credit and ledger atomically.
  if p_status = 'approved' then
    v_referred_user_id := nullif(v_request->>'app_user_id', '')::uuid;
    if v_referred_user_id is not null and exists (
      select 1 from public.girlloop_referrals r
      where r.referred_user_id = v_referred_user_id
        and r.status = 'pending'
    ) then
      perform public.gl_referral_reward(v_referred_user_id, p_request_id::text);
    end if;
  end if;

  return v_result;
end;
$function$;

revoke all on function public.gl_wallet_review_credit_request_verified(uuid,boolean,text,text,boolean)
  from public, anon, authenticated;
revoke all on function public.gl_premium_review_utr_verified(uuid,text,text,integer,text,boolean)
  from public, anon, authenticated;
grant execute on function public.gl_wallet_review_credit_request_verified(uuid,boolean,text,text,boolean)
  to service_role;
grant execute on function public.gl_premium_review_utr_verified(uuid,text,text,integer,text,boolean)
  to service_role;


-- Preserve the existing wallet-purchase referral path while also allowing a
-- manually approved Premium UTR request to qualify exactly once.
create or replace function public.gl_referral_reward(
  p_referred_user_id uuid,
  p_qualifying_payment_ref text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_referral public.girlloop_referrals;
  v_referrer public.girlloop_app_accounts;
  v_referred public.girlloop_app_accounts;
  v_payment public.girlloop_wallet_ledger;
  v_premium_request public.girlloop_premium_utr_requests;
  v_wallet public.girlloop_wallet_accounts;
  v_reward_ledger public.girlloop_wallet_ledger;
  v_qualifying_source text;
begin
  if p_referred_user_id is null
    or btrim(coalesce(p_qualifying_payment_ref, '')) = '' then
    raise exception using errcode = '22023', message = 'A qualifying premium purchase reference is required.';
  end if;

  select r.* into v_referral
  from public.girlloop_referrals as r
  where r.referred_user_id = p_referred_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Referral claim not found.';
  end if;

  if v_referral.status = 'rewarded' then
    if v_referral.qualifying_payment_ref <> p_qualifying_payment_ref then
      raise exception using errcode = '23505', message = 'This referral has already been qualified by another payment.';
    end if;
    select w.* into v_wallet
    from public.girlloop_wallet_accounts as w
    where w.app_user_id = v_referral.referrer_user_id::text;
    return jsonb_build_object(
      'referral', to_jsonb(v_referral),
      'ledger', case when v_referral.reward_ledger_id is null then null
        else (select to_jsonb(l) from public.girlloop_wallet_ledger as l where l.id = v_referral.reward_ledger_id)
      end,
      'balanceInr', coalesce(v_wallet.balance_inr, 0),
      'deduplicated', true
    );
  end if;

  if v_referral.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This referral is no longer eligible for a reward.';
  end if;

  if p_qualifying_payment_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'The qualifying payment reference is invalid.';
  end if;

  -- A qualifying purchase is either a durable debit from the user's wallet,
  -- or an approved request from the independently verified manual Premium flow.
  select l.* into v_payment
  from public.girlloop_wallet_ledger as l
  where l.id = p_qualifying_payment_ref::uuid
    and l.app_user_id = v_referral.referred_user_id::text
    and l.kind = 'debit'
    and l.source = 'premium_purchase';

  if found then
    v_qualifying_source := 'wallet_premium_purchase';
  else
    select p.* into v_premium_request
    from public.girlloop_premium_utr_requests as p
    where p.id = p_qualifying_payment_ref::uuid
      and p.app_user_id = v_referral.referred_user_id
      and p.status = 'approved'
      and p.reviewed_at is not null
      and p.reviewed_by_email is not null;
    if not found then
      raise exception using errcode = '55000', message = 'An approved premium purchase is required before a referral reward can be issued.';
    end if;
    v_qualifying_source := 'verified_manual_premium_utr';
  end if;

  select a.* into v_referred
  from public.girlloop_app_accounts as a
  where a.app_user_id = v_referral.referred_user_id
    and not a.is_guest
    and coalesce(a.profile_data ->> 'premiumStatus', 'free') = 'active'
    and coalesce(a.profile_data ->> 'premiumExpiresAt', '') <> ''
    and (a.profile_data ->> 'premiumExpiresAt')::timestamptz > now();

  if not found then
    raise exception using errcode = '55000', message = 'The referred account must have an active Premium subscription before a referral reward can be issued.';
  end if;

  select a.* into v_referrer
  from public.girlloop_app_accounts as a
  where a.app_user_id = v_referral.referrer_user_id
    and not a.is_guest
    and coalesce(a.profile_data ->> 'isBanned', 'false') <> 'true'
    and coalesce(a.profile_data ->> 'accountStatus', 'active') = 'active'
    and coalesce(a.profile_data ->> 'role', 'user') not in ('admin', 'super_admin');

  if not found or v_referrer.email is null then
    update public.girlloop_referrals
    set status = 'rejected',
        reversed_reason = 'Referrer account is no longer eligible.',
        reversed_at = now(),
        updated_at = now()
    where id = v_referral.id
    returning * into v_referral;
    return jsonb_build_object('referral', to_jsonb(v_referral), 'ledger', null, 'balanceInr', 0, 'deduplicated', false);
  end if;

  if v_referral.reward_amount_inr = 0 then
    update public.girlloop_referrals
    set status = 'qualified',
        qualifying_payment_ref = p_qualifying_payment_ref,
        updated_at = now()
    where id = v_referral.id
    returning * into v_referral;

    return jsonb_build_object(
      'referral', to_jsonb(v_referral),
      'ledger', null,
      'balanceInr', 0,
      'deduplicated', false
    );
  end if;

  insert into public.girlloop_wallet_accounts (user_email, app_user_id, username)
  values (lower(v_referrer.email), v_referrer.app_user_id::text, v_referrer.username)
  on conflict (user_email) do update
    set app_user_id = excluded.app_user_id,
        username = excluded.username,
        updated_at = now();

  select w.* into v_wallet
  from public.girlloop_wallet_accounts as w
  where w.user_email = lower(v_referrer.email)
  for update;

  update public.girlloop_wallet_accounts
  set balance_inr = balance_inr + v_referral.reward_amount_inr,
      total_credited_inr = total_credited_inr + v_referral.reward_amount_inr,
      updated_at = now()
  where user_email = lower(v_referrer.email)
  returning * into v_wallet;

  insert into public.girlloop_wallet_ledger (
    user_email,
    app_user_id,
    username,
    kind,
    source,
    amount_inr,
    balance_after_inr,
    reason,
    actor_email,
    idempotency_key
  ) values (
    lower(v_referrer.email),
    v_referrer.app_user_id::text,
    v_referrer.username,
    'credit',
    'referral_reward',
    v_referral.reward_amount_inr,
    v_wallet.balance_inr,
    'Referral reward for verified premium purchase by ' || v_referral.referred_username,
    'system@girlloop.internal',
    'referral-reward:' || v_referral.id::text
  )
  returning * into v_reward_ledger;

  update public.girlloop_referrals
  set status = 'rewarded',
      qualifying_payment_ref = p_qualifying_payment_ref,
      reward_ledger_id = v_reward_ledger.id,
      rewarded_at = now(),
      updated_at = now()
  where id = v_referral.id
  returning * into v_referral;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (
    'system@girlloop.internal',
    'referral_reward_issued',
    lower(v_referrer.email),
    jsonb_build_object(
      'referralId', v_referral.id,
      'referredUserId', v_referral.referred_user_id,
      'amountInr', v_referral.reward_amount_inr,
      'paymentSource', v_qualifying_source,
      'paymentLedgerId', case when v_qualifying_source = 'wallet_premium_purchase' then v_payment.id else null end,
      'premiumPaymentRequestId', case when v_qualifying_source = 'verified_manual_premium_utr' then v_premium_request.id else null end,
      'walletLedgerId', v_reward_ledger.id
    )
  );

  return jsonb_build_object(
    'referral', to_jsonb(v_referral),
    'ledger', to_jsonb(v_reward_ledger),
    'balanceInr', v_wallet.balance_inr,
    'deduplicated', false
  );
end;
$function$;

revoke all on function public.gl_referral_reward(uuid, text) from public, anon, authenticated;
grant execute on function public.gl_referral_reward(uuid, text) to service_role;
