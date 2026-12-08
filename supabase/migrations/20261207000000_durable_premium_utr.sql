create table if not exists public.girlloop_premium_utr_requests (
  id uuid primary key default gen_random_uuid(),
  app_user_id uuid not null references public.girlloop_app_accounts(app_user_id) on delete cascade,
  user_email text not null,
  username text not null,
  utr_number text not null,
  amount_inr integer not null check (amount_inr > 0),
  kind text not null check (kind in ('subscription','renewal')),
  payment_app text not null default 'UPI',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_notes text not null default '',
  reviewed_by_email text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists girlloop_premium_utr_active_reference_uq
  on public.girlloop_premium_utr_requests (utr_number)
  where status in ('pending','approved');
create index if not exists girlloop_premium_utr_pending_created_idx
  on public.girlloop_premium_utr_requests (created_at)
  where status = 'pending';
alter table public.girlloop_premium_utr_requests enable row level security;
revoke all on public.girlloop_premium_utr_requests from anon, authenticated;
grant select, insert, update, delete on public.girlloop_premium_utr_requests to service_role;

create or replace function public.gl_premium_submit_utr(
  p_user_id uuid, p_utr text, p_amount_inr integer, p_kind text, p_payment_app text
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_account public.girlloop_app_accounts%rowtype;
  v_request public.girlloop_premium_utr_requests%rowtype;
  v_profile jsonb;
begin
  if p_utr is null or p_utr !~ '^[A-Z0-9]{10,24}$' then
    raise exception 'Invalid UTR reference' using errcode = '22023';
  end if;
  if p_amount_inr is null or p_amount_inr < 1 then
    raise exception 'Invalid premium amount' using errcode = '22023';
  end if;
  select * into v_account from public.girlloop_app_accounts
   where app_user_id = p_user_id for update;
  if not found or v_account.is_guest then
    raise exception 'Registered account required' using errcode = '42501';
  end if;
  insert into public.girlloop_premium_utr_requests
    (app_user_id,user_email,username,utr_number,amount_inr,kind,payment_app)
  values
    (p_user_id,coalesce(v_account.email,''),v_account.username,p_utr,p_amount_inr,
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
$$;

create or replace function public.gl_premium_review_utr(
  p_request_id uuid, p_status text, p_admin_notes text, p_extend_days integer, p_admin_email text
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_request public.girlloop_premium_utr_requests%rowtype;
  v_account public.girlloop_app_accounts%rowtype;
  v_profile jsonb;
  v_now timestamptz := now();
  v_base timestamptz;
  v_expiry timestamptz;
  v_days integer := greatest(1,least(365,coalesce(p_extend_days,30)));
begin
  if p_status not in ('approved','rejected') then
    raise exception 'Invalid review status' using errcode = '22023';
  end if;
  select * into v_request from public.girlloop_premium_utr_requests
   where id=p_request_id for update;
  if not found then raise exception 'Payment request not found' using errcode = 'P0002'; end if;
  if v_request.status <> 'pending' then
    raise exception 'Payment request already reviewed' using errcode = '55000';
  end if;
  select * into v_account from public.girlloop_app_accounts
   where app_user_id=v_request.app_user_id for update;
  if not found then raise exception 'Account not found' using errcode = 'P0002'; end if;
  v_profile := v_account.profile_data;
  if p_status = 'approved' then
    begin
      v_base := nullif(v_profile->>'premiumExpiresAt','')::timestamptz;
    exception when others then v_base := null; end;
    if v_base is null or v_base <= v_now or coalesce(v_profile->>'premiumStatus','') <> 'active' then
      v_base := v_now;
    end if;
    v_expiry := v_base + make_interval(days => v_days);
    v_profile := v_profile || jsonb_build_object(
      'premiumStatus','active','isPremium',true,
      'premiumActivatedAt',coalesce(nullif(v_profile->>'premiumActivatedAt',''),v_now::text),
      'premiumExpiresAt',v_expiry::text
    );
    if coalesce(v_profile->>'premiumPlanName','') = '' then
      v_profile := jsonb_set(v_profile,'{premiumPlanName}',
        to_jsonb('GirlLoop Premium'::text),true);
    end if;
  elsif coalesce(v_profile->>'premiumStatus','') <> 'active'
     or nullif(v_profile->>'premiumExpiresAt','') is null
     or (v_profile->>'premiumExpiresAt')::timestamptz <= v_now then
    v_profile := v_profile || jsonb_build_object('premiumStatus','free','isPremium',false);
  end if;
  update public.girlloop_app_accounts set profile_data=v_profile,updated_at=v_now
   where app_user_id=v_request.app_user_id;
  update public.girlloop_premium_utr_requests
     set status=p_status,admin_notes=left(coalesce(p_admin_notes,''),500),
         reviewed_by_email=lower(trim(coalesce(p_admin_email,''))),reviewed_at=v_now
   where id=p_request_id returning * into v_request;
  return jsonb_build_object('request',to_jsonb(v_request),'targetUser',v_profile);
end;
$$;

revoke all on function public.gl_premium_submit_utr(uuid,text,integer,text,text) from public, anon, authenticated;
revoke all on function public.gl_premium_review_utr(uuid,text,text,integer,text) from public, anon, authenticated;
grant execute on function public.gl_premium_submit_utr(uuid,text,integer,text,text) to service_role;
grant execute on function public.gl_premium_review_utr(uuid,text,text,integer,text) to service_role;
