/* Panelden gelen komutları çalıştırır */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cfg = require('./config');
const api = require('./api');
const metrics = require('./metrics');
const { runPowershell, runCmd } = require('./ps');

function specialDir(special) {
  const home = os.homedir();
  switch (special) {
    case 'downloads':   return path.join(home, 'Downloads');
    case 'desktop':     return path.join(home, 'Desktop');
    case 'documents':   return path.join(home, 'Documents');
    case 'userprofile': return home;
    case 'root':        return process.env.SystemDrive ? process.env.SystemDrive + '\\' : 'C:\\';
    default:            return home;
  }
}

function listDir(dir) {
  const entries = [];
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const it of items) {
    const full = path.join(dir, it.name);
    let size = 0, modified = '';
    try {
      const st = fs.statSync(full);
      size = st.size;
      modified = st.mtime.toISOString().slice(0, 16).replace('T', ' ');
    } catch (e) { /* erişilemeyen öğe */ }
    entries.push({ name: it.name, path: full, dir: it.isDirectory(), size, modified });
  }
  entries.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : (a.dir ? -1 : 1)));
  let parent = path.dirname(dir);
  if (parent === dir) parent = null; // kök
  return { path: dir, parent, entries: entries.slice(0, 2000) };
}

/**
 * Bir komutu çalıştırır. { status, result } döndürür.
 * ctx = { agentKey }
 */
async function execute(cmd, ctx) {
  const p = cmd.params || {};
  try {
    switch (cmd.type) {

      case 'sysinfo': {
        try { await metrics.refreshDisk(); } catch (e) {}
        const light = metrics.collectLight();
        const inf = metrics.info();
        return ok(Object.assign({}, light, inf));
      }

      case 'processes':
        return ok({ processes: await metrics.getProcesses() });

      case 'defender_status': {
        const d = await metrics.getDefender();
        return ok(d || { error: 'Defender bilgisi alınamadı' });
      }

      case 'defender_scan': {
        const type = p.type || 'quick';
        if (type === 'update') {
          const r = await runPowershell('Update-MpSignature -ErrorAction Stop; "OK"', 90000);
          return ok({ message: r.exit_code === 0 ? 'Virüs tanımları güncellendi.' : 'Güncelleme başarısız.', detail: r.stderr });
        }
        if (type === 'full') {
          await runPowershell('Start-MpScan -ScanType FullScan -AsJob | Out-Null', 15000);
          return ok({ message: 'Tam virüs taraması başlatıldı (arka planda çalışıyor, uzun sürebilir).' });
        }
        // quick (bloklayarak, zaman aşımına kadar)
        const r = await runPowershell(
          'Start-MpScan -ScanType QuickScan; (Get-MpThreatDetection -ErrorAction SilentlyContinue | Measure-Object).Count',
          110000);
        if (r.timedOut) return ok({ message: 'Hızlı tarama başlatıldı, arka planda devam ediyor.' });
        const threats = parseInt((r.stdout.trim().split(/\s+/).pop() || '0'), 10);
        return ok({ message: 'Hızlı tarama tamamlandı.', threats: isNaN(threats) ? 0 : threats });
      }

      case 'eventlog': {
        const log = ['System', 'Application', 'Security'].includes(p.log) ? p.log : 'System';
        const count = Math.min(Math.max(parseInt(p.count, 10) || 100, 10), 500);
        let level = '';
        if (p.level === 'error') level = 'Level=1,2;';
        else if (p.level === 'warning') level = 'Level=1,2,3;';
        const filter = "@{LogName='" + log + "';" + level + "}";
        const ps =
          '$ErrorActionPreference=\'SilentlyContinue\';' +
          'Get-WinEvent -FilterHashtable ' + filter + ' -MaxEvents ' + count + ' | Select-Object ' +
          '@{n=\'time\';e={$_.TimeCreated.ToString(\'yyyy-MM-dd HH:mm:ss\')}},' +
          '@{n=\'level\';e={$_.LevelDisplayName}},' +
          '@{n=\'source\';e={$_.ProviderName}},' +
          '@{n=\'id\';e={$_.Id}},' +
          '@{n=\'message\';e={ if($_.Message){($_.Message -replace \'\\s+\',\' \').Substring(0,[math]::Min(400,($_.Message -replace \'\\s+\',\' \').Length))}else{\'\'} }} ' +
          '| ConvertTo-Json -Compress -Depth 3';
        const r = await runPowershell(ps, 45000);
        let events = [];
        try { const j = JSON.parse(r.stdout.trim() || '[]'); events = Array.isArray(j) ? j : [j]; } catch (e) {}
        return ok({ events });
      }

      case 'listdir': {
        const dir = p.special ? specialDir(p.special) : (p.path || os.homedir());
        return ok(listDir(dir));
      }

      case 'getfile': {
        const fp = p.path;
        if (!fp || !fs.existsSync(fp)) return ok({ error: 'Dosya bulunamadı' });
        const st = fs.statSync(fp);
        if (st.isDirectory()) return ok({ error: 'Bu bir klasör, dosya değil' });
        if (st.size > cfg.MAX_FILE_SIZE) return ok({ error: 'Dosya çok büyük (' + Math.round(st.size / 1048576) + ' MB)' });
        const buf = fs.readFileSync(fp);
        const fileId = await api.uploadFile(ctx.agentKey, buf, path.basename(fp), 'download', cmd.id, fp);
        return ok({ file_id: fileId, name: path.basename(fp), size: st.size });
      }

      case 'screenshot': {
        const { capture } = require('./screenshot');
        const png = await capture();
        const fileId = await api.uploadFile(ctx.agentKey, png, 'ekran.png', 'screenshot', cmd.id, 'screenshot');
        return ok({ file_id: fileId });
      }

      case 'shell': {
        const command = String(p.command || '').slice(0, 8000);
        if (!command) return ok({ error: 'boş komut' });
        const r = await runPowershell(command, 110000);
        return ok({
          stdout: r.stdout.slice(0, 100000),
          stderr: r.stderr.slice(0, 20000),
          exit_code: r.exit_code,
        });
      }

      case 'reboot':
        await runCmd('shutdown', ['/r', '/t', '5', '/c', 'GVN uzaktan yeniden baslatma']);
        return ok({ message: 'Yeniden başlatma komutu gönderildi (5 sn).' });

      case 'shutdown':
        await runCmd('shutdown', ['/s', '/t', '5', '/c', 'GVN uzaktan kapatma']);
        return ok({ message: 'Kapatma komutu gönderildi (5 sn).' });

      case 'lock':
        await runCmd('rundll32.exe', ['user32.dll,LockWorkStation']);
        return ok({ message: 'Oturum kilitlendi.' });

      case 'killproc': {
        const pid = parseInt(p.pid, 10);
        if (!pid) return ok({ error: 'geçersiz PID' });
        const r = await runCmd('taskkill', ['/PID', String(pid), '/F', '/T']);
        return ok({ message: r.exit_code === 0 ? 'İşlem sonlandırıldı.' : 'Sonlandırılamadı.', detail: r.stderr });
      }

      default:
        return { status: 'error', result: { error: 'bilinmeyen komut: ' + cmd.type } };
    }
  } catch (e) {
    return { status: 'error', result: { error: String(e && e.message || e) } };
  }
}

function ok(result) { return { status: 'done', result }; }

module.exports = { execute };
