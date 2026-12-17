/* ============================================================
   GVN - Panel arayüz betiği
   ============================================================ */
(function () {
  'use strict';

  var GVN = window.GVN || {};
  window.GVN = GVN;

  var CTX = window.GVN_CTX || {};

  // ---------- yardımcılar ----------
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function bytes(b) {
    b = Number(b) || 0;
    var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return (Math.round(b * 10) / 10) + ' ' + u[i];
  }
  function uptimeStr(sec) {
    sec = Number(sec) || 0;
    var d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    var p = [];
    if (d) p.push(d + 'g'); if (h) p.push(h + 's'); if (m) p.push(m + 'd');
    return p.length ? p.join(' ') : (sec + 'sn');
  }
  function toast(msg, type) {
    var t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 3500);
  }
  function spinner(target, text) {
    if (typeof target === 'string') target = el(target);
    if (target) target.innerHTML = '<div class="loading"><span class="spin"></span> ' + esc(text || 'Bekleniyor…') + '</div>';
  }

  // ---------- komut oluştur + sonucu bekle ----------
  GVN.createCmd = function (computerId, type, params) {
    return fetch('api.php?action=cmd_create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ computer_id: computerId, type: type, params: params || {}, csrf: CTX.csrf })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Komut gönderilemedi');
      return j.command_id;
    });
  };

  GVN.pollCmd = function (commandId, timeoutMs) {
    timeoutMs = timeoutMs || 90000;
    var start = Date.now();
    return new Promise(function (resolve, reject) {
      (function tick() {
        fetch('api.php?action=cmd_get&id=' + commandId)
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j.ok) return reject(new Error(j.error || 'hata'));
            var c = j.command;
            if (c.status === 'done' || c.status === 'error') {
              var parsed = null;
              try { parsed = c.result ? JSON.parse(c.result) : null; } catch (e) { parsed = c.result; }
              c.parsed = parsed;
              return resolve(c);
            }
            if (Date.now() - start > timeoutMs) {
              return reject(new Error('Bilgisayar yanıt vermedi (zaman aşımı). Çevrimdışı olabilir.'));
            }
            setTimeout(tick, 1500);
          })
          .catch(reject);
      })();
    });
  };

  // create + poll + render
  GVN.run = function (computerId, type, params, renderer, box, timeout) {
    if (box) spinner(box, 'Komut gönderildi, bilgisayardan yanıt bekleniyor…');
    return GVN.createCmd(computerId, type, params)
      .then(function (cid) { return GVN.pollCmd(cid, timeout); })
      .then(function (c) {
        if (c.status === 'error') {
          toast('Hata: ' + (typeof c.parsed === 'string' ? c.parsed : JSON.stringify(c.parsed)), 'err');
          if (box) el(box) && (el(box).innerHTML = '<div class="flash err">Komut hatayla döndü.</div>');
        }
        if (renderer) renderer(c.parsed, c);
        return c;
      })
      .catch(function (e) {
        toast(e.message, 'err');
        if (box) el(box) && (el(box).innerHTML = '<div class="flash err">' + esc(e.message) + '</div>');
      });
  };

  // ---------- GENEL sekme ----------
  function renderGeneral(d) {
    if (d.cpu_percent != null) { el('g-cpu').textContent = Math.round(d.cpu_percent) + '%'; }
    if (d.cpu_name) el('g-cpuname').textContent = d.cpu_name;
    if (d.ram_total) {
      var pct = Math.round(d.ram_used / d.ram_total * 100);
      el('g-ram').textContent = pct + '%';
      el('g-ramdetail').textContent = bytes(d.ram_used) + ' / ' + bytes(d.ram_total);
    }
    if (d.uptime != null) el('g-uptime').textContent = uptimeStr(d.uptime);

    var disks = d.disk_json ? safeParse(d.disk_json) : (d.disk || null);
    var box = el('g-disks');
    if (disks && disks.length) {
      box.innerHTML = disks.map(function (dk) {
        var total = dk.total || 0, free = dk.free || 0, used = (dk.used != null ? dk.used : total - free);
        var pct = total ? Math.round(used / total * 100) : 0;
        return '<div class="disk"><div class="disk-h"><b>' + esc(dk.drive || dk.name || '') + '</b>' +
          '<span>' + bytes(free) + ' boş / ' + bytes(total) + '</span></div>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
      }).join('');
    } else {
      box.innerHTML = '<div class="muted">Veri yok. “Sistem bilgisini güncelle”ye basın.</div>';
    }
  }
  function safeParse(s) { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch (e) { return null; } }

  GVN.renderSysinfo = function (d) { if (d) { renderGeneral(d); toast('Sistem bilgisi güncellendi'); } };
  GVN.refreshMetrics = function () {
    fetch('api.php?action=metrics&computer_id=' + CTX.computerId)
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.ok) renderGeneral(j.data); });
  };

  GVN.renderScreenshot = function (d) {
    var box = el('screenshot-box');
    if (d && d.file_id) {
      box.innerHTML = '<div class="card"><div class="card-h"><h3>Ekran görüntüsü</h3>' +
        '<a class="btn tiny" target="_blank" href="download.php?id=' + d.file_id + '">İndir</a></div>' +
        '<a target="_blank" href="download.php?inline=1&id=' + d.file_id + '">' +
        '<img class="shot" src="download.php?inline=1&id=' + d.file_id + '"></a></div>';
    }
  };

  // ---------- İŞLEMLER ----------
  GVN.renderProcesses = function (d) {
    var list = (d && (d.processes || d)) || [];
    if (!Array.isArray(list)) list = [];
    var rows = list.map(function (p) {
      return '<tr><td>' + esc(p.pid) + '</td><td>' + esc(p.name) + '</td>' +
        '<td>' + (p.cpu != null ? esc(p.cpu) : '-') + '</td>' +
        '<td>' + (p.mem != null ? bytes(p.mem) : '-') + '</td>' +
        '<td>' + (CTX.canAction ? '<button class="btn tiny danger" onclick="GVN.kill(' + CTX.computerId + ',' + esc(p.pid) + ')">Sonlandır</button>' : '') + '</td></tr>';
    }).join('');
    el('proc-box').innerHTML = '<div class="card"><table class="tbl"><thead><tr><th>PID</th><th>İşlem</th><th>CPU</th><th>Bellek</th><th></th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="5" class="muted">Veri yok</td></tr>') + '</tbody></table></div>';
  };
  GVN.kill = function (cid, pid) {
    if (!confirm('PID ' + pid + ' işlemi sonlandırılsın mı?')) return;
    GVN.run(cid, 'killproc', { pid: pid }, function () { toast('Sonlandırma komutu gönderildi'); GVN.run(cid, 'processes', {}, GVN.renderProcesses, 'proc-box'); });
  };

  // ---------- GÜVENLİK / DEFENDER ----------
  GVN.renderDefender = function (d) {
    var box = el('defender-detail');
    if (!d) { box.innerHTML = '<div class="muted">Veri yok</div>'; return; }
    function yn(v) { return v ? '<span class="ok-badge">Açık</span>' : '<span class="err-badge">Kapalı</span>'; }
    box.innerHTML =
      '<div class="kv"><span>Antivirüs</span><b>' + yn(d.antivirus_enabled) + '</b></div>' +
      '<div class="kv"><span>Gerçek zamanlı koruma</span><b>' + yn(d.realtime) + '</b></div>' +
      '<div class="kv"><span>Tanım sürümü</span><b>' + esc(d.signature_version || '-') + '</b></div>' +
      '<div class="kv"><span>Tanım yaşı</span><b>' + esc(d.signature_age_days != null ? d.signature_age_days + ' gün' : '-') + '</b></div>' +
      '<div class="kv"><span>Son hızlı tarama</span><b>' + esc(d.last_quick_scan || '-') + '</b></div>' +
      '<div class="kv"><span>Son tam tarama</span><b>' + esc(d.last_full_scan || '-') + '</b></div>';
  };
  GVN.scan = function (cid, type) {
    var label = type === 'full' ? 'Tam' : 'Hızlı';
    spinner('scan-box', label + ' tarama başlatılıyor…');
    GVN.run(cid, 'defender_scan', { type: type }, GVN.renderScanResult, 'scan-box', 120000);
  };
  GVN.renderScanResult = function (d) {
    var box = el('scan-box');
    if (!d) return;
    box.innerHTML = '<div class="flash ok">' + esc(d.message || 'İşlem tamamlandı.') +
      (d.threats != null ? ' Bulunan tehdit: ' + esc(d.threats) : '') + '</div>';
  };

  // ---------- OLAY GÜNLÜKLERİ ----------
  GVN.loadLogs = function (cid) {
    var src = el('log-source').value, level = el('log-level').value, count = el('log-count').value;
    spinner('log-box', 'Günlükler getiriliyor…');
    GVN.run(cid, 'eventlog', { log: src, level: level, count: Number(count) || 100 }, function (d) {
      var evts = (d && (d.events || d)) || [];
      if (!Array.isArray(evts)) evts = [];
      var rows = evts.map(function (e) {
        return '<tr class="lvl-' + esc((e.level || '').toLowerCase()) + '"><td class="nowrap muted small">' + esc(e.time) + '</td>' +
          '<td>' + esc(e.level) + '</td><td>' + esc(e.source) + '</td><td>' + esc(e.id) + '</td>' +
          '<td class="msg">' + esc(e.message) + '</td></tr>';
      }).join('');
      el('log-box').innerHTML = '<div class="card"><table class="tbl logtbl"><thead><tr><th>Zaman</th><th>Seviye</th><th>Kaynak</th><th>ID</th><th>Mesaj</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="5" class="muted">Kayıt bulunamadı</td></tr>') + '</tbody></table></div>';
    }, 'log-box');
  };

  // ---------- DOSYALAR ----------
  GVN.listDir = function (cid, params) {
    spinner('file-box', 'Klasör okunuyor…');
    GVN.run(cid, 'listdir', params, function (d) {
      if (!d || !d.entries) { el('file-box').innerHTML = '<div class="flash err">Klasör okunamadı.</div>'; return; }
      if (el('path-input')) el('path-input').value = d.path || '';
      var up = d.parent ? '<tr onclick="GVN.listDir(' + cid + ',{path:' + JSON.stringify(d.parent) + '})" class="clickrow"><td>📁 ..</td><td></td><td></td></tr>' : '';
      var rows = d.entries.map(function (f) {
        if (f.dir) {
          return '<tr class="clickrow" onclick="GVN.listDir(' + cid + ',{path:' + JSON.stringify(f.path) + '})">' +
            '<td>📁 ' + esc(f.name) + '</td><td></td><td class="muted small">' + esc(f.modified || '') + '</td></tr>';
        }
        return '<tr><td>📄 ' + esc(f.name) + '</td><td>' + bytes(f.size) + '</td>' +
          '<td class="muted small">' + esc(f.modified || '') +
          ' <button class="btn tiny" onclick="GVN.getFile(' + cid + ',' + JSON.stringify(f.path) + ')">İndir</button></td></tr>';
      }).join('');
      el('file-box').innerHTML = '<div class="card"><div class="path-bar">' + esc(d.path) + '</div>' +
        '<table class="tbl filetbl"><thead><tr><th>Ad</th><th>Boyut</th><th>Değişiklik</th></tr></thead><tbody>' +
        up + (rows || '<tr><td colspan="3" class="muted">Boş klasör</td></tr>') + '</tbody></table></div>';
    }, 'file-box');
  };
  GVN.getFile = function (cid, path) {
    toast('Dosya bilgisayardan alınıyor…');
    GVN.run(cid, 'getfile', { path: path }, function (d) {
      if (d && d.file_id) {
        toast('Dosya hazır, indiriliyor');
        window.open('download.php?id=' + d.file_id, '_blank');
        GVN.loadFiles(cid);
      } else {
        toast('Dosya alınamadı' + (d && d.error ? ': ' + d.error : ''), 'err');
      }
    }, null, 120000);
  };
  GVN.loadFiles = function (cid) {
    fetch('api.php?action=files_recent&computer_id=' + cid)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) return;
        var box = el('downloads-box');
        if (!j.files.length) { box.innerHTML = '<div class="muted">Henüz indirilen dosya yok.</div>'; return; }
        box.innerHTML = '<table class="tbl"><thead><tr><th>Tür</th><th>Dosya</th><th>Boyut</th><th>Zaman</th><th></th></tr></thead><tbody>' +
          j.files.map(function (f) {
            return '<tr><td>' + (f.kind === 'screenshot' ? '📷' : '📄') + '</td>' +
              '<td>' + esc((f.original_path || f.stored_name).split(/[\\/]/).pop()) + '</td>' +
              '<td>' + bytes(f.size) + '</td><td class="muted small nowrap">' + esc(f.created_at) + '</td>' +
              '<td><a class="btn tiny" target="_blank" href="download.php?id=' + f.id + '">İndir</a></td></tr>';
          }).join('') + '</tbody></table>';
      });
  };

  // ---------- UZAKTAN YÖNETİM ----------
  GVN.power = function (cid, type) {
    var names = { lock: 'oturumu kilitlemek', reboot: 'yeniden başlatmak', shutdown: 'kapatmak' };
    if (!confirm('Bu bilgisayarı ' + names[type] + ' istediğinize emin misiniz?')) return;
    GVN.run(cid, type, {}, function (d) { toast((d && d.message) || 'Komut gönderildi'); });
  };
  GVN.shell = function (cid) {
    var input = el('shell-input'), cmd = input.value.trim();
    if (!cmd) return;
    var out = el('shell-out');
    out.textContent = '> ' + cmd + '\n(çalıştırılıyor…)';
    GVN.run(cid, 'shell', { command: cmd }, function (d) {
      if (!d) { out.textContent = '> ' + cmd + '\n(yanıt yok)'; return; }
      out.textContent = '> ' + cmd + '\n\n' + (d.stdout || '') + (d.stderr ? '\n[STDERR]\n' + d.stderr : '') +
        '\n\n[çıkış kodu: ' + (d.exit_code != null ? d.exit_code : '?') + ']';
    }, null, 120000);
  };

  // ---------- sekmeler ----------
  function initTabs() {
    var tabs = document.querySelectorAll('.tab');
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('on'); });
        document.querySelectorAll('.tabpane').forEach(function (x) { x.classList.remove('on'); });
        t.classList.add('on');
        var pane = el('tab-' + t.dataset.tab);
        if (pane) pane.classList.add('on');
        if (t.dataset.tab === 'dosyalar') GVN.loadFiles(CTX.computerId);
      });
    });
  }

  // ---------- başlangıç ----------
  document.addEventListener('DOMContentLoaded', function () {
    if (document.querySelector('.tab')) initTabs();
    if (CTX.metrics && el('g-cpu')) renderGeneral(CTX.metrics);
    if (CTX.metrics && CTX.metrics.defender_json && el('defender-detail')) {
      var dj = safeParse(CTX.metrics.defender_json);
      if (dj) GVN.renderDefender(dj);
    }
    if (CTX.metrics && CTX.metrics.processes_json && el('proc-box')) {
      var pj = safeParse(CTX.metrics.processes_json);
      if (pj) GVN.renderProcesses(pj);
    }
  });
})();
