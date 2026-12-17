/* ============================================================
   GVN Ajan - AYARLAR
   ------------------------------------------------------------
   Mağaza bilgisayarlarına kurulan ajanın ayarları.
   Aşağıdaki 3 satırı sunucudaki config.php ile UYUMLU yapın,
   sonra kodu GitHub'a gönderin; EXE otomatik yeniden derlenir.
   ============================================================ */

module.exports = {
  // 1) Panelin ajan API adresi. Sunucu dosyalarını nereye yüklediğinize göre:
  //    - public_html köküne yüklediyseniz:        https://SITENIZ/api/agent.php
  //    - public_html/gvn klasörüne yüklediyseniz:  https://SITENIZ/gvn/api/agent.php
  SERVER_API_URL: 'https://xn--gvenlibilgiilem-zvb80o.com/api/agent.php',

  // 2) Kayıt anahtarı — sunucudaki config.php içindeki ENROLL_SECRET ile AYNI olmalı.
  ENROLL_SECRET: 'BURAYA-UZUN-GIZLI-BIR-ANAHTAR-YAZIN-2024',

  // 3) Ajanı durdurmak/kaldırmak için gereken yönetici şifresi.
  STOP_PASSWORD: 'teletas1A',

  // ----- Aşağısına genelde dokunmanıza gerek yok -----
  AGENT_VERSION: '1.0.0',
  APP_NAME: 'GVN',

  // Komut kontrol aralığı (ms) — panelden gönderilen komutlar bu sıklıkta alınır
  POLL_INTERVAL: 6000,
  // Ağır ölçümlerin (işlem listesi, Defender) her kaç turda bir gönderileceği
  HEAVY_EVERY: 10,
  // Uzaktan dosya indirme için izin verilen en büyük dosya boyutu (bayt)
  MAX_FILE_SIZE: 200 * 1024 * 1024,
  // PowerShell komutları için varsayılan zaman aşımı (ms)
  PS_TIMEOUT: 60000,
};
