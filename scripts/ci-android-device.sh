#!/usr/bin/env bash
set -euo pipefail

image='system-images;android-36;google_apis;x86_64'
export ANDROID_SERIAL=emulator-5582
emulator="$ANDROID_HOME/emulator/emulator"
evidence=artifacts/vnext/ci-android
raw="$RUNNER_TEMP/water-emulator.log"
mkdir -p "$evidence"
: > "$raw"
emu_pid=''
stage=setup

mark() {
  stage="$1"
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$stage" | tee -a "$evidence/stages.log"
}

# Keep framework messages from this synthetic AVD. Do not export host paths,
# authentication material, the host environment or unrestricted device logcat.
sanitize() {
  sed -E '/token|jwt|jwk|authorization|private.key|password|cookie/Id; s@(\x1b\[[0-9;]*[[:alpha:]])@@g; s@/(home|tmp|opt|usr/local|run)/[^ ,:\t")]+@<host-path>@g'
}

device_snapshot() {
  adb version
  timeout 5 adb devices -l | awk '/^emulator-[0-9]+[[:space:]]/{print}'
  printf 'boot_completed='
  timeout 5 adb -s "$ANDROID_SERIAL" shell getprop sys.boot_completed
  timeout 5 adb -s "$ANDROID_SERIAL" shell dumpsys webviewupdate | grep -F 'Current WebView package'
}

finish() {
  local result=$?
  trap - EXIT
  set +e
  local process_state=not-started emulator_exit=''
  if [[ -n "$emu_pid" ]]; then
    if kill -0 "$emu_pid" 2>/dev/null; then
      process_state=alive
    else
      process_state=exited
      # wait must run in the launching shell, outside the redaction pipeline.
      wait "$emu_pid"
      emulator_exit=$?
    fi
  fi
  {
    printf 'stage=%s\nexit=%s\n' "$stage" "$result"
    echo "process_before_cleanup=$process_state"
    [[ -z "$emulator_exit" ]] || echo "emulator_exit=$emulator_exit"
    device_snapshot
    df -Pm "$HOME" | awk 'NR==2{print "available_MiB=" $4}'
  } 2>&1 | sanitize > "$evidence/final-state.log"
  sanitize < "$raw" > "$evidence/emulator.log"
  if (( result != 0 )); then
    tail -n 30 "$evidence/emulator.log"
    cat "$evidence/final-state.log"
  fi
  if [[ -n "$emu_pid" ]] && kill -0 "$emu_pid" 2>/dev/null; then
    kill "$emu_pid" 2>/dev/null
    wait "$emu_pid" 2>/dev/null
  fi
  exit "$result"
}
trap finish EXIT

wait_for_device_stage() {
  local target="$1" end=$((SECONDS + 240)) actual=''
  mark "$target"
  while (( SECONDS < end )); do
    if ! kill -0 "$emu_pid" 2>/dev/null; then
      echo "Emulator exited during $target" >&2
      return 1
    fi
    if [[ "$target" == adb-transport ]]; then
      actual=$(timeout 5 adb -s "$ANDROID_SERIAL" get-state 2>/dev/null) || actual=''
      [[ "$actual" == device ]] && return 0
    else
      actual=$(timeout 5 adb -s "$ANDROID_SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') || actual=''
      [[ "$actual" == 1 ]] && return 0
    fi
    sleep 2
  done
  echo "Timed out during $target (last value: ${actual:-unavailable})" >&2
  return 124
}

prepare_kvm() {
  # A hosted runner can reset the device ACL when the last emulator exits.
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
  test -r /dev/kvm && test -w /dev/kvm
  "$emulator" -accel-check
}

mark install-system-image
# A separate push runner received an invalid SDK ZIP before creating any AVD.
# Keep the first failure and retry only SDK provisioning, never device assertions.
install_sdk() {
  local attempt="$1" log="$RUNNER_TEMP/water-sdk-$1.log" result=0
  sdkmanager 'emulator' "$image" > "$log" 2>&1 || result=$?
  {
    printf 'attempt=%s exit=%s\n' "$attempt" "$result"
    tr '\r' '\n' < "$log" | grep -Ei 'Warning:|Error:|Exception:' || true
  } | sanitize | tee -a "$evidence/sdk-install.log"
  return "$result"
}
if ! install_sdk 1; then
  sleep 5
  install_sdk 2
fi
mark create-avd
export ANDROID_AVD_HOME="$RUNNER_TEMP/water-avds"
mkdir -p "$ANDROID_AVD_HOME"
avdmanager create avd -n water-ci -k "$image" --device pixel_5 --path "$ANDROID_AVD_HOME/water-ci.avd" </dev/null
mark verify-avd
{
  [[ -s "$ANDROID_AVD_HOME/water-ci.ini" ]] && echo 'descriptor=present' || echo 'descriptor=missing'
  [[ -s "$ANDROID_AVD_HOME/water-ci.avd/config.ini" ]] && echo 'hardware_config=present' || echo 'hardware_config=missing'
  "$emulator" -list-avds
} | sanitize | tee "$evidence/avd-discovery.log"
test -s "$ANDROID_AVD_HOME/water-ci.ini"
test -s "$ANDROID_AVD_HOME/water-ci.avd/config.ini"
grep -Fxq water-ci "$evidence/avd-discovery.log"
prepare_kvm
{
  echo "checkout=$(git rev-parse HEAD) image=$image serial=$ANDROID_SERIAL"
  printf 'emulator_revision='; sed -n 's/^Pkg.Revision *= *//p' "$ANDROID_HOME/emulator/source.properties"
  printf 'image_revision='; sed -n 's/^Pkg.Revision *= *//p' "$ANDROID_HOME/system-images/android-36/google_apis/x86_64/source.properties"
  adb version
  df -Pm "$HOME" | awk 'NR==2{print "available_MiB=" $4}'
  echo "launch=-avd water-ci -port 5582 -no-window -no-snapshot -no-audio -gpu swiftshader_indirect"
} 2>&1 | sanitize | tee "$evidence/environment.log"

mark launch
"$emulator" -avd water-ci -port 5582 -no-window -no-snapshot -no-audio -gpu swiftshader_indirect >"$raw" 2>&1 &
emu_pid=$!
wait_for_device_stage adb-transport
wait_for_device_stage android-boot
device_snapshot 2>&1 | sanitize > "$evidence/booted.log"
mark build-vnext
apk=android/app/build/outputs/apk/debug/app-debug.apk
old_apk="$RUNNER_TEMP/v3-dev.apk"
cp "$apk" "$old_apk"
npm run build:apk:vnext
node scripts/verify-dev-identity.mjs android/app/build/outputs/apk/debug/output-metadata.json
signer() {
  "$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs "$1" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p'
}
old_signer=$(signer "$old_apk")
new_signer=$(signer "$apk")
[[ -n "$old_signer" && "$new_signer" == "$old_signer" ]]
jq -n --arg source "$(git rev-parse HEAD)" --arg run "$GITHUB_RUN_ID" --arg signer "$new_signer" \
  --arg v3 "$(sha256sum "$old_apk" | cut -d' ' -f1)" --arg vnext "$(sha256sum "$apk" | cut -d' ' -f1)" \
  '{sourceCommit:$source,runId:$run,debugSignerSha256:$signer,v3Flavor:{file:"v3-dev.apk",sha256:$v3},vnext:{file:"app-debug.apk",sha256:$vnext}}' > "$evidence/apks.json"
jq -c . "$evidence/apks.json"
mark instrumentation
node scripts/android-build.mjs :app:testDebugUnitTest --rerun :app:connectedDebugAndroidTest --rerun -PwaterVersionCode=400 -PwaterVersionName=4.0.0-dev.1
mark build-pre-rhythm-upgrade-fixture
baseline=cf96a55492d7c61966016ba695f839412ac74d22
baseline_dir=$(mktemp -d "$RUNNER_TEMP/pre-rhythm-XXXXXX")
git fetch --no-tags --depth=1 origin "$baseline"
git archive "$baseline" | tar -x -C "$baseline_dir"
(
  cd "$baseline_dir"
  npm ci --prefer-offline
  mkdir -p public/models
  cp -R "$GITHUB_WORKSPACE/public/models/movenet" public/models/
  npm run assets:pose
  chmod +x android/gradlew
  npm run build:apk
)
baseline_apk="$baseline_dir/android/app/build/outputs/apk/debug/app-debug.apk"
test "$(signer "$baseline_apk")" = "$new_signer"
jq -n --arg source "$baseline" --arg sha "$(sha256sum "$baseline_apk" | cut -d' ' -f1)" '{source:$source,sha256:$sha}' > "$evidence/rhythm-upgrade-source.json"
jq -c . "$evidence/rhythm-upgrade-source.json"
mark upgrade-and-offline-restart
node scripts/smoke-android.mjs "$ANDROID_SERIAL" artifacts/vnext/native "$old_apk" "$apk" "$baseline_apk"
mark core08-export
node scripts/core08-android-files.mjs source "$ANDROID_SERIAL" "$evidence" "$RUNNER_TEMP/core08-transfer"
mark core07-export
node scripts/core08-android-files.mjs source-plans "$ANDROID_SERIAL" "$evidence" "$RUNNER_TEMP/core08-transfer"
# Separate disposable CI disks preserve all previous files; local AVDs are never used.
boot_guest() {
  local name="$1" port="$2" previous="$3"
  adb -s "$ANDROID_SERIAL" emu kill
  wait "$emu_pid" || true
  emu_pid=''
  sanitize < "$raw" > "$evidence/$previous-emulator.log"
  raw="$RUNNER_TEMP/water-$name.log"
  avdmanager create avd -n "$name" -k "$image" --device pixel_5 --path "$ANDROID_AVD_HOME/$name.avd" </dev/null
  export ANDROID_SERIAL="emulator-$port"
  mark "$name-acceleration"
  prepare_kvm > "$evidence/$name-acceleration.log"
  "$emulator" -avd "$name" -port "$port" -no-window -no-snapshot -no-audio -gpu swiftshader_indirect >"$raw" 2>&1 &
  emu_pid=$!
  wait_for_device_stage adb-transport
  wait_for_device_stage android-boot
  adb -s "$ANDROID_SERIAL" install "$apk"
}
mark core08-independent-avd
boot_guest water-core08-target 5584 source
mark core02-fresh-guest
node scripts/core02-android.mjs fresh "$ANDROID_SERIAL" "$evidence"
mark core08-import
node scripts/core08-android-files.mjs target "$ANDROID_SERIAL" "$evidence" "$RUNNER_TEMP/core08-transfer"
mark core02-saved-restart
node scripts/core02-android.mjs saved "$ANDROID_SERIAL" "$evidence"
mark core07-independent-avd
boot_guest water-core07-target 5586 core08-target
mark core07-native-cancel-and-files
node scripts/core08-android-files.mjs target-plans "$ANDROID_SERIAL" "$evidence" "$RUNNER_TEMP/core08-transfer"
mark complete
