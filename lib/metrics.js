/* Sistem ölçümlerini toplar */
const os = require('os');
const { psJson, runPowershell } = require('./ps');

let prevCpu = null;      // CPU yüzdesi hesabı için önceki anlık değer
let cache = { disk: null, osCaption: null };

function cpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0, total = 0;
  for (const c of cpus) {
    for (const k in c.times) total += c.times[k];
    idle += c.times.idle;
  }
  return { idle, total };
}

function cpuPercent() {
  const cur = cpuSnapshot();
  if (!prevCpu) { prevCpu = cur; return null; }
  const idleDiff = cur.idle - prevCpu.idle;
  const totalDiff = cur.total - prevCpu.total;
  prevCpu = cur;
  if (totalDiff <= 0) return null;
  return Math.max(0, Math.min(100, (1 - idleDiff / totalDiff) * 100));
}

function localIp() {
  const ifs = os.networkInterfaces();
  for (const name in ifs) {
    for (const i of ifs[name]) {
      if (i.family === 'IPv4' && !i.internal) return i.address;
    }
  }
  return '';
}

function currentUser() {
  try {
    return process.env.USERNAME || os.userInfo().username || '';
  } catch (e) { return process.env.USERNAME || ''; }
}

function osString() {
  if (cache.osCaption) return cache.osCaption;
  return os.type() + ' ' + os.release();
}

async function refreshDisk() {
  const d = await psJson(
    'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ' +
    'Select-Object @{n=\'drive\';e={$_.DeviceID}},@{n=\'total\';e={[int64]$_.Size}},@{n=\'free\';e={[int64]$_.FreeSpace}} | ' +
    'ConvertTo-Json -Compress', 20000);
  if (!d) return;
  let arr = Array.isArray(d) ? d : [d];
  cache.disk = arr.map(x => ({
    drive: x.drive,
    total: Number(x.total) || 0,
    free: Number(x.free) || 0,
    used: (Number(x.total) || 0) - (Number(x.free) || 0),
  }));
}

async function refreshOsCaption() {
  const d = await psJson('Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version | ConvertTo-Json -Compress', 15000);
  if (d && d.Caption) cache.osCaption = (d.Caption + ' (' + (d.Version || '') + ')').trim();
}

async function getDefender() {
  const ps =
    '$ErrorActionPreference=\'SilentlyContinue\';' +
    '$s=Get-MpComputerStatus;' +
    'if($s){[pscustomobject]@{' +
    'antivirus_enabled=[bool]$s.AntivirusEnabled;' +
    'realtime=[bool]$s.RealTimeProtectionEnabled;' +
    'am_service=[bool]$s.AMServiceEnabled;' +
    'signature_version=$s.AntivirusSignatureVersion;' +
    'signature_age_days=$s.AntivirusSignatureAge;' +
    'last_quick_scan=$(if($s.QuickScanEndTime){$s.QuickScanEndTime.ToString(\'yyyy-MM-dd HH:mm\')}else{\'\'});' +
    'last_full_scan=$(if($s.FullScanEndTime){$s.FullScanEndTime.ToString(\'yyyy-MM-dd HH:mm\')}else{\'\'})' +
    '} | ConvertTo-Json -Compress}';
  return await psJson(ps, 25000);
}

async function getProcesses() {
  const ps =
    'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 60 ' +
    '@{n=\'pid\';e={$_.Id}},@{n=\'name\';e={$_.ProcessName}},' +
    '@{n=\'cpu\';e={[math]::Round($_.CPU,1)}},@{n=\'mem\';e={[int64]$_.WorkingSet64}} | ConvertTo-Json -Compress';
  const d = await psJson(ps, 20000);
  if (!d) return [];
  return Array.isArray(d) ? d : [d];
}

/** Ucuz (her tur gönderilebilir) ölçümler */
function collectLight() {
  const total = os.totalmem();
  const free = os.freemem();
  return {
    cpu_percent: cpuPercent(),
    cpu_name: (os.cpus()[0] && os.cpus()[0].model || '').trim(),
    ram_total: total,
    ram_used: total - free,
    uptime: Math.round(os.uptime()),
    disk: cache.disk || [],
  };
}

function info() {
  return {
    hostname: os.hostname(),
    os: osString(),
    current_user: currentUser(),
    local_ip: localIp(),
  };
}

/** Ağır ölçümler (işlem listesi, Defender, disk) */
async function collectHeavy() {
  if (!cache.osCaption) { try { await refreshOsCaption(); } catch (e) {} }
  try { await refreshDisk(); } catch (e) {}
  let defender = null, processes = [];
  try { defender = await getDefender(); } catch (e) {}
  try { processes = await getProcesses(); } catch (e) {}
  return { defender, processes };
}

module.exports = {
  collectLight, collectHeavy, info,
  getDefender, getProcesses, refreshDisk, osString,
};
