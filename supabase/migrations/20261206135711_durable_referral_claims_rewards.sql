-- Durable referral claims, purchase-qualified wallet rewards and audited reversals.
-- All tables and RPCs are server-only. No public or authenticated browser grants.

create unique index if not exists girlloop_wallet_accounts_app_user_id_uidx
  on public.girlloop_wallet_accounts (app_user_id);

alter table public.girlloop_wallet_ledger
  drop constraint if exists girlloop_wallet_ledger_source_check;
alter table public.girlloop_wallet_ledger
  add constraint girlloop_wallet_ledger_source_check
  check (source in (
    'admin_approved_request',
    'admin_adjustment',
    'premium_purchase',
    'referral_reward',
    'referral_reversal'
  ));

create unique index if not exists girlloop_app_accounts_referral_code_uidx
  on public.girlloop_app_accounts (upper(profile_data ->> 'referralCode'))
  where not is_guest
    and coalesce(profile_data ->> 'referralCode', '') <> '';

create table if not exists public.girlloop_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete restrict,
  referrer_email text not null,
  referrer_username text not null,
  referred_user_id uuid not null unique
    references public.girlloop_app_accounts(app_user_id) on delete restrict,
  referred_email text not null,
  referred_username text not null,
  referral_code text not null,
  status text not null default 'pending'
    check (status in ('pending', 'qualified', 'rewarded', 'reversed', 'rejected')),
  reward_amount_inr bigint not null default 20
    check (reward_amount_inr between 0 and 500),
  qualifying_payment_ref text unique,
  reward_ledger_id uuid
    references public.girlloop_wallet_ledger(id) on delete restrict,
  reversal_ledger_id uuid
    references public.girlloop_wallet_ledger(id) on delete restrict,
  amount_clawed_back_inr bigint not null default 0
    check (amount_clawed_back_inr >= 0),
  reversed_reason text,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  reversed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint girlloop_referrals_distinct_users
    check (referrer_user_id <> referred_user_id),
  constraint girlloop_referrals_code_normalized
    check (referral_code = upper(btrim(referral_code))),
  constraint girlloop_referrals_reward_state_consistent
    check (
      (status <> 'rewarded' or (rewarded_at is not null and qualifying_payment_ref is not null))
      and
      (status <> 'reversed' or reversed_at is not null)
    )
);

create index if not exists girlloop_referrals_referrer_created_idx
  on public.girlloop_referrals (referrer_user_id, created_at desc);
create index if not exists girlloop_referrals_status_created_idx
  on public.girlloop_referrals (status, created_at desc);

alter table public.girlloop_referrals enable row level security;
revoke all on public.girlloop_referrals from public, anon, authenticated;
grant all on public.girlloop_referrals to service_role;

create or replace function public.gl_referral_create_claim(
  p_referred_user_id uuid,
  p_referral_code text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_referred public.girlloop_app_accounts;
  v_referrer public.girlloop_app_accounts;
  v_referral public.girlloop_referrals;
  v_code text := upper(btrim(coalesce(p_referral_code, '')));
  v_enabled boolean;
  v_reward bigint;
begin
  if p_referred_user_id is null or v_code = '' or char_length(v_code) > 64 then
    return null;
  end if;

  select a.* into v_referred
  from public.girlloop_app_accounts as a
  where a.app_user_id = p_referred_user_id;

  if not found or v_referred.is_guest
    or coalesce(v_referred.profile_data ->> 'isBanned', 'false') = 'true'
    or coalesce(v_referred.profile_data ->> 'accountStatus', 'active') <> 'active' then
    return null;
  end if;

  select coalesce((s.value ->> 'enabled')::boolean, true)
  into v_enabled
  from public.girlloop_website_settings as s
  where s.section = 'referral_config';

  v_enabled := coalesce(v_enabled, true);
  if not v_enabled then
    return null;
  end if;

  select coalesce((s.value ->> 'rewardAmountInr')::bigint, 20)
  into v_reward
  from public.girlloop_website_settings as s
  where s.section = 'referral_config';
  v_reward := greatest(0, least(500, coalesce(v_reward, 20)));

  select a.* into v_referrer
  from public.girlloop_app_accounts as a
  where upper(a.profile_data ->> 'referralCode') = v_code
    and not a.is_guest
    and a.app_user_id <> p_referred_user_id
    and coalesce(a.profile_data ->> 'isBanned', 'false') <> 'true'
    and coalesce(a.profile_data ->> 'accountStatus', 'active') = 'active'
    and coalesce(a.profile_data ->> 'role', 'user') not in ('admin', 'super_admin')
  limit 1;

  if not found
    or v_referrer.email is null
    or v_referred.email is null
    or lower(v_referrer.email) = lower(v_referred.email) then
    return null;
  end if;

  insert into public.girlloop_referrals (
    referrer_user_id,
    referrer_email,
    referrer_username,
    referred_user_id,
    referred_email,
    referred_username,
    referral_code,
    reward_amount_inr
  ) values (
    v_referrer.app_user_id,
    v_referrer.email,
    v_referrer.username,
    v_referred.app_user_id,
    v_referred.email,
    v_referred.username,
    v_code,
    v_reward
  )
  on conflict (referred_user_id) do nothing
  returning * into v_referral;

  if not found then
    select r.* into v_referral
    from public.girlloop_referrals as r
    where r.referred_user_id = p_referred_user_id;
    return to_jsonb(v_referral);
  end if;

  update public.girlloop_app_accounts
  set profile_data = jsonb_set(
    profile_data,
    '{referredByUserId}',
    to_jsonb(v_referrer.app_user_id::text),
    true
  ),
  updated_at = now()
  where app_user_id = p_referred_user_id;

  return to_jsonb(v_referral);
end;
$function$;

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
  v_wallet public.girlloop_wallet_accounts;
  v_reward_ledger public.girlloop_wallet_ledger;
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

  select l.* into v_payment
  from public.girlloop_wallet_ledger as l
  where l.id = p_qualifying_payment_ref::uuid
    and l.app_user_id = v_referral.referred_user_id::text
    and l.kind = 'debit'
    and l.source = 'premium_purchase';

  if not found then
    raise exception using errcode = '55000', message = 'A persisted premium wallet purchase is required before a referral reward can be issued.';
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
      'paymentLedgerId', v_payment.id,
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

create or replace function public.gl_referral_reverse(
  p_referral_id uuid,
  p_reason text,
  p_admin_email text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_referral public.girlloop_referrals;
  v_wallet public.girlloop_wallet_accounts;
  v_ledger public.girlloop_wallet_ledger;
  v_admin_email text := lower(btrim(coalesce(p_admin_email, '')));
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
  v_clawback bigint := 0;
begin
  if p_referral_id is null
    or v_admin_email = ''
    or char_length(v_reason) < 3 then
    raise exception using errcode = '22023', message = 'A referral ID, administrator identity and reason are required.';
  end if;

  select r.* into v_referral
  from public.girlloop_referrals as r
  where r.id = p_referral_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Referral record not found.';
  end if;

  if v_referral.status in ('reversed', 'rejected') then
    select w.* into v_wallet
    from public.girlloop_wallet_accounts as w
    where w.app_user_id = v_referral.referrer_user_id::text;
    return jsonb_build_object(
      'referral', to_jsonb(v_referral),
      'balanceInr', coalesce(v_wallet.balance_inr, 0),
      'amountClawedBackInr', v_referral.amount_clawed_back_inr,
      'deduplicated', true
    );
  end if;

  if v_referral.status in ('pending', 'qualified') then
    update public.girlloop_referrals
    set status = 'rejected',
        reversed_reason = v_reason,
        reversed_at = now(),
        updated_at = now()
    where id = v_referral.id
    returning * into v_referral;
  elsif v_referral.status = 'rewarded' then
    select w.* into v_wallet
    from public.girlloop_wallet_accounts as w
    where w.app_user_id = v_referral.referrer_user_id::text
    for update;

    if found and v_wallet.balance_inr > 0 then
      v_clawback := least(v_wallet.balance_inr, v_referral.reward_amount_inr);

      if v_clawback > 0 then
        update public.girlloop_wallet_accounts
        set balance_inr = balance_inr - v_clawback,
            total_debited_inr = total_debited_inr + v_clawback,
            updated_at = now()
        where user_email = v_wallet.user_email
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
          v_wallet.user_email,
          v_referral.referrer_user_id::text,
          v_referral.referrer_username,
          'debit',
          'referral_reversal',
          v_clawback,
          v_wallet.balance_inr,
          'Referral reward reversal: ' || v_reason,
          v_admin_email,
          'referral-reversal:' || v_referral.id::text
        )
        returning * into v_ledger;
      end if;
    end if;

    update public.girlloop_referrals
    set status = 'reversed',
        reversed_reason = v_reason,
        reversed_at = now(),
        reversal_ledger_id = v_ledger.id,
        amount_clawed_back_inr = v_clawback,
        updated_at = now()
    where id = v_referral.id
    returning * into v_referral;
  end if;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (
    v_admin_email,
    'referral_reward_reversed',
    v_referral.referrer_email,
    jsonb_build_object(
      'referralId', v_referral.id,
      'status', v_referral.status,
      'rewardAmountInr', v_referral.reward_amount_inr,
      'amountClawedBackInr', v_clawback,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'referral', to_jsonb(v_referral),
    'balanceInr', coalesce(v_wallet.balance_inr, 0),
    'amountClawedBackInr', v_clawback,
    'deduplicated', false
  );
end;
$function$;

revoke all on function public.gl_referral_create_claim(uuid, text)
  from public, anon, authenticated;
revoke all on function public.gl_referral_reward(uuid, text)
  from public, anon, authenticated;
revoke all on function public.gl_referral_reverse(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.gl_referral_create_claim(uuid, text) to service_role;
grant execute on function public.gl_referral_reward(uuid, text) to service_role;
grant execute on function public.gl_referral_reverse(uuid, text, text) to service_role;
