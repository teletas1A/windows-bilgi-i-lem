<?php
/**
 * KURULUM KONTROL SAYFASI
 * -----------------------------------------------------------
 * Tarayıcıdan açın:  https://SITENIZ/setup.php
 * - Veritabanı bağlantısını test eder.
 * - Tabloların var olup olmadığını gösterir.
 * - Gerekirse "admin" kullanıcısının şifresini teletas1A yapar.
 *
 * GÜVENLİK: Her şey çalıştıktan sonra bu dosyayı SUNUCUDAN SİLİN.
 */
require_once __DIR__ . '/config.php';
header('Content-Type: text/html; charset=utf-8');

$tables = ['admins', 'computers', 'metrics', 'commands', 'files', 'logs'];
$ok = true;
$report = [];
$pdo = null;

try {
    $pdo = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $report[] = ['Veritabanı bağlantısı', true, DB_NAME . ' veritabanına bağlanıldı.'];
} catch (Throwable $e) {
    $ok = false;
    $report[] = ['Veritabanı bağlantısı', false, 'HATA: ' . $e->getMessage() . ' — config.php bilgilerini kontrol edin.'];
}

if ($pdo) {
    foreach ($tables as $t) {
        try {
            $pdo->query("SELECT 1 FROM `$t` LIMIT 1");
            $report[] = ["Tablo: $t", true, 'mevcut'];
        } catch (Throwable $e) {
            $ok = false;
            $report[] = ["Tablo: $t", false, 'YOK — install.sql dosyasını phpMyAdmin\'de çalıştırın.'];
        }
    }

    // Admin kontrolü + istenirse şifre sıfırlama
    try {
        $has = $pdo->query("SELECT COUNT(*) FROM admins WHERE username='admin'")->fetchColumn();
        if ($has) {
            $report[] = ['Yönetici hesabı (admin)', true, 'mevcut'];
        } else {
            $report[] = ['Yönetici hesabı (admin)', false, 'yok'];
        }
    } catch (Throwable $e) { /* admins tablosu yoksa yukarıda zaten uyarıldı */ }

    if (isset($_GET['reset']) && $_GET['reset'] === ENROLL_SECRET) {
        $hash = password_hash('teletas1A', PASSWORD_BCRYPT);
        $exist = $pdo->query("SELECT COUNT(*) FROM admins WHERE username='admin'")->fetchColumn();
        if ($exist) {
            $pdo->prepare("UPDATE admins SET password_hash=?, role='superadmin' WHERE username='admin'")->execute([$hash]);
        } else {
            $pdo->prepare("INSERT INTO admins (username,password_hash,role,display_name) VALUES ('admin',?,'superadmin','Yönetici')")->execute([$hash]);
        }
        $report[] = ['Şifre sıfırlama', true, "admin kullanıcısının şifresi 'teletas1A' olarak ayarlandı."];
    }
}
?>
<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>GVN Kurulum Kontrol</title>
<style>
body{background:#0e1116;color:#e6edf3;font-family:Segoe UI,system-ui,sans-serif;max-width:720px;margin:40px auto;padding:20px}
h1{color:#3b82f6} .row{display:flex;gap:10px;padding:10px;border-bottom:1px solid #2b3542}
.ok{color:#7ee787} .no{color:#ff7b72} .t{flex:0 0 220px;font-weight:600}
a{color:#3b82f6} .box{background:#1b222c;border:1px solid #2b3542;border-radius:10px;padding:16px;margin:16px 0}
code{background:#161b22;padding:2px 6px;border-radius:4px}
</style></head><body>
<h1>GVN · Kurulum Kontrol</h1>
<div class="box">
<?php foreach ($report as $r): ?>
  <div class="row"><div class="t"><?= htmlspecialchars($r[0]) ?></div>
  <div class="<?= $r[1] ? 'ok' : 'no' ?>"><?= $r[1] ? '✔' : '✘' ?> <?= htmlspecialchars($r[2]) ?></div></div>
<?php endforeach; ?>
</div>

<?php if ($ok): ?>
  <div class="box ok">Her şey hazır görünüyor. <a href="admin/login.php">Panele giriş yapın →</a>
  <p>Kullanıcı adı: <code>admin</code> &nbsp; Şifre: <code>teletas1A</code></p></div>
<?php else: ?>
  <div class="box">Eksikleri giderin. Admin şifresini sıfırlamak için:
  <code>setup.php?reset=KAYIT_ANAHTARINIZ</code> adresini açın (config.php içindeki ENROLL_SECRET).</div>
<?php endif; ?>

<div class="box no"><b>ÖNEMLİ:</b> Kurulum bittikten sonra bu <code>setup.php</code> dosyasını sunucudan <b>silin</b>.</div>
</body></html>
