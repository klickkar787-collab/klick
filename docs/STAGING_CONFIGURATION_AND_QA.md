# KlickKar staging configuration and QA handoff

Last reviewed: 2027-01-02  
Scope: development branch and Render staging only. Production is intentionally out of scope.

## Current release-readiness checkpoint (2027-01-01)

The current feature branch has a CI-verified, read-only migration-state verifier and an optional authenticated staging smoke harness. This section supersedes older dated status snapshots below where they conflict; historical notes remain for audit context.

### Read-only migration-state verification

- Run `bun run db:verify` (or `npm run db:verify`) only from an authorized operator environment after the staging Neon branch has been restored/provisioned and independently confirmed.
- The verifier prefers `DATABASE_URL_DIRECT`, falls back to `DATABASE_URL`, and requires `KLICKKAR_EXPECTED_NEON_BRANCH_ID`. It checks the connected Neon branch identity before reading migration state.
- It reads the existing `schema_migrations` table using the active PostgreSQL `search_path`, then compares repository migration filenames and SHA-256 checksums with recorded versions. It reports pending, changed-checksum, and unknown-applied versions.
- The verifier is read-only: it does not create the migration table, apply SQL, or insert/update/delete rows. A mismatch exits non-zero and must be investigated before any migration is considered.
- `bun run db:migrate` is a separate write operation. Do not run it, bootstrap an admin, or change a database until the intended staging branch and the exact operation have explicit owner authorization. Never point staging commands at production.

### Direct Neon staging branch check (2027-01-01 13:15 UTC)

- Project: `klickkar-dev`; branch: `klickkar-staging`; Neon reported the branch state as `ready`.
- A read-only query against the explicit branch confirmed `current_setting('neon.branch_id', true)` matched `br-misty-mouse-a19uczzs`, database `neondb`, and `schema_migrations` was present in the active search path.
- The table contains exactly four applied versions: `0001_initial_schema`, `0002_property_listings`, `0003_workflow_metadata`, and `0004_shared_rate_limits`.
- Each recorded SHA-256 checksum was independently recalculated from the corresponding migration file at the current feature-branch HEAD and matched exactly: **0 pending, 0 checksum mismatches, 0 unknown applied versions**.
- A follow-up read-only catalog inspection listed **22 public base tables**, including the application accounts/sessions, services/providers, bookings, quotations, invoices/payment records, property listings, leads, CMS content, audit log and rate-limit tables.
- The inspection used SELECT-only queries; no migrations, schema changes, or data writes were made.
- **Scope limitation:** this verifies the direct Neon `klickkar-staging` branch only. It does not prove Render's application pool uses that branch. Render's `DATABASE_URL` and `KLICKKAR_EXPECTED_NEON_BRANCH_ID` variable names are present, but their values were not read. The authenticated runtime diagnostic `GET /api/admin/system/database-target` and the official `bun run db:verify` against Render's configured connection remain pending.

### Optional authenticated staging QA

Configure pre-issued staging role session tokens directly in GitHub repository **Settings → Secrets and variables → Actions**; never paste tokens into chat, commit them, or place them in logs:

- `STAGING_ADMIN_SESSION_TOKEN`
- `STAGING_CUSTOMER_SESSION_TOKEN`
- `STAGING_PROVIDER_SESSION_TOKEN`

The pull-request browser workflow runs the read-only role checks for each configured role. Missing roles are skipped, not counted as passed. The harness uses existing staging records only; invoice/receipt PDF checks skip when suitable existing records are unavailable. It does not create sessions, users, bookings, invoices, receipts, or payments.

### Payment sandbox boundary

Cashfree sandbox checkout, return/webhook verification, and manual-confirmation E2E are not yet verified. Do not enable or modify payment behavior, make gateway requests, or test checkout until the owner explicitly authorizes the work and verified sandbox access is available. No live payment or billing action is part of this staging checklist.

#### Implemented safeguards in the current feature branch (2027-01-02)

The following are source-code and automated-test findings for branch HEAD `07ac764cdc16421686d51768c597f15be9fb13d5`. They are **not** evidence of a completed Cashfree sandbox transaction:

- Checkout rejects an outstanding INR amount below ₹1.00 before contacting Cashfree. An invoice-scoped PostgreSQL advisory lock serializes checkout creation. The Pending payment row, stable order ID, UUID idempotency key and exact Create Order request snapshot are committed before the gateway request; retries reuse the same key and saved request rather than creating a fresh attempt.
- For a signed `SUCCESS` webhook, the server checks timestamp freshness and the HMAC signature over the raw request body, then retrieves the canonical order and the individual payment using `GET /orders/{order_id}/payments/{cf_payment_id}`.
- Before opening the settlement transaction, the individual payment response must match the supplied payment ID and order ID, report `SUCCESS`, be captured, use INR for payment and order currency, have a positive payment amount, and have an order amount matching the verified Cashfree order amount. Invoice settlement then independently checks the verified order amount against the local Pending payment row. A Cashfree service fee can make `payment_amount` differ from `order_amount`; this is intentionally not treated as an invoice amount mismatch.
- Uncaptured or mismatched payment details are rejected with HTTP 409 for reconciliation; Cashfree lookup failures return HTTP 500 so the webhook can be retried. Invalid individual payment details must not open a settlement transaction.
- Automatic settlement is limited to local `Pending` payment rows. Repeated success for the already-settled primary payment does not settle twice. A distinct successful payment ID for an already-paid order is recorded in payment metadata and the audit log for manual duplicate-payment/refund reconciliation; it does not increase the invoice total again or overwrite the primary transaction reference.
- The authenticated `POST /api/cashfree/verify/:orderId` flow is a separate order-level verification path; the individual-payment-ID lookup described above is performed by the signed success-webhook path. Do not describe either mocked route tests as a real gateway E2E.

Automated coverage at the recorded HEAD is **525/525 tests passed** (including mocked Cashfree payment-lookup failure, uncaptured payment, wrong-order and amount-mismatch cases, plus the no-database-touch assertion). CI and staging browser/HTTP smoke success do not verify real checkout, redirect/return, Cashfree webhook delivery, settlement, or refunds.

#### Cashfree API-version gate

`src/server/cashfreeRoutes.ts` currently pins `x-api-version: 2025-01-01`. Cashfree's [current Payments API overview](https://cashfreepayments-d00050e9.mintlify.dev/docs/api-reference/payments/latest/overview) identifies `2026-01-01` as the latest version and lists `2025-01-01` as a previous version. The [2025-01-01 overview](https://cashfreepayments-d00050e9.mintlify.dev/docs/api-reference/payments/previous/v2025-01-01/overview) itself directs new integrations to the newer version. Keep the current pin unchanged until an authorized sandbox compatibility run covers Create Order, Get Order, Get Payment by ID, signed webhooks, idempotent retries and settlement under the proposed version. Do not switch the version solely because the docs default changed.

Before any gateway test, re-check the current Render environment key names/configuration without exposing values, confirm `CASHFREE_ENV=sandbox` and the staging public URL, and obtain explicit owner authorization. Never test with production credentials or initiate a live payment.


## Current staging deployment handoff (2026-12-25)

PR #1 was merged into `security-hardening-dev`. Render service `klickkar-security-staging` tracks that branch and automatically deployed merge commit `0fcbb9a193d4e60f5a7242112ac4250483f56861`. Render reports deployment `dep-dcna64p5efls73dgm10g` as `live`; build logs show a successful production build and server startup.

This confirms deployment/liveness only. Independent HTTP verification of `/healthz` and `/readyz` has not yet succeeded through the available check path. No production deployment, migration, or secret-value change was performed.

Next gates:
1. Verify `/healthz` and `/readyz` over HTTP from an authorized browser/network.
2. Sign in with an authorized staging admin account and verify `/api/admin/system/database-target` reports `status: verified`; do not expose branch IDs or connection strings in reports.
3. Resolve the Neon staging branch availability issue recorded below before database-backed QA.
4. Perform manual browser/mobile and Cashfree sandbox checks only after the database target and required sandbox configuration are verified.

Production remains out of scope. Do not run migrations or change secret values without explicit approval.

## Runtime configuration

| Variable | Purpose | Required |
|---|---|---|
| `DATABASE_URL` | Application PostgreSQL connection; staging must target the verified `klickkar-staging` Neon branch. The Render runtime target is still pending authenticated confirmation. | Yes for database-backed routes |
| `NODE_ENV` | Set to `production` on Render so secure session-cookie settings are used | Yes on hosted staging |
| `DB_POOL_MAX` | PostgreSQL pool size (integer 1–20); invalid or missing values default to 5 | No |
| `PORT` | Server TCP port (integer 1–65535); invalid or missing values default to 3000 | No |
| `RATE_LIMIT_HASH_SECRET` | Stable HMAC key for client-IP digests across deploys/instances | Recommended |
| `GEMINI_API_KEY` | Enables Gemini responses; without it the rule-based assistant fallback is used | Optional |
| `CASHFREE_ENABLED` | Must be the literal string `true` to enable checkout | Only for payment testing |
| `CASHFREE_ENV` | `sandbox` or `production`; use `sandbox` for staging | Only for payment testing |
| `CASHFREE_APP_ID` | Cashfree sandbox app ID | Only for payment testing |
| `CASHFREE_SECRET_KEY` | Cashfree sandbox secret | Only for payment testing |
| `PUBLIC_APP_URL` | Must be exactly `https://klickkar-security-staging.onrender.com` for sandbox or `https://www.klickkar.com` for production | Only for payment testing |
| `DATABASE_URL_DIRECT` | Direct (non-pooled) connection for migrations/admin bootstrap | One-off operations only |
| `KLICKKAR_EXPECTED_NEON_BRANCH_ID` | Expected Neon branch ID; enables the admin-only runtime target diagnostic and guards migration/bootstrap commands | Required for target verification and one-off operations |

Do not store secrets in Git, issue comments, screenshots, or chat messages. Configure them in the Render service Environment page. Never copy production credentials into staging.

### Render staging environment key-name inventory (2027-01-02)

A read-only Render service inventory returned these **direct service variable names** on 2027-01-02 (values were not retrieved):

- Cashfree: `CASHFREE_APP_ID`, `CASHFREE_ENABLED`, `CASHFREE_ENV`, `CASHFREE_SECRET_KEY`, `PUBLIC_APP_URL`.
- Runtime database: `DATABASE_URL`, `KLICKKAR_EXPECTED_NEON_BRANCH_ID`.
- Object storage: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `NEON_STORAGE_BUCKET`.
- Other direct keys: `NODE_ENV`, `NPM_CONFIG_PRODUCTION`, `RATE_LIMIT_HASH_SECRET`.

This inventory confirms **key-name presence only**. It does not verify variable values, whether linked environment groups contain additional keys, the Neon branch identity used by Render's runtime pool, successful object-storage access, or valid Cashfree sandbox configuration. In particular, presence of the Cashfree names does not prove that `CASHFREE_ENV` is `sandbox`, that checkout is enabled, or that the credentials work. Presence of the database-target key does not replace the authenticated `GET /api/admin/system/database-target` and read-only `db:verify` checks. Presence of the object-storage keys does not prove that uploads or cleanup work.

Secret values and connection strings were not read or exposed. Do not copy production credentials into staging. Verify values privately in the Render Dashboard only when the owner authorizes the corresponding staging test.

## Database migration safety

- The last recorded Neon development-branch inspection (2026-12-20) found `schema_migrations` entries `0001_initial_schema`, `0002_property_listings`, `0003_workflow_metadata`, and `0004_shared_rate_limits`. This is a historical snapshot; recheck the current branch before relying on it.
- Application runtime uses `DATABASE_URL`; schema migrations should prefer `DATABASE_URL_DIRECT`.
- Before running a migration, verify the selected Neon project, branch and database. Never run staging migration commands against production.
- Do not seed invented service, testimonial, client, property, or gallery content. Admin-approved business data must come from the owner.
- Historical snapshot (2026-12-20): Neon development branch `br-falling-thunder-a14kjtu7` was READY and application tables were present. This is not current evidence.
- Historical check (2026-12-25): Neon project `klickkar-dev` returned `production`, `development`, and `test-regression` as archived. This finding is superseded by the 2027-01-01 direct inspection: a separate `klickkar-staging` branch is now READY. No branch restore was performed in this session.
- The actual target branch of Render's secret `DATABASE_URL` is not independently verified until the authenticated admin diagnostic `GET /api/admin/system/database-target` returns `status: verified`. The diagnostic compares `current_setting('neon.branch_id', true)` from the application pool against `KLICKKAR_EXPECTED_NEON_BRANCH_ID`; it returns only configured/match booleans and never returns either branch ID or a connection string. Configure the expected branch ID in the Render web service environment. A missing/malformed expected ID, mismatch, or database error fails closed. Do not infer the runtime target from the variable name or expose the `DATABASE_URL` value. A successful direct query to Neon proves the Neon branch is reachable through its connector, not that Render is connected to it.

## Render health check

The application exposes `GET /healthz`, returning a minimal liveness response. The Render staging service configuration has Health Check Path set to `/healthz`; keep this endpoint independent of database availability so Render can distinguish process liveness.

The application also exposes `GET /readyz` for database readiness. It performs a minimal `SELECT 1` through the runtime PostgreSQL pool, returns only `{ "status": "ready" }` (HTTP 200) or `{ "status": "not_ready" }` (HTTP 503), and never returns connection details. Results are cached for five seconds and concurrent probes share a single database check to avoid unnecessary connection load. This endpoint proves only that the configured runtime database is reachable; it does not identify which Neon branch is configured. A successful HTTP probe against the deployed staging URL is still required before marking runtime DB connectivity verified.

## Content Security Policy review

The server currently sends a `Content-Security-Policy-Report-Only` header. It does not block resources; it lets browser DevTools surface compatibility reports while the site uses Google Fonts, Cashfree's hosted SDK, and approved remote CMS images. Review browser console reports on staging, identify any additional required origins, and only then propose an enforcing CSP. Do not copy broad `https:` allowances into an enforcing production policy.

## Dependency reproducibility gate

The dependency-lockfile drift identified on 2026-12-25 has been addressed by CI-generated lockfile regeneration; the canonical `bun.lock` is now committed on the feature branch.

- Latest lockfile commit: `d22164f29004febb59981dc9b60794e0608ce510` (`chore: refresh Bun lockfile`).
- Push workflow run [51813210508](https://github.com/klickkar787-collab/klick/actions/runs/51813210508) successfully ran `bun install --lockfile-only`, `bun install --frozen-lockfile`, lint, full tests, and production build. Its narrowly scoped `commit-lockfile` job committed the generated artifact.
- The workflow grants `contents: write` only to the lockfile commit job, only for push events on `work/phase2-admin-hardening`; the verification job remains read-only.
- A PR-event run for the resulting lockfile commit is [51813300607](https://github.com/klickkar787-collab/klick/actions/runs/51813300607), currently reported by GitHub as `action_required`. Therefore, do not mark PR-event checks on the exact latest head as passed until the required GitHub action is approved and the run completes successfully.

The older lockfile-drift notes and instructions to regenerate/commit the lockfile are superseded by this update. Keep the reproducibility gate closed only after the latest-head PR workflow is approved and passes; do not hand-edit `bun.lock` or bypass frozen installation.

## Manual browser QA still required
- [ ] After the approved staging deployment, sign in with an authorized staging admin account and call `/api/admin/system/database-target`; require `verified` before database-backed QA or any migration. Confirm the response contains no branch IDs or connection details. No migration is included in this staging handoff.

- [ ] In admin Company Settings, verify the database-target check reports the expected status; confirm bank account number is masked by default, reveals only on explicit action, and masks again when leaving the tab or switching admin accounts.
- [ ] Edit a non-sensitive Company Settings field, wait for the `Saved` status, reload the admin page, and confirm the value persisted; verify a failed save is visibly reported and does not display a false `Saved` state.
- [ ] Verify admin account switching/logout clears the prior account's financial settings before another admin's settings are loaded; never use real bank details in screenshots or test notes.
- [ ] Admin login, logout, session expiry, and role-based access.
- [ ] With authorized Customer and Provider staging sessions, save the signed-in user's own profile, reload, and verify the allowed profile fields persist; confirm role, email, account status, and credentials cannot be changed. This E2E remains unverified until the role-session workflow runs.
- [ ] With an authorized Provider session and approved test image, complete a partner/site-visit photo upload to the configured staging object storage; verify the returned image can be read, permissions are correct, and cleanup removes only the test object. This E2E remains unverified; do not upload personal or production images.
- [ ] Admin service CMS: create draft, edit, publish/unpublish, reload, and verify persistence.
- [ ] Gallery CMS: add/edit/remove an approved image URL and verify public visibility only after approval.
- [ ] Property CMS: create/edit/publish/unpublish and verify public property filters/details.
- [ ] Public service details, hash navigation, browser back, and mobile layout.
- [ ] Repeat key public and admin flows at narrow mobile widths (320px, 375px, and 390px); verify no horizontal page overflow, clipped dialogs, or inaccessible primary actions.
- [ ] Open and close the property editor using keyboard only; verify initial focus, Tab/Shift+Tab containment, Escape behavior while not saving, and focus restoration to the invoking control.
- [ ] Verify admin/customer/provider permissions with separate test accounts: customers cannot access admin APIs or mutate another customer's records; providers can update only assigned bookings; logout and account suspension revoke existing sessions.
- [ ] General enquiry flow when no service is selected; verify Price on Request remains protected.
- [ ] Contact, property enquiry, and AI lead capture; verify records appear in admin.
- [ ] Cashfree sandbox checkout, success, failure, webhook signature, duplicate webhook, and amount mismatch.
- [ ] Confirm CSP only after inventorying all external script, style, image, font, and payment origins; do not enable a restrictive policy before browser testing.

## Integration status boundaries

- A visible Telegram/enquiry-assistant UI is not proof of server-side Telegram message delivery. The current enquiry assistant explicitly saves website leads and does not send a Telegram message.
- Gmail/Google Sheets delivery is not considered active unless a server-side integration, credentials, and an end-to-end test are verified.
- Do not claim a booking is confirmed merely because a public enquiry was submitted.


## Latest deployment and CI verification (2026-12-25)

- PR #1 was merged into `security-hardening-dev`; merge commit: `0fcbb9a193d4e60f5a7242112ac4250483f56861`.
- Render staging service `klickkar-security-staging` is linked to `security-hardening-dev` and deployed that exact merge commit. Deployment `dep-dcna64p5efls73dgm10g` is reported `live`.
- Render build logs show `Build successful`, `KlickKar.com Server running`, and `Your service is live`.
- The deployment log confirms server startup, but independent HTTP probes for `/healthz` and `/readyz` have not yet been verified. Do not infer DB readiness from Render's `live` status.
- No production deploy, database migration, Neon branch restore, or secret/environment-value change was performed.
