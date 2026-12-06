[Reading 230 lines from start (total: 230 lines, 0 remaining)]

[Reading 198 lines from start (total: 198 lines, 0 remaining)]

-- Durable admin website settings with version history and an atomic update RPC.
-- All access is server-only through the Supabase service-role client.

create table if not exists public.girlloop_website_settings (
  section text primary key check (section in (
    'branding',
    'chat_experience',
    'payments_bank',
    'referral_config',
    'group_config',
    'download_maintenance',
    'content_pages',
    'notification_config'
  )),
  version integer not null default 1 check (version > 0),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_by_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete restrict,
  updated_by_label text not null check (char_length(btrim(updated_by_label)) between 1 and 120),
  change_note text not null default '' check (char_length(change_note) <= 200),
  updated_at timestamptz not null default now()
);

create table if not exists public.girlloop_website_settings_history (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in (
    'branding',
    'chat_experience',
    'payments_bank',
    'referral_config',
    'group_config',
    'download_maintenance',
    'content_pages',
    'notification_config'
  )),
  version integer not null check (version > 0),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  changed_by_user_id uuid not null
    references public.girlloop_app_accounts(app_user_id) on delete restrict,
  changed_by_label text not null check (char_length(btrim(changed_by_label)) between 1 and 120),
  change_note text not null default '' check (char_length(change_note) <= 200),
  created_at timestamptz not null default now(),
  constraint girlloop_website_settings_history_section_version_key unique (section, version)
);

create index if not exists girlloop_website_settings_history_recent_idx
  on public.girlloop_website_settings_history (section, created_at desc, version desc);

alter table public.girlloop_website_settings enable row level security;
alter table public.girlloop_website_settings_history enable row level security;

revoke all on public.girlloop_website_settings from public, anon, authenticated;
revoke all on public.girlloop_website_settings_history from public, anon, authenticated;
grant all on public.girlloop_website_settings to service_role;
grant all on public.girlloop_website_settings_history to service_role;

create or replace function public.gl_website_settings_update(
  p_section text,
  p_expected_version integer,
  p_previous_value jsonb,
  p_value jsonb,
  p_changed_by_user_id uuid,
  p_changed_by_label text,
  p_actor_email text,
  p_change_note text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_current public.girlloop_website_settings;
  v_updated public.girlloop_website_settings;
  v_note text;
  v_label text;
  v_actor_email text;
begin
  if p_section is null or p_section not in (
    'branding',
    'chat_experience',
    'payments_bank',
    'referral_config',
    'group_config',
    'download_maintenance',
    'content_pages',
    'notification_config'
  ) then
    raise exception using errcode = '22023', message = 'Invalid website settings section.';
  end if;

  if p_expected_version is null or p_expected_version < 1
    or coalesce(jsonb_typeof(p_previous_value), 'null') <> 'object'
    or coalesce(jsonb_typeof(p_value), 'null') <> 'object'
    or octet_length(p_value::text) > 100000
    or p_changed_by_user_id is null
    or char_length(btrim(coalesce(p_changed_by_label, ''))) not between 1 and 120
    or char_length(btrim(coalesce(p_actor_email, ''))) not between 3 and 254 then
    raise exception using errcode = '22023', message = 'Invalid website settings update.';
  end if;

  v_note := left(btrim(coalesce(p_change_note, '')), 200);
  v_label := left(btrim(p_changed_by_label), 120);
  v_actor_email := lower(btrim(p_actor_email));

  perform pg_advisory_xact_lock(
    hashtextextended('girlloop.website_settings.' || p_section, 0)
  );

  insert into public.girlloop_website_settings (
    section,
    version,
    value,
    updated_by_user_id,
    updated_by_label,
    change_note
  ) values (
    p_section,
    1,
    p_previous_value,
    p_changed_by_user_id,
    v_label,
    'Initial defaults'
  )
  on conflict (section) do nothing;

  select s.* into v_current
  from public.girlloop_website_settings as s
  where s.section = p_section
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Website settings row could not be initialized.';
  end if;

  if v_current.version <> p_expected_version then
    raise exception using
      errcode = '40001',
      message = 'Website settings changed on another server. Reload the settings before saving.';
  end if;

  insert into public.girlloop_website_settings_history (
    section,
    version,
    value,
    changed_by_user_id,
    changed_by_label,
    change_note
  ) values (
    v_current.section,
    v_current.version,
    v_current.value,
    v_current.updated_by_user_id,
    v_current.updated_by_label,
    coalesce(nullif(v_current.change_note, ''), 'Snapshot before update')
  )
  on conflict (section, version) do nothing;

  update public.girlloop_website_settings as s
  set
    version = v_current.version + 1,
    value = p_value,
    updated_by_user_id = p_changed_by_user_id,
    updated_by_label = v_label,
    change_note = v_note,
    updated_at = now()
  where s.section = p_section
  returning s.* into v_updated;

  insert into public.girlloop_website_settings_history (
    section,
    version,
    value,
    changed_by_user_id,
    changed_by_label,
    change_note
  ) values (
    v_updated.section,
    v_updated.version,
    v_updated.value,
    p_changed_by_user_id,
    v_label,
    v_note
  )
  on conflict (section, version) do nothing;

  delete from public.girlloop_website_settings_history as h
  where h.section = p_section
    and h.version not in (
      select recent.version
      from public.girlloop_website_settings_history as recent
      where recent.section = p_section
      order by recent.version desc
      limit 250
    );

  insert into public.girlloop_admin_audit (
    actor_email,
    action,
    target_email,
    details
  ) values (
    v_actor_email,
    'update_website_settings_' || p_section,
    'website_settings:' || p_section,
    jsonb_build_object(
      'version', v_updated.version,
      'note', v_note
    )
  );

  return jsonb_build_object(
    'section', v_updated.section,
    'version', v_updated.version,
    'value', v_updated.value,
    'updated_at', v_updated.updated_at,
    'updated_by_user_id', v_updated.updated_by_user_id,
    'updated_by_label', v_updated.updated_by_label,
    'change_note', v_updated.change_note
  );
end;
$function$;

revoke all on function public.gl_website_settings_update(text,integer,jsonb,jsonb,uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.gl_website_settings_update(text,integer,jsonb,jsonb,uuid,text,text,text)
  to service_role;

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]