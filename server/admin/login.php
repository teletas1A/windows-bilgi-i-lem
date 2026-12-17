<?php
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/csrf.php';

if (is_logged_in()) {
    header('Location: index.php');
    exit;
}

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    // Basit kaba kuvvet koruması
    $_SESSION['login_tries'] = ($_SESSION['login_tries'] ?? 0) + 1;
    $_SESSION['login_first'] = $_SESSION['login_first'] ?? time();
    if ($_SESSION['login_tries'] > 8 && (time() - $_SESSION['login_first']) < 300) {
        $error = 'Çok fazla deneme. Lütfen birkaç dakika bekleyin.';
    } else {
        $u = trim($_POST['username'] ?? '');
        $p = $_POST['password'] ?? '';
        if (attempt_login($u, $p)) {
            unset($_SESSION['login_tries'], $_SESSION['login_first']);
            header('Location: index.php');
            exit;
        }
        $error = 'Kullanıcı adı veya şifre hatalı.';
        usleep(400000);
    }
}
?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Giriş · <?= h(APP_NAME) ?></title>
<link rel="stylesheet" href="../assets/style.css">
</head>
<body class="login-page">
<div class="login-box">
  <div class="login-logo"><?= h(APP_NAME) ?></div>
  <p class="login-sub">Bilgi İşlem Yönetim Paneli</p>
  <?php if ($error): ?><div class="flash err"><?= h($error) ?></div><?php endif; ?>
  <form method="post" autocomplete="off">
    <?= csrf_field() ?>
    <label>Kullanıcı Adı
      <input type="text" name="username" required autofocus>
    </label>
    <label>Şifre
      <input type="password" name="password" required>
    </label>
    <button type="submit" class="btn primary wide">Giriş Yap</button>
  </form>
</div>
</body>
</html>
