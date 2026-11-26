# TimeOS Production Readiness & Security Audit Report

**Audit Date**: 2026-11-25  
**Target Version**: `1.0.0` (Phases 1–10)  
**Target Architecture**: Hybrid Cloud — Hostinger Business (`apps/web`, `apps/api`) + AWS EC2 (`nginx`, `apps/adms-gateway`, `apps/worker`, private `redis`) + Supabase (`ap-northeast-1` PostgreSQL 17, Auth, RLS, Storage)  
**Overall Verdict**: **Engineering Complete / Pre-Production Cutover Ready** — All workspace builds, lint, unit, burst-load, API HTTP E2E, Playwright E2E, fail-closed boot checks, and local compiled-runtime smoke checks passed; **live cloud provisioning, Docker daemon builds, live Supabase migration application (`202611250014`–`202611250021`), and physical biometric hardware validation remain pending target environment access.**

---

## 1. Completed Features (Phases 1–10)

| Phase | Scope | Key Deliverables |
|---|---|---|
| **1. Foundation & UI System** | Monorepo, tooling, Glassmorphism UI (`@timeos/ui`), App Shell | `pnpm@9.15.4` monorepo (11 workspace packages/apps), Tailwind/Radix `shadcn/ui` tokens, light/dark/system theme, collapsible sidebar, Playwright harness |
| **2. Multi-Tenant Auth & DB** | Core 20+1 Supabase tables, RLS, RBAC, Auth & Org onboarding | Migrations `0001`–`0006`, `private.*` `SECURITY DEFINER` RLS helpers, `SupabaseAuthGuard`, `OrganizationGuard`, `PermissionsGuard`, branch-scope isolation, single-use hashed invites |
| **3. ZKTeco Device Gateway** | ADMS PUSH + TCP Site Connector (`@timeos/device-adapters`, `apps/adms-gateway`) | Migrations `0007`–`0009` (11 device tables), `/iclock/*` receiver, per-device encrypted credentials + replay nonce guard, `AdmsDeviceSimulator`, Phase 3 biometric template blocking |
| **4. Attendance Calculation Engine** | Pure deterministic engine (`@timeos/attendance-engine`, `apps/worker`) | Migrations `0010`–`0011` (7 tables), DST-aware employee timezone math, fixed/flexible/rotational/overnight/split/multiple shifts, grace/breaks/OT, immutable events, SHA-256 calculation digests |
| **5. HR, Workforce & ESS** | Employees, CSV/`.xlsx` bulk import, shifts, rosters, leave, OT, holidays, ESS | Migrations `0012`–`0013` (13 tables), dependency-free OOXML/`.xlsx` + CSV parser, compliance docs expiry badges, conflict-aware rosters, peer+manager swaps, multi-level approvals, `/self-service` |
| **6. Mobile PWA & Geofencing** | Installable PWA (`/mobile`), circular geofences, IndexedDB offline sync | Migrations `0014`–`0015` (6 tables), Haversine geofence engine (`GPS_IDENTITY_DISCLAIMER`), offline queue (`offline-queue.ts`) separating client capture & server sync timestamps, no continuous tracking |
| **7. Payroll Prep, 13 Reports & Integrations** | Payroll prep, 13 reports (`.xlsx` & `.pdf`), REST keys, HMAC webhooks, notifications | Migrations `0016`–`0017` (11 tables), locked-period triggers, non-WPS compliance notice, SHA-256 `x-api-key` auth, signed webhooks with retries, explicit paid WhatsApp Business disclosure |
| **8. Workforce Intelligence & AI** | Anomaly detection, trends, document expiry alerts, scoped AI Assistant | Migrations `0018`–`0019` (4 tables), deterministic analytics engine, replaceable providers (`deterministic_fallback`, `ollama_local`, `openai_compatible`), permission/branch/self-scoped non-SQL Q&A |
| **9. Commercial SaaS Console** | Platform Owner Console (`/platform`), dynamic plans, server quotas & privacy isolation | Migrations `0020`–`0021` (3 new tables + customer PII privacy hardening across 76 RLS tables), configurable plans (no hardcoded prices), `SubscriptionEnforcementService`, `platform_support_access_grants` |
| **10. Production Hardening & Ops** | Security audit fixes, production Docker/Nginx/Hostinger artifacts & runbooks | Fail-closed startup/encryption helpers, API rate limiting & payload caps, disabled prod sourcemaps, Hostinger `.htaccess`, multi-stage Dockerfiles, TLS 1.2/1.3 Nginx config, backup/restore/migrate/rollback/smoke scripts |

---

## 2. Incomplete Features & Pending Live Execution

The codebase implements all scoped application features across Phases 1–10; however, the following **live infrastructure steps** were **not executed** from this offline/local sandbox environment:
1. **Live Supabase Migration Cutover (`202611250014`–`202611250021`)**: Migrations `0001`–`0013` are deployed; migrations `0014`–`0021` (Phases 6–9) exist locally in `packages/database/supabase/migrations/` with syntax/ordering checks passing locally, awaiting `scripts/migrate-supabase.sh --apply-cli` (or `--apply-psql`) + Supabase Security/Performance Advisor checks once authenticated network connectivity is used.
2. **Docker Image Builds & Live Compose Stack**: Docker Desktop is not installed locally (`/Applications/Docker.app` missing), so `docker/api.Dockerfile`, `docker/adms-gateway.Dockerfile`, `docker/worker.Dockerfile`, and `docker/docker-compose.prod.yml` have not been built or run via `docker compose up` in this environment.
3. **Target Cloud Hosting & Physical Hardware Validation**: Live deployment to Hostinger Business, AWS EC2 + Elastic IP + Certbot TLS certificates, AWS CloudWatch/Budgets, external Ollama/SMTP/WhatsApp BSP relays, and physical ZKTeco biometric terminals remains unexecuted until target hosts are provisioned.

---

## 3. Known Limitations

- **Per-Process In-Memory Rate Limiting**: `SlidingWindowRateLimiter` (`@timeos/shared`, used by both `apps/api` and `apps/adms-gateway`) operates in memory per Node.js process, paired with Nginx edge `limit_req_zone` rules (`docker/nginx/adms-gateway.prod.conf`). Multi-instance horizontal scaling of `apps/api` or `apps/adms-gateway` behind a load balancer should move shared counters to Redis.
- **Biometric Hardware Protocol Scope**: As documented in `DEVICE_INTEGRATION.md`, public ADMS PUSH over HTTPS applies to ZKTeco ADMS-capable firmware; legacy non-TLS or TCP `4370`-only terminals must use `TcpSiteConnectorAdapter` over an on-site connector/VPN tunnel rather than opening TCP `4370` publicly. Phase 3 blocks direct server-side biometric template (`BIODATA`, `FINGERTMP`, `FACETMP`, `TMP`) transfers by design.
- **GPS & Payroll Disclaimers**: Mobile location verification evaluates circular coordinate proximity + accuracy (`GPS_IDENTITY_DISCLAIMER`) and never claims identity proof. Payroll Preparation computes auditable summaries/deductions under `PAYROLL_COMPLIANCE_DISCLAIMER` and does not submit statutory WPS/GOSI filings automatically.
- **Verification Test Doubles**: Automated unit, integration, API E2E, and UI tests execute against deterministic in-memory Supabase/gateway doubles locally; end-to-end live database RLS execution against a populated staging Supabase project should be re-run after applying migrations `0014`–`0021`.

---

## 4. Test & Verification Results (2026-11-25)

All checks below ran cleanly after the final code/config edits with zero warnings and zero skipped cases:

### Build, Typecheck & Lint (11 / 11 Workspace Packages & Apps)
- `npm --prefix <pkg> run build`, `typecheck`, `lint` (`eslint --max-warnings 0`): **11 / 11 passed** (`packages/shared`, `packages/database`, `packages/validation`, `packages/ui`, `packages/device-adapters`, `packages/attendance-engine`, `apps/api`, `apps/adms-gateway`, `apps/worker`, `apps/device-simulator`, `apps/web` `typecheck`+`lint`+`NODE_ENV=production` Vite build in `3.33s`).
- Verified compiled entrypoint `apps/api/dist/main.js`, `apps/adms-gateway/dist/main.js`, `apps/worker/dist/main.js`, `apps/web/dist/.htaccess` present, and **0** `.map` files in `apps/web/dist`.

### Automated Unit, Integration, Load & E2E Suites (**128 passing tests**)
| Package / Suite | Command | Result |
|---|---|---|
| `@timeos/database` | `npm --prefix packages/database test` | **1 passed** (1 file) |
| `@timeos/shared` | `npm --prefix packages/shared test` | **13 passed** (5 files) |
| `@timeos/validation` | `npm --prefix packages/validation test` | **12 passed** (1 file) |
| `@timeos/ui` | `npm --prefix packages/ui test` | **5 passed** (1 file) |
| `@timeos/device-adapters` | `npm --prefix packages/device-adapters test` | **5 passed** (1 file) |
| `@timeos/attendance-engine` | `npm --prefix packages/attendance-engine test` | **8 passed** (1 file) |
| `@timeos/worker` | `npm --prefix packages/worker test` | **2 passed** (2 suites) |
| `@timeos/device-simulator` | `npm --prefix packages/device-simulator test` | **1 passed** (1 suite) |
| `@timeos/adms-gateway` | `npm --prefix apps/adms-gateway test` | **11 passed** (3 suites, including Phase 10 5-device / 150-punch concurrent burst + retry dedup + flood 429 test in `load.spec.ts`) |
| `@timeos/api` (Unit) | `npm --prefix apps/api test` | **41 passed** (16 suites, including `encryption-key.helper.spec.ts`, `rate-limit.middleware.spec.ts`, and `production-audit.spec.ts` validating all 21 SQL migrations & deliverables) |
| `@timeos/web` (Unit + Offline Queue) | `npm --prefix apps/web test` | **12 passed** (2 files: `App.test.tsx` (10), `offline-queue.test.ts` (2)) |
| `@timeos/api` (HTTP E2E) | `npm --prefix apps/api run test:e2e` | **14 passed** (1 suite: `test/tenant-isolation.e2e-spec.ts`) |
| `@timeos/web` (Playwright Chromium E2E) | `npm --prefix apps/web run test:e2e` | **3 passed** (zero `console.error`, zero `pageerror`, responsive viewport, PWA manifest & icon checks) |

### Runtime Fail-Closed, Script & Live Local Smoke Verification
- **Fail-Closed Startup (`NODE_ENV=production`)**: Verified compiled `apps/api/dist/main.js`, `apps/adms-gateway/dist/main.js`, and `apps/worker/dist/main.js` all exit non-zero with explicit configuration error logs when required environment variables are missing.
- **Operational Scripts**: Verified bash syntax (`bash -n`) across all `.sh` scripts and verified `--dry-run` on `scripts/migrate-supabase.sh` (`21` sequential migrations) and `scripts/rollback-release.sh`.
- **Live Local Multi-Service Smoke Boot**: Booted compiled `apps/api/dist/main.js` (`:14000`), `apps/adms-gateway/dist/main.js` (`:14100`), `apps/worker/dist/main.js`, and `apps/web` preview (`:13000`); executed `scripts/smoke-test-deployed.mjs` and verified `PASS api`, `PASS adms-gateway`, `PASS web`, Helmet `x-content-type-options: nosniff`, `401` unauthenticated rejection, and clean startup logs across all 4 runtimes.

---

## 5. Security Findings & Remediations Applied in Phase 10

### Remediated Critical/High Findings
1. **Removed Hardcoded Encryption Fallback in Production (`resolveServerEncryptionKey` & `assertProductionRuntimeConfig`)**:
   - *Finding*: Four API services (`AiProviderService`, `WebhookDispatcherService`, `IntegrationsService`, `NotificationsService`) previously fell back to `'timeos-dev-fallback-secret-key'` unconditionally if env vars were missing; worker config validation did not require env vars when `NODE_ENV=production`; ADMS gateway logged a warning instead of failing closed in production.
   - *Remediation*: Consolidated key resolution into `apps/api/src/common/security/encryption-key.helper.ts`, added strict production boot guards to `apps/api/src/main.ts`, `apps/adms-gateway/src/main.ts`, and `apps/worker/src/config.ts` rejecting missing secrets, fallback strings, `replace-with-*` placeholders, or wildcard `*` CORS origins in production.
2. **Broken `apps/api` Production Runtime Packaging (`dist/main.js` & `express` Hoisting)**:
   - *Finding*: Live compiled boot verification revealed two critical build defects: (a) `apps/api/tsconfig.json` had `"incremental": true` alongside `nest-cli.json` `"deleteOutDir": true`, emitting incomplete `dist/` directories missing `main.js`; and (b) importing `'express'` directly broke under strict `pnpm` runtime resolution because `express` is not a direct dependency in `apps/api/package.json`.
   - *Remediation*: Disabled `incremental` builds with explicit `"rootDir": "./src"` in `apps/api/tsconfig.json` and switched `apps/api/src/main.ts` to `@nestjs/platform-express` `NestExpressApplication.useBodyParser()` + `app.set('trust proxy', 1)`, verified cleanly via compiled Node execution.
3. **API Edge Hardening (`apps/api/src/main.ts` & `rate-limit.middleware.ts`)**:
   - *Remediation*: Added sliding-window API rate limiting (`API_RATE_LIMIT_MAX_PER_MINUTE`, `X-RateLimit-*` and `Retry-After` headers), explicit JSON (`4mb`) & URL-encoded (`1mb`) body size caps, added `'x-api-key'` to CORS `allowedHeaders`, disabled `debug` logs and `/api/docs` Swagger UI by default when `NODE_ENV=production`, and enabled NestJS shutdown hooks.
4. **Public Source Maps & Hostinger Static Security Headers (`apps/web`)**:
   - *Finding*: `apps/web/vite.config.ts` emitted public `sourcemap: true` even for production builds, and lacked Apache `.htaccess` SPA rewrite + cache/security headers for Hostinger Business.
   - *Remediation*: Set `sourcemap: process.env.NODE_ENV !== 'production'` and added `apps/web/public/.htaccess` with SPA routing fallback, `nosniff`, `DENY`, referrer/permissions headers, no-cache on `index.html`/`sw.js`/`manifest.webmanifest`, and immutable caching for hashed assets.
5. **XLSX Spreadsheet Upload Archive Guardrails (`apps/api/src/employees/spreadsheet-parser.ts`)**:
   - *Remediation*: Added `MAX_ZIP_ENTRIES = 64`, `MAX_TOTAL_XML_BYTES = 16 MiB`, and payload boundary checks inside `extractZipEntries()` alongside the existing `MAX_XML_ENTRY_BYTES = 8 MiB` per-entry decompression cap.

---

## 6. Deployment Status & Artifacts

| Artifact | Purpose | Status |
|---|---|---|
| `docker/api.Dockerfile`, `adms-gateway.Dockerfile`, `worker.Dockerfile` | Multi-stage Alpine `node:22-alpine` non-root `USER timeos` builds with native Node `HEALTHCHECK` | Created; pending `docker build` on Docker host |
| `docker/docker-compose.prod.yml` | Production Compose stack (Nginx TLS, API, ADMS Gateway, Worker, private passworded Redis, `json-file` log rotation, `unless-stopped`) | Created; pending live `.env.prod` deployment |
| `docker/nginx/adms-gateway.prod.conf` | TLS 1.2/1.3 reverse proxy, HSTS, security headers, HTTP->HTTPS redirect, Nginx `limit_req_zone` rate limits | Created; pending SSL certs |
| `apps/web/public/.htaccess` | Hostinger Business Apache SPA history fallback & HTTP headers | Built & verified in `apps/web/dist/.htaccess` |
| `.env.example`, `docker/.env.prod.example`, `apps/*/.env.example` | Non-secret environment configuration templates (`.env.prod` gitignored) | Complete & verified secret-free |
| `scripts/backup-supabase.sh`, `restore-supabase.sh`, `migrate-supabase.sh`, `rollback-release.sh`, `smoke-test-deployed.mjs` | Automated DB backup/restore, ordered SQL migration runner, release rollback, and live HTTP smoke suite | Complete; `bash -n`, `--dry-run`, & local HTTP smoke verified |

---

## 7. Device Compatibility Status

- Verified via `ZktecoAdmsAdapter`, `TcpSiteConnectorAdapter`, `AdmsDeviceSimulator`, `apps/adms-gateway/src/gateway.integration.spec.ts`, and `apps/adms-gateway/src/load.spec.ts`:
  - ADMS PUSH HTTP/HTTPS endpoints (`/iclock/cdata`, `/iclock/registry`, `/iclock/getrequest`, `/iclock/devicecmd`)
  - ADMS token/cookie replay protection, device timezone normalization to UTC, retry idempotency, malformed payload isolation, and 5-device / 150-punch concurrent burst ingestion.
  - Physical hardware models remain documented in `DEVICE_INTEGRATION.md` and require on-site hardware firmware verification prior to general customer rollout.

---

## 8. Remaining Go-Live Blockers (Operator Pre-Cutover Checklist)

1. Generate fresh production cryptography (`DEVICE_CREDENTIAL_ENCRYPTION_KEY`, `ADMS_GATEWAY_INTERNAL_SECRET`, `REDIS_PASSWORD`) via `openssl rand -hex 32` and populate `docker/.env.prod` / Hostinger env settings.
2. Apply Supabase migrations `202611250014`–`202611250021` (`./scripts/migrate-supabase.sh --apply-cli`) and run Supabase Security & Performance Advisors.
3. Configure PostgreSQL daily automated backups (`scripts/backup-supabase.sh`) and test a non-production restore (`scripts/restore-supabase.sh`).
4. Provision AWS EC2 (`t3.small`/`t4g.small`, Elastic IP, SSM Session Manager, inbound `443/80` only, CloudWatch logs/alarms, AWS Budgets alerts), issue TLS certs (`/etc/nginx/certs`), and start `docker/docker-compose.prod.yml` (`nginx adms-gateway worker redis`, or full stack on VPS).
5. Upload `apps/web/dist` (including `.htaccess`) and deploy `apps/api` to Hostinger Business, then run `scripts/smoke-test-deployed.mjs` against production HTTPS URLs.
6. Execute end-to-end physical ZKTeco terminal clock-in, worker attendance calculation, and mobile offline PWA sync acceptance checks in production staging.
