#!/usr/bin/env bash
# Pre-ship + optional health, then push and open a PR to main.
set -euo pipefail

REPO=$(git -C "$(dirname "$0")/../../.." rev-parse --show-toplevel)
cd "$REPO/platform/frontend"

BRANCH=$(git -C "$REPO" branch --show-current)
if [ "$BRANCH" = "main" ]; then
  echo "You are on main. Create a feature branch first: npm run feature -- LR-NNN-name"
  exit 1
fi

if ! git -C "$REPO" diff --quiet || ! git -C "$REPO" diff --cached --quiet; then
  echo "Uncommitted changes. Commit first, then re-run npm run open-pr"
  exit 1
fi

echo "→ pre-ship (lint, test, typecheck, build)"
npm run pre-ship

echo ""
echo "→ health (localhost smoke test)"
PORT="${PORT:-3000}"
if curl -s --connect-timeout 2 "http://localhost:${PORT}/" >/dev/null 2>&1; then
  npm run health
else
  echo "SKIP health — dev server not running at http://localhost:${PORT}"
fi

echo ""
git -C "$REPO" push -u origin HEAD

TITLE=$(git -C "$REPO" log -1 --pretty=format:%s)
gh pr create --base main --head "$BRANCH" --title "$TITLE" --fill 2>/dev/null || \
  gh pr view --web 2>/dev/null || echo "Push done — open PR manually on GitHub"

echo ""
echo "Wait for CI green → merge when user approves → deploy when user asks"
