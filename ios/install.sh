#!/bin/sh
set -eu
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DEVICE="${PENCIL_DEVICE:-$(xcrun devicectl list devices --quiet --json-output /dev/stdout | python3 -c '
import json, sys
devices = json.load(sys.stdin)["result"]["devices"]
print(next(d["hardwareProperties"]["udid"] for d in devices if d["hardwareProperties"]["deviceType"] == "iPad"))
')}"
TEAM="${PENCIL_TEAM:-$(security find-certificate -c "Apple Development" -p 2>/dev/null \
  | openssl x509 -noout -subject -nameopt multiline 2>/dev/null \
  | awk -F' = ' '/organizationalUnitName/ { print $2; exit }')}"
if [ -z "$TEAM" ]; then
  echo "No Apple Development certificate found. Set PENCIL_TEAM to your Apple Developer Team ID." >&2
  exit 1
fi
RELAY="http://$(ipconfig getifaddr en0):4848"
TOKEN_FILE="$HOME/.config/pencil-relay/token"
if [ ! -s "$TOKEN_FILE" ]; then
  mkdir -p "$(dirname "$TOKEN_FILE")"
  (umask 077 && openssl rand -hex 24 > "$TOKEN_FILE")
fi

../node_modules/.bin/esbuild ../overlay/overlay.ts --bundle --format=iife --target=safari17 --outfile=PencilBrowser/overlay.js --log-level=warning
xcodegen generate --quiet
xcodebuild -project PencilBrowser.xcodeproj -scheme PencilBrowser -destination "id=$DEVICE" \
  -derivedDataPath build -allowProvisioningUpdates -allowProvisioningDeviceRegistration -quiet \
  DEVELOPMENT_TEAM="$TEAM" PENCIL_RELAY="$RELAY" PENCIL_TOKEN="$(cat "$TOKEN_FILE")" build
xcrun devicectl device install app --device "$DEVICE" build/Build/Products/Debug-iphoneos/PencilBrowser.app
xcrun devicectl device process launch --device "$DEVICE" dev.flybyflo.PencilBrowser
echo "Pencil app installed on $DEVICE, talking to the relay at $RELAY"
