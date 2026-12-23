#!/usr/bin/env bash
# Runs on GitHub's test machine once the virtual phone is on: installs both editions and tests them.
set -euxo pipefail
out=apps/android/app/build/outputs/apk; pkg=com.evervowweddings.unveiled; shots="$PWD/shots"; mkdir -p "$shots"
adb wait-for-device
adb shell settings put global window_animation_scale 0
# The virtual phone's own apps sometimes freeze; their pop-ups must not cover ours. A crash in our app still fails the test.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS || true
run() { # package
  adb shell am instrument -w "$1.test/androidx.test.runner.AndroidJUnitRunner" | tee "/tmp/$1.txt"
  adb logcat -d -s chromium:E AndroidRuntime:E | tail -40 || true
  grep -q '^OK (' "/tmp/$1.txt"
}
adb install -r "$out/preview/debug/app-preview-debug.apk"
adb install -r "$out/androidTest/preview/debug/app-preview-debug-androidTest.apk"
ok=0; run "$pkg.preview" || ok=1
adb pull "/sdcard/Android/data/$pkg.preview/files/shots/." "$shots/" || true
test $ok = 0
adb install -r "$out/store/debug/app-store-debug.apk"
adb install -r "$out/androidTest/store/debug/app-store-debug-androidTest.apk"
run "$pkg"
# With the server gone, the app says so instead of showing a blank or browser error page.
kill "$(cat /tmp/demo.pid)" || true
adb shell pm clear "$pkg"
adb shell am start -W -n "$pkg/.MainActivity"
sleep 8
adb shell uiautomator dump /sdcard/ui.xml && adb shell cat /sdcard/ui.xml | grep -q 'Try again'
