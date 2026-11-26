#!/usr/bin/env bash
# TimeOS Supabase PostgreSQL Restore Script (fail-safe with checksum + explicit confirmation)
# Usage:
#   SUPABASE_DB_URL="postgresql://..." ./scripts/restore-supabase.sh <path-to-dump.sql.gz> --confirm-restore

set -euo pipefail

DUMP_FILE="${1:-}"
CONFIRM_FLAG="${2:-}"

if [[ -z "${DUMP_FILE}" ]] || [[ ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: SUPABASE_DB_URL=postgresql://... $0 <backup.sql.gz> --confirm-restore" >&2
  exit 1
fi

if [[ "${CONFIRM_FLAG}" != "--confirm-restore" ]]; then
  echo "ABORTED: Restoring replaces production schema objects and data." >&2
  echo "Verify a fresh backup exists first, then re-run with '--confirm-restore'." >&2
  exit 1
fi

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "ERROR: SUPABASE_DB_URL must be set." >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql is required on PATH." >&2
  exit 1
fi

SHA_FILE="${DUMP_FILE}.sha256"
if [[ -f "${SHA_FILE}" ]]; then
  echo "Verifying SHA-256 checksum from ${SHA_FILE}..."
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -c "${SHA_FILE}"
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c "${SHA_FILE}"
  fi
else
  echo "WARN: No .sha256 checksum file found at ${SHA_FILE}; proceeding cautiously."
fi

echo "Restoring ${DUMP_FILE} into target database..."
gunzip -c "${DUMP_FILE}" | psql "${SUPABASE_DB_URL}" -v ON_ERROR_STOP=1
echo "Restore completed successfully."
