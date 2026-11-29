# Sürüm notları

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
