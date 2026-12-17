/* ============================================================
   GVN Ajanı  (main.js)
   ------------------------------------------------------------
   Mağaza bilgisayarlarında ARKA PLANDA, GİZLİ çalışır:
     - Açılışta otomatik başlar (oturum açılınca + 5 dk'da bir watchdog)
     - Panele kaydolur, sistem bilgisi gönderir, komutları çalıştırır
     - Pencere açmaz, kullanıcıya görünmez
     - Yalnızca yönetici şifresiyle durdurulabilir:
         GVN.exe --stop --pass=teletas1A
         GVN.exe --uninstall --pass=teletas1A
   ============================================================ */

const { app } = require('electron');
const cfg = require('./lib/config');
const api = require('./lib/api');
const store = require('./lib/store');
const metrics = require('./lib/metrics');
const cmdRunner = require('./lib/commands');
const persistence = require('./lib/persistence');

// Çökmeleri sessizce yut; ajan çalışmaya devam etsin
process.on('uncaughtException', (e) => { try { console.error('uncaught', e); } catch (_) {} });
process.on('unhandledRejection', (e) => { try { console.error('unhandled', e); } catch (_) {} });

// ---- komut satırı argümanlarını çöz ----
function parseControl(argv) {
  let pass = '';
  for (const a of argv) if (a.indexOf('--pass=') === 0) pass = a.slice(7);
  let action = null;
  if (argv.includes('--uninstall')) action = 'uninstall';
  else if (argv.includes('--stop')) action = 'stop';
  return { action, pass };
}

async function doControl(action) {
  try { await persistence.remove(); } catch (e) {}
  try { app.setLoginItemSettings({ openAtLogin: false }); } catch (e) {}
  if (action === 'uninstall') { try { store.clear(); } catch (e) {} }
}

// ============================================================
//  Tek örnek kilidi
// ============================================================
const gotLock = app.requestSingleInstanceLock();
const myControl = parseControl(process.argv);

if (!gotLock) {
  // Zaten çalışan bir örnek var. Kontrol argümanları ona iletildi (second-instance).
  // Bu ikinci süreç çıksın.
  app.quit();
} else {
  // Başka bir örnek --stop/--uninstall ile başlatılırsa burası tetiklenir
  app.on('second-instance', async (event, argv) => {
    const ctrl = parseControl(argv);
    if (ctrl.action) {
      if (ctrl.pass === cfg.STOP_PASSWORD) {
        await doControl(ctrl.action);
        app.quit();
      }
      // yanlış şifre -> hiçbir şey yapma (ajan çalışmaya devam eder)
    }
  });

  app.on('window-all-closed', () => { /* pencere yok; kapanma, çalışmaya devam et */ });

  app.whenReady().then(async () => {
    // Bu örnek kontrol komutuyla açıldıysa (çalışan örnek yoktu): uygula ve çık
    if (myControl.action) {
      if (myControl.pass === cfg.STOP_PASSWORD) await doControl(myControl.action);
      app.quit();
      return;
    }

    // Normal ajan başlatma
    try { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); } catch (e) {}
    try { await persistence.ensure(process.execPath); } catch (e) {}

    startAgent();
  });
}

// ============================================================
//  Ajan döngüsü
// ============================================================
let agentKey = null;
let cycle = 0;
let busy = false;

async function ensureEnrolled() {
  if (!agentKey) agentKey = (store.load() || {}).agent_key || null;
  if (agentKey) return true;
  try {
    const inf = metrics.info();
    agentKey = await api.enroll({
      hostname: inf.hostname,
      os: inf.os,
      agent_version: cfg.AGENT_VERSION,
    });
    store.save({ agent_key: agentKey });
    return true;
  } catch (e) {
    return false; // ağ yok / anahtar hatalı -> sonraki turda tekrar dene
  }
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (!(await ensureEnrolled())) return;
    cycle++;

    const inf = metrics.info();
    let payload = metrics.collectLight();
    // İlk tur ve her HEAVY_EVERY turda ağır ölçümleri de ekle
    if (cycle === 1 || cycle % cfg.HEAVY_EVERY === 0) {
      try {
        const heavy = await metrics.collectHeavy();
        payload = Object.assign({}, payload, heavy);
      } catch (e) {}
    }

    const cmds = await api.checkin(
      agentKey,
      Object.assign({ agent_version: cfg.AGENT_VERSION }, inf),
      payload
    );

    for (const c of cmds) {
      let out;
      try {
        out = await cmdRunner.execute(c, { agentKey });
      } catch (e) {
        out = { status: 'error', result: { error: String(e && e.message || e) } };
      }
      try { await api.sendResult(agentKey, c.id, out.status, out.result); } catch (e) {}
    }
  } catch (e) {
    // sunucuya ulaşılamadı vb. -> sessiz geç, sonraki tur
  } finally {
    busy = false;
  }
}

function startAgent() {
  tick();
  setInterval(tick, cfg.POLL_INTERVAL);
}
