# KlickKar staging configuration and QA handoff

Last reviewed: 2026-12-25  
Scope: development branch and Render staging only. Production is intentionally out of scope.

## Approved staging deployment handoff

The owner approved deploying `work/phase2-admin-hardening` to the existing Render staging service only. This approval does not authorize production changes, PR merge, database migrations, or secret-value edits.

The existing Render service was last verified with its linked branch set to `security-hardening-dev`, while the approved PR branch is `work/phase2-admin-hardening`. Do not use **Manual Deploy** while the service still tracks `security-hardening-dev`; that would deploy the wrong source.

Before deployment:
1. In the existing `klickkar-security-staging` Render web service, open **Settings** and change the linked Git branch to `work/phase2-admin-hardening`. The service has automatic deploys enabled, so saving the branch change may start a deployment automatically.
2. Confirm the resulting deployment commit is the current PR head from `klickkar787-collab/klick`, not the old staging-branch commit.
3. Wait for the deployment to finish successfully, then verify `/healthz` and `/readyz`. A live Render service or successful liveness check alone does not prove database readiness or the intended Neon branch.
4. Sign in with an authorized staging admin account and verify `/api/admin/system/database-target` reports the expected branch match before any database-backed QA that depends on the target. Do not run migrations as part of this handoff.
5. Continue with the manual browser/mobile and Cashfree sandbox checklist below. Keep production untouched and leave PR #1 Draft/Open/Unmerged.

If the branch setting cannot be changed or the deployed commit does not match the PR head, stop; do not trigger a deployment of the old branch.

## Runtime configuration

| Variable | Purpose | Required |
|---|---|---|
| `DATABASE_URL` | Application PostgreSQL connection; staging must target the Neon development branch | Yes for database-backed routes |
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

### Previously recorded staging configuration audit (2026-12-20)

The Render environment-variable listing exposes key names only and omits variables inherited from linked environment groups. The last recorded audit on 2026-12-20 found these direct service keys: `CASHFREE_APP_ID`, `CASHFREE_ENABLED`, `CASHFREE_ENV`, `CASHFREE_SECRET_KEY`, `DATABASE_URL`, `NODE_ENV`, `NPM_CONFIG_PRODUCTION`, `PUBLIC_APP_URL`, and `RATE_LIMIT_HASH_SECRET`. This is a historical snapshot, not a current verification of the staging service. It confirms only that those service-level key names existed at that time; it does not verify their values, whether linked groups add other keys, or whether Cashfree sandbox checkout works. Recheck the current Render configuration during staging QA. Secret values were not read or exposed.

Cashfree remains unverified end-to-end until the staging values are checked in Render and sandbox checkout/webhook flows pass. The server intentionally leaves Cashfree unavailable if any required setting is missing or invalid. Gemini is optional; without `GEMINI_API_KEY`, the assistant uses its rule-based fallback.

## Database migration safety

- The last recorded Neon development-branch inspection (2026-12-20) found `schema_migrations` entries `0001_initial_schema`, `0002_property_listings`, `0003_workflow_metadata`, and `0004_shared_rate_limits`. This is a historical snapshot; recheck the current branch before relying on it.
- Application runtime uses `DATABASE_URL`; schema migrations should prefer `DATABASE_URL_DIRECT`.
- Before running a migration, verify the selected Neon project, branch and database. Never run staging migration commands against production.
- Do not seed invented service, testimonial, client, property, or gallery content. Admin-approved business data must come from the owner.
- The last recorded Neon development-branch inspection (2026-12-20) found branch `br-falling-thunder-a14kjtu7` READY and its application tables present. A read-only SQL query to that branch succeeded. At that inspection, the services, site content, property listings, leads, user accounts, bookings, invoices, quotations, and payment records tables contained zero rows. This is a historical development-branch snapshot only; recheck before relying on it and do not infer production state.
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


## Latest-head CI verification (2026-12-25)
- Feature-branch documentation head before this refresh: `2946c784435341c5e4ed154af89c9c08e86dde00`.
- Push workflow run [51816263157](https://github.com/klickkar787-collab/klick/actions/runs/51816263157) completed **successfully**. Frozen Bun installation, lint, full tests, production build, and the scoped lockfile artifact/commit job all completed successfully.
- Pull-request workflow run [51816268029](https://github.com/klickkar787-collab/klick/actions/runs/51816268029) completed **successfully**. Frozen Bun installation, lint, full tests, and production build all passed; the lockfile commit job was correctly skipped for the PR event.
- These latest-head results supersede the earlier note that PR-event verification was still pending or action-required on the prior lockfile commit.
- Current Render staging configuration was rechecked: service `klickkar-security-staging` still tracks `security-hardening-dev`, not `work/phase2-admin-hardening`. No deploy was triggered. The owner must switch the linked branch in the Render Dashboard before the approved staging deployment can proceed.
- PR #1 remains Draft / Open / Unmerged. No production deployment, merge, migration, or secret/environment-variable change was performed.
