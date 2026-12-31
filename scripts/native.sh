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

# Take a value from .env when the terminal has not set it (Vite reads .env for the app itself).
from_env_file() {
  local v
  [ -z "${!1:-}" ] && [ -f .env ] || return 0
  v="$(sed -n "s/^$1=//p" .env | tail -1)"
  v="${v%\"}"; v="${v#\"}"
  [ -z "$v" ] || export "$1=$v"
}

# Store builds need the Supabase project (sign-in) baked in and an https API.
store_checks() {
  for k in API_BASE IOS_TEAM_ID VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY; do from_env_file "$k"; done
  [ -n "${API_BASE:-}" ] || die "Set API_BASE to your public https server, e.g. API_BASE=https://nativewatch.example.org"
  case "$API_BASE" in https://*) ;; *) die "API_BASE must start with https:// for a store build." ;; esac
  [ -n "${VITE_SUPABASE_URL:-}" ] && [ -n "${VITE_SUPABASE_ANON_KEY:-}" ] || die "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (Supabase -> Settings -> API) so sign-in works in the app."
}
app_version() { node -p "require('./package.json').version"; }

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
lan_ip() { ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true; }

# build_web <platform> <api_base> <dev:0|1>  — build the web app for the app shell and copy it into the native project.
build_web() {
  local platform="$1" api="$2" dev="$3"
  say "Building web app for $platform (server: $api)"
  [ "$platform" != ios ] || google_url_scheme
  VITE_API_BASE="$api" npm run build --silent
  CAP_DEV="$dev" npx cap sync "$platform"
}

# Google returns to the iPhone app through a URL scheme: its iOS client id, reversed. Keep Info.plist in step with it.
google_url_scheme() {
  from_env_file VITE_GOOGLE_IOS_CLIENT_ID
  local id="${VITE_GOOGLE_IOS_CLIENT_ID:-}" plist="ios/App/App/Info.plist" pb=/usr/libexec/PlistBuddy
  [ -n "$id" ] || { echo "NOTE: VITE_GOOGLE_IOS_CLIENT_ID is not set, so the iPhone app hides Google sign-in."; return 0; }
  case "$id" in *.apps.googleusercontent.com) ;; *) die "VITE_GOOGLE_IOS_CLIENT_ID must end in .apps.googleusercontent.com" ;; esac
  local scheme="com.googleusercontent.apps.${id%.apps.googleusercontent.com}"
  [ "$($pb -c 'Print :CFBundleURLTypes:0:CFBundleURLSchemes:0' "$plist" 2>/dev/null)" != "$scheme" ] || return 0
  $pb -c 'Delete :CFBundleURLTypes' "$plist" 2>/dev/null || true
  $pb -c 'Add :CFBundleURLTypes array' -c 'Add :CFBundleURLTypes:0 dict' -c 'Add :CFBundleURLTypes:0:CFBundleURLSchemes array' \
    -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string $scheme" "$plist"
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
    case "$api" in https://*) mkdir -p downloads && cp release/NativeWatch-debug.apk downloads/NativeWatch.apk
      echo "   Also copied to downloads/NativeWatch.apk (the website's Download for Android button). Commit and push it to publish." ;; esac
    say "Done: release/NativeWatch-debug.apk"
    echo "   Install on a plugged-in phone:  adb install -r release/NativeWatch-debug.apk"
    echo "   Or send the file to the phone and open it (allow 'install unknown apps')."
    ;;

  android-keystore)
    # One-time: make the key that signs every Play Store upload. BACK UP the file and passwords: losing them blocks updates.
    ks="android/nativewatch-release.keystore"
    [ ! -e "$ks" ] || die "$ks already exists. Not overwriting it."
    command -v keytool >/dev/null || die "keytool not found. Run: npm run native:doctor (needs Android Studio's JDK)."
    read -r -s -p "Choose a keystore password (12+ characters): " pw; echo
    [ "${#pw}" -ge 12 ] || die "Password too short."
    keytool -genkeypair -v -keystore "$ks" -alias nativewatch -keyalg RSA -keysize 2048 -validity 10000 \
      -storepass "$pw" -keypass "$pw" -dname "CN=Infinite Robotics 96, O=Bioglow NativeWatch, C=US"
    printf 'storeFile=nativewatch-release.keystore\nstorePassword=%s\nkeyAlias=nativewatch\nkeyPassword=%s\n' "$pw" "$pw" > android/keystore.properties
    chmod 600 android/keystore.properties "$ks"
    say "Created $ks and android/keystore.properties (both are git-ignored)."
    echo "   Back both up somewhere safe (password manager + a second copy). With Play App Signing you can recover from loss, but only through Google support."
    ;;

  android-aab)
    # Play Store bundle, signed with the release key. Needs an https API and the Supabase settings.
    store_checks
    [ -f android/keystore.properties ] || die "No release key yet. Run: npm run android:keystore"
    export VERSION_NAME="${VERSION_NAME:-$(app_version)}" VERSION_CODE="${VERSION_CODE:-$(date +%y%m%d%H)}"
    build_web android "$API_BASE" 0
    say "Building release bundle $VERSION_NAME (code $VERSION_CODE)"
    (cd android && ./gradlew clean bundleRelease)
    mkdir -p release && cp android/app/build/outputs/bundle/release/app-release*.aab "release/NativeWatch-$VERSION_NAME-$VERSION_CODE.aab"
    ls release/*.aab
    echo "   Upload this file in Play Console -> Testing -> Internal testing."
    ;;

  ios-archive)
    # App Store / TestFlight build. Needs your Apple Developer Team ID (10 characters, developer.apple.com -> Membership).
    store_checks
    [ -n "${IOS_TEAM_ID:-}" ] || die "Set IOS_TEAM_ID=<your 10-character Apple team id>."
    build_web ios "$API_BASE" 0
    ver="$(app_version)"; build="${BUILD_NUMBER:-$(date +%y%m%d%H%M)}"
    mkdir -p release
    say "Archiving $ver ($build)"
    # Archive without signing, then sign for distribution at export. Xcode's usual route signs the archive for
    # development first, which fails on a team with no registered iPhone.
    local_app="release/NativeWatch.xcarchive/Products/Applications/App.app"
    rm -rf release/NativeWatch.xcarchive
    xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
      -archivePath release/NativeWatch.xcarchive CODE_SIGNING_ALLOWED=NO \
      DEVELOPMENT_TEAM="$IOS_TEAM_ID" MARKETING_VERSION="$ver" CURRENT_PROJECT_VERSION="$build" archive
    # The export step copies entitlements (Sign in with Apple) from the archive's signature, so add a placeholder one.
    codesign --force --sign - --entitlements ios/App/App/App.entitlements "$local_app"
    dest=upload; [ "${IOS_UPLOAD:-1}" = 1 ] || dest=export
    printf '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>teamID</key><string>%s</string><key>signingStyle</key><string>automatic</string><key>manageAppVersionAndBuildNumber</key><false/><key>destination</key><string>%s</string></dict></plist>' "$IOS_TEAM_ID" "$dest" > release/ExportOptions.plist
    say "Signing for the App Store ($dest)"
    xcodebuild -exportArchive -archivePath release/NativeWatch.xcarchive -exportOptionsPlist release/ExportOptions.plist -exportPath release/ios -allowProvisioningUpdates
    if [ "$dest" = upload ]; then echo "   Uploaded. The build appears in App Store Connect -> TestFlight after processing (about 10-30 minutes)."
    else echo "   Signed app: release/ios/ (not uploaded; IOS_UPLOAD=0)."; fi
    ;;

  *)
    echo "Usage: native.sh doctor | ios-sim | ios-device | ios-targets | ios-open | android-emu | android-device | android-targets | android-open | android-apk | android-keystore | android-aab | ios-archive"
    ;;
esac
