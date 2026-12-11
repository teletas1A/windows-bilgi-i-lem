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

/* ------------------------------------------------------------------
 * Web arayuzundeki etiketleri anlamlandirma
 * Brother'in gomulu sunucusu modele/firmware'e/dile gore farkli etiketler
 * kullanir. Asagidaki kaliplar Ingilizce ve Turkce arayuzleri karsilar;
 * eslesen satirlar Teshis ekraninda gosterilir, boylece neyin nereden
 * okundugu her zaman gorulebilir.
 * ------------------------------------------------------------------ */

const FIELD_PATTERNS = {
  tonerPercent: [
    /toner\s*(remaining|remain|level|life)/i,
    /remaining\s*toner/i,
    /kalan\s*toner/i,
    /toner\s*(kalan|seviye|ömr|omr)/i
  ],
  tonerReplaceCount: [
    /toner\s*replace[d]?\s*count/i,
    /replace\s*toner\s*count/i,
    /toner\s*(değiş|degis).*say/i,
    /toner\s*replacement/i
  ],
  drumPercent: [
    /drum\s*(remaining|life|remain)/i,
    /remaining\s*drum/i,
    /(dram|tambur)\s*(kalan|ömr|omr|yaşam|yasam)/i
  ],
  drumRemainingPages: [
    /drum\s*remaining\s*pages/i,
    /(dram|tambur)\s*kalan\s*sayfa/i
  ],
  pages: [
    /^\s*(total\s*)?page\s*count/i,
    /total\s*pages?\b/i,
    /toplam\s*(basılan\s*)?sayfa/i,
    /^\s*sayfa\s*saya/i
  ],
  statusText: [
    /^\s*(machine\s*)?status\s*$/i,
    /^\s*(makine\s*)?durum/i
  ]
}

// "12,500" / "12.500" / "%75" / "75 %" / "1.234 sayfa" -> sayi
function parseNumber (raw) {
  if (raw == null) return null
  let s = String(raw).trim()
  if (!s) return null
  // binlik ayiraclarini temizle (3'erli gruplar)
  s = s.replace(/(\d)[.,](?=\d{3}\b)/g, '$1')
  const m = s.match(/-?\d+(?:[.,]\d+)?/)
  if (!m) return null
  const n = Number(m[0].replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function looksLikePercent (raw) {
  return /%/.test(String(raw))
}

// Etiket/deger satirlarindan bilinen alanlari cikarir
function mapWebRows (rows) {
  const out = { matched: {} }
  for (const [field, patterns] of Object.entries(FIELD_PATTERNS)) {
    for (const row of rows) {
      if (!patterns.some((re) => re.test(row.label))) continue
      if (field === 'statusText') {
        if (row.value) { out.statusText = row.value; out.matched[field] = row }
        break
      }
      const n = parseNumber(row.value)
      if (n == null) continue
      if ((field === 'tonerPercent' || field === 'drumPercent')) {
        // Yuzde olmayan bir deger (orn. kalan sayfa) yuzde yerine gecmesin
        if (!looksLikePercent(row.value) && n > 100) continue
        out[field] = Math.max(0, Math.min(100, Math.round(n)))
      } else {
        out[field] = Math.round(n)
      }
      out.matched[field] = row
      break
    }
  }
  return out
}

// Tek cihaz icin web arayuzunden kullanilabilir alanlari dondurur.
// knownPath verilirse once o denenir (her sorguda tum adresleri taramamak icin).
async function readWebFields (host, opts = {}) {
  const paths = opts.knownPath
    ? [opts.knownPath, ...CANDIDATE_PATHS.filter((p) => p !== opts.knownPath)]
    : CANDIDATE_PATHS
  for (const p of paths) {
    const res = await fetchPage(host, p, opts)
    if (res.status !== 200) continue
    const rows = extractRows(res.html)
    if (!rows.length) continue
    const mapped = mapWebRows(rows)
    const useful = ['tonerPercent', 'tonerReplaceCount', 'drumPercent', 'pages'].some((k) => mapped[k] != null)
    if (useful) return Object.assign({ path: p, rowCount: rows.length, login: needsLogin(res.html) }, mapped)
    if (opts.stopAtFirstTable) return Object.assign({ path: p, rowCount: rows.length, login: needsLogin(res.html) }, mapped)
  }
  return null
}

module.exports.mapWebRows = mapWebRows
module.exports.readWebFields = readWebFields
module.exports.parseNumber = parseNumber
module.exports.FIELD_PATTERNS = FIELD_PATTERNS
