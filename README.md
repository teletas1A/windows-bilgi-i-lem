# GVN — Bilgi İşlem Yönetim Sistemi

Mağaza bilgisayarlarını tek bir web panelden uzaktan izleme ve yönetme sistemi.
Alpemix benzeri uzaktan destek + RMM (uzaktan izleme/yönetim) aracı.

## Ne yapar?

- 💻 Mağaza bilgisayarlarını **tek panelden** izleme (çevrimiçi/çevrimdışı, CPU, RAM, disk)
- 🛡️ **Windows Defender** durumu ve uzaktan **virüs taraması** (hızlı/tam) başlatma
- 📋 **Olay günlükleri** (sistem/uygulama/güvenlik hataları)
- 📁 Uzaktaki bilgisayarın klasörlerini gezme, **İndirilenler** vb. dosyaları indirme
- 📷 Anlık **ekran görüntüsü** alma
- ⚙️ Çalışan **işlemleri** görme/sonlandırma
- 🔌 Uzaktan **kilitle / yeniden başlat / kapat** ve PowerShell komutu
- 👥 **Yetki yönetimi** (İzleyici / Yönetici / Süper Yönetici)

## Yapı

| Klasör | Açıklama |
|---|---|
| `server/` | Web panel (PHP + MySQL). cPanel'e yüklenir. |
| `main.js`, `lib/` | GVN Ajanı (Electron). Windows `.exe` olarak derlenir, mağaza PC'lerine kurulur. |
| `araclar/` | Ajanı şifreyle durdurma/kaldırma için yardımcı `.bat` dosyaları. |
| `docs/KURULUM.md` | **Adım adım Türkçe kurulum kılavuzu.** |
| `.github/workflows/build.yml` | `.exe`'yi otomatik derleyen GitHub Actions. |

## Hızlı başlangıç

1. **Panel:** `server/` içeriğini cPanel `public_html`'e yükleyin, `install.sql`'i
   phpMyAdmin'de çalıştırın, `config.php`'yi doldurun. Ayrıntı: [docs/KURULUM.md](docs/KURULUM.md).
2. **Ajan:** `lib/config.js` içinde panel adresinizi ve `ENROLL_SECRET`'i yazın, kodu
   GitHub **main** dalına gönderin; **Actions → Artifacts**'tan `.exe`'yi indirin.
3. **Kurulum:** `.exe`'yi mağaza bilgisayarlarına kurun. Ajan arka planda gizli çalışır.

> Varsayılan giriş: `admin` / `teletas1A` — kurulumdan sonra değiştirin.

## Güvenlik ve yasal

Yalnızca **size ait** bilgisayarlara kurun ve çalışanları bilgisayarların izlendiğine dair
**bilgilendirin**. `ENROLL_SECRET` ve yönetici şifresini mutlaka değiştirin, panel HTTPS
üzerinden çalışsın, `setup.php`'yi kurulumdan sonra silin.
