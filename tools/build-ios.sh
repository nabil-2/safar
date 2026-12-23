#!/bin/bash
# Called after "cap sync ios". This makes a device IPA for personal signing.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/mobile-out"
mkdir -p "$out"
work=$(mktemp -d "${TMPDIR:-/tmp}/safar-device.XXXXXX")
trap 'python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$work"' EXIT
version=$(node -p "require('./package.json').version")
archive="$out/Safar-$version.ipa"
app="$work/derived/Build/Products/Release-iphoneos/App.app"
xcodebuild -version
xcodebuild -project ios/App/App.xcodeproj -scheme App \
    -configuration Release -destination 'generic/platform=iOS' -sdk iphoneos \
    -derivedDataPath "$work/derived" -quiet \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
plutil -lint "$app/Info.plist" "$app/PrivacyInfo.xcprivacy"
python3 - "$app" "$version" <<'PY'
import sys, plistlib, subprocess, pathlib
app = pathlib.Path(sys.argv[1])
info = plistlib.loads((app / 'Info.plist').read_bytes())
assert info['CFBundleIdentifier'] == 'io.github.nabil2.safar'
assert info['CFBundleShortVersionString'] == sys.argv[2]
assert set(info['UIDeviceFamily']) == {1, 2}
assert info['CFBundleSupportedPlatforms'] == ['iPhoneOS']
subprocess.run(['lipo', app / info['CFBundleExecutable'], '-verify_arch', 'arm64'], check=True)
for path in ('index.html', 'data/flights/0.bin', 'data/flights/07/0.bin', 'data/times/0.bin', 'data/surface.bin'):
    assert (app / 'public' / path).stat().st_size > 0, path
print('Verified Safar', sys.argv[2], 'for iPhone and iPad, iOS', info['MinimumOSVersion'], 'and later')
PY
mkdir "$work/Payload"
ditto "$app" "$work/Payload/Safar.app"
(cd "$work" && ditto -c -k --norsrc --keepParent Payload Safar.ipa)
mv "$work/Safar.ipa" "$archive"
unzip -tq "$archive"
shasum -a 256 "$archive"
