#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
EXPECTED_NODE="$(cat .nvmrc)"
EXPECTED_NPM="$(node -p 'require("./package.json").packageManager.split("@")[1]' 2>/dev/null || echo '11.6.2')"
if command -v nvm >/dev/null 2>&1; then
  nvm install "$EXPECTED_NODE"
  nvm use "$EXPECTED_NODE"
elif [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck source=/dev/null
  source "$HOME/.nvm/nvm.sh"
  nvm install "$EXPECTED_NODE"
  nvm use "$EXPECTED_NODE"
fi
if ! command -v node >/dev/null || [[ "$(node -v)" != "v${EXPECTED_NODE}" ]]; then
  echo "Requires Node $EXPECTED_NODE. Install nvm and rerun. See README." >&2
  exit 1
fi
if [[ "$(npm --version)" != "$EXPECTED_NPM" ]]; then
  echo "Installing pinned npm $EXPECTED_NPM under current Node via npm..."
  npm install -g "npm@$EXPECTED_NPM"
fi
if [[ ! -f package-lock.json ]]; then
  echo "Missing package-lock.json: the first developer must run npm install --package-lock-only and commit it alongside the manifests." >&2
  exit 1
fi
npm ci
[[ -f apps/web/.env.local ]] || cp apps/web/.env.example apps/web/.env.local
npm run check
printf '
TraceAfrica dependencies installed. Run: npm run dev
'
