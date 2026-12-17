# GVN Bilgi İşlem — Kurulum Kılavuzu

GVN iki parçadan oluşur:

1. **Web Panel** (PHP + MySQL) → cPanel'inize yüklenir. Mağaza bilgisayarlarını
   buradan izler ve yönetirsiniz.
2. **GVN Ajanı** (Windows `.exe`) → her mağaza bilgisayarına kurulur. Arka planda
   **gizli** çalışır, açılışta otomatik başlar, panele bağlanır.

> Yönetici giriş bilgileri:
> **Kullanıcı adı:** `admin`  **Şifre:** `teletas1A`

---

## BÖLÜM 1 — Paneli cPanel'e Kurma

### 1.1 Veritabanı oluşturun
1. cPanel → **MySQL® Veritabanları**.
2. Yeni bir veritabanı oluşturun (örn. `gvn`). Tam adı `kullanici_gvn` gibi olur.
3. Yeni bir **kullanıcı** oluşturun ve bir şifre verin.
4. Kullanıcıyı veritabanına ekleyin ve **TÜM YETKİLERİ (ALL PRIVILEGES)** verin.
5. Şu 3 bilgiyi bir yere not edin: **veritabanı adı**, **kullanıcı adı**, **şifre**.

### 1.2 Tabloları oluşturun
1. cPanel → **phpMyAdmin** → sol taraftan veritabanınızı seçin.
2. Üstten **SQL** sekmesine geçin.
3. `server/install.sql` dosyasının **tüm içeriğini** yapıştırıp **Çalıştır (Go)** deyin.
4. `admins`, `computers`, `metrics`, `commands`, `files`, `logs` tabloları oluşur ve
   `admin` / `teletas1A` hesabı eklenir.

### 1.3 Dosyaları yükleyin
1. cPanel → **Dosya Yöneticisi** → `public_html` klasörünü açın.
   - Paneli **ana adreste** (`https://siteniz.com/`) istiyorsanız: `server/` klasörünün
     **içindeki her şeyi** doğrudan `public_html` içine yükleyin.
   - Alt klasörde (`https://siteniz.com/gvn/`) istiyorsanız: `public_html` içinde `gvn`
     klasörü açıp `server/` içindekileri oraya yükleyin.
2. `config.php` dosyasını açın (Dosya Yöneticisi → sağ tık → Edit) ve şunları doldurun:

   ```php
   define('DB_NAME', 'kullanici_gvn');       // 1.1'deki veritabanı adı
   define('DB_USER', 'kullanici_gvn');       // 1.1'deki kullanıcı adı
   define('DB_PASS', 'veritabani_sifresi');  // 1.1'deki şifre
   define('ENROLL_SECRET', 'UZUN-GIZLI-ANAHTAR'); // kendiniz belirleyin, tahmin edilmesin
   ```

   > **ENROLL_SECRET**'i mutlaka değiştirin ve bir yere not edin. Ajan ayarındaki ile
   > **birebir aynı** olmalı (Bölüm 2).

### 1.4 Kontrol edin
1. Tarayıcıdan `https://siteniz.com/setup.php` (veya `.../gvn/setup.php`) adresini açın.
2. Tüm satırlar **yeşil (✔)** olmalı. Kırmızı varsa yazdığı eksiği giderin.
3. Her şey yolundaysa panele giriş yapın: `https://siteniz.com/admin/login.php`
4. **ÖNEMLİ:** Çalıştıktan sonra `setup.php` dosyasını sunucudan **silin**.

HTTPS (yeşil kilit) olması şarttır; cPanel'de ücretsiz **AutoSSL/Let's Encrypt** açın.

---

## BÖLÜM 2 — GVN Ajanının `.exe` Dosyasını Üretme

Ajan, bu depodaki kodtan GitHub üzerinde otomatik derlenir.

### 2.1 Ajan ayarını panelinize göre düzenleyin
`lib/config.js` dosyasını açıp şu 3 satırı güncelleyin:

```js
// Paneli public_html köküne kurduysanız:
SERVER_API_URL: 'https://siteniz.com/api/agent.php',
// Alt klasöre (gvn) kurduysanız:
// SERVER_API_URL: 'https://siteniz.com/gvn/api/agent.php',

ENROLL_SECRET: 'UZUN-GIZLI-ANAHTAR',  // config.php'deki ile AYNI
STOP_PASSWORD: 'teletas1A',           // ajanı durdurma şifresi
```

> Türkçe karakterli alan adınız (`güvenlibilgiişlem.com`) varsa, adresi punycode
> biçiminde de yazabilirsiniz: `https://xn--gvenlibilgiilem-zvb80o.com/api/agent.php`

### 2.2 `.exe`'yi derletin
1. Değişiklikleri GitHub'da **main** dalına gönderin (veya bu dalı main'e birleştirin).
   - Alternatif: GitHub → **Actions** → "Windows EXE Derle" → **Run workflow**.
2. Derleme bitince GitHub → **Actions** → ilgili çalıştırma → **Artifacts** bölümünden
   kurulum dosyasını (`GVN ... Setup.exe` içeren zip) indirin.

---

## BÖLÜM 3 — Mağaza Bilgisayarlarına Kurma

1. İndirdiğiniz **GVN Setup** dosyasını mağaza bilgisayarında çalıştırın, kurulumu tamamlayın.
2. Kurulum biter bitmez ajan arka planda çalışmaya başlar:
   - Pencere/simge göstermez (kullanıcı görmez).
   - Bilgisayar her açıldığında (oturum açılınca) **otomatik** başlar.
   - Kapatılsa bile **5 dakika içinde** kendini yeniden başlatır (watchdog).
3. Birkaç saniye içinde bilgisayar panelinizde **çevrimiçi** olarak görünür.
4. Panelde bilgisayara tıklayıp **Ayarlar** sekmesinden ona bir ad verin (örn. "Kasa 1").

Aynı kurulum dosyasını her mağaza bilgisayarına kurabilirsiniz; her biri otomatik olarak
ayrı kaydolur.

---

## BÖLÜM 4 — Paneli Kullanma

Bir bilgisayara tıkladığınızda sekmeler:

- **Genel:** CPU, RAM, disk doluluk, çalışma süresi, anlık ekran görüntüsü alma.
- **İşlemler:** çalışan programlar; istenirse bir işlemi sonlandırma.
- **Güvenlik / Virüs:** Windows Defender durumu, **Hızlı/Tam virüs taraması** başlatma,
  tanım güncelleme.
- **Olay Günlükleri:** Sistem / Uygulama / Güvenlik hatalarını getirme.
- **Dosyalar:** uzaktaki bilgisayarın klasörlerini gezme; **İndirilenler, Masaüstü,
  Belgeler** gibi hızlı kısayollar; herhangi bir dosyayı **kendi bilgisayarınıza indirme**.
- **Uzaktan Yönetim:** oturumu kilitleme, yeniden başlatma, kapatma ve (süper yönetici için)
  PowerShell komutu çalıştırma.
- **Ayarlar:** bilgisayara ad/not verme, panelden silme.

### Yetkiler (Kullanıcılar sekmesi)
- **İzleyici:** yalnızca görüntüler, hiçbir işlem yapamaz.
- **Yönetici:** tarama, loglar, dosya indirme, kilitle/kapat/yeniden başlat.
- **Süper Yönetici:** ayrıca PowerShell komutu, kullanıcı yönetimi ve silme.

---

## BÖLÜM 5 — Ajanı Durdurma / Kaldırma (şifreli)

Ajan **sadece yönetici şifresiyle** durdurulabilir. `araclar/` klasöründeki dosyaları
ilgili bilgisayara kopyalayıp çalıştırın:

- **GVN-Durdur.bat** → şifreyi (`teletas1A`) sorar, doğruysa ajanı durdurur ve otomatik
  başlatmayı kapatır. **Yanlış şifrede hiçbir şey olmaz.**
- **GVN-Kaldir.bat** → şifre doğruysa ajanı tamamen kaldırır (otomatik başlatma + kayıt
  temizlenir, ardından program kaldırma sihirbazı açılır).

Komut satırından da yapılabilir:
```
"%LOCALAPPDATA%\Programs\GVN\GVN.exe" --stop --pass=teletas1A
```

---

## BÖLÜM 6 — Önemli Notlar

- **Yasal / etik:** Bu yazılımı yalnızca **kendinize ait** mağaza bilgisayarlarına kurun.
  Birçok ülkede çalışanların, iş bilgisayarlarının izlendiğinden **haberdar edilmesi**
  gerekir. Kurulumdan önce bunu sağlayın.
- **Canlı uzaktan masaüstü:** Alpemix gibi fareyi birebir canlı kontrol etmek yerine GVN,
  **anlık ekran görüntüsü** + **dosya erişimi** + **komut çalıştırma** sunar. Birebir canlı
  ekran/fare kontrolü ileride eklenebilir (örn. açık kaynak RustDesk entegrasyonu).
- **Güvenlik:** `ENROLL_SECRET`'i ve `admin` şifresini mutlaka değiştirin. Panelin HTTPS
  ile çalıştığından emin olun. `setup.php`'yi kurulumdan sonra silin.
- Virüs taraması, Defender ve olay günlükleri Windows'un kendi araçlarını kullanır; sunucu
  (Windows Server) sürümlerinde bazıları farklı davranabilir.

---

## Sorun Giderme

| Belirti | Çözüm |
|---|---|
| `setup.php`'de veritabanı kırmızı | `config.php` içindeki DB bilgileri hatalı |
| Tablolar "YOK" | `install.sql`'i phpMyAdmin'de çalıştırmadınız |
| Giriş "şifre hatalı" | `setup.php?reset=ENROLL_SECRET` ile admin şifresini `teletas1A`'ya sıfırlayın |
| Bilgisayar panelde görünmüyor | `SERVER_API_URL` yanlış ya da `ENROLL_SECRET` iki tarafta farklı; bilgisayarın internet erişimi var mı? |
| Komutlar çalışmıyor/yavaş | Bilgisayar çevrimdışı olabilir; komutlar o çevrimiçi olunca çalışır |
| Ekran görüntüsü boş | Ajanın kullanıcı oturumunda çalışması gerekir (otomatik başlatma bunu sağlar) |
