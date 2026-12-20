#!/bin/bash
# Buduje paczki: aplikację na Maca (Apple) i instalator na Windows 11. Działa na Linuksie, a część na Maca także na Macu.
# Zmienne: OUT (folder wyjściowy), SKIP_MAC=1, SKIP_WIN=1. Wymaga makensis (Windows) oraz zip i rcodesign (Mac budowany na Linuksie).
set -e -o pipefail
cd "$(dirname "$0")/.."; unset NODE_OPTIONS
mkdir -p "${OUT:-wydanie}"; OUT=$(cd "${OUT:-wydanie}" && pwd); S=$(mktemp -d); W=$(mktemp -d)
trap 'rm -rf "$S" "$W"' EXIT
VER=$(node -p "require('./package.json').version")
node scripts/build-data.mjs
cp -r main.js preload.cjs engine ui data i18n "$S/"; mkdir "$S/build"; cp build/icon.png build/icon.ico build/tray*.png "$S/build/"
node -e "const p=require('./package.json');delete p.devDependencies;delete p.scripts;delete p.dependencies['qrcode-generator'];require('fs').writeFileSync('$S/package.json',JSON.stringify(p,null,1))"
(cd "$S" && npm i --omit=dev --no-audit --no-fund --no-package-lock >/dev/null 2>&1)
if [ -z "$SKIP_MAC" ]; then
  node -e "const i=require('png2icons'),f=require('fs');f.writeFileSync('build/icon.icns',i.createICNS(f.readFileSync('build/icon-mac.png'),i.BILINEAR,0))"
  node scripts/mac.mjs "$S" arm64 "$W/mac"
  A="$W/mac/Czujka-darwin-arm64/Czujka.app"
  find "$A" -name '*.lproj' -not -name 'en.lproj' -not -name 'pl.lproj' -not -name 'Base.lproj' -prune -exec rm -rf {} +
  rm -f "$OUT/Czujka-Mac.zip"
  if [ "$(uname)" = Darwin ]; then
    codesign --force --deep --sign - "$A"; codesign --verify --deep --strict "$A"
    ditto -c -k --sequesterRsrc --keepParent "$A" "$OUT/Czujka-Mac.zip"
  else
    RC=$(command -v rcodesign || echo ~/.cargo/bin/rcodesign)
    "$RC" sign "$A" > "$W/sign.log" 2>&1 || { tail -20 "$W/sign.log"; exit 1; }
    (cd "$(dirname "$A")" && zip -qry -9 "$OUT/Czujka-Mac.zip" Czujka.app)
  fi
fi
if [ -z "$SKIP_WIN" ]; then
  cat > "$W/eb.json" <<J
{"appId":"pl.czujka.app","productName":"Czujka","electronVersion":"$(node -p "require('./node_modules/electron/package.json').version")","directories":{"output":"$W/win","buildResources":"$PWD/build"},"files":["**/*"],"asar":true,"npmRebuild":false,"electronLanguages":["pl","en-US"],"publish":null,"win":{"target":[{"target":"dir","arch":["x64"]}],"icon":"$PWD/build/icon.ico"}}
J
  npx electron-builder --win dir --projectDir "$S" --config "$W/eb.json" > "$W/eb.log" 2>&1 || { tail -20 "$W/eb.log"; exit 1; }
  node scripts/i18n.mjs instalator "$W/jezyki.nsh"
  MK=$(command -v makensis || true); X=()
  if [ -z "$MK" ]; then N=$(echo ~/.cache/electron-builder/nsis-3.0.4.1/*/); export NSISDIR=$N; MK="$N/linux/makensis"; fi
  P=$(ls -d ~/.cache/electron-builder/nsis-resources-3.4.1/*/plugins/x86-unicode 2>/dev/null | head -1 || true); [ -n "$P" ] && X=(-DWTYCZKI="$P")
  "$MK" -V2 -INPUTCHARSET UTF8 "${X[@]}" -DWYNIK="$OUT/Czujka-Windows.exe" -DWERSJA="$VER" -DJEZYKI="$W/jezyki.nsh" -DIKONA="$PWD/build/icon.ico" -DPLIKI="$W/win/win-unpacked" scripts/instalator.nsi
fi
(cd "$OUT" && { command -v sha256sum >/dev/null && sha256sum Czujka-* || shasum -a 256 Czujka-*; })
