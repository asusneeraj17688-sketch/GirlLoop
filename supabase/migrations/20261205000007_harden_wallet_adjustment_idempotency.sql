create or replace function public.gl_wallet_admin_adjust(
  p_target_email text,
  p_app_user_id text,
  p_username text,
  p_kind text,
  p_amount_inr bigint,
  p_reason text,
  p_idempotency_key text,
  p_admin_email text
) returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_email text := lower(btrim(p_target_email));
  v_admin_email text := lower(btrim(p_admin_email));
  v_wallet public.girlloop_wallet_accounts;
  v_ledger public.girlloop_wallet_ledger;
begin
  if v_email = '' or position('@' in v_email) < 2 then
    raise exception using errcode = '22023', message = 'A valid target account email is required.';
  end if;
  if p_kind not in ('credit','debit') then
    raise exception using errcode = '22023', message = 'Adjustment type must be credit or debit.';
  end if;
  if p_amount_inr is null or p_amount_inr < 1 or p_amount_inr > 50000 then
    raise exception using errcode = '22023', message = 'Adjustment must be between ₹1 and ₹50,000.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3
     or char_length(btrim(coalesce(p_reason, ''))) > 160 then
    raise exception using errcode = '22023', message = 'An audit reason between 3 and 160 characters is required.';
  end if;
  if char_length(btrim(coalesce(p_idempotency_key, ''))) < 12
     or char_length(btrim(coalesce(p_idempotency_key, ''))) > 100 then
    raise exception using errcode = '22023', message = 'A valid idempotency key is required.';
  end if;
  if v_admin_email = '' then
    raise exception using errcode = '22023', message = 'Admin identity is required.';
  end if;

  select * into v_ledger
  from public.girlloop_wallet_ledger
  where idempotency_key = p_idempotency_key;

  if found then
    if v_ledger.user_email <> v_email
       or v_ledger.kind <> p_kind
       or v_ledger.amount_inr <> p_amount_inr then
      raise exception using errcode = '23505',
        message = 'This idempotency key was already used for a different wallet adjustment.';
    end if;
    select * into v_wallet from public.girlloop_wallet_accounts where user_email = v_email;
    if not found then
      raise exception using errcode = 'P0002', message = 'Wallet account is missing.';
    end if;
    return jsonb_build_object(
      'ledger', to_jsonb(v_ledger), 'balanceInr', v_wallet.balance_inr, 'deduplicated', true
    );
  end if;

  insert into public.girlloop_wallet_accounts (user_email, app_user_id, username)
  values (v_email, p_app_user_id, left(btrim(p_username), 48))
  on conflict (user_email) do update
    set app_user_id = excluded.app_user_id, username = excluded.username, updated_at = now();

  select * into v_wallet from public.girlloop_wallet_accounts
  where user_email = v_email for update;

  if p_kind = 'debit' and v_wallet.balance_inr < p_amount_inr then
    raise exception using errcode = '23514', message = 'Insufficient wallet balance.';
  end if;

  if p_kind = 'credit' then
    update public.girlloop_wallet_accounts
      set balance_inr = balance_inr + p_amount_inr,
          total_credited_inr = total_credited_inr + p_amount_inr, updated_at = now()
    where user_email = v_email returning * into v_wallet;
  else
    update public.girlloop_wallet_accounts
      set balance_inr = balance_inr - p_amount_inr,
          total_debited_inr = total_debited_inr + p_amount_inr, updated_at = now()
    where user_email = v_email returning * into v_wallet;
  end if;

  insert into public.girlloop_wallet_ledger
    (user_email, app_user_id, username, kind, source, amount_inr, balance_after_inr,
     reason, actor_email, idempotency_key)
  values (v_email, p_app_user_id, left(btrim(p_username), 48), p_kind, 'admin_adjustment',
    p_amount_inr, v_wallet.balance_inr, btrim(p_reason), v_admin_email, p_idempotency_key)
  returning * into v_ledger;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (v_admin_email, 'wallet_admin_' || p_kind, v_email,
    jsonb_build_object('amountInr', p_amount_inr, 'reason', btrim(p_reason),
      'balanceAfterInr', v_wallet.balance_inr, 'ledgerId', v_ledger.id));

  return jsonb_build_object('ledger', to_jsonb(v_ledger),
    'balanceInr', v_wallet.balance_inr, 'deduplicated', false);
end;
$function$;

revoke all on function public.gl_wallet_admin_adjust(text,text,text,text,bigint,text,text,text)
  from public, anon, authenticated;
grant execute on function public.gl_wallet_admin_adjust(text,text,text,text,bigint,text,text,text)
  to service_role;
