-- Persistent, idempotent INR entry fees for adult-age-space Groups.
-- Teen-age-space Groups remain free. Membership and Wallet changes commit or roll back together.

alter table public.girlloop_groups
  drop constraint if exists girlloop_groups_entry_fee_inr_check;

alter table public.girlloop_groups
  add constraint girlloop_groups_entry_fee_inr_check
  check (entry_fee_inr between 0 and 50000);

alter table public.girlloop_groups
  drop constraint if exists girlloop_groups_adult_paid_only_check;

alter table public.girlloop_groups
  add constraint girlloop_groups_adult_paid_only_check
  check (age_space = 'adult' or entry_fee_inr = 0);

alter table public.girlloop_wallet_ledger
  drop constraint if exists girlloop_wallet_ledger_source_check;

alter table public.girlloop_wallet_ledger
  add constraint girlloop_wallet_ledger_source_check
  check (source in (
    'admin_approved_request',
    'admin_adjustment',
    'premium_purchase',
    'referral_reward',
    'referral_reversal',
    'group_entry_fee'
  ));

-- A lifetime idempotency key (group + user) is stored in the existing unique ledger index.
-- Rejoining after leaving does not charge a second entry fee.
create or replace function public.gl_group_charge_entry_fee_on_membership()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_group public.girlloop_groups;
  v_account public.girlloop_app_accounts;
  v_wallet public.girlloop_wallet_accounts;
  v_ledger public.girlloop_wallet_ledger;
  v_email text;
  v_idempotency_key text;
  v_fee integer;
begin
  if NEW.status <> 'active' or NEW.role = 'owner' then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    if OLD.status = 'active' then
      return NEW;
    end if;
  end if;

  select * into v_group
  from public.girlloop_groups
  where id = NEW.group_id
  for update;

  if not found or v_group.status <> 'active' or not v_group.is_enabled then
    raise exception using errcode = 'P0002', message = 'Group not found or unavailable.';
  end if;

  v_fee := coalesce(v_group.entry_fee_inr, 0);
  if v_fee = 0 then
    return NEW;
  end if;

  if v_fee < 0 or v_fee > 50000 then
    raise exception using errcode = '22023', message = 'Group entry fee is outside the allowed range.';
  end if;

  if v_group.age_space <> 'adult' or NEW.age_space <> 'adult' then
    raise exception using errcode = '42501', message = 'Paid entry is only available in adult-age-space Groups.';
  end if;

  select * into v_account
  from public.girlloop_app_accounts
  where app_user_id = NEW.user_id
    and is_guest = false
  for update;

  if not found
    or coalesce((v_account.profile_data->>'isBanned')::boolean, false)
    or coalesce(v_account.profile_data->>'accountStatus', 'active') <> 'active'
    or coalesce((v_account.profile_data->>'groupRestricted')::boolean, false)
    or not coalesce((v_account.profile_data->>'ageVerified')::boolean, false)
    or coalesce(v_account.profile_data->>'ageVerificationSource', '') <> 'independent_provider'
    or coalesce(nullif(v_account.profile_data->>'ageVerifiedAt', ''), '') = ''
    or coalesce(v_account.profile_data->>'ageGroup', '') <> 'adult'
    or coalesce(nullif(v_account.profile_data->>'ageYears', '')::integer, 0) not between 18 and 120 then
    raise exception using errcode = '42501', message = 'Independent adult age assurance is required for paid Group entry.';
  end if;

  v_email := lower(btrim(coalesce(v_account.email, '')));
  if v_email = '' or position('@' in v_email) < 2 then
    raise exception using errcode = '42501', message = 'A valid Wallet account is required for paid Group entry.';
  end if;

  v_idempotency_key := 'group-entry:' || NEW.group_id::text || ':' || NEW.user_id::text;

  select * into v_ledger
  from public.girlloop_wallet_ledger
  where idempotency_key = v_idempotency_key;

  if found then
    if v_ledger.app_user_id <> NEW.user_id::text
      or v_ledger.source <> 'group_entry_fee'
      or v_ledger.kind <> 'debit' then
      raise exception using errcode = '23505', message = 'The Group entry ledger key is already in use.';
    end if;
    return NEW;
  end if;

  select * into v_wallet
  from public.girlloop_wallet_accounts
  where app_user_id = NEW.user_id::text
  for update;

  if not found then
    insert into public.girlloop_wallet_accounts (user_email, app_user_id, username)
    values (v_email, NEW.user_id::text, left(btrim(v_account.username), 48))
    on conflict (user_email) do nothing;

    select * into v_wallet
    from public.girlloop_wallet_accounts
    where app_user_id = NEW.user_id::text
    for update;
  end if;

  if not found or v_wallet.user_email <> v_email then
    raise exception using errcode = '42501', message = 'Wallet identity does not match this account. Contact support.';
  end if;

  if v_wallet.balance_inr < v_fee then
    raise exception using errcode = 'P0001', message = 'Insufficient Wallet balance for this Group entry fee.';
  end if;

  update public.girlloop_wallet_accounts
  set balance_inr = balance_inr - v_fee,
      total_debited_inr = total_debited_inr + v_fee,
      updated_at = now()
  where user_email = v_wallet.user_email
  returning * into v_wallet;

  insert into public.girlloop_wallet_ledger
    (user_email, app_user_id, username, kind, source, amount_inr, balance_after_inr,
     reason, request_id, actor_email, idempotency_key)
  values
    (v_wallet.user_email, NEW.user_id::text, v_account.username, 'debit', 'group_entry_fee',
     v_fee, v_wallet.balance_inr, 'Group entry fee: ' || v_group.name,
     null, 'system:group-entry', v_idempotency_key)
  returning * into v_ledger;

  return NEW;
end;
$function$;

revoke all on function public.gl_group_charge_entry_fee_on_membership()
  from public, anon, authenticated;

drop trigger if exists girlloop_group_members_charge_entry_fee on public.girlloop_group_members;

create trigger girlloop_group_members_charge_entry_fee
before insert or update of status on public.girlloop_group_members
for each row
execute function public.gl_group_charge_entry_fee_on_membership();

-- Admin alone may set a Group's entry fee. The DB also enforces the adult-space restriction.
-- Keep the previous four-argument signature during the deploy handoff.
-- The updated server uses the new overload with p_entry_fee_inr.
create function public.gl_group_admin_update(
  p_actor_user_id uuid,
  p_group_id uuid,
  p_entry_fee_inr integer,
  p_is_enabled boolean,
  p_status text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_group public.girlloop_groups;
begin
  select profile_data into v_profile
  from public.girlloop_app_accounts
  where app_user_id = p_actor_user_id and is_guest = false;

  if not found
    or coalesce((v_profile->>'isBanned')::boolean, false)
    or coalesce(v_profile->>'accountStatus', 'active') <> 'active'
    or coalesce(v_profile->>'role', 'user') not in ('admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  if p_entry_fee_inr is not null and (p_entry_fee_inr < 0 or p_entry_fee_inr > 50000) then
    raise exception using errcode = '22023', message = 'Group entry fee must be between ₹0 and ₹50,000.';
  end if;

  if p_status is not null and p_status not in ('active', 'pending_review', 'suspended', 'deleted') then
    raise exception using errcode = '22023', message = 'Invalid group status.';
  end if;

  select * into v_group
  from public.girlloop_groups
  where id = p_group_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Group not found.';
  end if;

  if coalesce(p_entry_fee_inr, v_group.entry_fee_inr) > 0 and v_group.age_space <> 'adult' then
    raise exception using errcode = '22023', message = 'Teen-age-space Groups must remain free.';
  end if;

  update public.girlloop_groups
  set entry_fee_inr = coalesce(p_entry_fee_inr, entry_fee_inr),
      is_enabled = coalesce(p_is_enabled, is_enabled),
      status = coalesce(p_status, status),
      updated_at = now()
  where id = p_group_id
  returning * into v_group;

  return to_jsonb(v_group);
end;
$function$;

revoke execute on function public.gl_group_admin_update(uuid, uuid, integer, boolean, text)
  from public, anon, authenticated;
grant execute on function public.gl_group_admin_update(uuid, uuid, integer, boolean, text)
  to service_role;
