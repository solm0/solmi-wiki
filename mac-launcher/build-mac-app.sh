#!/bin/zsh
set -euo pipefail

script_dir="${0:A:h}"
app_dir="$script_dir/dist/Solmi Wiki Launcher.app"
binary_dir="$app_dir/Contents/MacOS"
module_cache="${TMPDIR:-/tmp}/solmi-wiki-launcher-swift-modules"

rm -rf "$app_dir"
mkdir -p "$binary_dir" "$app_dir/Contents/Resources"
mkdir -p "$module_cache"
swiftc -O -module-cache-path "$module_cache" -framework AppKit "$script_dir/Sources/SolmiLauncher/main.swift" -o "$binary_dir/Solmi Wiki Launcher"
cat > "$app_dir/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDisplayName</key><string>Solmi Wiki Launcher</string>
  <key>CFBundleExecutable</key><string>Solmi Wiki Launcher</string>
  <key>CFBundleIdentifier</key><string>com.solmi.wiki-launcher</string>
  <key>CFBundleName</key><string>Solmi Wiki Launcher</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
codesign --force --deep --sign - "$app_dir"
echo "Built: $app_dir"
