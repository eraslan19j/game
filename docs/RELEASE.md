# Yayınlama (GitHub Releases)

Oyun "yayınlar" bölümüne sürüm etiketiyle yüklenir. Aşağıdaki adımlar `gh` CLI
ile yapılır; depo: `eraslan19j/game`.

## 1) Sürümü hazırla

```bash
VERSION_NAME=1.0.0 VERSION_CODE=1 ./build_apk.sh
node tools/html5check.js --seconds 12 --out art/game --act 1:menuStart   # duman testi
```

Kontrol listesi:

- [ ] `art/game/*.png` kareleri gözle incelendi (menü, yarış, HUD)
- [ ] `art/shots/*.png` Blender render'ları güncel
- [ ] `dist/app/emirdrive.apk` imzası doğrulandı (`apksigner verify`)
- [ ] `docs/CHANGELOG.md` güncellendi

## 2) Etiket + GitHub Release

```bash
git tag -a v1.0.0 -m "EMİR DRIVE v1.0.0"
git push origin arena/36266df6-game --tags

gh release create v1.0.0 \
  dist/app/emirdrive-v1.0.0.apk \
  dist/carx_blender.blend \
  art/release/banner_1600x900.png \
  art/release/icon_512.png \
  --title "EMİR DRIVE v1.0.0 — İstanbul Gece Sokak Yarışı" \
  --notes-file docs/CHANGELOG.md
```

Release notlarında mutlaka bulunsun:

* kurulum (APK'yı indir → bilinmeyen kaynaklara izin ver → kur)
* minimum Android sürümü (7.0 / API 24)
* kontroller
* bilinen sınırlar

## 3) Yükseltme kuralları

1. **İmza anahtarı aynı kalmalı** (`keys/emirdrive-release.jks`).
2. `versionCode` her yayında artmalı (`VERSION_CODE=2 ./build_apk.sh`).
3. Etiket adı `v<versionName>` biçiminde olmalı.
4. APK ile birlikte `.blend` ve ekran görüntülerini de ekleyin (kaynak şeffaflığı).

## 4) Geri alma

```bash
gh release delete v1.0.0 --yes
git push origin :refs/tags/v1.0.0
```

Kullanıcılar eski APK'yı kurmaya devam edebilir; Android daha düşük `versionCode`
ile güncellemeyi kabul etmez, bu yüzden düzeltmelerde sürüm numarasını artırın.
