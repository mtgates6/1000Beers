#!/usr/bin/env bash
#
# Installs a pre-commit hook that blocks obvious secrets from being committed.
#
#   ./scripts/install-hooks.sh
#
# Worth two minutes: a service_role key in a public repo gives anyone full
# read/write/delete on the database and storage, and rotating it afterwards is
# the only real remedy.

set -euo pipefail

HOOK_DIR="$(git rev-parse --git-dir)/hooks"
mkdir -p "$HOOK_DIR"

cat > "$HOOK_DIR/pre-commit" <<'HOOK'
#!/usr/bin/env bash
# Blocks commits containing credential-shaped strings. Bypass with --no-verify
# if you are certain (e.g. committing a deliberate example token).
set -uo pipefail

staged=$(git diff --cached --name-only --diff-filter=ACM)
[ -z "$staged" ] && exit 0

fail=0

for file in $staged; do
  [ -f "$file" ] || continue

  # Skip this repo's own documentation of what a secret looks like.
  case "$file" in
    scripts/install-hooks.sh) continue ;;
  esac

  added=$(git diff --cached -U0 -- "$file" | grep '^+' | grep -v '^+++' || true)
  [ -z "$added" ] && continue

  # A JWT: three base64url segments. Covers Supabase anon and service_role keys.
  if printf '%s' "$added" | grep -Eq 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'; then
    echo "BLOCKED  $file contains a JWT-shaped string (Supabase key?)."
    fail=1
  fi

  # Any *_KEY / *_SECRET / *_TOKEN / *_PASSCODE assigned a non-empty value in a
  # tracked env template. .env.local is gitignored and never reaches here.
  case "$file" in
    *.env|.env.*|*.env.example)
      if printf '%s' "$added" \
        | grep -Eq '^\+[A-Z_]*(KEY|SECRET|TOKEN|PASSCODE|PASSWORD)[A-Z_]*=[^[:space:]]'; then
        echo "BLOCKED  $file assigns a real value to a secret variable."
        echo "         Templates must keep the right-hand side empty."
        fail=1
      fi
      ;;
  esac
done

if [ "$fail" -ne 0 ]; then
  cat <<'MSG'

Commit stopped. Put real values in .env.local (gitignored) instead.
If this is a false positive:  git commit --no-verify
MSG
  exit 1
fi

exit 0
HOOK

chmod +x "$HOOK_DIR/pre-commit"
echo "Installed pre-commit hook at $HOOK_DIR/pre-commit"
