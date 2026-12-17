<?php
/**
 * ============================================================
 *  GVN - Bilgi İşlem Yönetim Paneli
 *  AYAR DOSYASI
 * ------------------------------------------------------------
 *  cPanel'de MySQL veritabanı oluşturduktan sonra aşağıdaki
 *  4 satırı kendi bilgilerinizle doldurun. BAŞKA YERE DOKUNMAYIN.
 * ============================================================
 */

// --- 1) VERİTABANI BİLGİLERİ (cPanel > MySQL Veritabanları) ---
define('DB_HOST', 'localhost');          // Genelde "localhost" kalır
define('DB_NAME', 'KULLANICI_gvn');      // cPanel'de oluşturduğunuz veritabanı adı
define('DB_USER', 'KULLANICI_gvn');      // Veritabanı kullanıcı adı
define('DB_PASS', 'VERITABANI_SIFRESI'); // Veritabanı şifresi

// --- 2) AJAN KAYIT ANAHTARI ---
// Mağaza bilgisayarlarına kurulan GVN ajanı, panele kaydolurken bu anahtarı kullanır.
// Uzun ve tahmin edilmesi zor bir şey yazın. Ajan ayarındaki ile AYNI olmalı.
define('ENROLL_SECRET', 'BURAYA-UZUN-GIZLI-BIR-ANAHTAR-YAZIN-2024');

// --- 3) UYGULAMA ---
define('APP_NAME', 'GVN');
define('APP_FULL_NAME', 'GVN Bilgi İşlem');

// Bir ajan kaç saniye haber vermezse "çevrimdışı" sayılsın?
define('OFFLINE_AFTER', 120);

// Yüklenen dosyaların (ekran görüntüsü, indirilen dosyalar) saklanacağı klasör.
// Varsayılan değeri değiştirmenize gerek yok.
define('STORAGE_DIR', __DIR__ . '/storage');

// Zaman dilimi
date_default_timezone_set('Europe/Istanbul');

// ----- Buradan sonrasına dokunmayın -----
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure'   => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    session_name('GVNSESS');
    session_start();
}

error_reporting(E_ALL);
ini_set('display_errors', '0'); // Üretimde hatalar ekrana basılmaz
