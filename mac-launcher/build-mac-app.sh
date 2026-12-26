#!/bin/zsh
set -euo pipefail

script_dir="${0:A:h}"
app_dir="$script_dir/dist/Min3rd Launcher.app"
binary_dir="$app_dir/Contents/MacOS"
module_cache="${TMPDIR:-/tmp}/min3rd-launcher-swift-modules"
favicon="$script_dir/../front/public/favicon.png"
build_dir="$(mktemp -d "${TMPDIR:-/tmp}/min3rd-launcher-build.XXXXXXXX")"
trap 'rm -rf -- "$build_dir"' EXIT
iconset="$build_dir/AppIcon.iconset"

mkdir -p "$binary_dir" "$app_dir/Contents/Resources"
mkdir -p "$module_cache" "$iconset"
swiftc -O -module-cache-path "$module_cache" -framework AppKit "$script_dir"/Sources/Min3rdLauncher/*.swift -o "$build_dir/Min3rd Launcher"
swiftc -O -module-cache-path "$module_cache" -framework Security "$script_dir/Sources/CredentialHelper/main.swift" -o "$build_dir/Min3rdCredentialHelper"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$favicon" --out "$iconset/icon_${size}x${size}.png" >/dev/null
  doubled=$((size * 2))
  sips -z "$doubled" "$doubled" "$favicon" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
swiftc -O -module-cache-path "$module_cache" "$script_dir/build-icon.swift" -o "$build_dir/build-icon"
"$build_dir/build-icon" "$iconset" "$build_dir/AppIcon.icns"
cat > "$build_dir/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDisplayName</key><string>Min3rd Launcher</string>
  <key>CFBundleExecutable</key><string>Min3rd Launcher</string>
  <key>CFBundleIdentifier</key><string>com.solmi.wiki-launcher</string>
  <key>CFBundleName</key><string>Min3rd Launcher</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -insert Min3rdWorkspace -string "${script_dir:h}" "$build_dir/Info.plist"
mv -f "$build_dir/Min3rd Launcher" "$binary_dir/Min3rd Launcher"
mv -f "$build_dir/Min3rdCredentialHelper" "$binary_dir/Min3rdCredentialHelper"
mv -f "$build_dir/AppIcon.icns" "$app_dir/Contents/Resources/AppIcon.icns"
mv -f "$build_dir/Info.plist" "$app_dir/Contents/Info.plist"
codesign --force --deep --sign - "$app_dir"
echo "Built: $app_dir"
