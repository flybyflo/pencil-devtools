#!/bin/sh
set -eu
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DEVICE="${PENCIL_DEVICE:-$(xcrun devicectl list devices --quiet --json-output /dev/stdout | python3 -c '
import json, sys
devices = json.load(sys.stdin)["result"]["devices"]
print(next(d["hardwareProperties"]["udid"] for d in devices if d["hardwareProperties"]["deviceType"] == "iPad"))
')}"
URL="http://$(ipconfig getifaddr en0):3000"

xcodegen generate --quiet
xcodebuild -project PencilBrowser.xcodeproj -scheme PencilBrowser -destination "id=$DEVICE" \
  -derivedDataPath build -allowProvisioningUpdates -allowProvisioningDeviceRegistration -quiet PENCIL_URL="$URL" build
xcrun devicectl device install app --device "$DEVICE" build/Build/Products/Debug-iphoneos/PencilBrowser.app
xcrun devicectl device process launch --device "$DEVICE" dev.flybyflo.PencilBrowser
echo "Pencil app installed on $DEVICE, pointing at $URL"
