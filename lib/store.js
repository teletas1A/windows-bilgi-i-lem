/* Ajan durumu (agent_key) kalıcı saklama */
const fs = require('fs');
const path = require('path');
const os = require('os');

function dataDir() {
  // Önce makine genelinde ProgramData, olmazsa kullanıcı klasörü
  const candidates = [];
  if (process.env.ProgramData) candidates.push(path.join(process.env.ProgramData, 'GVN'));
  candidates.push(path.join(os.homedir(), '.gvn'));
  for (const d of candidates) {
    try {
      fs.mkdirSync(d, { recursive: true });
      // yazma testi
      const t = path.join(d, '.w');
      fs.writeFileSync(t, '1');
      fs.unlinkSync(t);
      return d;
    } catch (e) { /* bir sonrakini dene */ }
  }
  return os.tmpdir();
}

const DIR = dataDir();
const FILE = path.join(DIR, 'agent.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}

function save(obj) {
  try {
    const cur = load();
    fs.writeFileSync(FILE, JSON.stringify(Object.assign(cur, obj), null, 2));
    return true;
  } catch (e) {
    return false;
  }
}

function clear() {
  try { fs.unlinkSync(FILE); } catch (e) {}
}

module.exports = { load, save, clear, DIR, FILE };
