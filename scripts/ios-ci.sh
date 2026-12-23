#!/usr/bin/env bash
# Runs on GitHub's Mac: builds both iPhone editions and tests them on a virtual iPhone.
set -euo pipefail
root="$PWD"; out="$root/ios-results"; mkdir -p "$out/screenshots"
bash scripts/build-preview.sh apps/ios/build/previewAssets
cd apps/ios
xcodegen generate
xcodebuild -version
phone=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]; runs=sorted((k for k in d if "iOS" in k and d[k]), key=lambda k:[int(x) for x in k.split("iOS-")[1].split("-")])
ps=[p for p in d[runs[-1]] if p["name"].startswith("iPhone")]
print(next((p for p in ps if "Pro" in p["name"] and "Max" not in p["name"]), ps[0])["udid"])')
xcrun simctl boot "$phone" || true   # starts while the app is being built
xcrun simctl bootstatus "$phone" -b
common=(-project Unveiled.xcodeproj -destination "id=$phone" -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO)
run() { name=$1; shift; echo "== $name"; set +e; xcodebuild "$@" > "$out/$name.log" 2>&1; code=$?; set -e; if [ $code != 0 ]; then grep -E "error:|failed|Never true|^Page:|\*\* " "$out/$name.log" | sort -u | head -40; fi; return $code; }

photos() { # copies the pictures a test took out of its result file
  rm -rf /tmp/att; xcrun xcresulttool export attachments --path "$1" --output-path /tmp/att > /dev/null || return 0
  python3 - "$out/screenshots" <<'PY' || true
import json,re,shutil,sys
for t in json.load(open('/tmp/att/manifest.json')):
    for a in t['attachments']:
        m=re.match(r'(\d\d-[a-z-]*[a-z])',a.get('suggestedHumanReadableName',''))
        if m: shutil.copy('/tmp/att/'+a['exportedFileName'],f'{sys.argv[1]}/{m[1]}.png')
PY
}
if [ "${ONLY:-}" = screens ]; then
  run preview test -scheme UnveiledPreview "${common[@]}" -only-testing:PreviewTests -resultBundlePath "$out/preview.xcresult" || bad=1
  photos "$out/preview.xcresult"; exit "${bad:-0}"
fi
# Real touches first. Apple's touch robot waits for a still screen, so the test phone uses the "Reduce Motion" setting.
xcrun simctl spawn "$phone" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
if ! run touch test -scheme UnveiledPreview "${common[@]}" -only-testing:PreviewTouchTests -resultBundlePath "$out/touch.xcresult"; then
  photos "$out/touch.xcresult"; grep -A70 '^STUCK' "$out/touch.log" | cut -c1-160 || true; grep -E "^ +t = " "$out/touch.log" | tail -40; exit 1
fi
photos "$out/touch.xcresult"
run preview test -scheme UnveiledPreview "${common[@]}" -only-testing:PreviewTests -resultBundlePath "$out/preview.xcresult" || bad=1
photos "$out/preview.xcresult"
run store test -scheme Unveiled "${common[@]}" SERVER_URL=http://localhost:8080 -only-testing:StoreTests/StoreTests || bad=1
kill "$(cat /tmp/demo.pid)" || true
run offline test -scheme Unveiled "${common[@]}" SERVER_URL=http://localhost:8080 -only-testing:StoreTests/OfflineTests || bad=1
xcrun simctl launch "$phone" com.evervowweddings.unveiled && sleep 5 && xcrun simctl io "$phone" screenshot "$out/screenshots/07-offline.png" || true

# The version for a real iPhone: must refuse to build without a server, and must carry none of the test settings.
archive=(archive -project Unveiled.xcodeproj -scheme Unveiled -configuration Release -destination generic/platform=iOS -archivePath build/Unveiled.xcarchive CODE_SIGNING_ALLOWED=NO)
if xcodebuild "${archive[@]}" > "$out/refuse.log" 2>&1; then echo "A store build without a server must fail"; exit 1; fi
grep -q "needs the live server" "$out/refuse.log"
run archive "${archive[@]}" SERVER_URL=https://app.example.test || exit 1
appdir=build/Unveiled.xcarchive/Products/Applications/Unveiled.app
test "$(/usr/libexec/PlistBuddy -c 'Print ServerURL' "$appdir/Info.plist")" = https://app.example.test
if /usr/libexec/PlistBuddy -c 'Print NSAppTransportSecurity' "$appdir/Info.plist" 2>/dev/null; then exit 1; fi
test -f "$appdir/PrivacyInfo.xcprivacy"; test ! -e "$appdir/previewAssets"
du -sh "$appdir"
exit "${bad:-0}"
