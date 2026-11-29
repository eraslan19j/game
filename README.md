# EMİR DRIVE — İstanbul Gece Sokak Yarışı 🏎️

CarX Street tarzında, **Blender 5.3.0** ile üretilmiş prosedürel varlıklarla çalışan,
WebGL2 üzerinde koşan ve **imzalı APK** olarak yayınlanan bir mobil sokak yarışı oyunu.

| | |
|---|---|
| 🎮 **Oyna (tarayıcı)** | `web/` klasörü — `node tools/webserve.js` ile açılır (canlı önizleme) |
| 📱 **APK (Android 7.0+)** | [`dist/app/emirdrive-v1.0.1.apk`](dist/app/emirdrive-v1.0.1.apk) — v2 + v3 imzalı, 1.2 MB |
| 🧱 **Blender projesi** | [`dist/carx_blender.blend`](dist/carx_blender.blend) + `blender/` (kod ile üretilir) |
| 🖼️ **Görseller** | `art/shots/` (Blender + Cycles), `art/game/` (oyun içi ekran görüntüleri: menü, garaj, yarış, drift, nitro), `art/release/` (banner, ikon) |

---

## Neler var?

**Araç**: Prosedürel wide-body coupe — boolean ile açılmış tekerlek kemerleri, süpürme
ile üretilmiş geniş gövde çamurlukları, GT kanat, çift LED far, neon underglow,
yeşil dudaklı jantlar, fren diski + kırmızı kaliper, cam ve kapı detayları.
Sahne içinde ikinci bir rakip araç (kırmızı-magenta) aynı üretici ile üretilir.

**Şehir**: Gece İstanbul — ıslak asfalt, neon vitrinler, apartman blokları, sokak
lambaları, Boğaz kenarı korkulukları, su üzerinde liman vinçleri ve konteynerler,
minareli siluetler, havai fişekler. Sokak 100 m'lik dilimler hâlinde sonsuz döngüde
kaydırılır; arka plan (su, vinçler, silüet) sabit kalır.

**Oyun döngüsü**: Sonsuz trafik/engel akışı, drift-kombo skoru, nitro, onarım
paketleri, hasar-gövde sistemi, rakip AI, kredi ekonomisi ve tuning garajı
(motor, lastik, zırh, nitro) — `localStorage`'a kaydedilir.

**Ses**: Tamamen prosedürel (WebAudio) — devirle değişen motor, lastik cızırtısı,
çarpma, nitro, onarım ve arayüz sesleri. Harici ses dosyası yok, çevrimdışı çalışır.

**Kontroller**: Klavye (`←/→` direksiyon, `Boşluk` el freni/drift, `Shift` nitro,
`↓` fren, `Esc` duraklat). Mobil: ekranın solundaki pedlerle sürükleme + sağdaki
**DRIFT/TURBO** düğmeleri, fren için ekranın alt ortası. Gaz otomatiktir.
Menüde **NASIL OYNANIR** paneli tüm tuşları listeler.

## Hızlı başlangıç

```bash
# 1) tarayıcıda oyna (canlı önizleme)
node tools/webserve.js 8080 web

# 2) APK'yı yeniden derle
./build_apk.sh            # -> dist/app/emirdrive.apk

# 3) Blender varlıklarını yeniden üret (Cycles render'lar dahil)
blender -b -P blender/build_scene.py -- --out dist/assets --shots art/shots --render

# 4) oyunu başsız (headless) test et: 3D + HUD karelerini PNG olarak yazar
node tools/html5check.js --seconds 12 --out art/game --act 1:menuStart
```

> Sandbox'ta Blender/GUI ve Chromium indirilemediği için varlıklar resmî `bpy`
> (Blender 5.3.0 Python modülü) ile, oyunun kendisi ise Node içinde çalışan bir
> **yazılım WebGL2** katmanıyla doğrulandı. Üretim zinciri gerçek cihaz/tarayıcıda
> aynı dosyaları kullanır — ayrıntılar: [`docs/BUILD.md`](docs/BUILD.md).

## Depo düzeni

```
blender/            Blender 5.3 üretim kodu (araç, şehir, render)
  lib/common.py     malzeme/mesh yardımcıları
  lib/car.py        prosedürel araç
  lib/street.py     İstanbul gece sokağı + arka plan
  build_scene.py    GLB dışa aktarma + Cycles hero render'ları
game/               oyunun kendisi (APK'ya giren dosyalar)
  js/core/          math, glTF yükleyici, WebGL2 renderer (bloom + ACES)
  js/game/          dünya, araç fiziği, trafik, efektler, HUD, oyun döngüsü
web/                tarayıcı demosu (game/ + GLB'lerin kopyası)
android/            Java WebView kabuğu, manifest, kaynaklar, ikon
tools/              APK zinciri (aapt2, d8, apksigner, ecj), zipalign, test araçları
dist/               çıktılar: APK, GLB varlıkları, .blend projesi
art/                render'lar ve ekran görüntüleri
docs/               kurulum, yayınlama ve teknik notlar
```

## Yayın

APK, GitHub Releases'e `v1.0.0` etiketiyle yüklenir (imza anahtarı `keys/`).
Ayrıntılı adımlar ve sürüm yükseltme: [`docs/RELEASE.md`](docs/RELEASE.md).

## Lisans / içerik notu

Kod ve üretilen varlıklar bu depo için sıfırdan üretildi. CarX Street yalnızca
**stil referansı** olarak kullanıldı; hiçbir CarX veya üçüncü taraf varlığı
kopyalanmadı. Referans görseller: `image-search/` (yalnızca ilham amaçlı).
