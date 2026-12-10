-- Reclassify legacy age self-attestation as a declaration, not independent assurance.
-- Historical app code set ageVerified=true after accepting a typed age/date of birth.
-- Only a future approved provider integration may set ageVerificationSource=independent_provider.

update public.girlloop_app_accounts
set profile_data =
  jsonb_set(
    jsonb_set(
      jsonb_set(
        profile_data,
        '{ageVerified}',
        'false'::jsonb,
        true
      ),
      '{ageVerifiedAt}',
      'null'::jsonb,
      true
    ),
    '{ageDeclarationAt}',
    to_jsonb(
      coalesce(
        nullif(profile_data->>'ageDeclarationAt', ''),
        nullif(profile_data->>'ageVerifiedAt', ''),
        updated_at::text
      )
    ),
    true
  )
where coalesce(profile_data->>'ageVerificationSource', '') <> 'independent_provider'
  and coalesce(profile_data->>'ageVerified', 'false') = 'true';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'girlloop_app_accounts_verified_age_requires_provider'
      and conrelid = 'public.girlloop_app_accounts'::regclass
  ) then
    alter table public.girlloop_app_accounts
      add constraint girlloop_app_accounts_verified_age_requires_provider
      check (
        coalesce(profile_data->>'ageVerified', 'false') <> 'true'
        or (
          profile_data->>'ageVerificationSource' = 'independent_provider'
          and nullif(profile_data->>'ageVerifiedAt', '') is not null
        )
      );
  end if;
end
$$;

comment on column public.girlloop_app_accounts.profile_data is
  'App profile JSON. ageDeclarationAt and ageDeclarationConsentAt/version represent user self-declaration. ageVerified/ageVerifiedAt require source=independent_provider.';
