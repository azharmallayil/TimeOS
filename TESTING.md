# TimeOS Testing Strategy

## Test Types

| Type | Tool | Location | Purpose |
|------|------|----------|---------|
| Unit | Vitest (web & packages) / Jest (api, gateway, worker) | `*.spec.ts`, `*.test.ts(x)` | Component, schema, error, controller & service unit tests |
| Integration / Load | Jest + Supabase + HTTP Burst | `test/`, `load.spec.ts` | API tenant-isolation E2E, ADMS protocol matrix, and concurrent burst/rate-limit load tests |
| E2E | Playwright (Chromium) | `apps/web/e2e/` | Browser rendering, routing, theme, responsive & console-error checks |
| Smoke / Runtime | Node HTTP Smoke (`scripts/smoke-test-deployed.mjs`) | `scripts/` | Compiled-dist fail-closed checks & HTTP `/api/v1/health`, `/health`, security headers, `401` checks |

## Running Tests

```bash
# All unit tests
pnpm test

# API tenant isolation & RBAC HTTP integration suite
pnpm --filter @timeos/api test:e2e

# Playwright browser E2E tests (requires built apps/web bundle)
pnpm test:e2e

# Specific app/package
pnpm --filter @timeos/api test                 # Includes production-audit.spec.ts, encryption-key.helper.spec.ts, rate-limit.middleware.spec.ts, export-formats.spec.ts, payroll/integrations/intelligence/platform specs
pnpm --filter @timeos/adms-gateway test        # Includes gateway.integration.spec.ts and Phase 10 concurrent burst/flood load.spec.ts
pnpm --filter @timeos/attendance-engine test
pnpm --filter @timeos/worker test
pnpm --filter @timeos/device-adapters test
pnpm --filter @timeos/device-simulator test
pnpm --filter @timeos/database test
pnpm --filter @timeos/shared test              # Includes errors.test.ts, geofence.test.ts, payroll.test.ts, intelligence.test.ts, subscription.test.ts
pnpm --filter @timeos/validation test          # Includes Phase 1-9 schema validation in schemas.test.ts
pnpm --filter @timeos/ui test
pnpm --filter @timeos/web test                 # Includes App.test.tsx and offline-queue.test.ts

# Production smoke verification against running endpoints
API_URL=http://127.0.0.1:4000 ADMS_URL=http://127.0.0.1:4100 WEB_URL=http://127.0.0.1:3000 node scripts/smoke-test-deployed.mjs
```

## Test Coverage Requirements

| Module | Minimum Coverage |
|--------|-----------------|
| Attendance Engine | 90% |
| Validation Schemas | 85% |
| API Controllers | 80% |
| Auth Logic | 90% |
| Device Adapters | 85% |
| UI Components | 70% |

## Testing Conventions

1. Co-locate unit tests (`__tests__/*.test.ts(x)` or `*.spec.ts`).
2. Follow AAA pattern: Arrange, Act, Assert.
3. Never use production credentials in automated test suites.
4. Assert zero browser `console.error` and `pageerror` events in Playwright E2E smoke tests.
5. Verify cross-organization (`organization_id`) RLS isolation in Phase 2+ tests.
