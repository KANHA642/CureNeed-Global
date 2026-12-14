# CureNeed Global

CureNeed Global connects a public services catalogue with a shared workspace for project delivery and online learning. A customer can explore a service, submit a brief and follow the same request through quotation, delivery and support.

**College demonstration · 16 December 2026**

This edition uses synthetic accounts and records for an interim demonstration. Commercial release and production acceptance remain open.

- **Live URL** — Pending deployment approval
- **Screenshots** — Pending review of the homepage, customer workspace, administration and Academy using synthetic records

## Objectives and features

The project aims to make service scope clear before sign-in, keep customers and administrators aligned on the next action, and give learners a place to track their progress.

| Area | What to explore |
| --- | --- |
| Public website | Animated homepage, illustrative portfolio, approach, About, Contact and project brief |
| Services | Filter 12 featured services across research, design, automation and web. Review deliverables and engagement options. |
| Customer workspace | Track requests, review quotations, follow milestones, view invoices, manage a profile and ask for support. |
| Administration | Review enquiries, issue quotations, manage projects and milestones, edit services and courses, and respond to tickets. |
| Academy | Search published courses by keyword or category, enrol, open lessons and track completion. |

The portfolio uses fictional briefs. It makes no claims about customer outcomes.

## Demonstration walkthrough

1. Browse `/services`, choose a service and prepare a brief at `/start`.
2. In the private customer demonstration, submit a synthetic request.
3. In the administrator workspace, review the request and issue a quotation.
4. Return to the customer workspace and accept the quotation. Inspect the resulting project and unpaid invoice. Use a different quotation to demonstrate rejection.
5. Add a milestone as an administrator and review it as the customer. Open a support ticket and reply from the other workspace.
6. Browse `/courses` and use the student workspace to complete a lesson.

The three roles use the same protected `/portal` route. The private demonstration launcher, temporary sessions and fixtures are outside this repository. A fresh checkout does not include demonstration credentials.

## Architecture

React 19 and TypeScript use Next.js App Router conventions. Vinext and Vite build the application for Cloudflare Workers. The UI combines Tailwind CSS, project styles, Lucide icons and accessible component primitives. Wrangler provides local Worker and storage emulation.

```mermaid
flowchart LR
    Browser[Browser] --> Worker[Vinext Worker]
    Worker --> Pages[Public pages and portal]
    Worker --> API[API handlers]
    API --> Auth[Session and access checks]
    Auth --> DB[(D1)]
    API --> DB
    API --> Files[(Optional R2)]
    Auth -. configured sign-in .-> Google[Google Identity]
```

### Identity and data integrity

Google sign-in uses a server-issued challenge and server-side identity verification. The application signs a session using JOSE and stores it in an HTTP-only cookie. Protected requests verify the token and load the user from D1. The server checks roles and record ownership. A new Google account starts as a client.

Drizzle describes the schema. SQL migrations maintain the database, and Worker routes use prepared D1 statements. Request keys protect retries, revisions detect stale updates and transactional checks protect related CRM writes. Quotation acceptance checks the project, invoice, customer, amount, currency and audit record together. Local SQLite verification does not establish production D1 concurrency or rollback behavior.

## Local setup

Use a fresh disposable checkout with Node.js 24, pnpm 11.25.0 and a POSIX shell. The package declares Node.js 22.13 or newer. Use synthetic data only. These commands assume the portable execution profile and an empty local database.

### 1. Install and build

The Vite configuration imports an ignored binding-label file. Create it only in a new checkout. The labels below do not provision cloud resources.

```sh
pnpm install --frozen-lockfile
mkdir -p .openai
test -e .openai/hosting.json || printf '%s\n' '{"d1":"DB","r2":"BUCKET"}' > .openai/hosting.json
NODE_ENV=production node scripts/run-framework.mjs build
```

### 2. Initialise local D1 once

Run from the repository root. Stop on the first error. Never replay the full chain against an existing database. The generated configuration contains local placeholders.

```sh
(
  set -e
  for migration in \
    drizzle/0000_pink_lifeguard.sql \
    drizzle/0001_giant_doctor_faustus.sql \
    drizzle/0002_enquiry_pagination.sql \
    drizzle/0003_crm_revisions.sql \
    drizzle/0004_catalogue_integrity.sql
  do
    node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js \
      d1 execute DB --local --config dist/server/wrangler.json \
      --persist-to .wrangler/state --file "$migration"
  done
)
```

### 3. Run the built Worker

```sh
pnpm start
```

Open the loopback URL printed by Wrangler. Stop with Ctrl+C. Rebuild after source changes. For development with hot reload, use `pnpm dev` separately. Development middleware is not a portal login. A normal local server does not provide the network restrictions of the private demonstration sandbox.

### Configuration

Use ignored local configuration or the host's secret store. Never commit credentials. Public browsing does not require live sign-in or payments.

| Names | Purpose |
| --- | --- |
| `DB`, `BUCKET` | D1 binding and R2 binding for project documents |
| `APP_ORIGIN`, `GOOGLE_CLIENT_ID` | Exact application origin and Google web client for approved sign-in |
| `AUTH_SESSION_SECRET` | Private random 32-byte signing key encoded as 64 hexadecimal characters |
| `RATE_LIMIT_ENABLED`, `RATE_LIMIT_TRUST_CF`, `RATE_LIMIT_HMAC_SECRET` | Native quota enforcement, verified ingress trust and private network identity hashing key |
| `ENQUIRY_SPAM_PROTECTION_ENABLED` | Enquiry content enforcement |
| `PAYMENTS_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional payment integration. Leave disabled and omit Stripe secrets for demonstrations. |

### Focused checks

```sh
pnpm exec tsc --noEmit --incremental false
node tests/workflows.mjs
```

The workflow harness uses SQLite and test adapters. Browser accessibility, real identity providers and hosted infrastructure need separate acceptance.

## Repository map

| Path | Contents |
| --- | --- |
| `app/` | Public pages, portal UI, authentication and API routes |
| `components/`, `hooks/` | Shared UI components and hooks |
| `lib/` | Catalogue, signed sessions, access checks, request lifecycle and rate policies |
| `db/`, `drizzle/` | Schema, migration SQL and metadata |
| `build/`, `scripts/`, `vite.config.ts` | Worker entry point, Sites integration and framework tooling |
| `public/media/` | Motion assets, posters and provenance notes |
| `tests/` | Workflow, integrity and regression checks |

## Demonstration boundaries and future work

Keep the hosted showcase read-only with a separate, synthetic D1 database. Allow only reviewed public pages, assets and catalogue reads. Deny privileged operations, authentication endpoints, uploads, downloads, manual payment recording, checkout and webhooks. Disabling Stripe alone leaves other mutations available. Keep interactive administration on the private local demonstration.

Before a commercial release, verify D1 rollback and concurrency, trusted ingress, migration recovery, file security and payment controls. Complete physical-browser, accessibility, performance and integrated workflow testing. Future work includes genuine customer ratings and reviews with moderation.

Retain the Sites plugin and vendored dependency licence notices. See the media notes for original animation and Natural Earth data provenance. Review redistribution rights before publication.
