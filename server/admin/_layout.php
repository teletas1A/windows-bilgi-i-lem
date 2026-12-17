<?php
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/csrf.php';

function layout_header(string $title, string $active = ''): void
{
    $a = current_admin();
    ?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= h($title) ?> · <?= h(APP_NAME) ?></title>
<link rel="stylesheet" href="../assets/style.css">
</head>
<body>
<header class="topbar">
  <div class="brand"><span class="logo"><?= h(APP_NAME) ?></span> <small>Bilgi İşlem</small></div>
  <nav>
    <a href="index.php" class="<?= $active === 'dashboard' ? 'on' : '' ?>">Bilgisayarlar</a>
    <a href="logs.php" class="<?= $active === 'logs' ? 'on' : '' ?>">Kayıtlar</a>
    <?php if (can('manage_users')): ?>
      <a href="users.php" class="<?= $active === 'users' ? 'on' : '' ?>">Kullanıcılar</a>
    <?php endif; ?>
  </nav>
  <div class="who">
    <?php if ($a): ?>
      <span><?= h($a['display_name'] ?: $a['username']) ?> <em>(<?= h($a['role']) ?>)</em></span>
      <a href="account.php" class="btn tiny">Hesap</a>
      <a href="logout.php" class="btn tiny ghost">Çıkış</a>
    <?php endif; ?>
  </div>
</header>
<main class="wrap">
<?php
}

function layout_footer(): void
{
    ?>
</main>
<footer class="foot">
  <?= h(APP_FULL_NAME) ?> · Yönetim Paneli
</footer>
<script src="../assets/app.js"></script>
</body>
</html>
<?php
}

function flash(string $msg, string $type = 'ok'): void
{
    $_SESSION['flash'][] = ['m' => $msg, 't' => $type];
}

function show_flash(): void
{
    if (empty($_SESSION['flash'])) return;
    foreach ($_SESSION['flash'] as $f) {
        echo '<div class="flash ' . h($f['t']) . '">' . h($f['m']) . '</div>';
    }
    $_SESSION['flash'] = [];
}
