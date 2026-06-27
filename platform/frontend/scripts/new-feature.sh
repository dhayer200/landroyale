#!/usr/bin/env bash
# Start a feature branch. Usage: npm run feature -- LR-012-short-name
set -euo pipefail

NAME="${1:-}"
if [ -z "$NAME" ]; then
  echo "Usage: npm run feature -- LR-012-short-name"
  exit 1
fi

SLUG=$(echo "$NAME" | tr ' ' '-' | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]//g')
BRANCH="feature/${SLUG}"

REPO=$(git -C "$(dirname "$0")/../../.." rev-parse --show-toplevel)
cd "$REPO"

git fetch origin main 2>/dev/null || true
git checkout main 2>/dev/null || git checkout -b main
git pull origin main 2>/dev/null || true
git checkout -b "$BRANCH"

echo ""
echo "Branch: $BRANCH"
echo "Next: ticket → change → npm test → npm run pre-ship → commit (if asked) → npm run open-pr (if asked)"
