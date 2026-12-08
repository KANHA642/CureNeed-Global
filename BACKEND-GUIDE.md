# CureNeed Global — Backend samjho

## Stack

React + TypeScript frontend, Next.js App Router conventions on the Vinext/Cloudflare runtime, D1 SQL database, and R2 private file storage. The hosted version uses the platform's Sign in with ChatGPT flow. It is not an independent email/password authentication system.

## Request ka flow

1. Visitor form fill karta hai in `app/portal/portal-client.tsx`.
2. Frontend `POST /api/platform` ko an action aur fields bhejta hai.
3. `lib/server.ts` trusted sign-in identity, account role, origin aur ownership validate karta hai.
4. `app/api/platform/route.ts` action ke according data validate karke prepared SQL statements chalata hai.
5. D1 records save karta hai. Multiple related writes transaction-like D1 batches mein execute hoti hain.
6. Frontend workspace reload karta hai aur fresh server data dikhata hai.

Browser storage is not used as the database. Sensitive authorization is always checked on the server.

## Important files

| File | Purpose |
| --- | --- |
| `app/page.tsx` | Public homepage |
| `app/catalog-client.tsx` | Services and course discovery |
| `app/portal/portal-client.tsx` | Client, student and admin workspace |
| `app/api/platform/route.ts` | Account, request, project, course and support actions |
| `lib/server.ts` | Authentication, authorization, validation, SQL helpers |
| `db/schema.ts` | Typed database schema |
| `drizzle/*.sql` | Versioned database migrations |
| `app/api/files/route.ts` | Authenticated project upload |
| `app/api/files/[id]/route.ts` | Ownership-checked download |
| `app/api/checkout/route.ts` | Server-created Stripe Checkout session |
| `app/api/payments/webhook/route.ts` | Signed payment confirmation |
| `tests/workflows.mjs` | Integration tests using SQLite and mocked platform adapters |

## Client workflow

Submit request → admin reviews → admin issues quotation → client accepts or declines.

Acceptance creates exactly one project and one unpaid invoice for that request. Repeating an accepted request does not create duplicate projects. Admin controls project status and milestones; client can see progress and upload project files.

## Student workflow

Published course → free enrolment or paid-course invoice → lesson access → mark each lesson complete → completion certificate.

Paid courses remain locked until a verified payment is recorded. Certificates are course-completion records, not accredited qualifications. Course lessons are locked against edits once learners have enrolled; create a new edition for revised material.

## Admin workflow

The verified Site owner's email (`kanhaiya.25161119@kiet.edu`) bootstraps the admin role on first sign-in. This is a server-side allowlist; visitors cannot submit their own admin role. Regular users can select client/student. The display/contact email is `cureneedglobal@gmail.com`; this does not automatically grant administrator access.

Admin can review enquiries, issue quotations, update projects/milestones, edit services, create courses and lessons, publish courses, review users, record externally verified payments and reply to support tickets. Important changes are stored in an audit log.

No dummy client projects, fake payments or fabricated enrolments are included. Use Administration → Courses → Add free foundation course to publish a real three-lesson text course.

## Online payments

The integration is implemented but OFF by default. No real provider payment has been tested.

Before activation:
- Configure the owner's eligible Stripe account and test-mode secret key as a hosted secret.
- Register `/api/payments/webhook` in that account for `checkout.session.completed` and `checkout.session.async_payment_succeeded`; configure its signing secret.
- Webhooks need a reachable endpoint. The current owner-private site blocks external webhook callers; request public access before testing hosted provider events, while keeping account routes authenticated.
- Configure `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `PAYMENTS_ENABLED=true` in the hosting environment, then publish.
- Run a test payment, failed/cancelled payment, webhook replay and paid-course access check before enabling live credentials.
- Update the trusted `ORIGIN` constant in `app/api/checkout/route.ts` if moving to a different domain.

Checkout uses the stored invoice amount, never a client-supplied amount. Webhooks verify HMAC signature and timestamp, exact invoice amount/currency, user metadata and the stored checkout-session ID before marking paid. Browser return URLs never mark a payment paid. Replayed successful events do not grant duplicate enrolments. Manual payment recording requires the administrator to independently confirm funds; an active online checkout blocks manual recording to reduce duplicate-payment risk.

Refunds, subscription billing, tax calculation and dispute management are not implemented. Handle those in the provider dashboard with corresponding application reconciliation before using them. Printed invoices contain no invented tax registration information.

References: https://docs.stripe.com/api/checkout/sessions/create and https://docs.stripe.com/webhooks/signature

## Validation performed

- TypeScript check and full production build.
- SQLite-backed handler tests: authentication, client isolation, admin permissions, cross-origin write rejection, quotation acceptance, project creation, private upload/download, milestone updates, manual payments, free/paid enrolment, course completion and support replies.
- Mocked Stripe test: checkout adapter, forged/tampered webhook rejection, signed confirmation and replay idempotency.
- No real payment, external email delivery or browser UI end-to-end test was performed.

## Operational boundaries

Email/WhatsApp links open drafts. They do not send automatically. Support tickets are stored internally; no email notification provider is configured. Admin lists currently load up to 500 requests/projects/invoices/tickets/users; pagination and operational monitoring should be added as volume grows. The platform is a working first full-stack release, not a claim of audited enterprise readiness. Content, legal business details, tax setup, refunds policy and payment-provider onboarding must be supplied by the business before a public commercial launch.
