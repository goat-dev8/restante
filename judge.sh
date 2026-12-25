#!/usr/bin/env bash
# Everything that the README says, checked from the start: the contracts, their build, the page, and the network.
#
#   ./judge.sh            all of it, about five minutes the first time
#   ./judge.sh quick      without Rust: the page and the network, about a minute
cd "$(dirname "$0")" || exit 1
quick=$1
out=()
step() {
  local what=$1 from=$SECONDS
  shift
  printf '\n\033[1m== %s\033[0m\n' "$what"
  if "$@"; then out+=("ok   $what, $((SECONDS - from)) s"); else out+=("NO   $what"); fi
}

contracts() { (cd contracts && cargo test --quiet); }
same() {
  (
    cd contracts && stellar contract build >/dev/null 2>&1 || exit 1
    for c in clerk counter pobox invoice card porter; do
      h=$(sha256sum "target/wasm32v1-none/release/$c.wasm" | cut -d' ' -f1)
      grep -q "$h" ../site/src/deployments.json && echo "$c ${h:0:16}… is what runs" || { echo "$c is NOT what runs"; exit 1; }
    done
  )
}
install() { (cd site && { [ -d node_modules ] || npm ci --no-audit --no-fund; }); }

if [ "$quick" != quick ]; then
  if command -v cargo >/dev/null; then step 'The contracts pass their tests' contracts; else out+=('--   Rust is not here, so the contracts were not tested'); fi
  if command -v stellar >/dev/null; then step 'Built here, they are byte for byte what runs on Stellar' same; else out+=('--   stellar-cli is not here, so the contracts were not built'); fi
fi
step 'The page installs' install
step 'The page passes its tests' npm --prefix site test --silent
step 'The network says what the README says' npm --prefix site run --silent verify

printf '\n\033[1mIn short\033[0m\n'
printf '  %s\n' "${out[@]}"
case "${out[*]}" in *'NO   '*) exit 1 ;; esac
