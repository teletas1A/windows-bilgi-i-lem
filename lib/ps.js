/* PowerShell / komut yardımcıları */
const { execFile } = require('child_process');
const cfg = require('./config');

/**
 * Bir PowerShell komutu çalıştırır, stdout/stderr/exit döndürür.
 */
function runPowershell(command, timeout) {
  timeout = timeout || cfg.PS_TIMEOUT;
  return new Promise((resolve) => {
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command];
    execFile('powershell.exe', args, {
      timeout: timeout,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    }, (err, stdout, stderr) => {
      resolve({
        stdout: (stdout || '').toString(),
        stderr: (stderr || '').toString(),
        exit_code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
        timedOut: !!(err && err.killed),
      });
    });
  });
}

/** PowerShell'den JSON bekler ve ayrıştırır */
async function psJson(command, timeout) {
  const r = await runPowershell(command, timeout);
  const txt = r.stdout.trim();
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch (e) {
    return null;
  }
}

/** Genel komut çalıştırıcı (cmd.exe) */
function runCmd(file, args, timeout) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeout || 30000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({
          stdout: (stdout || '').toString(),
          stderr: (stderr || '').toString(),
          exit_code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
        });
      });
  });
}

module.exports = { runPowershell, psJson, runCmd };
