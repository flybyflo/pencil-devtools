#!/bin/sh
set -eu
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
DEVICE="${PENCIL_DEVICE:-iPad}"
URL="http://$(ipconfig getifaddr en0):3000"

xcodegen generate --quiet
xcodebuild -project PencilBrowser.xcodeproj -scheme PencilBrowser -destination 'generic/platform=iOS' \
  -derivedDataPath build -allowProvisioningUpdates -quiet PENCIL_URL="$URL" build
xcrun devicectl device install app --device "$DEVICE" build/Build/Products/Debug-iphoneos/PencilBrowser.app
xcrun devicectl device process launch --device "$DEVICE" dev.flybyflo.PencilBrowser
echo "Pencil app installed on $DEVICE, pointing at $URL"
