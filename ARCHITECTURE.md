# TimeOS Architecture

## System Overview

TimeOS is a multi-tenant SaaS platform for workforce attendance tracking and HR management. It is designed to handle hundreds of biometric terminals across multiple geographical locations and thousands of employees using a split-cloud topology optimized for reliability, security, and cost.

## High-Level Topology

```
                          TIMEOS CLOUD PLATFORM
                                    │
          ┌─────────────────────────┴─────────────────────────┐
          │                                                   │
          ▼                                                   ▼
┌───────────────────────────────┐         ┌───────────────────────────────────┐
│      HOSTINGER BUSINESS       │         │        AWS CLOUD (EC2 VPS)        │
│                               │         │                                   │
│  • apps/web                   │         │  • Nginx Reverse Proxy            │
│    React 19 PWA Frontend      │         │    Public HTTPS TLS termination   │
│                               │         │    → forwards to internal service │
│  • apps/api                   │         │                                   │
│    Main Node.js/NestJS API    │◄──HTTPS─┤  • apps/adms-gateway              │
│    (Auth, Orgs, HR, Shifts,   │ (signed │    Persistent ADMS receiver &     │
│     Leave, Reports, Admin)    │  hooks) │    device command dispatcher      │
│                               │         │                                   │
│  (No local Redis/Docker       │         │  • apps/worker + Private Redis    │
│   required on web hosting)    │         │    BullMQ attendance calculation, │
│                               │         │    sync jobs & notifications      │
└───────────────┬───────────────┘         └─────────────────┬─────────────────┘
                │                                           │
                └─────────────────────┬─────────────────────┘
                                      │ TLS (PostgreSQL / HTTPS)
                                      ▼
                        ┌───────────────────────────┐
                        │         SUPABASE          │
                        │                           │
                        │  • PostgreSQL + RLS       │
                        │  • Supabase Auth (JWT)    │
                        │  • File Storage           │
                        │                           │
                        │  Organizations · Branches │
                        │  Employees · Devices      │
                        │  Attendance · Reports     │
                        └───────────────────────────┘
```

## Service Placement & Responsibilities

| Service | Monorepo Path | Host | Responsibility |
|---------|---------------|------|----------------|
| Web App (PWA) | `apps/web` | **Hostinger Business** | Industrial glassmorphism UI, company/branch switching, attendance/HR views, offline-capable PWA |
| Main Application API | `apps/api` | **Hostinger Business** | User-facing REST API (`/api/v1/*`), Supabase JWT verification, RBAC, org/employee/shift/leave/payroll/report management |
| Nginx Reverse Proxy | `docker/` (EC2) | **AWS EC2** | Public HTTPS termination, rate limiting, request filtering, forwarding to `127.0.0.1:4100` |
| ADMS Gateway | `apps/adms-gateway` | **AWS EC2** | Persistent ZKTeco ADMS PUSH receiver (`/iclock/*`), device authentication, heartbeats, command queue delivery |
| Background Worker | `apps/worker` | **AWS EC2** | BullMQ consumer with private Redis (`127.0.0.1:6379`): deterministic attendance calculation, anomaly detection, notifications |
| Device Simulator | `apps/device-simulator` | Local / CI | Automated ZKTeco terminal simulation for integration & regression testing |

### Cross-Cloud Communication Pattern

- **No public Redis exposure**: Redis runs strictly on private loopback / Docker internal network on the AWS EC2 node alongside `apps/adms-gateway` and `apps/worker`.
- **Hostinger ↔ Supabase ↔ AWS EC2 decoupling**:
  - `apps/api` on Hostinger Business reads/writes directly to **Supabase PostgreSQL** (never requiring a local Redis server on Hostinger Business).
  - When `apps/api` schedules device commands or attendance recalculation runs, it persists durable job records in Supabase (`device_commands`, `attendance_calculation_runs`) and optionally notifies `apps/adms-gateway` over an HMAC-authenticated internal HTTPS endpoint to wake workers immediately.

## Multi-Tenancy Model

TimeOS uses a **shared PostgreSQL database with Row Level Security (RLS)**:

- Every organization-scoped table includes an `organization_id` column.
- PostgreSQL RLS policies enforce isolation at the database level via `user_organization_memberships`.
- Users may belong to multiple organizations with distinct per-organization roles (supporting company switching).
- The API never trusts `organization_id` from client payloads without validating active membership and server-managed permissions.
- Service-role access runs strictly server-side (`apps/api`, `apps/adms-gateway`, `apps/worker`), never in `apps/web`.

### Organization & Role Hierarchy

```
Platform Owner
  └── SaaS Admin
        └── Customer Organization (organizations)
              ├── Company Admin
              ├── Branch Admin (scoped via user_branch_assignments)
              │     └── Branch / Location
              ├── HR Manager
              ├── Department Manager
              │     └── Department / Cost Center
              ├── Approver
              ├── Auditor (read-only)
              └── Employee
```

## Device Integration Flow (AWS ADMS Gateway)

```
Biometric Terminal
  │
  ├── ZKTeco ADMS PUSH (HTTPS) ──► AWS EC2 Nginx (TLS) ──► apps/adms-gateway (:4100)
  │                                                               │
  │                                                   Verify Device Credentials
  │                                                               │
  │                                        ┌──────────────────────┴──────────────────┐
  │                                        ▼                                         ▼
  │                         Supabase: device_raw_transactions         Private Redis / BullMQ
  │                         & device_heartbeats (immutable)                          │
  │                                                                                  ▼
  └── Legacy TCP 4370 ──────────► Outbound Site Connector ──────►       apps/worker (Calculate)
      (never exposed publicly)
```

## Technology Stack

| Layer | Technology | Hosting |
|-------|-----------|---------|
| Frontend | React 19 + TypeScript + Tailwind + shadcn/ui + Vite | Hostinger Business |
| Main API | NestJS + TypeScript (Node.js) | Hostinger Business |
| ADMS Gateway | Persistent Node.js Service + Nginx TLS Reverse Proxy | AWS EC2 |
| Background Workers | BullMQ + Private Redis + Node.js (`apps/worker`) | AWS EC2 |
| Database & Auth | Supabase PostgreSQL (RLS) + Supabase Auth + Storage | Supabase Cloud (`ap-northeast-1`) |
| Monorepo | pnpm workspaces (`@timeos/*` shared packages) | Shared |
