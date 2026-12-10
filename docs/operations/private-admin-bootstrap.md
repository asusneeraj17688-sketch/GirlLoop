# Private initial Super Admin bootstrap

This is an operations-only setup flow. It does **not** open public registration, matching, or stranger chat/video.

## Configure staging

On the Random Loop staging Render service, set these values privately in the Render Environment page:

- `SUPER_ADMIN_EMAILS`: the exact owner email that will create the first Super Admin. Use one address for the initial bootstrap.
  Use a designated adult who is legally and operationally responsible for the service. Do not use a teen developer account as the platform owner or grant a minor access to other users' private data, moderation records, or wallet administration.
- `ADMIN_BOOTSTRAP_TOKEN`: a high-entropy secret of at least 32 characters. Generate and keep it in a password manager. Never commit it, add a `VITE_` prefix, or send it in chat.
- `SUPABASE_SERVICE_ROLE_KEY`: the staging project's server-side secret key. Keep it private and never use the production project's key.

Keep `ADMIN_EMAILS` separate for any additional ordinary administrators. The bootstrap endpoint accepts only an address in `SUPER_ADMIN_EMAILS`.

## Apply and deploy

1. Apply migration `20261205162447_secure_initial_admin_bootstrap.sql` to the **staging** Supabase project.
2. Deploy the Stage 13 branch to the staging Render service.
3. Confirm `GET /api/ready` returns `ready: true`.
4. Make one HTTPS request to the bootstrap endpoint, using the token in a header rather than in the request body:

```sh
curl --fail-with-body --request POST \
  --url "https://YOUR-STAGING-HOST/api/admin/bootstrap" \
  --header "content-type: application/json" \
  --header "x-girlloop-bootstrap-token: YOUR_PRIVATE_TOKEN" \
  --data '{"email":"OWNER_EMAIL","password":"A_LONG_UNIQUE_PASSWORD","username":"Owner"}'
```

The response sets an HttpOnly session cookie and returns the administrator session token. Treat both as credentials. Do not paste the response into a public issue or chat.

The account is created as `super_admin`, with `ageGroup: "teen"` and `ageVerified: false`. No birth date or self-declared age is requested or treated as verification. This account is intended for operations access only while public launch remains held.

## After successful bootstrap

- Immediately remove `ADMIN_BOOTSTRAP_TOKEN` from the Render environment and redeploy/restart the service so the setup secret is no longer present in the runtime.
- The database stores the account, hashed session token, and a unique audit marker in one transaction. A database lock plus unique audit index prevents a second initial bootstrap across multiple workers.
- During the public launch hold, only allowlisted admin emails may sign in, and admin API requests require an authenticated `admin` or `super_admin` role.
- Ordinary signup and age verification remain blocked. Random stranger chat/video remains disabled.
- Do not remove the code-level public launch blockers until a real age-assurance provider is integrated and the independent teen-safety and privacy/jurisdiction reviews are signed off.

If bootstrap returns `ADMIN_BOOTSTRAP_ALREADY_USED`, do not delete the audit marker to retry. Review the existing account and audit trail through an authorized database administrator.
