# Academic showcase release procedure

Use a fresh, disposable checkout of the approved revision with Node 24 and the locked dependencies. No real accounts, databases or production settings. Keep the interactive demonstration on private loopback only.

## Local rehearsal

In this fresh checkout only, use a DB-only binding label file. The generated normal Worker is a build input. **Never publish dist/server/wrangler.json, the project root or the local test configuration.** Disable automatic Git deployments.

```sh
set -e
mkdir -p .openai
test ! -e .openai/hosting.json
printf '%s\n' '{"d1":"DB","r2":null}' > .openai/hosting.json
NODE_ENV=production node scripts/run-framework.mjs build
node scripts/prepare-demo.mjs --local
node tests/showcase.mjs
```

The generator refuses stale output directories. Start a new build workspace for another release. The showcase has no R2, user sessions, connectors or payments. The ordinary app retains its separate authentication settings. Its optional server-only OWNER_EMAIL fallback never promotes existing users. Do not configure it on the showcase.

## Only after provisioning and deployment approval

Confirm a Workers Free account with available quota, native rate limits and no conflicting namespace IDs 4101–4120 or existing Worker/database with these names. Confirm the public business email, WhatsApp number and media rights. Use the local Wrangler CLI with the intended account. Stop on any error. Do not accept paid upgrades or automatic provisioning prompts.

```sh
wr() { node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js "$@"; }
wr whoami
wr d1 create cureneed-academic-catalogue
```

Compare the new database UUID with the dashboard. Export it as DEMO_D1_ID in this shell. This is a build input, not an application secret. The generator rejects missing and placeholder IDs. Check the generated binding against the new empty database before applying SQL. Never reuse an existing business database.

```sh
node scripts/prepare-demo.mjs
cfg=dist/showcase/wrangler.json
wr deploy --dry-run --config "$cfg"
for sql in drizzle/0000_pink_lifeguard.sql drizzle/0001_giant_doctor_faustus.sql \
  drizzle/0002_enquiry_pagination.sql drizzle/0003_crm_revisions.sql \
  drizzle/0004_catalogue_integrity.sql demo/catalogue.sql
do
  wr d1 execute DB --remote --config "$cfg" --file "$sql"
done
```

Apply each file once. If interrupted, inspect applied schema and seed state before resuming. Confirm zero users, custom services and business records, two synthetic courses and three lessons. Services come from the source catalogue. Inspect the dry run for the dedicated Worker, DB, 20 quota bindings and five public flags. Do not add auth keys, Stripe credentials, R2 or preview tooling.

```sh
wr deploy --config "$cfg"
wr secret put RATE_LIMIT_HMAC_SECRET --config "$cfg"
```

The first deployment denies application requests until the secret is set. Enter a fresh random 32-byte key encoded as 64 hex characters through the hidden prompt. Never commit it. Verify direct Cloudflare ingress, catalogue quota behavior, CPU usage, mobile navigation, media, every public route and denials for protected reads and all writes before sharing the URL. If validation fails, disable the showcase endpoint. Never fall back to the unrestricted Worker.
