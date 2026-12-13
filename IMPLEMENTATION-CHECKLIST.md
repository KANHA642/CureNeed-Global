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
- Verify production ingress and stage native rate limits after review. One-use auth challenges remain separate.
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
- This is an input-memory safeguard, not a traffic-capacity guarantee. See Phase 4.1 below for subsequent protections.

## Step 3B: enquiry browsing — implemented
- Client and admin request lists use an authenticated /api/requests endpoint, 20 records per page, with descending created/id cursors.
- Server-side literal title/service search, admin client-name/email search and status filters; Previous/Next controls, loading/error/empty states and stale-fetch cancellation.
- The portal requests compact enquiry summaries from /api/platform; awaiting counts cover all scoped requests and attention previews are limited to five quotes. The legacy capped response remains for compatibility.
- Four additive request indexes support global/user and status/date ordering. An explicit local installer backs up D1 state before applying the idempotent index-only SQL. Stop the server first.
- TypeScript and production build pass. SQLite tests cover 53 tied-timestamp records, cursor traversal, isolation, filters, literal searches, invalid inputs, summary counts and query-plan index usage.
- Browser preview was unreachable (connection refused); visual/interaction confirmation remains on the Mac. These are functional tests, not a production traffic-capacity benchmark.
- Other dashboard collections still use the existing endpoint; pagination for projects, files, invoices and support and production load tests remain future phases.

## Phase 4.1 — local implementation, enforcement off

The Vite Worker config derives native bindings from `lib/rate-policies.ts`.
Each binding has its own namespace and a 60-second period.

| Binding | Requests | Identity |
|---|---:|---|
| RL_CATALOG | 120 | network |
| RL_CHALLENGE | 10 | network |
| RL_EXCHANGE | 15 | network |
| RL_DASHBOARD | 90 | user |
| RL_CRM | 90 | user |
| RL_SEARCH | 30 | user, additional for trimmed nonempty search |
| RL_PROFILE | 6 | user |
| RL_ENQUIRY | 4 | user, shared by start and portal |
| RL_DECISION | 6 | user |
| RL_LESSONS | 60 | user |
| RL_ENROLL | 10 | user |
| RL_PROGRESS | 45 | user |
| RL_TICKET | 3 | user |
| RL_SUPPORT | 20 | customer replies and status |
| RL_ADMIN_SUPPORT | 45 | admin replies and status |
| RL_ADMIN | 30 | admin, shared across admin-only mutations |
| RL_SENSITIVE | 6 | admin, additional for manual payment and role changes |
| RL_UPLOAD | 4 | user |
| RL_DOWNLOAD | 60 | user |
| RL_CHECKOUT | 10 | user |

The server loads the account and checks admin privileges before privileged quotas.
Support uses a separate role-specific pool. Base checks precede additional checks,
so an unsuccessful additional check can still consume a base request.
Logout and Stripe delivery are exempt. A denial returns 429 with Retry-After 60.
Missing or failed bindings, malformed outcomes and unavailable network identities
return 503 with Retry-After 30. Both use no-store and require manual retry.
These delays are guidance. Native counters should be treated as approximate and
location-specific. They cannot guarantee global serialization or replace idempotency.

Streamed byte ceilings remain active independently of the switch. Platform JSON
allows 96 KiB, checkout 4 KiB, Google challenge and exchange 32 KiB each, and
Stripe 1 MiB. Oversize reads cancel with 413. Stripe verifies the timestamp
prefix and original bytes before decoding. Multipart hardening remains Phase 4.5.

### Local checks and rollout

1. With installed dependencies and Node 26, run `node tests/workflows.mjs` for isolated
   SQLite, fake storage, mocked checkout, signed events and injected limiter failures.
   Run `CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false node tests/native-limits.mjs`
   for loopback Miniflare with no persistent resources. Use isolated synthetic
   accounts and storage for any browser QA. Keep external providers mocked.
2. Only the exact Worker variable `RATE_LIMIT_ENABLED=true` enables checks.
   Vite development shares one synthetic network key. Keep production trust off
   locally. Never use request parameters or forwarding headers for local overrides.
3. Before any staging enforcement, verify emitted Worker bindings, plan availability,
   namespace allocation (4101–4120), environment isolation and the full ingress
   path. Confirm Cloudflare overwrites CF-Connecting-IP, blocks alternate ingress
   and preserves the trusted value through proxies and Worker subrequests. Check
   IPv6 formatting and shared-network impact. Only after verification provision a
   dedicated random `RATE_LIMIT_HMAC_SECRET` (at least 32 characters) through secret
   management and set `RATE_LIMIT_TRUST_CF=true`. Never log IPs, secrets or keys.
4. After separate approval, test staging first, then a small traffic cohort using
   deployment controls. Monitor aggregate 429/503 rates, latency, sign-in completion,
   CRM paging and writes before expanding. Verify recovery across window boundaries
   and locations. Complete browser QA and load tests before general release.
5. Roll back by setting `RATE_LIMIT_ENABLED=false` or removing it and applying
   the updated Worker configuration. Verify catalogue and authenticated access
   recover and oversize requests still return 413. No database rollback is needed.

### Phase 4.1 corrective pass — local evidence only

- The legacy full enquiry collection uses DASHBOARD then CRM before loading collections. Compact summaries only use DASHBOARD. Both full and paginated browsing share CRM by verified account.
- Vite defines the synthetic identity flag only for the development server. Build and preview disable it regardless of NODE_ENV. An absent definition falls back to the trusted-ingress path. The workflow suite checks the define values using a synthetic route bundle. Inspect the emitted Worker separately.
- A single same-origin frame target lets the browser stream attachments with the original filename. Only workspace download errors use plain text and trigger an accessible notice. Ordinary API errors remain JSON. Browser checks for frame navigation, attachment handling and screen-reader announcements are pending.
- Catalogue retry preserves in-memory edits and never reloads the page. A stored draft takes precedence over URL defaults. If storage fails, keep the page open. A rejected write stays editable, while a refresh failure after a confirmed write produces a warning. No automatic mutation retries.
- The independent contract in `tests/approved-policies.mjs` pins all bindings, namespaces, periods, thresholds and platform action groups. Run both suites above. The Miniflare suite waits for the next minute boundary. The SQLite suite checks both roles, concurrent browsing, exemptions, exact byte boundaries, rejected writes and recovery helpers. Neither suite is a browser or production artifact test.
- Project TypeScript excludes only the historic root backup patterns in addition to previous exclusions. Run `node_modules/.bin/tsc --noEmit --incremental false` and verify active source coverage. Existing legacy portal/server lint findings remain open. Rollback and staged verification above still apply.

### Performance follow-up — pending measurement

Service details explicitly use force-dynamic rendering. Each render calls loadServices once, reading the service override collection. Metadata comes from featured services and the navigation depends on the current session. Keep HTML private to the request. Measure queries per navigation and prefetch first. Consider reading just the active slug override and merging with the matching built-in record, preserving disabled overrides, custom entries and metadata freshness. Avoid a second catalogue charge for the same navigation.
The real signed-in path reads the account during session resolution, performs INSERT OR IGNORE and reads it again before limiting. Measure these operations under representative loads. A future single authoritative lookup could include role and needed fields, with separate tests for provisioning, changed roles, deleted accounts and invalid sessions. Keep the current checks and HMAC handling until evaluated.

### Step 12 — isolated production-equivalent verification, pending owner authorization

1. Create a new disposable workspace outside this checkout, with external networking blocked, loopback allowed, a clean environment and private HOME, temp, logs, caches and Wrangler paths. Preserve this checkout and backups. Use the installed Node 26 toolchain. Disable telemetry and metadata fetching with WRANGLER_SEND_METRICS=false, CLOUDFLARE_CF_FETCH_ENABLED=false, NEXT_TELEMETRY_DISABLED=1 and WRANGLER_WRITE_LOGS=false.
2. Review a manifest of tracked source paths and the approved untracked files. Copy their current working-tree contents, including edits. A HEAD archive misses the changes. Exclude historical backups, archives, secrets, environment files, existing databases, user uploads, local runtime state, prior outputs and Git internals. Copy the installed node_modules separately, including its internal pnpm store and links. Reject links escaping the isolated tree. Never share writable dependency caches or install missing packages.
3. Create only a new synthetic `.openai/hosting.json` containing `{"d1":"DB","r2":"BUCKET"}` in the disposable tree. These are binding labels for local emulation only. Never copy the ignored directory or use live identifiers. No provider login or remote resources. Use only a newly initialized disposable local database and synthetic fixtures for browser checks. Keep all provider calls mocked and block browser egress too.
4. Inside that tree run the two regression suites and TypeScript check above. After approval only, run `NODE_ENV=production node scripts/run-framework.mjs build`. Verify dist/server/wrangler.json against the independent fixture by binding name and inspect the executable Worker chunks for synthetic identity logic, credentials and unintended files. Require no reachable dev identity and no dev:local literal in executable output. Repeat with inherited development NODE_ENV in a second disposable tree to prove isolation. Do not deploy either artifact.
5. Run the installed Wrangler locally against that config with `--local --ip 127.0.0.1 --persist-to .wrangler/phase41-synthetic-state` in the disposable workspace. Verify the default off state, then enabled anonymous 503 without trust, even with spoofed headers. Use a controlled loopback-only ingress harness for positive network tests. Never enable trust on a directly reachable listener. Exercise native quotas through real routes and check rollback with body limits still active.
6. Use a fresh isolated browser profile. Check desktop/mobile, keyboard and assistive feedback, expired sessions, manual retries, uploads, attachment filenames and single-request downloads, CRM cursors, storage-denied recovery, login return paths and absence of duplicate writes. Record response headers, request counts and synthetic database effects. Keep all staging and production steps pending separate approval.

## Step 13.5 • local verification record, 13 December 2026

- [x] Matched the three Step 13 fingerprints on main at 443932d. Kept the old gallery and timings under /private/tmp/cn12.GmOCqWUZ/prod/step13/. New disposable evidence is under /private/tmp/cn135.mfn9zrre/ and may expire.
- [x] Compared generated HTML references in sizes.txt. Server-rendered heading preserved. JS fell from 445,888 to 409,825 bytes and blocking CSS from 171,789 to 90,978. Offline gzip totals fell from 164,141 to 142,289. The previous uncompressed slow cold heading median was 3,608 ms. A 4 ms reduced-motion difference provides little evidence for changing playback.
- [x] Checked 17 palette pairs against prior backgrounds in contrast.txt and five mocked opener cases in focus.log. Catalogue results now use h2. Mobile motion and footer controls have larger targets. Invoices have a scroll hint and focusable region. Include newly adopted UI files in Tailwind sources and check production styles when adding components.
- [x] TypeScript, 11 workflow groups, 20 native policies, two builds, generated configuration, preview identity checks, 262 generated API responses and route smoke checks passed. See verify.log, prod/workflows.log, inspect.log, preview.log, exercise.log and prod/page.log. Track the remaining 90 errors and 3 warnings across 25 changed code files separately, including inherited catalogue, portal, server and enquiry lint debt.
- [ ] Chrome rejected nested sandbox initialization in both modes. Keep protections enabled. On an isolated offline host with loopback only, run the generated Worker with synthetic storage and disposable profiles. Repeat normal desktop and mobile, reduced motion and warm and cold loads at least three times each. Use 390 × 844, 4× CPU, 100 ms latency and 200,000/90,000 B/s down/up for throttling. Record all samples, waterfall, interactions, shifts, long tasks and screenshots. Require cold median LCP at most 2,500 ms. Separate compressed runs.
- [ ] Check rendered contrast including hover, focus and layered surfaces, globe and poster, mobile menu and footer, keyboard invoice scrolling, heading order and clipping. Check quotation and other dialogs for initial focus, trap, Escape, Cancel, close, backdrop, failed and successful submissions, replaced actions and fallback heading.
- [ ] Repeat public navigation, filters, draft recovery, duplicate protection, both dashboards, CRM search and paging, learning completion, support, upload, account isolation, throttling, manual recovery and failed refresh after save.
- [ ] In a protected headed disposable profile and empty temporary download folder, save a known four-byte control first. Compare exact bytes. Then activate the synthetic attachment with Enter and pointer separately. Check one streamed request per activation, native completion, filename and SHA-256. Check foreign account 404, 429 and 503 notices, retained workspace and manual retry. Prior headless cancellations affected both files. The new control could not start.
- [ ] Use an isolated test account or VM with actual Safari and no personal profile for the same journeys, native downloads, reduced motion, keyboard, VoiceOver and browser 200% zoom. Test physical mobile separately. No system permissions changed.
- [ ] On separately approved staging verify trusted ingress, real compression, CDN caching and repeat MP4 ranges, validators, 206 responses and transfer counts. Keep SEO, genuine reviews and ratings, subscriptions and wider roadmap items separately tracked. Phase 4.1 remains open.

## Step 13.5A.8 • local implementation checkpoint, acceptance open

- [x] Step 13.5A.6B completed with metadata retrieval failure. The owner confirmed both hashes and one Terminal run. Both Terminal and Codex returned VZErrorDomain 10001 (restore-image catalogue load failed). The exact cause remains unverified. No image URL was returned.
- [x] Step 13.5A.7 conditionally accepted. VM installation and browser recovery are temporarily deferred. Phase 4.1 local automated checks passed within the Step 13.5 scope above. Enforcement remains off by default.
- [ ] Preserve every open Step 13.5 item above. Before Step 13.5B, independently restrict browser, helpers and synthetic runtime to required loopback traffic, verify native sandbox, fresh profiles, synthetic storage and DevTools, then pass the independent native download control. Keep browser and OS protections enabled.
- [ ] Repeat baseline and corrected builds under identical conditions in the same environment. Include normal and throttled cold, warm and reduced-motion samples. Preserve failures, interaction and transfer evidence. Compare virtualized timings separately from historical host timings. Corrected LCP remains unverified.
- [ ] Include Google login recovery, checkout feedback with synthetic providers, manual retries without automatic mutations, 429/503 input retention, customer isolation and refresh failure after save. Confirm actual Safari, VoiceOver, true 200% zoom, keyboard, native downloads, responsive layouts and physical mobile behavior. Complete the existing staging checks under separate approval.
- [ ] Phase 4.2 is limited to read-only design review until separately authorized. Future changes must retain the 11 workflow groups, all 20 policy contracts, body limits, webhook bytes, production identity isolation, both builds and no new lint findings. Check false positives and replay, then repeat browser regression on the integrated candidate. Step 13.6, Step 14, production readiness and deployment remain unapproved.
