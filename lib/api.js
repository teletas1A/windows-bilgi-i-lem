/* Panel (sunucu) ile iletişim */
const cfg = require('./config');

function url(action) {
  const sep = cfg.SERVER_API_URL.includes('?') ? '&' : '?';
  return cfg.SERVER_API_URL + sep + 'action=' + action;
}

async function postJson(action, body, agentKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (agentKey) headers['X-Agent-Key'] = agentKey;
  const res = await fetch(url(action), {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {}),
  });
  const txt = await res.text();
  let j;
  try { j = JSON.parse(txt); } catch (e) { throw new Error('Sunucu yanıtı okunamadı: ' + txt.slice(0, 200)); }
  if (!res.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + res.status));
  return j;
}

/** Yeni kayıt — agent_key döndürür */
async function enroll(info) {
  const j = await postJson('enroll', Object.assign({ enroll_secret: cfg.ENROLL_SECRET }, info));
  return j.agent_key;
}

/** Heartbeat + ölçüm; bekleyen komutları döndürür */
async function checkin(agentKey, info, metrics) {
  const body = Object.assign({}, info, { metrics: metrics || {} });
  const j = await postJson('checkin', body, agentKey);
  return j.commands || [];
}

/** Komut sonucu bildir */
async function sendResult(agentKey, commandId, status, result) {
  return postJson('result', { command_id: commandId, status, result }, agentKey);
}

/** Dosya yükle (ekran görüntüsü / indirilen dosya). file_id döndürür */
async function uploadFile(agentKey, buffer, filename, kind, commandId, originalPath) {
  const fd = new FormData();
  fd.append('kind', kind);
  if (commandId) fd.append('command_id', String(commandId));
  if (originalPath) fd.append('original_path', originalPath);
  fd.append('file', new Blob([buffer]), filename);
  const res = await fetch(url('upload'), {
    method: 'POST',
    headers: { 'X-Agent-Key': agentKey },
    body: fd,
  });
  const j = await res.json().catch(() => ({ ok: false, error: 'yanıt yok' }));
  if (!res.ok || !j.ok) throw new Error(j.error || ('HTTP ' + res.status));
  return j.file_id;
}

module.exports = { enroll, checkin, sendResult, uploadFile };
