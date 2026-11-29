# Kurulum ve üretim zinciri

Bu proje, ücretli/özel araçlar olmadan **sıfırdan APK** üretecek şekilde kuruldu.
Android Studio ya da tam Android SDK gerekmiyor.

## 1) Gerekenler

| Araç | Ne için | Nereden |
|---|---|---|
| Python 3.11+ | derleme betikleri, `zipalign` | sistem |
| Node 18+ | web demosu, başsız test | sistem |
| Blender 4.4 / 5.x **veya** `bpy` pip modülü | 3B varlık üretimi | blender.org ya da `pip install bpy` |
| JDK 17+ (`java`, `keytool`) | `d8`, `apksigner`, `ecj` | Temurin / `pip install jdk4py` |
| Android araçları | `android.jar`, `d8.jar`, `apksigner.jar`, `aapt2`, `ecj.jar` | `tools/android/` içinde hazır |

`tools/android/` içindekiler (yeniden indirmek gerekirse):

* `android.jar` — Android 14 (API 34) platform jar'ı
* `d8.jar` — R8/D8 dexer
* `apksigner.jar` — APK Signature Scheme v2/v3 imzalayıcı
* `aapt2` — kaynak derleyici/paketleyici (linux x86_64)
* `ecj.jar` — Eclipse Java derleyicisi (javac gerekmez!)
* `zipalign.py` — `zipalign -p 4` yerine geçen saf Python uygulaması

## 2) Blender varlıkları

```bash
# resmî Blender uygulamasıyla:
blender -b -P blender/build_scene.py -- --out dist/assets --shots art/shots --render

# ya da pip modülüyle (GUI olmadan, Cycles CPU):
pip install bpy==5.2.4     # 5.3.0 en güncel sürümdür (Python 3.13 gerektirir)
python -c "import bpy" && python blender/build_scene.py -- --out dist/assets
```

Çıktılar:

```
dist/assets/car.glb           oyuncu aracı       (~38k üçgen)
dist/assets/car_ai.glb        rakip araç
dist/assets/env_street.glb    100 m'lik sokak dilimi (sonsuz döngüde kopyalanır)
dist/assets/env_far.glb       Boğaz, vinçler, silüet, havai fişek
dist/carx_blender.blend       düzenlenebilir Blender projesi
```

Araç, şehir ve render'lar tamamen **kod ile** üretilir (`blender/lib/*.py`), bu
yüzden geometri hiçbir ikili dosyaya bağlı değildir; parametreleri değiştirip
yeniden üretmek yeterlidir.

## 3) Oyunu test et (tarayıcı olmadan)

Sandbox'ta Chromium indirilemediği için `tools/softgl.js` adında küçük bir
**yazılım WebGL2** katmanı yazıldı. `tools/html5check.js` oyunu Node içinde
çalıştırır, gerçek PNG kareler üretir (3B + HUD) ve hata varsa çıkar:

```bash
node tools/html5check.js --seconds 12 --out art/game --width 960 --height 540 \
     --shotEvery 2 --act 1:menuStart
```

Yararlı ortam değişkenleri: `ONLY=car|world|traffic`, `NOHUD=1`,
`SCENEONLY=1`, `DEBUG=1` (mesh/çizim istatistikleri).

## 4) APK

```bash
./build_apk.sh
# -> dist/app/emirdrive.apk  (+ emirdrive-v1.0.0.apk)
```

Betiğin yaptıkları: varlıkları `android/assets/game/` içine kopyalar, sürüm
damgası basar, `aapt2 compile/link`, `ecj` ile Java derleme, `d8` ile dexleme,
zip'e `dex/classes.dex` ekleme, `zipalign` ve `apksigner` (v2+v3) imzalama.

İmza anahtarı: `keys/emirdrive-release.jks` (parola `emirdrive`).
**Bu dosyayı ve parolayı kaybetmeyin** — güncellemeler aynı anahtarla imzalanmalı,
aksi hâlde Android güncellemeyi reddeder. Anahtar deposu depoya dâhil edildi ki
siz de aynı imzayla yeni sürümler üretebilesiniz.

Sürüm yükseltmek için:

```bash
VERSION_NAME=1.1.0 VERSION_CODE=2 ./build_apk.sh
```

## 5) Cihaza kurma

```bash
adb install -r dist/app/emirdrive.apk
```

veya APK'yı telefona kopyalayıp "bilinmeyen kaynaklara izin ver" ile açın.
Oyun tamamen çevrimdışıdır; internet izni istemez.

## Bilinen sınırlar

* APK bir **WebView** kabuğudur (CarX gibi native Unreal değil): ilk açılışta
  asset'ler bellekten okunur, sahne ~200k üçgen ve 15-20 çizim çağrısıyla çalışır.
  Orta seviye cihazlarda 40-60 FPS hedeflenir.
* Bloom + ACES tonemapping HDR (RGBA16F) hedefe render edilir; çok eski
  (WebGL2 desteklemeyen, API 24 altı) cihazlar desteklenmez.
* Blender dosyası 12 MB'tır; GLB'ler sürüm kontrolünde tutulur (toplam ~3.4 MB).
