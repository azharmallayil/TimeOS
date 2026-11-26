# TimeOS Device Integration

## Gateway Placement (AWS EC2)

All live biometric terminal communication terminates at the **AWS EC2 ADMS Gateway**:

```
ZKTeco Biometric Terminal
  │
  ▼ (HTTPS over public Internet)
AWS EC2 — Nginx Reverse Proxy (:443 TLS)
  │
  ▼ (http://127.0.0.1:4100)
apps/adms-gateway (Node.js Service)
  ├── Authenticate device credentials & replay-protected nonces
  ├── Persist device_heartbeats & device_raw_transactions → Supabase PostgreSQL
  ├── Deliver queued device_commands back to terminal
  └── Enqueue processing jobs → Private Redis / BullMQ → apps/worker
```

Meanwhile, admins register devices, rotate credentials, inspect sync logs, and issue commands through the **Hostinger Business** web portal (`apps/web` → `apps/api`), which stores records under PostgreSQL RLS in Supabase (`devices`, `device_credentials`, `device_commands`, `device_sync_jobs`).

## Supported Protocols & Endpoints

### 1. ZKTeco ADMS / Attendance PUSH (`@timeos/device-adapters` + `apps/adms-gateway`)
Implemented strictly against documented iClock/ADMS HTTP endpoints:
- `GET /iclock/cdata` (`SN=...&options=all&pushver=...`): Device handshake, firmware capture, and plain-text configuration response (`GET OPTION FROM: <SN>`).
- `POST /iclock/registry` (`SN=...`): Verifies registered device authorization (unregistered devices are rejected cleanly; never auto-enrolled).
- `POST /iclock/cdata` (`table=ATTLOG` / `rtlog` / `OPERLOG` / `options` / `USERINFO`):
  - Attendance uploads parse tab-delimited rows (`PIN`, device timestamp normalized using device IANA timezone to UTC, punch state, verify mode, work code) and retain `raw_payload` verbatim in `device_raw_transactions`.
  - Heartbeats/status uploads update `last_seen_at`, `connection_status = 'online'`, firmware metadata, and user/log counters in `device_heartbeats`.
- `GET /iclock/getrequest` (`SN=...`): Dispatches queued `device_commands` formatted as `C:<seq>:<command>` or returns `OK`.
- `POST /iclock/devicecmd` (`SN=...`): Records execution receipts (`ID=<seq>&Return=<code>&CmdReturn=...`) in `device_command_results` and updates command state (`acknowledged` / `failed`).

### 2. TCP/IP Site Connector (`POST /connector/v1/ingest`)
- Modular `TcpSiteConnectorAdapter` interface for legacy TCP 4370 ZKTeco devices.
- Port 4370 is **never** exposed publicly; an outbound site connector agent at the customer premises bridges batches safely over HTTPS with a per-device `site_connector_key`.

### 3. Mobile PWA Attendance (Phase 6)
- Mobile clock-in/out submitted via `apps/api` (`apps/web` PWA) with GPS verification status and IndexedDB offline queue.

## Supported Device Compatibility Matrix & Limitations

Seeded in `public.device_models` and exposed via `GET /api/v1/devices/models`:

| Model | Type | Supported Protocols | Push Version | Limitations (Phase 3) |
|-------|------|---------------------|--------------|-----------------------|
| `SpeedFace-V5L` | Multi-biometric | `adms_push` | `3.1.2` | Biometric template sync disabled |
| `SpeedFace-H5L` | Multi-biometric | `adms_push` | `3.1.2` | USERINFO metadata sync supported; templates blocked |
| `ProFace-X` | Face | `adms_push` | `3.1.2` | Requires HTTPS ADMS endpoint via Nginx TLS 1.2+ proxy |
| `uFace800` | Multi-biometric | `adms_push`, `tcp_connector` | `2.4.1` | Legacy HTTP firmware requires local VPN or outbound site connector |
| `MB460` | Multi-biometric | `adms_push`, `tcp_connector` | `2.4.1` | Outbound TCP site connector recommended if ADMS disabled |
| `iClock680` | Fingerprint | `adms_push`, `tcp_connector` | `2.4.1` | Standard tab-delimited ATTLOG & getrequest polling |
| `F22` | Fingerprint | `adms_push`, `tcp_connector` | `2.4.1` | TCP 4370 bridged strictly via outbound site connector |
| `Mobile-PWA` | Mobile | `mobile_sdk` | `N/A` | Enabled in Phase 6 |

**Biometric Template Guardrail**: In accordance with Phase 3 requirements, fingerprint/face/palm biometric template commands (`BIODATA`, `FINGERTMP`, `FACETMP`, `TMP`, `FP=`) are actively blocked by `@timeos/validation`, `@timeos/device-adapters`, and `apps/api` until device-specific compatibility and permissions are verified.

## Device Lifecycle, Idempotency & Security

1. **Registration & Credential Issuance**: `POST /api/v1/devices` binds unique hardware serial number to verified `organization_id` + branch, issues a single-view credential secret stored as a SHA-256 hash (`secret_hash`) plus AES-256-GCM ciphertext (`encrypted_secret`) when encryption key material is configured.
2. **Authentication**: `apps/adms-gateway` supports Bearer / `X-Device-Token` authentication (`verifyCredentialSecret`) and documented ZKTeco ADMS `Cookie: token=<md5_hex>` (`MD5(Secret + SN + SessionID)`) with replay timestamp + nonce rejection. Unknown or disabled SNs fail with `401`/`403` and log to `device_sync_logs`.
3. **Heartbeat & Offline Sweep**: Periodic `markStaleDevicesOffline()` transitions silent terminals past `offline_threshold_seconds` to `offline`; subsequent handshakes/heartbeats restore `online`.
4. **Idempotency Without Dropping Rapid Punches**: `payload_hash` (`sha256(SN|PIN|TimestampRaw|Status|Verify|WorkCode|TxId)`) + `(organization_id, device_id, device_transaction_id)` ensure exact batch retries deduplicate safely while legitimate repeated punches at distinct timestamps are permanently preserved.
5. **Simulator Testing**: `@timeos/device-simulator` (`AdmsDeviceSimulator`) and `apps/adms-gateway/src/gateway.integration.spec.ts` validate valid pushes, unknown devices, invalid credentials, duplicates, delayed offline punches, abrupt disconnects, malformed/oversized payloads, offline/online transitions, and cross-organization isolation.
