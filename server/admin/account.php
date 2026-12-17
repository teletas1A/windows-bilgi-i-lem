<?php
require_once __DIR__ . '/_layout.php';
$me = require_login();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $cur = $_POST['current'] ?? '';
    $new = $_POST['new'] ?? '';
    $new2 = $_POST['new2'] ?? '';
    if (!password_verify($cur, $me['password_hash'])) {
        flash('Mevcut şifre hatalı.', 'err');
    } elseif (strlen($new) < 6) {
        flash('Yeni şifre en az 6 karakter olmalı.', 'err');
    } elseif ($new !== $new2) {
        flash('Yeni şifreler eşleşmiyor.', 'err');
    } else {
        db()->prepare('UPDATE admins SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($new, PASSWORD_BCRYPT), $me['id']]);
        audit_log('password_change', 'Şifre değiştirildi', null, $me['id']);
        flash('Şifreniz güncellendi.');
    }
    header('Location: account.php'); exit;
}

layout_header('Hesabım');
show_flash();
?>
<div class="page-head"><h1>Hesabım</h1></div>
<div class="card narrow">
  <div class="kv"><span>Kullanıcı adı</span><b><?= h($me['username']) ?></b></div>
  <div class="kv"><span>Yetki</span><b><?= h($me['role']) ?></b></div>
</div>
<div class="card narrow">
  <h3>Şifre değiştir</h3>
  <form method="post">
    <?= csrf_field() ?>
    <label>Mevcut şifre<input type="password" name="current" required></label>
    <label>Yeni şifre<input type="password" name="new" required minlength="6"></label>
    <label>Yeni şifre (tekrar)<input type="password" name="new2" required minlength="6"></label>
    <button class="btn primary">Güncelle</button>
  </form>
</div>
<?php layout_footer(); ?>
