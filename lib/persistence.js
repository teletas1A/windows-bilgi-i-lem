/* Otomatik başlatma + watchdog (kapatılırsa yeniden açılma) */
const { execFile } = require('child_process');

const TASK_LOGON = 'GVN Agent';
const TASK_WATCH = 'GVN Agent Watchdog';

function sch(args) {
  return new Promise((resolve) => {
    execFile('schtasks.exe', args, { windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/**
 * Otomatik başlatma + watchdog görevlerini kurar (idempotent).
 * Kullanıcı bazlı görevlerdir, yönetici hakkı gerektirmez.
 */
async function ensure(exePath) {
  const tr = '"' + exePath + '" --hidden';
  // Açılışta (oturum açılınca) başlat
  await sch(['/Create', '/TN', TASK_LOGON, '/TR', tr, '/SC', 'ONLOGON', '/F']);
  // Her 5 dakikada bir kontrol et (çalışmıyorsa yeniden başlatır; çalışıyorsa tek-örnek kilidi anında kapatır)
  await sch(['/Create', '/TN', TASK_WATCH, '/TR', tr, '/SC', 'MINUTE', '/MO', '5', '/F']);
}

/** Görevleri kaldırır (ajanı durdururken / kaldırırken) */
async function remove() {
  await sch(['/Delete', '/TN', TASK_LOGON, '/F']);
  await sch(['/Delete', '/TN', TASK_WATCH, '/F']);
}

module.exports = { ensure, remove, TASK_LOGON, TASK_WATCH };
