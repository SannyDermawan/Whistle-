#!/usr/bin/env bash
# Build, test and deploy the Anchor program inside WSL/Linux.
# Usage: bash scripts/program.sh [build|test|deploy]
#   deploy uses $WALLET (default ~/.config/solana/whistle-authority.json) and $RPC (default devnet).
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)/anchor"
WORK="$HOME/whistle-build"
mkdir -p "$WORK"
rsync -a --delete --exclude target --exclude keys "$SRC/" "$WORK/"
mkdir -p "$WORK/target/deploy"
if [ -f "$SRC/keys/whistle-program-keypair.json" ]; then
  cp "$SRC/keys/whistle-program-keypair.json" "$WORK/target/deploy/whistle-keypair.json"
fi
cd "$WORK"

build() {
  # SBPF v0 for the LiteSVM tests. Devnet rejects new v0-v2 deployments (SIMD-0500), so deploy builds v3.
  cargo build-sbf --manifest-path programs/whistle/Cargo.toml --arch "${ARCH:-v0}"
  anchor idl build -p whistle -o target/idl/whistle.json 2>/dev/null || echo "(idl build skipped)"
}

case "${1:-test}" in
  build) build ;;
  test) build && cargo test -p whistle -- --test-threads=4 ;;
  deploy)
    ARCH=v3 build
    solana program deploy target/deploy/whistle.so \
      --program-id target/deploy/whistle-keypair.json \
      --url "${RPC:-devnet}" \
      --keypair "${WALLET:-$HOME/.config/solana/whistle-authority.json}"
    ;;
esac

mkdir -p "$SRC/build"
cp target/deploy/whistle.so "$SRC/build/" 2>/dev/null || true
cp target/idl/whistle.json "$SRC/build/" 2>/dev/null || true
