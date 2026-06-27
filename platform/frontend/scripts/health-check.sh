#!/usr/bin/env bash
# Smoke-test the dev server. Exit 1 if any route is not HTTP 200.
set -euo pipefail

PORT="${PORT:-3000}"
BASE="http://localhost:${PORT}"
FAILED=0

check() {
  local path="$1"
  local name="$2"
  local code
  code=$(curl -s -o /dev/null -w "%{http_code}" "${BASE}${path}" 2>/dev/null || echo "000")

  if [ "$code" = "200" ]; then
    echo "OK   ${name} (${path})"
  else
    echo "FAIL ${name} (${path}): HTTP ${code}"
    FAILED=1
  fi
}

if ! curl -s --connect-timeout 2 "${BASE}/" >/dev/null 2>&1; then
  echo "FAIL Dev server not reachable at ${BASE}"
  echo "     Start with: cd platform/frontend && npm run dev"
  exit 1
fi

check "/api/health" "Health API"
check "/" "Home"
check "/queue" "Queue"
check "/leaderboard" "Leaderboard"
check "/rules" "Rules"

if [ "$FAILED" -ne 0 ]; then
  echo ""
  echo "Health check failed."
  exit 1
fi

echo ""
echo "Public routes healthy on port ${PORT}"
