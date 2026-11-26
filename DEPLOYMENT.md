# TimeOS Deployment Guide

## Hybrid Cloud Infrastructure

TimeOS splits workloads across three specialized tiers:

| Tier | Provider | Components | Why |
|------|----------|------------|-----|
| **Frontend & Main API** | **Hostinger Business** | `apps/web` (static PWA), `apps/api` (Node.js NestJS HTTP API) | Managed web/Node.js hosting for user-facing UI & REST API without managing local Redis/Docker |
| **ADMS Gateway & Workers** | **AWS EC2** (Free Tier / \$100 Credit) | Nginx reverse proxy (TLS), `apps/adms-gateway`, `apps/worker`, private Redis | Persistent 24/7 static Elastic IP, full TLS/Nginx control for biometric terminals, private BullMQ/Redis |
| **Database, Auth & Storage** | **Supabase** (`ap-northeast-1`) | PostgreSQL 17 + RLS, Supabase Auth, Storage | Managed multi-tenant database with Row Level Security and JWT authentication |

## Deployment Architecture

```
Web / Mobile Users ──────────────► Hostinger Business
                                     ├── /      → apps/web (static Vite bundle)
                                     └── /api/  → apps/api (NestJS HTTP API)
                                                       │
                                                       ▼ (TLS)
                                                   Supabase (PostgreSQL + Auth + Storage)
                                                       ▲
                                                       │ (TLS)
ZKTeco Terminals (ADMS PUSH) ────► AWS EC2 (Elastic IP)
                                     └── Nginx (:443 HTTPS TLS termination & rate limit)
                                           └── 127.0.0.1:4100 → apps/adms-gateway
                                                 └── Private Redis (127.0.0.1:6379)
                                                       └── apps/worker (BullMQ)
```

## Hostinger Business Setup (`apps/web` & `apps/api`)

- **`apps/web`**: Built via `pnpm --filter @timeos/web build` (`dist/` static files served with SPA fallback routing).
- **`apps/api`**: Node.js application built via `pnpm --filter @timeos/api build` (`dist/main.js`).
- **Constraints honored**:
  - `apps/api` does **not** require a local Redis connection at startup.
  - Background jobs and device command notifications are stored durably in Supabase PostgreSQL and optionally dispatched via authenticated HTTPS calls (`ADMS_GATEWAY_URL`) to the AWS EC2 ADMS Gateway.

## AWS EC2 ADMS Gateway Setup (`apps/adms-gateway` & `apps/worker`)

- **Instance**: Ubuntu LTS EC2 (`t3.micro` for free-tier dev/staging or `t3.small`/`t4g.small` with 2 GB RAM for production Docker Compose) + **Elastic IP** (recommended because biometric terminals often rely on static endpoints/DNS caching).
- **Region**: `ap-northeast-1` recommended to minimize database latency with the `TimeOS` Supabase project (`ap-northeast-1`), or an edge region closest to terminal fleets.
- **Security Group**:
  - Allow inbound `443/TCP` (HTTPS ADMS & authenticated gateway endpoints) and `80/TCP` (Certbot/ACME or redirect only).
  - Keep `4100` (`adms-gateway`) and `6379` (`redis`) bound to `127.0.0.1` / private Docker network — **never public**.
  - Prefer **AWS Systems Manager (SSM) Session Manager** over open port `22` SSH.
- **Nginx Reverse Proxy**:
  - Terminates TLS 1.2/1.3 (Let's Encrypt / ACM-fronted or Certbot).
  - Enforces request size caps, rate limiting, and forwards device routes to `http://127.0.0.1:4100`.
  - *Hardware Note*: Legacy ZKTeco terminals that cannot negotiate TLS 1.2+ must connect through an encrypted on-site connector/VPN tunnel rather than exposing unencrypted public HTTP ingestion.
- **Cost Guardrails**:
  - Configure **AWS Budgets** alerts to protect the Free Tier / \$100 credit balance.

## Environment Configuration

Never commit `.env` files or secrets to version control.

- **Root reference**: [.env.example](./.env.example) and [docker/.env.prod.example](./docker/.env.prod.example)
- **Hostinger Business (`apps/api`)**: `NODE_ENV=production`, `PORT`, `HOST`, `CORS_ORIGIN` (explicit HTTPS origins, never `*`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DEVICE_CREDENTIAL_ENCRYPTION_KEY` (32+ random bytes), `ADMS_GATEWAY_URL`, `ADMS_GATEWAY_INTERNAL_SECRET`, `API_RATE_LIMIT_MAX_PER_MINUTE=240`, `ENABLE_SWAGGER=false`
- **Hostinger Business (`apps/web`)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL` (build with `NODE_ENV=production pnpm --filter @timeos/web build` so source maps stay disabled and [apps/web/public/.htaccess](./apps/web/public/.htaccess) is bundled into `dist/`)
- **AWS EC2 (`apps/adms-gateway`, `apps/worker`)**: `NODE_ENV=production`, `PORT`, `HOST`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REDIS_URL`, `DEVICE_CREDENTIAL_ENCRYPTION_KEY`, `ADMS_GATEWAY_INTERNAL_SECRET`, `HEARTBEAT_SWEEP_INTERVAL_MS=60000`, `RAW_SWEEP_INTERVAL_MS=10000`

## Production Docker Stack & Alternative VPS Mode

Multi-stage Dockerfiles ([docker/api.Dockerfile](./docker/api.Dockerfile), [docker/adms-gateway.Dockerfile](./docker/adms-gateway.Dockerfile), [docker/worker.Dockerfile](./docker/worker.Dockerfile)), TLS 1.2/1.3 Nginx config ([docker/nginx/adms-gateway.prod.conf](./docker/nginx/adms-gateway.prod.conf)), and [docker/docker-compose.prod.yml](./docker/docker-compose.prod.yml) support both topologies:

- **Hybrid Cloud (AWS EC2 Gateway/Worker + Hostinger Web/API)**:
  ```bash
  docker compose -f docker/docker-compose.prod.yml --env-file docker/.env.prod up -d --build nginx adms-gateway worker redis
  ```
- **Single-VPS Full Backend (Hostinger VPS / AWS EC2)**:
  ```bash
  docker compose -f docker/docker-compose.prod.yml --env-file docker/.env.prod up -d --build
  ```

Both modes configure `restart: unless-stopped`, container `HEALTHCHECK` probes, structured `json-file` log rotation (`10m` x 5 files), internal private Docker networking, and password-protected private Redis.

## Operational Runbooks (`scripts/`)

1. **Apply Ordered Database Migrations**:
   ```bash
   ./scripts/migrate-supabase.sh --dry-run
   ./scripts/migrate-supabase.sh --apply-cli      # or SUPABASE_DB_URL=... ./scripts/migrate-supabase.sh --apply-psql
   ```
2. **Pre-Deploy Backup & Verified Restore**:
   ```bash
   SUPABASE_DB_URL="postgresql://..." ./scripts/backup-supabase.sh
   SUPABASE_DB_URL="postgresql://..." ./scripts/restore-supabase.sh backups/timeos-supabase-<ts>.sql.gz --confirm-restore
   ```
3. **Post-Deploy HTTP Smoke Verification**:
   ```bash
   API_URL=https://api.yourdomain.com ADMS_URL=https://adms.yourdomain.com WEB_URL=https://app.yourdomain.com node scripts/smoke-test-deployed.mjs
   ```
4. **Release Rollback**:
   ```bash
   ./scripts/rollback-release.sh <previous-image-tag>
   ```

