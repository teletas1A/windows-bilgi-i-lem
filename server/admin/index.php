<?php
require_once __DIR__ . '/_layout.php';
require_login();

$rows = db()->query(
    'SELECT c.*, m.cpu_percent, m.ram_total, m.ram_used, m.uptime, m.disk_json
     FROM computers c LEFT JOIN metrics m ON m.computer_id = c.id
     ORDER BY c.last_seen DESC'
)->fetchAll();

$online = 0;
foreach ($rows as $r) if (is_online($r['last_seen'])) $online++;

layout_header('Bilgisayarlar', 'dashboard');
show_flash();
?>
<div class="page-head">
  <h1>Bilgisayarlar</h1>
  <div class="stats">
    <span class="pill green"><?= $online ?> çevrimiçi</span>
    <span class="pill gray"><?= count($rows) - $online ?> çevrimdışı</span>
    <span class="pill"><?= count($rows) ?> toplam</span>
  </div>
</div>

<?php if (!$rows): ?>
  <div class="empty">
    <p>Henüz kayıtlı bilgisayar yok.</p>
    <p class="muted">Mağaza bilgisayarlarına GVN ajanını kurduğunuzda burada otomatik görünürler.</p>
  </div>
<?php else: ?>
<div class="grid">
  <?php foreach ($rows as $r):
      $on = is_online($r['last_seen']);
      $ramPct = ($r['ram_total'] > 0) ? round($r['ram_used'] / $r['ram_total'] * 100) : 0;
  ?>
  <a class="card comp <?= $on ? 'online' : 'offline' ?>" href="computer.php?id=<?= (int)$r['id'] ?>">
    <div class="card-top">
      <span class="dot"></span>
      <strong><?= h($r['label'] ?: $r['hostname'] ?: ('PC #' . $r['id'])) ?></strong>
      <span class="badge"><?= $on ? 'çevrimiçi' : 'çevrimdışı' ?></span>
    </div>
    <div class="card-body">
      <div class="kv"><span>Bilgisayar</span><b><?= h($r['hostname'] ?: '-') ?></b></div>
      <div class="kv"><span>Kullanıcı</span><b><?= h($r['active_user'] ?: '-') ?></b></div>
      <div class="kv"><span>İşletim S.</span><b><?= h(mb_strimwidth((string)$r['os'], 0, 34, '…')) ?></b></div>
      <div class="meters">
        <div class="meter"><label>CPU</label><div class="bar"><i style="width:<?= (int)round($r['cpu_percent'] ?? 0) ?>%"></i></div><span><?= $r['cpu_percent'] !== null ? round($r['cpu_percent']) . '%' : '-' ?></span></div>
        <div class="meter"><label>RAM</label><div class="bar"><i style="width:<?= $ramPct ?>%"></i></div><span><?= $r['ram_total'] ? $ramPct . '%' : '-' ?></span></div>
      </div>
      <div class="kv"><span>Son görülme</span><b><?= h(time_ago($r['last_seen'])) ?></b></div>
    </div>
  </a>
  <?php endforeach; ?>
</div>
<?php endif; ?>

<p class="muted small" style="margin-top:20px">Sayfa 20 saniyede bir yenilenir.</p>
<script>setTimeout(function(){location.reload();}, 20000);</script>
<?php layout_footer(); ?>
