#!/usr/bin/env bash
# TimeOS Docker Release Rollback Helper
# Usage:
#   ./scripts/rollback-release.sh <target-image-tag> [--dry-run]
#
# Switches TIMEOS_IMAGE_TAG in docker Compose deployment and verifies service healthchecks.
# Note: Schema rollbacks require restoring from a pre-deploy snapshot via restore-supabase.sh.

set -euo pipefail

TARGET_TAG="${1:-}"
DRY_RUN=false
if [[ "${2:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

if [[ -z "${TARGET_TAG}" ]]; then
  echo "Usage: $0 <target-image-tag> [--dry-run]" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker/docker-compose.prod.yml"
ENV_FILE="${ROOT_DIR}/docker/.env.prod"

echo "Rollback plan:"
echo "  Compose file:     ${COMPOSE_FILE}"
echo "  Target image tag: ${TARGET_TAG}"
echo "  Env file:         ${ENV_FILE}"

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "[DRY-RUN] Would run: TIMEOS_IMAGE_TAG=${TARGET_TAG} docker compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} up -d --no-build"
  exit 0
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker CLI not found on PATH." >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Production env file missing at ${ENV_FILE}" >&2
  exit 1
fi

TIMEOS_IMAGE_TAG="${TARGET_TAG}" docker compose \
  -f "${COMPOSE_FILE}" \
  --env-file "${ENV_FILE}" \
  up -d --no-build

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" ps
echo "Rollback to image tag '${TARGET_TAG}' dispatched. Run scripts/smoke-test-deployed.mjs to confirm."
