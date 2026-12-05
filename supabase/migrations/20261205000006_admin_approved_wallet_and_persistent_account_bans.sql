
-- Admin-approved wallet credits and durable account moderation.
-- No gateway, UPI checkout, or client-side balance mutation is provided.

create table if not exists public.girlloop_wallet_accounts (
  user_email text primary key,
  app_user_id text not null,
  username text not null,
  balance_inr bigint not null default 0 check (balance_inr >= 0),
  total_credited_inr bigint not null default 0 check (total_credited_inr >= 0),
  total_debited_inr bigint not null default 0 check (total_debited_inr >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint girlloop_wallet_accounts_email_normalized check (user_email = lower(btrim(user_email)))
);

create table if not exists public.girlloop_wallet_credit_requests (
  id uuid primary key default gen_random_uuid(),
  user_email text not null references public.girlloop_wallet_accounts(user_email) on delete restrict,
  app_user_id text not null,
  username text not null,
  amount_inr bigint not null check (amount_inr between 1 and 50000),
  reason text not null check (char_length(btrim(reason)) between 3 and 160),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text not null default '',
  reviewed_by_email text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists girlloop_one_pending_wallet_request_per_user
  on public.girlloop_wallet_credit_requests (user_email)
  where status = 'pending';
create index if not exists girlloop_wallet_credit_requests_queue_idx
  on public.girlloop_wallet_credit_requests (status, created_at desc);
create index if not exists girlloop_wallet_credit_requests_user_idx
  on public.girlloop_wallet_credit_requests (user_email, created_at desc);

create table if not exists public.girlloop_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  user_email text not null references public.girlloop_wallet_accounts(user_email) on delete restrict,
  app_user_id text not null,
  username text not null,
  kind text not null check (kind in ('credit','debit')),
  source text not null check (source in ('admin_approved_request','admin_adjustment')),
  amount_inr bigint not null check (amount_inr between 1 and 50000),
  balance_after_inr bigint not null check (balance_after_inr >= 0),
  reason text not null,
  request_id uuid references public.girlloop_wallet_credit_requests(id) on delete restrict,
  actor_email text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists girlloop_wallet_ledger_user_idx
  on public.girlloop_wallet_ledger (user_email, created_at desc);
create index if not exists girlloop_wallet_ledger_actor_idx
  on public.girlloop_wallet_ledger (actor_email, created_at desc);

create table if not exists public.girlloop_account_moderation (
  user_email text primary key,
  app_user_id text not null,
  username text not null,
  is_banned boolean not null default false,
  reason text not null default '',
  banned_by_email text,
  banned_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint girlloop_account_moderation_email_normalized check (user_email = lower(btrim(user_email))),
  constraint girlloop_ban_reason_required check (not is_banned or char_length(btrim(reason)) >= 3)
);

create table if not exists public.girlloop_admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  action text not null,
  target_email text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists girlloop_admin_audit_created_idx
  on public.girlloop_admin_audit (created_at desc);
create index if not exists girlloop_admin_audit_target_idx
  on public.girlloop_admin_audit (target_email, created_at desc);

alter table public.girlloop_wallet_accounts enable row level security;
alter table public.girlloop_wallet_credit_requests enable row level security;
alter table public.girlloop_wallet_ledger enable row level security;
alter table public.girlloop_account_moderation enable row level security;
alter table public.girlloop_admin_audit enable row level security;

revoke all on public.girlloop_wallet_accounts from anon, authenticated;
revoke all on public.girlloop_wallet_credit_requests from anon, authenticated;
revoke all on public.girlloop_wallet_ledger from anon, authenticated;
revoke all on public.girlloop_account_moderation from anon, authenticated;
revoke all on public.girlloop_admin_audit from anon, authenticated;
grant all on public.girlloop_wallet_accounts to service_role;
grant all on public.girlloop_wallet_credit_requests to service_role;
grant all on public.girlloop_wallet_ledger to service_role;
grant all on public.girlloop_account_moderation to service_role;
grant all on public.girlloop_admin_audit to service_role;

create or replace function public.gl_wallet_request_credit(
  p_user_email text, p_app_user_id text, p_username text, p_amount_inr bigint, p_reason text
) returns jsonb language plpgsql set search_path = '' as $function$
declare
  v_email text := lower(btrim(p_user_email));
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

create or replace function public.gl_wallet_review_credit_request(
  p_request_id uuid, p_approve boolean, p_admin_note text, p_admin_email text
) returns jsonb language plpgsql set search_path = '' as $function$
declare
  v_request public.girlloop_wallet_credit_requests;
  v_wallet public.girlloop_wallet_accounts;
  v_ledger public.girlloop_wallet_ledger;
  v_admin_email text := lower(btrim(p_admin_email));
  v_note text := left(btrim(coalesce(p_admin_note, '')), 240);
begin
  if v_admin_email = '' then
    raise exception using errcode = '22023', message = 'Admin identity is required.';
  end if;
  select * into v_request from public.girlloop_wallet_credit_requests
  where id = p_request_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Wallet credit request not found.'; end if;
  if v_request.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This wallet credit request has already been reviewed.';
  end if;

  if p_approve then
    select * into v_wallet from public.girlloop_wallet_accounts
    where user_email = v_request.user_email for update;
    if not found then raise exception using errcode = 'P0002', message = 'Wallet account is missing.'; end if;

    update public.girlloop_wallet_accounts
      set balance_inr = balance_inr + v_request.amount_inr,
          total_credited_inr = total_credited_inr + v_request.amount_inr, updated_at = now()
    where user_email = v_request.user_email returning * into v_wallet;

    insert into public.girlloop_wallet_ledger
      (user_email, app_user_id, username, kind, source, amount_inr, balance_after_inr,
       reason, request_id, actor_email, idempotency_key)
    values
      (v_request.user_email, v_request.app_user_id, v_request.username, 'credit',
       'admin_approved_request', v_request.amount_inr, v_wallet.balance_inr,
       v_request.reason, v_request.id, v_admin_email, 'wallet-request:' || v_request.id::text)
    returning * into v_ledger;

    update public.girlloop_wallet_credit_requests
      set status = 'approved', admin_note = v_note, reviewed_by_email = v_admin_email, reviewed_at = now()
    where id = v_request.id returning * into v_request;

    insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
    values (v_admin_email, 'wallet_credit_request_approved', v_request.user_email,
      jsonb_build_object('requestId', v_request.id, 'amountInr', v_request.amount_inr,
                         'balanceAfterInr', v_wallet.balance_inr));
    return jsonb_build_object('request', to_jsonb(v_request), 'ledger', to_jsonb(v_ledger),
                              'balanceInr', v_wallet.balance_inr);
  end if;

  update public.girlloop_wallet_credit_requests
    set status = 'rejected', admin_note = v_note, reviewed_by_email = v_admin_email, reviewed_at = now()
  where id = v_request.id returning * into v_request;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (v_admin_email, 'wallet_credit_request_rejected', v_request.user_email,
    jsonb_build_object('requestId', v_request.id, 'amountInr', v_request.amount_inr, 'adminNote', v_note));
  return jsonb_build_object('request', to_jsonb(v_request), 'balanceInr',
    (select balance_inr from public.girlloop_wallet_accounts where user_email = v_request.user_email));
end;
$function$;

create or replace function public.gl_wallet_admin_adjust(
  p_target_email text, p_app_user_id text, p_username text, p_kind text, p_amount_inr bigint,
  p_reason text, p_idempotency_key text, p_admin_email text
) returns jsonb language plpgsql set search_path = '' as $function$
declare
  v_email text := lower(btrim(p_target_email));
  v_admin_email text := lower(btrim(p_admin_email));
  v_wallet public.girlloop_wallet_accounts;
  v_ledger public.girlloop_wallet_ledger;
begin
  if v_email = '' or position('@' in v_email) < 2 then raise exception using errcode = '22023', message = 'A valid target account email is required.'; end if;
  if p_kind not in ('credit','debit') then raise exception using errcode = '22023', message = 'Adjustment type must be credit or debit.'; end if;
  if p_amount_inr is null or p_amount_inr < 1 or p_amount_inr > 50000 then raise exception using errcode = '22023', message = 'Adjustment must be between ₹1 and ₹50,000.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 or char_length(btrim(coalesce(p_reason, ''))) > 160 then raise exception using errcode = '22023', message = 'An audit reason between 3 and 160 characters is required.'; end if;
  if char_length(btrim(coalesce(p_idempotency_key, ''))) < 12 or char_length(btrim(coalesce(p_idempotency_key, ''))) > 100 then raise exception using errcode = '22023', message = 'A valid idempotency key is required.'; end if;
  if v_admin_email = '' then raise exception using errcode = '22023', message = 'Admin identity is required.'; end if;

  select * into v_ledger from public.girlloop_wallet_ledger where idempotency_key = p_idempotency_key;
  if found then
    select * into v_wallet from public.girlloop_wallet_accounts where user_email = v_email;
    return jsonb_build_object('ledger', to_jsonb(v_ledger), 'balanceInr', v_wallet.balance_inr, 'deduplicated', true);
  end if;

  insert into public.girlloop_wallet_accounts (user_email, app_user_id, username)
  values (v_email, p_app_user_id, left(btrim(p_username), 48))
  on conflict (user_email) do update
    set app_user_id = excluded.app_user_id, username = excluded.username, updated_at = now();
  select * into v_wallet from public.girlloop_wallet_accounts where user_email = v_email for update;

  if p_kind = 'debit' and v_wallet.balance_inr < p_amount_inr then raise exception using errcode = '23514', message = 'Insufficient wallet balance.'; end if;
  if p_kind = 'credit' then
    update public.girlloop_wallet_accounts set balance_inr = balance_inr + p_amount_inr,
      total_credited_inr = total_credited_inr + p_amount_inr, updated_at = now()
    where user_email = v_email returning * into v_wallet;
  else
    update public.girlloop_wallet_accounts set balance_inr = balance_inr - p_amount_inr,
      total_debited_inr = total_debited_inr + p_amount_inr, updated_at = now()
    where user_email = v_email returning * into v_wallet;
  end if;

  insert into public.girlloop_wallet_ledger
    (user_email, app_user_id, username, kind, source, amount_inr, balance_after_inr, reason, actor_email, idempotency_key)
  values (v_email, p_app_user_id, left(btrim(p_username), 48), p_kind, 'admin_adjustment',
    p_amount_inr, v_wallet.balance_inr, btrim(p_reason), v_admin_email, p_idempotency_key)
  returning * into v_ledger;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (v_admin_email, 'wallet_admin_' || p_kind, v_email,
    jsonb_build_object('amountInr', p_amount_inr, 'reason', btrim(p_reason),
                       'balanceAfterInr', v_wallet.balance_inr, 'ledgerId', v_ledger.id));
  return jsonb_build_object('ledger', to_jsonb(v_ledger), 'balanceInr', v_wallet.balance_inr, 'deduplicated', false);
end;
$function$;

create or replace function public.gl_moderation_set_ban(
  p_target_email text, p_app_user_id text, p_username text, p_is_banned boolean, p_reason text, p_admin_email text
) returns jsonb language plpgsql set search_path = '' as $function$
declare
  v_email text := lower(btrim(p_target_email));
  v_admin_email text := lower(btrim(p_admin_email));
  v_row public.girlloop_account_moderation;
begin
  if v_email = '' or position('@' in v_email) < 2 then raise exception using errcode = '22023', message = 'A valid target account email is required.'; end if;
  if p_is_banned and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception using errcode = '22023', message = 'A reason is required to ban an account.'; end if;
  if v_admin_email = '' then raise exception using errcode = '22023', message = 'Admin identity is required.'; end if;

  insert into public.girlloop_account_moderation
    (user_email, app_user_id, username, is_banned, reason, banned_by_email, banned_at)
  values (v_email, p_app_user_id, left(btrim(p_username), 48), p_is_banned,
    case when p_is_banned then left(btrim(p_reason), 300) else '' end,
    case when p_is_banned then v_admin_email else null end,
    case when p_is_banned then now() else null end)
  on conflict (user_email) do update set app_user_id = excluded.app_user_id,
    username = excluded.username, is_banned = excluded.is_banned, reason = excluded.reason,
    banned_by_email = excluded.banned_by_email, banned_at = excluded.banned_at, updated_at = now()
  returning * into v_row;

  insert into public.girlloop_admin_audit (actor_email, action, target_email, details)
  values (v_admin_email, case when p_is_banned then 'account_banned' else 'account_unbanned' end,
    v_email, jsonb_build_object('reason', v_row.reason, 'username', v_row.username));
  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.gl_wallet_request_credit(text,text,text,bigint,text) from public, anon, authenticated;
revoke all on function public.gl_wallet_review_credit_request(uuid,boolean,text,text) from public, anon, authenticated;
revoke all on function public.gl_wallet_admin_adjust(text,text,text,text,bigint,text,text,text) from public, anon, authenticated;
revoke all on function public.gl_moderation_set_ban(text,text,text,boolean,text,text) from public, anon, authenticated;
grant execute on function public.gl_wallet_request_credit(text,text,text,bigint,text) to service_role;
grant execute on function public.gl_wallet_review_credit_request(uuid,boolean,text,text) to service_role;
grant execute on function public.gl_wallet_admin_adjust(text,text,text,text,bigint,text,text,text) to service_role;
grant execute on function public.gl_moderation_set_ban(text,text,text,boolean,text,text) to service_role;
