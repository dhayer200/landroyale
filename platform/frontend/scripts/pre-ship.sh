#!/usr/bin/env bash
# Run before every push / PR. Same checks as CI.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

echo "→ lint"
npm run lint

echo "→ test"
npm test

echo "→ typecheck"
npm run typecheck

echo "→ build"
NEXT_PUBLIC_WS_URL="${NEXT_PUBLIC_WS_URL:-wss://landroyale.com}" \
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:-pk_test_placeholder}" \
CLERK_SECRET_KEY="${CLERK_SECRET_KEY:-sk_test_placeholder}" \
DATABASE_URL="${DATABASE_URL:-postgresql://placeholder:placeholder@localhost:5432/landroyale}" \
npm run build

echo ""
echo "pre-ship passed — safe to push and open a PR"
