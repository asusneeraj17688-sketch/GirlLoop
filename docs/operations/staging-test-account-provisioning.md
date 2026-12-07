# Controlled staging QA member accounts

This creates at most two non-admin QA member accounts for the GirlLoop staging Supabase project only. QA profiles stay in the `teen` partition with `ageYears: null` and `ageVerified: false`; they are marked as staging fixtures, not age-verified members.

## Render staging environment

Add these variables to the staging web service:

- `STAGING_LOGIN_ENABLED=true`
- `STAGING_LOGIN_EMAILS=qa-one@your-domain,qa-two@your-domain`
- `STAGING_TEST_ACCOUNT_EMAILS=qa-one@your-domain,qa-two@your-domain`
- `STAGING_TEST_ACCOUNT_PROVISIONING_ENABLED=true`
- `STAGING_TEST_ACCOUNT_TOKEN=<private random secret of at least 32 characters>`

Each QA email must be present in both email lists. The provisioning endpoint also checks the configured database URL against the fixed staging project ref `suciwzjforsnhklfwcvm` and refuses any other Supabase project.

## Create each member

Run once per allowlisted email from a trusted terminal. Keep the token and passwords private:

```sh
curl --fail-with-body --request POST \
  --url "https://girlloop-staging-web-sd96.onrender.com/api/staging/test-accounts" \
  --header "content-type: application/json" \
  --header "x-girlloop-staging-test-account-token: $STAGING_TEST_ACCOUNT_TOKEN" \
  --data '{"email":"qa-one@your-domain","username":"QaMemberOne","password":"USE_A_UNIQUE_PASSWORD_AT_LEAST_12_CHARS"}'
```

Repeat with the second allowlisted email and a different username/password. No age or date of birth is accepted. The endpoint returns account metadata only, not a login token. Sign in normally at `/auth` using the email/password you supplied.

After both accounts are created, remove `STAGING_TEST_ACCOUNT_TOKEN` and set `STAGING_TEST_ACCOUNT_PROVISIONING_ENABLED=false`. Keep `STAGING_LOGIN_ENABLED=true`, `STAGING_LOGIN_EMAILS`, and `STAGING_TEST_ACCOUNT_EMAILS` configured while testing. The wallet session gate does not require the provisioning endpoint to remain open.

## Test flow

1. QA member one signs in and opens `/wallet`; submit a small credit request with a reason.
2. The separate authorized admin owner signs in and opens `/admin` → **Wallet & Orders** → review the pending request.
3. The Friends screen will show only the other allowlisted QA member. QA member two opens `/friends`, finds member one, and sends a friend request; member one accepts.
4. Both members open `/messages`, exchange a test message, reload, and confirm it is still present.

The QA accounts can friend/message only each other. Their wallet API access is session- and staging-project-scoped. Random stranger chat/video remains disabled; payment gateway and Premium checkout remain paused.
