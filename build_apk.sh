#!/usr/bin/env bash
# Build EMİR DRIVE into a signed, release-ready APK - no Android Studio needed.
#
#   ./build_apk.sh            # builds dist/app/emirdrive.apk
#   ./build_apk.sh --debug    # unsigned debug build in dist/app/
#
# Requirements: python3, node (only for the asset copy), JDK, and the Android
# toolchain in ./tools (android.jar, d8.jar, aapt2, apksigner, ecj). See
# docs/BUILD.md for the one-time setup.
set -euo pipefail
cd "$(dirname "$0")"

ROOT="$(pwd)"
TOOLCHAIN="${ANDROID_TOOLCHAIN:-$ROOT/tools/android}"
JAVA_HOME="${JAVA_HOME:-$HOME/tools/jdk4py/java-runtime}"
PATH="$JAVA_HOME/bin:$PATH"
APP="android"
OUT="dist/app"
BUILD="$OUT/build"
VERSION_NAME="${VERSION_NAME:-1.0.1}"
VERSION_CODE="${VERSION_CODE:-2}"
KEYSTORE="${KEYSTORE:-$ROOT/keys/emirdrive-release.jks}"
KS_PASS="${KS_PASS:-emirdrive}"

mkdir -p "$OUT" "$BUILD/classes" "$BUILD/dex"

echo "==> 1/7 staging web assets"
rm -rf "$APP/assets/game"
mkdir -p "$APP/assets/game"
cp -r game/index.html game/js "$APP/assets/game/"
mkdir -p "$APP/assets/game/assets"
cp dist/assets/*.glb "$APP/assets/game/assets/"
du -sh "$APP/assets/game"

echo "==> 2/7 version stamp"
python3 - "$APP/AndroidManifest.xml" "$VERSION_NAME" "$VERSION_CODE" <<'PY'
import re, sys
path, name, code = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(path).read()
s = re.sub(r'android:versionName="[^"]*"', f'android:versionName="{name}"', s)
s = re.sub(r'android:versionCode="[^"]*"', f'android:versionCode="{code}"', s)
open(path, 'w').write(s)
print('   version', name, code)
PY

echo "==> 3/7 compiling resources"
"$TOOLCHAIN/aapt2" compile --dir "$APP/res" -o "$BUILD/res.zip"

echo "==> 4/7 linking resources + manifest"
"$TOOLCHAIN/aapt2" link -o "$BUILD/base.apk" \
  -I "$TOOLCHAIN/android.jar" \
  --manifest "$APP/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  -A "$APP/assets" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --auto-add-overlay

echo "==> 5/7 compiling java"
java -jar "$TOOLCHAIN/ecj.jar" -8 -nowarn -cp "$TOOLCHAIN/android.jar" \
  -d "$BUILD/classes" $(find "$APP/src" -name '*.java')

echo "==> 6/7 dexing"
rm -rf "$BUILD/dex" && mkdir -p "$BUILD/dex"
java -cp "$TOOLCHAIN/d8.jar" com.android.tools.r8.D8 \
  --lib "$TOOLCHAIN/android.jar" --min-api 24 \
  --output "$BUILD/dex" $(find "$BUILD/classes" -name '*.class')

cp "$BUILD/base.apk" "$BUILD/unsigned.apk"
# Android only looks for classes.dex at the archive ROOT. Keeping it under
# dex/ makes the installer bail out with INSTALL_FAILED_INVALID_APK
# ("code is missing"), so the entry must sit next to AndroidManifest.xml.
cp "$BUILD/dex/classes.dex" "$BUILD/classes.dex"
(cd "$BUILD" && rm -f unsigned.apk && cp base.apk unsigned.apk && \
  python3 - "$ROOT" <<'PY2'
import sys, zipfile, shutil
root = sys.argv[1]
src = root + '/dist/app/build/unsigned.apk'
tmp = root + '/dist/app/build/unsigned2.apk'
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        if item.filename == 'dex/classes.dex' or item.filename == 'classes.dex':
            continue
        zout.writestr(item, zin.read(item.filename))
    zout.write(root + '/dist/app/build/classes.dex', 'classes.dex')
shutil.move(tmp, src)
print('   classes.dex -> archive root')
PY2
)

echo "==> 7/7 aligning + signing"
if [ ! -f "$KEYSTORE" ]; then
  echo "    creating a new release keystore at $KEYSTORE"
  mkdir -p "$(dirname "$KEYSTORE")"
  "$JAVA_HOME/bin/keytool" -genkeypair -v -keystore "$KEYSTORE" -alias emirdrive \
    -keyalg RSA -keysize 4096 -validity 10950 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Emir Drive, OU=Games, O=Emir, L=Istanbul, S=Istanbul, C=TR" >/dev/null
fi
python3 "$TOOLCHAIN/zipalign.py" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"
java -jar "$TOOLCHAIN/apksigner.jar" sign \
  --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --ks-key-alias emirdrive --min-sdk-version 24 \
  --out "$OUT/emirdrive.apk" "$BUILD/aligned.apk"
java -jar "$TOOLCHAIN/apksigner.jar" verify --print-certs "$OUT/emirdrive.apk" | head -4

cp "$OUT/emirdrive.apk" "$OUT/emirdrive-v$VERSION_NAME.apk"
ls -lh "$OUT"/*.apk
echo "==> done: $OUT/emirdrive.apk"
