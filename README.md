# CureNeed Global — Full-stack website

A responsive services website with a persistent client/student workspace and protected admin tools.

## Included

- Public homepage, service catalogue and course catalogue
- Sign in with ChatGPT and first-sign-in account creation
- Client/student profiles; protected owner administration
- Requests, quotations, acceptance, projects and milestones
- Private project file uploads/downloads (10 MB)
- Course authoring, lessons, free/paid enrolment, progress and completion certificates
- Invoices, manual verified-payment records and optional Stripe Checkout/webhook integration
- Support tickets/replies and administrative activity
- Email/WhatsApp draft links and downloadable project briefs

## Start on your computer

Use Node.js 24 LTS and a terminal inside the extracted project folder. This full-stack version requires a server; do not double-click an HTML file.

1. Install dependencies with `npm install` (or `pnpm install --frozen-lockfile` when pnpm is available).
2. Run `npm run build` to generate the local Worker configuration.
3. On the FIRST local setup, apply each migration once, in this order:

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_pink_lifeguard.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_giant_doctor_faustus.sql
```

4. Run `npm run dev` and open the local address printed by the server.
5. On your laptop, the portable preview simulates ChatGPT sign-in as `local_seedy` for development. Hosted identity remains platform-owned.
6. To test the admin screen locally, sign in once, then run this LOCAL database-only command:

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --command "UPDATE users SET role='admin' WHERE id='local_seedy'"
```

Refresh your workspace. This does not grant production admin access. Do not run that command without `--local`.

## Hosted usage

Open My workspace. Sign in using the Site owner's account (`kanhaiya.25161119@kiet.edu`) to see Administration. The current site remains private. Business customers can use it once sharing is deliberately enabled. Account and record ownership checks remain active on a public site.

To add the ready-written free introduction: Administration → Courses → Add free foundation course. To build your own course: Create course → Manage lessons → Add lesson → Edit course → Published.

## Checks

```sh
npx tsc --noEmit
node tests/workflows.mjs
npm run build
```

The workflow tests use a temporary SQLite database and mock identity/storage/payment adapters; they never use production data or charge a card.

## Backend guide

Read `BACKEND-GUIDE.md` for the Hinglish explanation, database flow, security model, payment activation and current limitations.

This project follows Next.js App Router conventions using the Vinext runtime for Sites/Cloudflare hosting. Moving it to a different hosting provider requires adapting identity, database and file-storage bindings. Do not deploy it on an untrusted proxy that lets visitors forge the authenticated-user headers.
