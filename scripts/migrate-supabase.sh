#!/usr/bin/env bash
# TimeOS Ordered SQL Migration Verifier & Runner
# Usage:
#   ./scripts/migrate-supabase.sh --dry-run
#   SUPABASE_DB_URL="postgresql://..." ./scripts/migrate-supabase.sh --apply-psql
#   ./scripts/migrate-supabase.sh --apply-cli

set -euo pipefail

MODE="${1:---dry-run}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
MIGRATIONS_DIR="${ROOT_DIR}/packages/database/supabase/migrations"

if [[ ! -d "${MIGRATIONS_DIR}" ]]; then
  echo "ERROR: Migrations directory not found: ${MIGRATIONS_DIR}" >&2
  exit 1
fi

FILES=()
while IFS= read -r line; do
  FILES+=("$line")
done < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name "*.sql" | sort)

if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "ERROR: No SQL migration files found in ${MIGRATIONS_DIR}" >&2
  exit 1
fi

echo "Discovered ${#FILES[@]} ordered migration(s) in ${MIGRATIONS_DIR}:"
for f in "${FILES[@]}"; do
  echo "  - $(basename "${f}")"
done

case "${MODE}" in
  --dry-run)
    echo "Dry-run complete. Re-run with --apply-cli (supabase db push) or --apply-psql."
    ;;
  --apply-cli)
    if ! command -v supabase >/dev/null 2>&1; then
      echo "ERROR: supabase CLI is not installed on PATH." >&2
      exit 1
    fi
    supabase db push --workdir "${ROOT_DIR}/packages/database" --remote
    ;;
  --apply-psql)
    if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
      echo "ERROR: SUPABASE_DB_URL must be exported for --apply-psql." >&2
      exit 1
    fi
    if ! command -v psql >/dev/null 2>&1; then
      echo "ERROR: psql is not installed on PATH." >&2
      exit 1
    fi
    for f in "${FILES[@]}"; do
      echo "Applying $(basename "${f}")..."
      psql "${SUPABASE_DB_URL}" -v ON_ERROR_STOP=1 -f "${f}"
    done
    echo "All migrations applied cleanly."
    ;;
  *)
    echo "Usage: $0 [--dry-run | --apply-cli | --apply-psql]" >&2
    exit 1
    ;;
esac
