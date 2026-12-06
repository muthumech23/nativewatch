#!/usr/bin/env bash
# Build and run the NativeWatch iOS / Android apps. Use through npm scripts (see README "Native apps").
# Env overrides: API_BASE (server the app talks to), IOS_TARGET (simulator/device id), ANDROID_TARGET (AVD name or serial),
#                IOS_SIM_NAME (default "iPhone 17 Pro"), ANDROID_AVD (default: first AVD), SERVER_PORT (default 8787).
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${SERVER_PORT:-8787}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
STUDIO_JDK="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
if [ -x "$STUDIO_JDK/bin/java" ]; then export JAVA_HOME="$STUDIO_JDK"; fi
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
lan_ip() { ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true; }

# build_web <platform> <api_base> <dev:0|1>  — build the web app for the app shell and copy it into the native project.
build_web() {
  local platform="$1" api="$2" dev="$3"
  say "Building web app for $platform (server: $api)"
  VITE_API_BASE="$api" npm run build --silent
  CAP_DEV="$dev" npx cap sync "$platform"
}

need_server_note() { echo "   Make sure the server is running:  npm run dev:server   (port $PORT)"; }

cmd="${1:-help}"
case "$cmd" in
  doctor)
    say "Checking this Mac"
    command -v xcodebuild >/dev/null && xcodebuild -version | head -1 || echo "MISSING: Xcode"
    command -v pod >/dev/null && echo "CocoaPods: $(pod --version)" || echo "MISSING: CocoaPods (brew install cocoapods)"
    [ -x "$JAVA_HOME/bin/java" ] && echo "Java: $("$JAVA_HOME/bin/java" -version 2>&1 | head -1)" || echo "MISSING: JDK 17+ (install Android Studio)"
    command -v adb >/dev/null && echo "adb: $(adb version | head -1)" || echo "MISSING: adb (Android SDK platform-tools)"
    echo "Android AVDs: $(emulator -list-avds 2>/dev/null | tr '\n' ' ')"
    echo "Connected Android devices:"; adb devices 2>/dev/null | tail -n +2 | sed 's/^/   /'
    echo "LAN IP (for a physical iPhone): $(lan_ip)"
    ;;

  ios-sim)
    api="${API_BASE:-http://localhost:$PORT}"
    build_web ios "$api" 1
    name="${IOS_SIM_NAME:-iPhone 17 Pro}"
    target="${IOS_TARGET:-$(xcrun simctl list devices available | grep -F "$name (" | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')}"
    [ -n "$target" ] || die "No simulator named '$name'. Run: npm run ios:targets"
    say "Running on iOS Simulator $name"; need_server_note
    npx cap run ios --target "$target"
    ;;

  ios-device)
    ip="$(lan_ip)"; api="${API_BASE:-http://$ip:$PORT}"
    [ -n "${API_BASE:-}" ] || [ -n "$ip" ] || die "Could not find this Mac's Wi-Fi address. Set API_BASE=http://<address>:$PORT"
    build_web ios "$api" 1
    say "Running on a connected iPhone (unlock it, trust this Mac, enable Developer Mode)"; need_server_note
    echo "   The iPhone must be on the same Wi-Fi as this Mac. First time: open Xcode (npm run ios:open) and pick your Team under Signing."
    if [ -n "${IOS_TARGET:-}" ]; then npx cap run ios --target "$IOS_TARGET"; else npx cap run ios; fi
    ;;

  ios-targets) npx cap run ios --list ;;
  ios-open) npx cap open ios ;;

  android-emu)
    api="${API_BASE:-http://10.0.2.2:$PORT}"   # 10.0.2.2 is the emulator's name for this Mac
    build_web android "$api" 1
    avd="${ANDROID_AVD:-$(emulator -list-avds | head -1)}"
    [ -n "$avd" ] || die "No Android emulator found. Create one in Android Studio > Device Manager."
    say "Running on Android emulator $avd"; need_server_note
    npx cap run android --target "${ANDROID_TARGET:-$avd}"
    ;;

  android-device)
    serial="${ANDROID_TARGET:-$(adb devices | awk 'NR>1 && $2=="device" && $1 !~ /^emulator/ {print $1; exit}')}"
    [ -n "$serial" ] || die "No Android phone found. Plug it in, enable Developer options > USB debugging, accept the prompt. (adb devices)"
    adb -s "$serial" reverse "tcp:$PORT" "tcp:$PORT" >/dev/null   # phone's localhost:PORT -> this Mac, over USB
    api="${API_BASE:-http://localhost:$PORT}"
    build_web android "$api" 1
    say "Running on Android phone $serial"; need_server_note
    npx cap run android --target "$serial"
    ;;

  android-targets) npx cap run android --list ;;
  android-open) npx cap open android ;;

  android-apk)
    # Debug .apk you can install on any Android phone (no store needed).
    ip="$(lan_ip)"; api="${API_BASE:-http://$ip:$PORT}"
    [ -n "${API_BASE:-}" ] || echo "NOTE: API_BASE not set, so the app will talk to $api (only works on your Wi-Fi while the server runs). For a public server: API_BASE=https://your-server npm run android:apk"
    dev=1; case "$api" in https://*) dev=0 ;; esac
    build_web android "$api" "$dev"
    say "Building debug APK"
    (cd android && ./gradlew assembleDebug)
    mkdir -p release && cp android/app/build/outputs/apk/debug/app-debug.apk release/NativeWatch-debug.apk
    say "Done: release/NativeWatch-debug.apk"
    echo "   Install on a plugged-in phone:  adb install -r release/NativeWatch-debug.apk"
    echo "   Or send the file to the phone and open it (allow 'install unknown apps')."
    ;;

  android-aab)
    # Play Store bundle. Needs an https API. Signing is set up in the store-release phase.
    [ -n "${API_BASE:-}" ] || die "Set API_BASE to your public https server, e.g. API_BASE=https://nativewatch.example.org npm run android:aab"
    case "$API_BASE" in https://*) ;; *) die "API_BASE must start with https:// for a store build." ;; esac
    build_web android "$API_BASE" 0
    say "Building release bundle (.aab)"
    (cd android && ./gradlew bundleRelease)
    mkdir -p release && cp android/app/build/outputs/bundle/release/app-release*.aab release/ 2>/dev/null || true
    ls release/*.aab
    ;;

  *)
    echo "Usage: native.sh doctor | ios-sim | ios-device | ios-targets | ios-open | android-emu | android-device | android-targets | android-open | android-apk | android-aab"
    ;;
esac
