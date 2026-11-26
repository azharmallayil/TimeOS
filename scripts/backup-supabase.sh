#!/usr/bin/env bash
# TimeOS Supabase PostgreSQL Backup Script
# Usage:
#   SUPABASE_DB_URL="postgresql://..." ./scripts/backup-supabase.sh [--dry-run]
#
# Stores gzip-compressed dumps + SHA-256 checksums under ./backups/ and prunes
# local snapshots older than BACKUP_RETENTION_DAYS (default: 14).

set -euo pipefail

DRY_RUN=false
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/timeos-supabase-${TIMESTAMP}.sql.gz"
SHA_FILE="${OUT_FILE}.sha256"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump is required on PATH (install PostgreSQL client tools)." >&2
  exit 1
fi

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "[DRY-RUN] Backup target directory: ${BACKUP_DIR}"
  echo "[DRY-RUN] Output dump path:        ${OUT_FILE}"
  echo "[DRY-RUN] Checksum path:           ${SHA_FILE}"
  echo "[DRY-RUN] Retention window:        ${RETENTION_DAYS} days"
  exit 0
fi

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "ERROR: SUPABASE_DB_URL must be exported (never commit credentials)." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

echo "Creating compressed Supabase PostgreSQL backup -> ${OUT_FILE}"
pg_dump \
  --dbname="${SUPABASE_DB_URL}" \
  --no-owner \
  --no-privileges \
  --clean \
  --if-exists \
  --schema=public \
  | gzip -9 > "${OUT_FILE}"

if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${OUT_FILE}" > "${SHA_FILE}"
elif command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_FILE}" > "${SHA_FILE}"
fi

echo "Backup written: ${OUT_FILE}"
if [[ -f "${SHA_FILE}" ]]; then
  echo "Checksum:       $(cat "${SHA_FILE}")"
fi

echo "Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}..."
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name "timeos-supabase-*.sql.gz" -o -name "timeos-supabase-*.sql.gz.sha256" \) -mtime "+${RETENTION_DAYS}" -delete
echo "Backup completed."
