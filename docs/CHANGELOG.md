# Sürüm notları

## v1.0.1 — kurulum düzeltmesi + araç modeli (2026-11-29)

### Kurulum hatası (INSTALL_FAILED_INVALID_APK)
`build_apk.sh` `classes.dex` dosyasını `dex/classes.dex` olarak paketliyordu.
Android yalnızca **arşiv kökündeki** `classes.dex` dosyasını arar; dosya
bulunamayınca kurulum "code is missing" hatasıyla düşüyordu. Betik artık dex'i
kök dizine yazıyor, `resources.arsc` 4 bayt hizasına getiriliyor ve sürüm
1.0.1 (versionCode 2) olarak damgalanıyor.

### Launcher ikonu
48 dp'de okunmayan vektör ikon yerine, Blender render'ından üretilen gerçek
bitmap ikonlar (mdpi → xxxhdpi, adaptive katmanlar dâhil): `tools/make_mipmaps.py`.

### Araç modeli (referans: S15 sınıfı JDM drift kupesi)
- Dingil mesafesi 2.80 → **2.62 m**, tekerlek yarıçapı 0.345 → **0.322 m**,
  tavan uzunluğu kısaltıldı. Ölçülen tüm oranlar referansa %8'den yakın.
- `tools/car_critique.py`: aracı gerçek referans fotoğraflardaki açılardan
  render edip ölçüleri otomatik karşılaştıran denetim aracı (FAILS 0).

### Sürüş fiziği (gerçek araç modeli)
`game/js/game/car.js` baştan yazıldı:
- **Motor + vites**: tork eğrisi, 5 ileri + geri, son dişli, debriyaj yumuşatma,
  vites değiştirme eşikleri; HUD'da devir/vites telemetrisi.
- **Lastik**: yanal kayma açısına dayalı tutunma, ağırlık aktarımı (fren dalışı,
  gazda çökme), gazın arka lastikten çaldığı tutunma.
- **Drift**: gövde yönü ile gidiş yönü ayrı iki açı; el freni arka tutunmayı
  kesiyor, karşı direksiyon topluyor. Kamera artık gidiş yönünü takip ediyor,
  yani araç drift sırasında kadrajda yan duruyor (CarX görünümü).
- **Gövde yatışı**: fizikten gelen roll/pitch doğrudan render'a bağlı.

### Kamera ve menü
Menü kamerası sabit üç çeyrek kompozisyona alındı (araç sağ üçte, panel solda),
menü perdesi sol tarafta daha opak.

## v1.0.0 — "İstanbul Gece" (2026-11-29)

İlk yayın. CarX Street tarzında, tamamen prosedürel üretilmiş bir gece sokak
yarışı.

### Öne çıkanlar
- **Blender 5.3.0 ile üretilen varlıklar**: wide-body tuner coupe (boolean tekerlek
  kemerleri, süpürme gövde çamurlukları, GT kanat, LED farlar, neon underglow,
  fren diski + kaliper), rakip araç ve 100 m'lik sonsuz İstanbul gece sokağı
  (neon vitrinler, apartmanlar, Boğaz, liman vinçleri, konteynerler, silüet,
  havai fişekler).
- **WebGL2 motoru**: HDR render (RGBA16F), iki geçişli bloom, ACES tonemap,
  ıslak asfalt yansımaları, far konisi, hız bulanıklığı, hasar vinyeti.
- **Arcade drift fiziği**: el freni, nitro, hızla artan yön hissi, offroad cezası,
  bariyer kazıma kıvılcımları.
- **Trafik ve tehlikeler**: otomobil, minibüs, kamyon, koni, bariyer, nitro ve
  onarım paketleri; lane değiştiren rakip AI.
- **Skor sistemi**: hız + drift kombo çarpanı; kredi kazanımı.
- **Tuning garajı**: motor, lastik, zırh, nitro yükseltmeleri kalıcı kaydedilir.
- **Mobil HUD**: dokunmatik pedler, DRIFT/TURBO düğmeleri, hız göstergesi,
  ses aç/kapat ve duraklat düğmeleri, "NASIL OYNANIR" paneli.
- **Ses**: tamamen prosedürel WebAudio motoru — devir/sürat ile değişen motor sesi,
  lastik cızırtısı, çarpma, nitro, onarım, arayüz sesleri (harici ses dosyası yok).
- **Fren**: aşağı ok ya da ekranın alt ortasına basılı tutma.
- **Yeni rekor** bildirimi.
- **Gece asfaltı düzeltmesi**: sokak döşemelerinde `WetAsphalt` malzemesinin
  `baseColorFactor`'ı glTF'e hiç yazılmıyordu (prosedürel node ağacı export
  edilemiyor) → yol beyaz/kum rengine kaçıyordu. Malzeme düz koyu asfalt olarak
  yeniden üretildi; gölgelendiriciye ıslak asfalt için spekülar bastırma,
  sokak lambası ışık havuzları ve çift yönlü (double-sided) normal düzeltmesi
  eklendi.
- **Yolun kameraya yakın kısmı** artık çiziliyor: sahne geçişinde arka yüz
  ayıklaması kapatıldı (tüm varlık malzemeleri `doubleSided`), böylece kameranın
  arkasına taşan yol üçgenleri kaybolmuyor.
- **Menü ekranı**: sokak/binalar görünür (döşemeler artık `reset()` beklemeden
  oluşturuluyor), sol sütunda başlık + skor + düğmeler, araç sağda.
- **Başsız test rasterleştiricisi** gerçek boru hattına yaklaştırıldı: yakın
  düzlem kırpması, kare izolasyonu, gradyan alfa birikimi, gerçek gradient
  örneklemesi ve çift yönlü aydınlatma.
- **İmzalı APK** (v2 + v3), tamamen çevrimdışı, internet izni yok.

### Kurulum
1. `emirdrive-v1.0.0.apk` dosyasını indirin.
2. Telefonda "bilinmeyen kaynaklardan yüklemeye izin ver" seçeneğini açın.
3. APK'ya dokunup kurun. Android 7.0 (API 24) ve üzeri gerekir.

### Kontroller
- **Klavye**: `←`/`→` direksiyon, `Boşluk` drift, `Shift` nitro, `Esc` duraklat.
- **Dokunmatik**: sol tarafta sürükle = direksiyon, sağda DRIFT / TURBO.
- Gaz otomatiktir; fren için alt pedal alanına basın.

### Bilinen sınırlar
- WebView tabanlı olduğu için ilk açılış yüklemesi 2-4 saniye sürer.
- Çok düşük segment cihazlarda (2017 öncesi) bloom kapatılarak ~30 FPS.
