#!/bin/bash
# Keep the simulator-only harness out of the signed or unsigned device app.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/mobile-out"
mkdir -p "$out"
work=$(mktemp -d "${TMPDIR:-/tmp}/safar-simulator.XXXXXX")
trap 'python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$work"' EXIT
xcodebuild -project ios/App/App.xcodeproj -scheme App \
    -configuration Debug -destination 'generic/platform=iOS Simulator' -sdk iphonesimulator \
    -derivedDataPath "$work/derived" -quiet ONLY_ACTIVE_ARCH=NO build
app="$work/derived/Build/Products/Debug-iphonesimulator/App.app"
cp tests/mobile/offline.js "$app/public/smoke.js"
python3 - "$app/public/index.html" <<'PY'
from pathlib import Path
import sys
page = Path(sys.argv[1])
# Block all network requests. Documents, assets and worker code are in the bundle.
probe = """<meta http-equiv="Content-Security-Policy" content="connect-src capacitor: blob: data:; img-src capacitor: blob: data:; font-src capacitor: data:">
<script src="./smoke.js"></script>"""
page.write_text(page.read_text().replace('<head>', '<head>' + probe))
PY
codesign --force --sign - "$app"
xcrun simctl list devices available --json > "$work/devices.json"
bundle=io.github.nabil2.safar
test_device() (
    set -e
    local kind="$1"
    local id container step
    id=$(python3 - "$work/devices.json" "$kind" <<'PY'
import json, os, subprocess, sys
runtimes = json.load(open(sys.argv[1]))['devices']
for key in sorted(runtimes, reverse=True):
    if '.iOS-' not in key: continue
    devices = [d for d in runtimes[key] if d['name'].startswith(sys.argv[2])]
    if devices:
        device = devices[0]
        print(key, device['name'], file=sys.stderr)
        if os.getenv('GITHUB_ACTIONS') == 'true':
            print(device['udid'])
        else:
            # Keep any existing local installation and its trips untouched.
            print(subprocess.check_output(['xcrun', 'simctl', 'create', 'Safar ' + sys.argv[2],
                                           device['deviceTypeIdentifier'], key], text=True).strip())
        break
else:
    raise RuntimeError('No available iOS simulator for ' + sys.argv[2])
PY
)
    cleanup_device() {
        xcrun simctl shutdown "$id" >/dev/null 2>&1 || true
        if [[ "${GITHUB_ACTIONS:-}" != true ]]; then xcrun simctl delete "$id"; fi
    }
    trap cleanup_device EXIT
    xcrun simctl bootstatus "$id" -b
    xcrun simctl install "$id" "$app"
    container=$(xcrun simctl get_app_container "$id" "$bundle" data)
    xcrun simctl launch "$id" "$bundle"
    for step in today journey restored; do
        for ((i=0;i<150;i++)); do
            if [[ -s "$container/Documents/error.json" || -s "$container/Documents/$step.json" ]]; then break; fi
            sleep 1
        done
        xcrun simctl io "$id" screenshot "$out/$kind-$step.png"
        if [[ -s "$container/Documents/error.json" ]]; then
            cp "$container/Documents/error.json" "$out/$kind-error.json"
            cat "$out/$kind-error.json"
            return 1
        fi
        if [[ ! -s "$container/Documents/$step.json" ]]; then
            echo "Timeout during $kind $step"
            xcrun simctl spawn "$id" log show --last 2m --predicate 'process == "App"' --style compact | tail -80
            return 1
        fi
        cp "$container/Documents/$step.json" "$out/$kind-$step.json"
        cat "$out/$kind-$step.json"
        echo
        touch "$container/Documents/$step.done"
        if [[ "$step" == journey ]]; then
            xcrun simctl terminate "$id" "$bundle"
            xcrun simctl launch "$id" "$bundle"
        fi
    done
)
set +e
test_device iPhone
phone=$?
test_device iPad
tablet=$?
exit $((phone || tablet))
