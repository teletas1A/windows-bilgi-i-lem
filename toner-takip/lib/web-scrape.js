'use strict'

const http = require('http')

// Brother gomulu web sunucusunda bakim bilgisi sayfasi firmware surumune gore
// farkli adreslerde durur. Hepsini sirayla dener, tablo satirlarini cikarir.
const CANDIDATE_PATHS = [
  '/etc/mnt_info.html',
  '/general/status.html',
  '/general/information.html?kind=item',
  '/etc/mnt.html',
  '/general/mnt_info.html',
  '/etc/maintenance.html',
  '/printer/main.html',
  '/'
]

function fetchPage (host, pathname, opts = {}) {
  return new Promise((resolve) => {
    const req = http.get({
      host,
      port: opts.port || 80,
      path: pathname,
      timeout: opts.timeoutMs || 5000,
      headers: { 'User-Agent': 'TonerTakip/1.0', Accept: 'text/html' }
    }, (res) => {
      let data = ''
      res.setEncoding('latin1')
      res.on('data', (c) => { if (data.length < 400000) data += c })
      res.on('end', () => resolve({ status: res.statusCode, html: data, path: pathname }))
    })
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, error: 'zaman asimi', path: pathname }) })
    req.on('error', (e) => resolve({ status: 0, error: e.message, path: pathname }))
  })
}

function stripTags (s) {
  return String(s)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

// Tablo satirlarindan "etiket -> deger" ciftleri cikarir.
function extractRows (html) {
  if (!html) return []
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
  const rows = []
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
  let m
  while ((m = trRe.exec(body))) {
    const cells = []
    const cellRe = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi
    let c
    while ((c = cellRe.exec(m[1]))) cells.push(stripTags(c[1]))
    const filled = cells.filter((x) => x !== '')
    if (filled.length >= 2) {
      rows.push({ label: filled[0], value: filled.slice(1).join(' | ') })
    }
  }
  return rows
}

function needsLogin (html) {
  if (!html) return false
  return /type=["']?password/i.test(html) || /\bLogin\b|Oturum a|Please enter.*password/i.test(html)
}

// Cihazin web arayuzunden okunabilen tum etiket/deger satirlarini toplar.
async function readWebInfo (host, opts = {}) {
  const out = { host, at: new Date().toISOString(), pages: [], best: null, login: false }
  for (const p of (opts.paths || CANDIDATE_PATHS)) {
    const res = await fetchPage(host, p, opts)
    const rows = res.status === 200 ? extractRows(res.html) : []
    if (res.status === 200 && needsLogin(res.html)) out.login = true
    out.pages.push({ path: p, status: res.status, error: res.error || null, rowCount: rows.length, rows })
    if (rows.length && (!out.best || rows.length > out.best.rows.length)) {
      out.best = { path: p, rows }
    }
  }
  return out
}

module.exports = { readWebInfo, extractRows, fetchPage, stripTags, needsLogin, CANDIDATE_PATHS }
