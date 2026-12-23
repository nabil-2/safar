#!/usr/bin/env bash
# Sign a local release with a pre-existing, password-protected keystore.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SAFAR_KEYSTORE:?Set SAFAR_KEYSTORE to the path of a local signing keystore}"
: "${SAFAR_PASSWORD_FILE:?Set SAFAR_PASSWORD_FILE to the keystore password file path}"
test -r "$SAFAR_KEYSTORE" && test -r "$SAFAR_PASSWORD_FILE" || {
    echo 'Missing signing file' >&2
    exit 1
}
src="${1:-android/app/build/outputs/apk/release/app-release-unsigned.apk}"
version=$(node -p "require('./package.json').version")
target="mobile-out/Safar-$version.apk"
mkdir -p mobile-out
zipalign -c -P 16 4 "$src"
apksigner sign --ks "$SAFAR_KEYSTORE" --ks-key-alias "${SAFAR_ALIAS:-safar}" \
    --ks-pass "file:$SAFAR_PASSWORD_FILE" --v4-signing-enabled false \
    --out "$target" "$src"
apksigner verify --verbose --print-certs "$target"
zipalign -c -P 16 4 "$target"
printf 'Signed %s\n' "$target"
