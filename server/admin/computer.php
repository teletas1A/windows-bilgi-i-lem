<?php
require_once __DIR__ . '/_layout.php';
$me = require_login();

$id = (int)($_GET['id'] ?? 0);
$stmt = db()->prepare('SELECT * FROM computers WHERE id = ?');
$stmt->execute([$id]);
$c = $stmt->fetch();
if (!$c) { http_response_code(404); die('Bilgisayar bulunamadı.'); }

// --- POST eylemleri (etiket, not, silme) ---
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $do = $_POST['do'] ?? '';
    if ($do === 'save' && can('action')) {
        db()->prepare('UPDATE computers SET label = ?, notes = ? WHERE id = ?')
            ->execute([mb_substr(trim($_POST['label'] ?? ''), 0, 128), mb_substr(trim($_POST['notes'] ?? ''), 0, 2000), $id]);
        audit_log('edit', 'Bilgisayar bilgisi güncellendi', $id, $me['id']);
        flash('Kaydedildi.');
        header('Location: computer.php?id=' . $id); exit;
    }
    if ($do === 'delete' && can('delete')) {
        db()->prepare('DELETE FROM computers WHERE id = ?')->execute([$id]);
        audit_log('delete', 'Bilgisayar silindi: ' . ($c['label'] ?: $c['hostname']), null, $me['id']);
        flash('Bilgisayar silindi.');
        header('Location: index.php'); exit;
    }
}

$m = db()->prepare('SELECT * FROM metrics WHERE computer_id = ?');
$m->execute([$id]);
$metrics = $m->fetch() ?: [];
$on = is_online($c['last_seen']);

layout_header(($c['label'] ?: $c['hostname'] ?: ('PC #' . $id)), 'dashboard');
show_flash();
?>
<a href="index.php" class="back">← Tüm bilgisayarlar</a>

<div class="page-head">
  <h1>
    <span class="dot <?= $on ? 'green' : 'gray' ?>"></span>
    <?= h($c['label'] ?: $c['hostname'] ?: ('PC #' . $id)) ?>
  </h1>
  <div class="stats">
    <span class="pill <?= $on ? 'green' : 'gray' ?>"><?= $on ? 'çevrimiçi' : 'çevrimdışı' ?></span>
    <span class="pill">Son görülme: <?= h(time_ago($c['last_seen'])) ?></span>
  </div>
</div>

<div class="info-row">
  <div class="kv"><span>Bilgisayar adı</span><b><?= h($c['hostname'] ?: '-') ?></b></div>
  <div class="kv"><span>İşletim sistemi</span><b><?= h($c['os'] ?: '-') ?></b></div>
  <div class="kv"><span>Aktif kullanıcı</span><b><?= h($c['active_user'] ?: '-') ?></b></div>
  <div class="kv"><span>Yerel IP</span><b><?= h($c['local_ip'] ?: '-') ?></b></div>
  <div class="kv"><span>Genel IP</span><b><?= h($c['public_ip'] ?: '-') ?></b></div>
  <div class="kv"><span>Ajan sürümü</span><b><?= h($c['agent_version'] ?: '-') ?></b></div>
</div>

<?php if (!$on): ?>
<div class="flash warn">Bu bilgisayar şu anda çevrimdışı. Gönderdiğiniz komutlar, bilgisayar tekrar çevrimiçi olunca çalıştırılacaktır.</div>
<?php endif; ?>

<nav class="tabs">
  <button class="tab on" data-tab="genel">Genel</button>
  <button class="tab" data-tab="islemler">İşlemler</button>
  <button class="tab" data-tab="guvenlik">Güvenlik / Virüs</button>
  <button class="tab" data-tab="loglar">Olay Günlükleri</button>
  <button class="tab" data-tab="dosyalar">Dosyalar</button>
  <?php if (can('action')): ?><button class="tab" data-tab="uzaktan">Uzaktan Yönetim</button><?php endif; ?>
  <button class="tab" data-tab="ayarlar">Ayarlar</button>
</nav>

<!-- ======================= GENEL ======================= -->
<section class="tabpane on" id="tab-genel">
  <div class="cards3">
    <div class="card metric"><h3>İşlemci</h3>
      <div class="big" id="g-cpu">-</div>
      <div class="muted small" id="g-cpuname"></div>
    </div>
    <div class="card metric"><h3>Bellek (RAM)</h3>
      <div class="big" id="g-ram">-</div>
      <div class="muted small" id="g-ramdetail"></div>
    </div>
    <div class="card metric"><h3>Çalışma süresi</h3>
      <div class="big" id="g-uptime">-</div>
      <div class="muted small">Açılıştan beri</div>
    </div>
  </div>
  <div class="card">
    <div class="card-h"><h3>Diskler</h3><button class="btn tiny" onclick="GVN.refreshMetrics()">Yenile</button></div>
    <div id="g-disks" class="disks">Yükleniyor…</div>
  </div>
  <?php if (can('action')): ?>
  <div class="actions-bar">
    <button class="btn" onclick="GVN.run(<?= $id ?>,'sysinfo',{},GVN.renderSysinfo)">Sistem bilgisini güncelle</button>
    <button class="btn" onclick="GVN.run(<?= $id ?>,'screenshot',{},GVN.renderScreenshot)">📷 Ekran görüntüsü al</button>
  </div>
  <div id="screenshot-box"></div>
  <?php endif; ?>
</section>

<!-- ======================= İŞLEMLER ======================= -->
<section class="tabpane" id="tab-islemler">
  <div class="card-h"><h3>Çalışan işlemler</h3>
    <?php if (can('action')): ?><button class="btn tiny" onclick="GVN.run(<?= $id ?>,'processes',{},GVN.renderProcesses)">Yenile</button><?php endif; ?>
  </div>
  <div id="proc-box"><div class="muted">“Yenile”ye basın.</div></div>
</section>

<!-- ======================= GÜVENLİK ======================= -->
<section class="tabpane" id="tab-guvenlik">
  <div class="card" id="defender-box">
    <div class="card-h"><h3>Windows Defender Durumu</h3>
      <?php if (can('action')): ?><button class="btn tiny" onclick="GVN.run(<?= $id ?>,'defender_status',{},GVN.renderDefender)">Yenile</button><?php endif; ?>
    </div>
    <div id="defender-detail" class="muted">“Yenile”ye basın.</div>
  </div>
  <?php if (can('action')): ?>
  <div class="actions-bar">
    <button class="btn primary" onclick="GVN.scan(<?= $id ?>,'quick')">⚡ Hızlı Virüs Taraması</button>
    <button class="btn" onclick="GVN.scan(<?= $id ?>,'full')">🛡️ Tam Virüs Taraması</button>
    <button class="btn" onclick="GVN.run(<?= $id ?>,'defender_scan',{type:'update'},GVN.renderScanResult)">Tanımları güncelle</button>
  </div>
  <div id="scan-box"></div>
  <?php endif; ?>
</section>

<!-- ======================= LOGLAR ======================= -->
<section class="tabpane" id="tab-loglar">
  <?php if (can('action')): ?>
  <div class="actions-bar">
    <label>Günlük:
      <select id="log-source">
        <option value="System">Sistem</option>
        <option value="Application">Uygulama</option>
        <option value="Security">Güvenlik</option>
      </select>
    </label>
    <label>Seviye:
      <select id="log-level">
        <option value="error">Hata + Kritik</option>
        <option value="warning">Uyarı ve üstü</option>
        <option value="all">Tümü</option>
      </select>
    </label>
    <label>Adet: <input type="number" id="log-count" value="100" min="10" max="500" style="width:80px"></label>
    <button class="btn primary" onclick="GVN.loadLogs(<?= $id ?>)">Getir</button>
  </div>
  <?php endif; ?>
  <div id="log-box"><div class="muted">Günlükleri getirmek için “Getir”e basın.</div></div>
</section>

<!-- ======================= DOSYALAR ======================= -->
<section class="tabpane" id="tab-dosyalar">
  <?php if (can('action')): ?>
  <div class="actions-bar">
    <span class="muted">Hızlı:</span>
    <button class="btn tiny" onclick="GVN.listDir(<?= $id ?>,{special:'downloads'})">⬇ İndirilenler</button>
    <button class="btn tiny" onclick="GVN.listDir(<?= $id ?>,{special:'desktop'})">🖥 Masaüstü</button>
    <button class="btn tiny" onclick="GVN.listDir(<?= $id ?>,{special:'documents'})">📄 Belgeler</button>
    <button class="btn tiny" onclick="GVN.listDir(<?= $id ?>,{special:'userprofile'})">👤 Kullanıcı</button>
    <button class="btn tiny" onclick="GVN.listDir(<?= $id ?>,{special:'root'})">💽 C:\</button>
  </div>
  <div class="actions-bar">
    <input type="text" id="path-input" placeholder="Klasör yolu, örn: C:\Users\Kasa\Downloads" style="flex:1">
    <button class="btn" onclick="GVN.listDir(<?= $id ?>,{path:document.getElementById('path-input').value})">Listele</button>
  </div>
  <?php endif; ?>
  <div id="file-box"><div class="muted">Bir klasör seçin.</div></div>

  <div class="card" style="margin-top:16px">
    <div class="card-h"><h3>İndirilen dosyalar</h3><button class="btn tiny" onclick="GVN.loadFiles(<?= $id ?>)">Yenile</button></div>
    <div id="downloads-box" class="muted">Yükleniyor…</div>
  </div>
</section>

<!-- ======================= UZAKTAN YÖNETİM ======================= -->
<?php if (can('action')): ?>
<section class="tabpane" id="tab-uzaktan">
  <div class="actions-bar">
    <button class="btn warn" onclick="GVN.power(<?= $id ?>,'lock')">🔒 Oturumu kilitle</button>
    <button class="btn warn" onclick="GVN.power(<?= $id ?>,'reboot')">🔁 Yeniden başlat</button>
    <button class="btn danger" onclick="GVN.power(<?= $id ?>,'shutdown')">⏻ Kapat</button>
  </div>
  <?php if (can('shell')): ?>
  <div class="card">
    <div class="card-h"><h3>Komut satırı (PowerShell)</h3></div>
    <p class="muted small">Dikkat: Bu komutlar uzaktaki bilgisayarda doğrudan çalışır. Yalnızca ne yaptığınızı biliyorsanız kullanın.</p>
    <div class="actions-bar">
      <input type="text" id="shell-input" placeholder="Örn: Get-Process | Select -First 5" style="flex:1"
             onkeydown="if(event.key==='Enter')GVN.shell(<?= $id ?>)">
      <button class="btn primary" onclick="GVN.shell(<?= $id ?>)">Çalıştır</button>
    </div>
    <pre id="shell-out" class="console"></pre>
  </div>
  <?php else: ?>
  <p class="muted">Komut satırı yalnızca süper yönetici yetkisindedir.</p>
  <?php endif; ?>
</section>
<?php endif; ?>

<!-- ======================= AYARLAR ======================= -->
<section class="tabpane" id="tab-ayarlar">
  <?php if (can('action')): ?>
  <form method="post" class="card narrow">
    <?= csrf_field() ?>
    <input type="hidden" name="do" value="save">
    <label>Görünen ad / etiket
      <input type="text" name="label" value="<?= h($c['label']) ?>" placeholder="Örn: Kasa 1, Depo PC">
    </label>
    <label>Notlar
      <textarea name="notes" rows="3"><?= h($c['notes']) ?></textarea>
    </label>
    <button class="btn primary">Kaydet</button>
  </form>
  <?php endif; ?>
  <?php if (can('delete')): ?>
  <form method="post" class="card narrow danger-zone" onsubmit="return confirm('Bu bilgisayarı panelden silmek istediğinize emin misiniz? Ajan tekrar bağlanırsa yeniden kaydolur.');">
    <?= csrf_field() ?>
    <input type="hidden" name="do" value="delete">
    <h3>Tehlikeli bölge</h3>
    <p class="muted small">Bilgisayarı panelden siler (geçmiş kayıtları dahil).</p>
    <button class="btn danger">Bilgisayarı sil</button>
  </form>
  <?php endif; ?>
</section>

<script>
  window.GVN_CTX = {
    computerId: <?= $id ?>,
    csrf: <?= json_encode(csrf_token()) ?>,
    canAction: <?= can('action') ? 'true' : 'false' ?>,
    metrics: <?= json_encode([
        'cpu_percent'  => $metrics['cpu_percent'] ?? null,
        'cpu_name'     => $metrics['cpu_name'] ?? '',
        'ram_total'    => $metrics['ram_total'] ?? null,
        'ram_used'     => $metrics['ram_used'] ?? null,
        'uptime'       => $metrics['uptime'] ?? null,
        'disk_json'    => $metrics['disk_json'] ?? null,
        'defender_json'=> $metrics['defender_json'] ?? null,
        'processes_json'=> $metrics['processes_json'] ?? null,
    ], JSON_UNESCAPED_UNICODE) ?>
  };
</script>
<?php layout_footer(); ?>
