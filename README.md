# TimeOS

**Multi-tenant SaaS Workforce Attendance & HR Platform**

TimeOS is a commercial-grade, multi-tenant workforce attendance and HR platform supporting distributed ZKTeco biometric terminals, mobile PWA check-ins, deterministic attendance calculation, shift/leave workflows, and SaaS multi-organization management.

## Architecture Overview

- **Hostinger Business**: React 19 + TypeScript + Vite PWA (`apps/web`) and Main NestJS Node.js API (`apps/api`)
- **AWS EC2 (ADMS Gateway)**: Nginx HTTPS TLS reverse proxy + persistent Node.js ADMS Gateway (`apps/adms-gateway`) + BullMQ Worker & private Redis (`apps/worker`)
- **Supabase Cloud**: PostgreSQL 17 with Row Level Security (RLS), Supabase Auth, and Storage
- **Monorepo**: `pnpm` workspaces with strict TypeScript across shared packages

## Project Structure

```
timeos/
├── apps/
│   ├── web/                 # React 19 PWA frontend (Hostinger Business)
│   ├── api/                 # Main NestJS Node.js API (Hostinger Business)
│   ├── adms-gateway/        # Persistent ZKTeco ADMS Gateway (AWS EC2)
│   ├── worker/              # BullMQ background job processor (AWS EC2)
│   └── device-simulator/    # Biometric terminal test simulator
├── packages/
│   ├── database/            # Supabase client helpers & SQL migrations
│   ├── shared/              # Shared types, role hierarchy, constants & errors
│   ├── ui/                  # Industrial glassmorphism UI component library
│   ├── validation/          # Shared Zod validation schemas
│   ├── attendance-engine/   # Deterministic attendance calculation engine
│   └── device-adapters/     # Modular device protocol adapters
├── docker/                  # Local dev & AWS EC2 gateway Docker/Nginx configs
├── docs/                    # Master specification & planning documents
└── scripts/                 # Build, verification & deployment scripts
```

## Prerequisites

- Node.js >= 20
- `pnpm` >= 9
- Supabase project (connected or local)
- Docker & Redis (for local worker/gateway testing and AWS EC2 deployment)

## Getting Started

```bash
# Install dependencies
pnpm install

# Build all packages and apps
pnpm build

# Start specific apps in development
pnpm dev:web       # React frontend (port 3000)
pnpm dev:api       # Main NestJS API (port 4000)
pnpm dev:gateway   # ADMS Gateway (port 4100)

# Quality gates
pnpm typecheck
pnpm lint
pnpm test
```

## Documentation

| Document | Description |
|----------|-------------|
| [docs/timeosplan.txt](./docs/timeosplan.txt) | Master 10-phase specification |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Hybrid Hostinger + AWS + Supabase architecture |
| [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) | Multi-tenant PostgreSQL & RLS design |
| [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) | Main API & ADMS Gateway endpoints |
| [DEVICE_INTEGRATION.md](./DEVICE_INTEGRATION.md) | ZKTeco ADMS & TCP connector architecture |
| [SECURITY.md](./SECURITY.md) | Multi-tier security & isolation model |
| [TESTING.md](./TESTING.md) | Testing strategy & coverage gates |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Hostinger Business + AWS EC2 deployment guide |
| [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) | 10-phase implementation roadmap |
| [DEVELOPMENT_STATUS.md](./DEVELOPMENT_STATUS.md) | Live phase, verification & blocker status |

## License

Proprietary — All rights reserved.
