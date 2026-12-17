<?php
require_once __DIR__ . '/_layout.php';
$me = require_login();
require_can('manage_users');

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $do = $_POST['do'] ?? '';
    if ($do === 'create') {
        $u = trim($_POST['username'] ?? '');
        $p = $_POST['password'] ?? '';
        $role = in_array($_POST['role'] ?? '', ['superadmin','admin','viewer'], true) ? $_POST['role'] : 'viewer';
        $name = trim($_POST['display_name'] ?? '');
        if (strlen($u) < 3 || strlen($p) < 6) {
            flash('Kullanıcı adı en az 3, şifre en az 6 karakter olmalı.', 'err');
        } else {
            try {
                db()->prepare('INSERT INTO admins (username, password_hash, role, display_name) VALUES (?,?,?,?)')
                    ->execute([$u, password_hash($p, PASSWORD_BCRYPT), $role, $name ?: $u]);
                audit_log('user_create', 'Kullanıcı eklendi: ' . $u . ' (' . $role . ')', null, $me['id']);
                flash('Kullanıcı eklendi.');
            } catch (PDOException $e) {
                flash('Bu kullanıcı adı zaten var.', 'err');
            }
        }
    } elseif ($do === 'delete') {
        $uid = (int)($_POST['uid'] ?? 0);
        if ($uid === (int)$me['id']) {
            flash('Kendi hesabınızı silemezsiniz.', 'err');
        } else {
            db()->prepare('DELETE FROM admins WHERE id = ?')->execute([$uid]);
            audit_log('user_delete', 'Kullanıcı silindi #' . $uid, null, $me['id']);
            flash('Kullanıcı silindi.');
        }
    } elseif ($do === 'role') {
        $uid = (int)($_POST['uid'] ?? 0);
        $role = in_array($_POST['role'] ?? '', ['superadmin','admin','viewer'], true) ? $_POST['role'] : 'viewer';
        if ($uid !== (int)$me['id']) {
            db()->prepare('UPDATE admins SET role = ? WHERE id = ?')->execute([$role, $uid]);
            audit_log('user_role', 'Yetki değişti #' . $uid . ' -> ' . $role, null, $me['id']);
            flash('Yetki güncellendi.');
        }
    }
    header('Location: users.php'); exit;
}

$users = db()->query('SELECT * FROM admins ORDER BY id ASC')->fetchAll();

layout_header('Kullanıcılar', 'users');
show_flash();
?>
<div class="page-head"><h1>Panel Kullanıcıları</h1></div>

<div class="card">
  <table class="tbl">
    <thead><tr><th>Kullanıcı</th><th>Ad</th><th>Yetki</th><th>Son giriş</th><th></th></tr></thead>
    <tbody>
    <?php foreach ($users as $u): ?>
      <tr>
        <td><b><?= h($u['username']) ?></b><?= $u['id'] == $me['id'] ? ' <span class="muted small">(siz)</span>' : '' ?></td>
        <td><?= h($u['display_name']) ?></td>
        <td>
          <form method="post" class="inline-form">
            <?= csrf_field() ?>
            <input type="hidden" name="do" value="role">
            <input type="hidden" name="uid" value="<?= (int)$u['id'] ?>">
            <select name="role" onchange="this.form.submit()" <?= $u['id'] == $me['id'] ? 'disabled' : '' ?>>
              <option value="superadmin" <?= $u['role']==='superadmin'?'selected':'' ?>>Süper Yönetici</option>
              <option value="admin" <?= $u['role']==='admin'?'selected':'' ?>>Yönetici</option>
              <option value="viewer" <?= $u['role']==='viewer'?'selected':'' ?>>İzleyici</option>
            </select>
          </form>
        </td>
        <td class="muted small"><?= h(time_ago($u['last_login'])) ?></td>
        <td>
          <?php if ($u['id'] != $me['id']): ?>
          <form method="post" class="inline-form" onsubmit="return confirm('Kullanıcı silinsin mi?');">
            <?= csrf_field() ?>
            <input type="hidden" name="do" value="delete">
            <input type="hidden" name="uid" value="<?= (int)$u['id'] ?>">
            <button class="btn tiny danger">Sil</button>
          </form>
          <?php endif; ?>
        </td>
      </tr>
    <?php endforeach; ?>
    </tbody>
  </table>
</div>

<div class="card narrow">
  <h3>Yeni kullanıcı ekle</h3>
  <form method="post">
    <?= csrf_field() ?>
    <input type="hidden" name="do" value="create">
    <label>Kullanıcı adı<input type="text" name="username" required></label>
    <label>Görünen ad<input type="text" name="display_name"></label>
    <label>Şifre<input type="password" name="password" required minlength="6"></label>
    <label>Yetki
      <select name="role">
        <option value="viewer">İzleyici (sadece görüntüler)</option>
        <option value="admin">Yönetici (komut + dosya)</option>
        <option value="superadmin">Süper Yönetici (her şey)</option>
      </select>
    </label>
    <button class="btn primary">Ekle</button>
  </form>
  <p class="muted small">
    <b>İzleyici:</b> sadece görüntüler. <b>Yönetici:</b> tarama, loglar, dosya indirme, yeniden başlatma.
    <b>Süper Yönetici:</b> ayrıca komut satırı, kullanıcı yönetimi ve silme.
  </p>
</div>
<?php layout_footer(); ?>
