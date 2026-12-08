# CureNeed Global implementation status — 15 October 2026

This is a phased build. Step 2 implements the public website and enquiry entry flow; it is not a claim that the entire premium platform is production-ready.

## Step 1: latest source audit — complete
- Latest uploaded Mac source reviewed, including Google auth, logout and checkout.
- Existing workflow tests pass with APP_ORIGIN set in the mock test environment.
- Existing database, users, invoices, files and local secrets are not included in this source archive.

## Step 2: public services and enquiry flow — implemented
- 12 primary services in four business-service groups; legacy IDs retained for old requests and admin access.
- Public catalogue search/filter, dynamic service details and scope-based engagement options.
- Navy/green homepage, responsive navigation, original motion-video hero, pause and reduced-motion support, static poster.
- Interactive goal selector, clearly labelled illustrative portfolio concepts, process, About copy, FAQs and contact links.
- Public project-brief form; Google login is required only to submit.
- Session-storage draft restoration on the same browser tab, maximum age 24 hours.
- Shared allowlisted login return path for /start and /portal.
- User-scoped idempotency keys prevent duplicate requests on retries of the new form.
- Admin service category choices updated; existing stored overrides remain authoritative.
- Fixed pre-existing TypeScript narrowing and optional DB-binding errors.
- No dependency additions, database migration or real payment changes in this phase.

## Verification completed
- TypeScript noEmit check.
- Vinext production build including /services/:slug and /start.
- SQLite-backed API workflow tests with mock identity/storage and mock Stripe responses.
- New tests: public access to 12 services, signed-in submission, duplicate retries, isolated request keys, disabled services, safe redirect paths, draft decoding/expiry and actual session-token signatures.
- Video encoded as 1280x720 H.264, 8 seconds, silent; poster frame inspected.

## Verification limits
- No managed browser-control capability was available; desktop/mobile browser visual QA and the real Google popup/storage round trip need checking on the Mac.
- Provider payment tests use mocks, not actual charges. Email, booking and payment/subscription providers are not activated.
- These tests do not measure D1 production concurrency or traffic capacity.

## Next: backend reliability and admin workflow
- Paginated, targeted dashboard endpoints and supporting indexes.
- Distributed rate limits, bounded body parsing and one-use auth challenges.
- Explicit admin provisioning; remove legacy owner-bootstrap assumptions.
- Review concurrent quote/checkout/manual-payment transitions and session revocation.
- Enquiry health view, assignment/workload, workflow notifications/outbox/retries.
- Deliverable versions, feedback/approval, evidence viewer and handover kit.
- Configured booking, payment/subscription lifecycle and transactional email.
- Backups and restore rehearsal, monitoring, measured load tests.
- Broader public course previews, business-approved policies and actual portfolio content.

## Design references
- https://www.ramotion.com/ — clear service/product presentation.
- https://www.ironpaper.com/ — B2B service organisation.
- https://www.b2binternational.com/ — research-service positioning.
- All text, graphic concepts and motion assets in this update are original; no client results or logos are fabricated.

## Step 3A: bounded JSON inputs — implemented
- Platform mutations read a maximum 96 KiB of UTF-8 input, counting bytes during streaming rather than after buffering the entire body. Checkout input is limited to 4 KiB.
- Content-Length is an optional early rejection; actual bytes are always checked.
- Invalid JSON and null/array/scalar payloads return 400; oversized inputs return 413.
- Regression tests cover oversized streaming bodies, cancellation, no enquiry writes on rejected input, international briefs and existing workflows.
- No schema, dependency, account-role or payment-provider configuration changes.
- This is an input-memory safeguard, not a traffic-capacity guarantee. Auth/upload/webhook limits, distributed rate limits, pagination/indexes and production load tests remain separate work.

## Step 3B: enquiry browsing — implemented
- Client and admin request lists use an authenticated /api/requests endpoint, 20 records per page, with descending created/id cursors.
- Server-side literal title/service search, admin client-name/email search and status filters; Previous/Next controls, loading/error/empty states and stale-fetch cancellation.
- The portal requests compact enquiry summaries from /api/platform; awaiting counts cover all scoped requests and attention previews are limited to five quotes. The legacy capped response remains for compatibility.
- Four additive request indexes support global/user and status/date ordering. An explicit local installer backs up D1 state before applying the idempotent index-only SQL. Stop the server first.
- TypeScript and production build pass. SQLite tests cover 53 tied-timestamp records, cursor traversal, isolation, filters, literal searches, invalid inputs, summary counts and query-plan index usage.
- Browser preview was unreachable (connection refused); visual/interaction confirmation remains on the Mac. These are functional tests, not a production traffic-capacity benchmark.
- Other dashboard collections still use the existing endpoint; pagination for projects, files, invoices and support, rate limits and production load tests remain future phases.
