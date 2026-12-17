<?php
require_once __DIR__ . '/_layout.php';
require_login();

$page = max(1, (int)($_GET['p'] ?? 1));
$per = 60;
$off = ($page - 1) * $per;

$total = (int)db()->query('SELECT COUNT(*) FROM logs')->fetchColumn();
$rows = db()->query(
    "SELECT l.*, a.username, c.label, c.hostname
     FROM logs l
     LEFT JOIN admins a ON a.id = l.admin_id
     LEFT JOIN computers c ON c.id = l.computer_id
     ORDER BY l.id DESC LIMIT $per OFFSET $off"
)->fetchAll();

layout_header('Kayıtlar', 'logs');
?>
<div class="page-head"><h1>İşlem Kayıtları</h1><span class="muted"><?= $total ?> kayıt</span></div>
<div class="card">
  <table class="tbl">
    <thead><tr><th>Zaman</th><th>Kullanıcı</th><th>Bilgisayar</th><th>İşlem</th><th>Ayrıntı</th></tr></thead>
    <tbody>
    <?php foreach ($rows as $r): ?>
      <tr>
        <td class="muted small nowrap"><?= h(date('d.m.Y H:i', strtotime($r['created_at']))) ?></td>
        <td><?= h($r['username'] ?: '-') ?></td>
        <td><?= h($r['label'] ?: $r['hostname'] ?: '-') ?></td>
        <td><code><?= h($r['action']) ?></code></td>
        <td class="muted small"><?= h(mb_strimwidth((string)$r['detail'], 0, 90, '…')) ?></td>
      </tr>
    <?php endforeach; ?>
    <?php if (!$rows): ?><tr><td colspan="5" class="muted">Kayıt yok.</td></tr><?php endif; ?>
    </tbody>
  </table>
</div>
<div class="pager">
  <?php if ($page > 1): ?><a class="btn tiny" href="?p=<?= $page-1 ?>">← Önceki</a><?php endif; ?>
  <span class="muted">Sayfa <?= $page ?> / <?= max(1, ceil($total/$per)) ?></span>
  <?php if ($off + $per < $total): ?><a class="btn tiny" href="?p=<?= $page+1 ?>">Sonraki →</a><?php endif; ?>
</div>
<?php layout_footer(); ?>
