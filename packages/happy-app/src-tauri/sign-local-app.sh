#!/bin/sh
set -eu

app_path=${1:?app bundle path is required}
bundle_id=${2:?bundle identifier is required}
entitlements_path="$(dirname "$0")/entitlements.plist"
requirement="designated => identifier \"$bundle_id\""

codesign --force --sign - --options runtime --entitlements "$entitlements_path" \
  --requirements "=$requirement" "$app_path/Contents/MacOS/app"
codesign --force --sign - --options runtime --entitlements "$entitlements_path" \
  --requirements "=$requirement" "$app_path"
codesign --verify --deep --strict --verbose=2 "$app_path"
