# CureNeed Global — agreed implementation brief

Recorded 2026-10-15 from this conversation. This brief describes requested scope, not completed functionality.

## Ownership and working agreement
- Deliver a functioning premium international remote-services business website, including public pages, client workspace and administration.
- Make routine design, implementation, research and usability decisions autonomously. User does not want to repeat requirements or supply suggestions during implementation.
- When research is permitted, benchmark relevant workflows against WebFX, Toptal, Fiverr, Upwork, HubSpot, Zoho, Coursera, Udemy, Stripe and Zendesk, with original implementation and properly licensed assets. Do not copy third-party branding or fabricate work, client logos, reviews or results.
- Prioritize careful analysis, complete workflows, readable precise TypeScript and reusable modules over speed, duplicate logic, unnecessary dependencies or speculative complexity.
- Plan for international traffic, performance and database integrity. Preserve working features and business records, use free infrastructure first and keep changes within the approved phase. Track comprehensive coverage of each approved client, learner and administrator workflow from discovery through completion, recovery and support. Genuine ratings and reviews remain pending. Never populate them with invented endorsements.
- Request only genuinely necessary business decisions, credentials or paid-provider information. Never claim unconfigured integrations are working or promise unlimited capacity/100% reliability.

## Service catalogue
1. Research & Business Insights: market research, business research, customer research, surveys/interviews, feedback analysis, business analytics and dashboards.
2. Branding & Design: graphic design, brand identity, UI/UX design and prototyping, pitch decks, company profiles, proposals and brochures.
3. CRM & Business Automation: CRM setup, data cleaning/migration, workflow automation, customer support systems, help centres and team training.
4. Web Development & Support: websites, maintenance, content updates, bug fixes, backups and performance improvements.
- Academy is a separate course section; homepage primarily sells business services.
- Remote international delivery. Do not promise country-specific field research without a delivery arrangement.

## Public experience and design
- Ramotion is the primary visual reference; Ironpaper informs service organisation; B2B International informs research presentation and background-video hero. HubSpot is a workflow reference, not access to its private implementation.
- Original premium, attractive, catchy design using deep navy, warm white and lime accents; strong readable typography, generous spacing, responsive layouts and restrained motion.
- Full-width muted looping hero video with readable navy overlay, licensed/original footage, poster fallback, pause control and reduced-motion support. Optimise delivery for mobile/slow connections.
- Proposed hero: Your next big move starts here; clear service explanation and Explore Services / Discuss Your Project actions.
- Interactive goal selector below video hero: Understand my market / Build my brand / Launch my website / Automate my business. Show matching services and deliverable previews.
- Public service detail pages, deliverables, packages/pricing, portfolio, process, FAQs, About/team, contact and course previews. No forced login while browsing.
- Use genuine portfolio material; explicitly label sample projects as demos. Include case studies and before/after comparisons where truthful.
- Maintain accessible navigation, keyboard/focus behaviour, contrast, mobile touch targets, metadata/SEO basics and loading/empty/error/success states.

## Conversion, accounts and purchases
- Browse -> service/package selection and requirement draft -> login on submit/purchase -> restore selection/draft -> quote request or fixed-price order.
- Existing Google login/logout and role checks must be preserved; local origin is http://localhost:5173.
- One-time quotes/packages for research, brand, website and presentation work; monthly subscriptions for ongoing support/design/CRM maintenance. No compulsory subscription for every service.
- Timezone-aware discovery booking, clear scope, deliverables, timelines, revision limits and handover expectations.
- Payment activation only from verified gateway events; idempotent event handling. Handle cancellation, renewal, expiry and failed payment according to explicit plan rules.
- Gateway choice/account setup remains unresolved. Payments currently disabled; checkout restoration alone is not live payment verification.

## Client workspace
- Requests, quotations/acceptance, orders/projects, milestones/deadlines, invoices/PDFs, private files and support tickets.
- Interactive project timeline with next delivery and pending client action.
- Visual feedback, revisions/version history and explicit final approval.
- Research evidence viewer: sources, dates, methodology and limitations.
- Digital handover kit: final files, brand guidelines, training material and access-transfer checklist; no plaintext credential exposure.
- Academy enrollment, lessons/progress and completion certificate functionality.

## Administration
- Service/package/course management; customer records; enquiry pipeline New -> Reviewing -> Quoted -> Accepted -> Project.
- Quotes, projects, deliverables, invoices, payment/subscription status, support and audit activity.
- Enquiry Health Panel: age, pending work and next action.
- Service-based routing/team assignment and capacity/workload view.
- Search, filters, pagination and efficient dashboard queries.

## Reliability and backend quality
- User explicitly authorises necessary website automation (2026-10-15): enquiry acknowledgement, service-based routing, pending-quote/approval reminders, milestone notifications, payment/invoice updates, subscription lifecycle handling and scheduled operational jobs. Implement admin-configurable triggers, recipients, frequency, opt-outs where appropriate, retry limits and audit logs. Prevent duplicate sends and notification loops. External email/booking/payment providers require configuration; do not claim delivery before verification. This authorises building automation, not sending messages to real third parties during development.
- Audit existing TypeScript/Vinext, D1 and R2 implementation before deciding what to retain or change. Verify actual provider limits and workload; do not assert unmeasured scalability.
- Server-side input validation, authentication/authorization and ownership checks on every private operation/file.
- Database constraints, indexed queries and atomic transitions for quote acceptance/project/invoice creation.
- Duplicate submission/order/payment protection; safe concurrent updates and controlled retries.
- Successful enquiry acknowledgement only after durable save; notification failure must not lose the enquiry.
- Background queues for email/heavy jobs, failed-job visibility, spam/rate/request-size controls.
- Cache public content without leaking private customer data; keep uploads out of database blobs.
- Monitoring, actionable alerts, backups and tested restoration; secret hygiene.
- Meaningful tests for access control, data isolation, submissions, acceptance, payments and failures. Load testing must report workload, environment and measured results, not universal capacity claims.

## Acceptance standards for future releases
- Record mobile and desktop performance under an agreed workload, including request rate, p95 latency, errors and database operations. Set workload-specific budgets before each load test. Proposed user experience targets at the 75th percentile are LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Report missing field data explicitly.
- Target WCAG 2.2 AA. Require keyboard completion and accessible errors on each critical journey, zero unresolved critical accessibility defects and manual checks at narrow widths and 200% zoom. Check public metadata and indexability without exposing private content.
- Require a reproducible isolated build, passing critical workflow and account-isolation tests, verified rollback and no unresolved critical or high release blockers before production acceptance. Record evidence and exceptions per release. These are targets awaiting verification.

## Implementation gates and current source limitation
- Latest Mac source ZIP received and audited on 2026-10-15. The supplied Google auth/logout and checkout changes are the baseline for this update.
- User-confirmed local checks: Google login/logout, client/admin page separation, quotation acceptance, client invoice and PDF download, successful build. These are not a complete independent security or load audit.
- New catalogue, redesign/video, draft restoration, unique features, reliability work, subscriptions and integrations are requested scope and remain to be implemented/verified.
- Sequence: source audit -> public design/catalogue -> conversion continuity -> client/admin workflows -> provider integrations -> verification/load tests -> updated deliverable and setup documentation.
- Preserve local data; use migrations and explicit backup instructions. Never silently replace the user's modified source or production records.

## Phase 4.1 • Step 13.5 local correction record, 13 December 2026

Acceptance remains open. Preserve the navy, lime and warm-white design, system typography, globe and poster. Step 13 mobile cold LCP under throttling was 3,608 ms for the server-rendered heading, 3,604 ms with motion reduced and 204 ms warm. Desktop and mobile normal cold medians were 88 and 68 ms. First paint coincided with the slow heading and no long tasks were observed. The uncompressed harness delivered a blocking stylesheet alongside preloaded modules. Transfer contention is likely. The exact critical-path contribution of each request remains unmeasured.

The toaster now loads in the authenticated portal. Tailwind scans the UI components in use. Generated homepage JS and CSS together fell from 617,677 to 500,803 bytes, or 164,141 to 142,289 bytes in a separate per-file gzip level 6 calculation. These are file sizes. New browser timings and screenshots are unavailable because protected Chrome could not initialize inside the network sandbox. Retain playback behavior pending visual and staging checks of range requests, validators and repeat transfers.

Corrections cover sage and slate text, quotation focus return and fallback, focus outlines, mobile controls and footer links, invoice scrolling and catalogue heading levels. All 17 reported color pairs clear their respective calculated targets on the recorded surfaces. Rendered states, dialog interactions and native saving remain open. Both protected Chrome launches stopped before testing. No dedicated isolated Safari session was available for Safari, VoiceOver or real zoom checks.

TypeScript, 11 workflow groups, 20 local native bindings, both production builds and 262 generated API responses passed. Lint on the expanded set fell from 95 errors and 3 warnings to 90 and 3. See IMPLEMENTATION-CHECKLIST.md for evidence and acceptance gates. Keep broader SEO, genuine ratings and reviews, subscriptions and the remaining customer, learner and administration roadmap separate from this correction.

## Phase 4.1 checkpoint • protected browser acceptance pending

Step 13.5A.6B is complete. The owner verified both helper hashes and ran the unchanged helper once in normal macOS Terminal. Both that run and the earlier Codex run returned VZErrorDomain 10001 (restore-image catalogue failed to load). Neither returned an image URL. The exact cause remains unverified. The owner conditionally accepted Step 13.5A.7 and temporarily deferred VM installation and browser environment recovery.

Phase 4.1 is implemented locally. Automated verification passed within the tested scope documented above. Rate limiting remains disabled by default. Corrected browser performance, native downloads, Safari and accessibility acceptance remain open. The full Step 13.5 checklist and the additional gates below in IMPLEMENTATION-CHECKLIST.md remain mandatory. Production readiness and deployment are unapproved.

The owner authorized a local checkpoint and a separate branch for a read-only Phase 4.2 enquiry spam review. Independent implementation requires separate approval. Preserve this checkpoint for browser comparison and repeat regression on any later integrated candidate. Keep the permanent platform requirements in force, including genuine reviews, international accessibility, SEO and free-first infrastructure.
