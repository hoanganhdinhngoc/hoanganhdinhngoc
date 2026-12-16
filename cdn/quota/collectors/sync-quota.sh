#!/usr/bin/env bash
set -euo pipefail

# Standalone collector for Google Antigravity Pro -> Cloudflare KV
# Load credentials from ~/.quota-sync.env if present
ENV_FILE="${QUOTA_ENV_FILE:-$HOME/.quota-sync.env}"
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"

API_URL="${QUOTA_API_URL:-https://hoanganhdinhngoc.io.vn/api/quota}"
SYNC_SECRET="${QUOTA_SYNC_SECRET:-}"

if [ -z "$SYNC_SECRET" ]; then
  echo "[$(date -Is)] ERROR: QUOTA_SYNC_SECRET is not set (checked $ENV_FILE)" >&2
  exit 1
fi

if ! command -v agy >/dev/null 2>&1; then
  echo "[$(date -Is)] ERROR: 'agy' CLI not found in PATH" >&2
  exit 1
fi

RAW_JSON="$(agy usage --json)"
if [ -z "$RAW_JSON" ]; then
  echo "[$(date -Is)] ERROR: 'agy usage --json' returned empty output" >&2
  exit 1
fi

RESP="$(curl -fsS -X POST "$API_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $SYNC_SECRET" \
  --data-binary "$RAW_JSON")"

echo "[$(date -Is)] OK: $RESP"
