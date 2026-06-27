#!/usr/bin/env bash
# Block accidental direct pushes to main.
set -euo pipefail

REPO=$(git -C "$(dirname "$0")/../../.." rev-parse --show-toplevel)
HOOKS_DIR=$(git -C "$REPO" rev-parse --git-dir)/hooks
mkdir -p "$HOOKS_DIR"

cat > "$HOOKS_DIR/pre-push" <<'EOF'
#!/bin/sh
while read local_ref local_sha remote_ref remote_sha; do
  case "$remote_ref" in
    refs/heads/main)
      echo ""
      echo "Blocked: direct push to main."
      echo "Use: cd platform/frontend && npm run feature -- LR-NNN-name"
      exit 1
      ;;
  esac
done
exit 0
EOF

chmod +x "$HOOKS_DIR/pre-push"
echo "Installed pre-push hook (blocks direct pushes to main)."
