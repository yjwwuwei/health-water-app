#!/usr/bin/env bash
set -euo pipefail
image='system-images;android-36;google_apis;x86_64'
sdkmanager 'emulator' "$image"
echo no | avdmanager create avd -n water-ci -k "$image"
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
export ANDROID_SERIAL=emulator-5582
"$ANDROID_HOME/emulator/emulator" -avd water-ci -port 5582 -no-window -no-snapshot -no-audio -gpu swiftshader_indirect >"$RUNNER_TEMP/water-emulator.log" 2>&1 &
emulator_pid=$!
trap 'kill "$emulator_pid" 2>/dev/null || true' EXIT
timeout 240 adb -s "$ANDROID_SERIAL" wait-for-device
timeout 240 bash -c 'until [[ "$(adb -s "$ANDROID_SERIAL" shell getprop sys.boot_completed | tr -d "\r")" == 1 ]]; do sleep 2; done'
cp android/app/build/outputs/apk/debug/app-debug.apk "$RUNNER_TEMP/v3-dev.apk"
npm run build:apk:vnext
node scripts/android-build.mjs :app:testDebugUnitTest --rerun :app:connectedDebugAndroidTest -PwaterVersionCode=400 -PwaterVersionName=4.0.0-dev.1
node scripts/smoke-android.mjs "$ANDROID_SERIAL" artifacts/vnext/native "$RUNNER_TEMP/v3-dev.apk" android/app/build/outputs/apk/debug/app-debug.apk
