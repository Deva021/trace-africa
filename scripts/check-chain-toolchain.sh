#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# shellcheck disable=SC1091
source toolchains/solana.env
if command -v rustc >/dev/null; then rustc --version; else echo 'Rust not installed (required for Task 1.6)'; fi
if command -v anchor >/dev/null; then
 anchor --version
 [[ "$(anchor --version)" == *"${ANCHOR_VERSION}"* ]] || { echo "Expected Anchor ${ANCHOR_VERSION}" >&2; exit 1; }
else echo 'Anchor not installed (required for Task 1.6)'; fi
if command -v solana >/dev/null; then
 solana --version
 [[ "$(solana --version)" == *"${SOLANA_VERSION}"* ]] || { echo "Expected Solana CLI ${SOLANA_VERSION}" >&2; exit 1; }
else echo 'Solana CLI not installed (required for Task 1.6)'; fi
