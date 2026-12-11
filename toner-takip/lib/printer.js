'use strict'

const { STD, SUPPLIES, SUPPLY_TYPE, BROTHER, WALK_TREES } = require('./oids')
const { get, walk, withSession, asString, asNumber } = require('./snmp-client')
const blob = require('./brother-blob')
const { readWebFields } = require('./web-scrape')

const ERROR_BITS = [
  ['lowPaper', 'Kagit azaldi'],
  ['noPaper', 'Kagit yok'],
  ['lowToner', 'Toner azaldi'],
  ['noToner', 'Toner bitti'],
  ['doorOpen', 'Kapak acik'],
  ['jammed', 'Kagit sikismasi'],
  ['offline', 'Cevrimdisi'],
  ['serviceRequested', 'Servis gerekli'],
  ['inputTrayMissing', 'Giris tepsisi yok'],
  ['outputTrayMissing', 'Cikis tepsisi yok'],
  ['markerSupplyMissing', 'Toner kartusu yok'],
  ['outputNearFull', 'Cikis neredeyse dolu'],
  ['outputFull', 'Cikis dolu'],
  ['inputTrayEmpty', 'Giris tepsisi bos'],
  ['overduePreventMaint', 'Periyodik bakim gecikti']
]

function decodeErrorState (value) {
  if (!Buffer.isBuffer(value) || value.length === 0) return []
  const found = []
  for (let bit = 0; bit < ERROR_BITS.length; bit++) {
    const byte = value[Math.floor(bit / 8)]
    if (byte == null) break
    const mask = 0x80 >> (bit % 8)
    if (byte & mask) found.push({ key: ERROR_BITS[bit][0], label: ERROR_BITS[bit][1] })
  }
  return found
}

const PRINTER_STATUS = { 1: 'Diger', 2: 'Bilinmiyor', 3: 'Hazir', 4: 'Yazdiriyor', 5: 'Isiniyor' }

// Printer MIB sarf tablosunu okuyup normalize eder.
// OID yapisi: <base>.<sutun>.<cihazIndeksi>.<sarfIndeksi>
const SUPPLY_COLUMNS = { 5: 'type', 6: 'description', 8: 'max', 9: 'level' }

function buildSupplies (rows) {
  const byIndex = new Map()
  for (const r of rows) {
    if (!r.oid.startsWith(SUPPLIES.base + '.')) continue
    const parts = r.oid.slice(SUPPLIES.base.length + 1).split('.')
    const field = SUPPLY_COLUMNS[Number(parts[0])]
    if (!field) continue
    const idx = parts.slice(1).join('.')
    if (!byIndex.has(idx)) byIndex.set(idx, {})
    byIndex.get(idx)[field] = field === 'description' ? asString(r.value) : asNumber(r.value)
  }
  const out = []
  for (const [idx, s] of byIndex) {
    out.push({
      index: idx,
      type: s.type == null ? null : s.type,
      typeName: SUPPLY_TYPE[s.type] || 'unknown',
      description: s.description || '',
      level: s.level == null ? null : s.level,
      max: s.max == null ? null : s.max,
      percent: toPercent(s.level, s.max)
    })
  }
  return out
}

// RFC 3805: level -1 "diger", -2 "bilinmiyor", -3 "bir miktar var ama olculemiyor"
// max -2 ise seviye zaten yuzdedir.
function toPercent (level, max) {
  if (level == null) return null
  if (level < 0) return null
  if (max == null || max === -2 || max === 0) return level <= 100 ? level : null
  if (max < 0) return null
  return Math.max(0, Math.min(100, Math.round((level / max) * 100)))
}

function pickSupply (supplies, types) {
  return supplies.find((s) => types.includes(s.typeName)) || null
}

async function pollPrinter (host, opts = {}) {
  const started = Date.now()
  const result = {
    host,
    at: new Date().toISOString(),
    ok: false,
    error: null,
    model: '',
    serial: '',
    sysName: '',
    location: '',
    firmware: '',
    statusText: '',
    printerStatus: '',
    errors: [],
    pages: null,
    toner: { percent: null, level: null, max: null, description: '' },
    drum: { percent: null, level: null, max: null, description: '' },
    supplies: [],
    brother: {},
    mapped: {},
    web: null,
    sources: {}, // hangi deger nereden geldi: 'snmp' | 'web'
    durationMs: 0
  }

  try {
    await withSession(host, opts, async (session) => {
      const stdOids = [
        STD.sysDescr, STD.sysName, STD.sysLocation, STD.hrDeviceDescr, STD.prtSerialNumber,
        STD.prtMarkerLifeCount, STD.prtConsoleDisplay, STD.hrPrinterStatus, STD.hrPrinterDetectedErrorState
      ]
      const std = await get(session, stdOids)

      result.sysName = asString(std[STD.sysName])
      result.location = asString(std[STD.sysLocation])
      result.model = asString(std[STD.hrDeviceDescr]) || asString(std[STD.sysDescr])
      result.serial = asString(std[STD.prtSerialNumber])
      result.pages = asNumber(std[STD.prtMarkerLifeCount])
      result.consoleText = asString(std[STD.prtConsoleDisplay])
      result.printerStatus = PRINTER_STATUS[asNumber(std[STD.hrPrinterStatus])] || ''
      result.errors = decodeErrorState(std[STD.hrPrinterDetectedErrorState])

      // Sarf malzemeleri
      try {
        const rows = await walk(session, SUPPLIES.base, 200)
        result.supplies = buildSupplies(rows)
      } catch (e) { /* tablo yoksa bos gec */ }

      const toner = pickSupply(result.supplies, ['toner', 'ink', 'inkCartridge'])
      const drum = pickSupply(result.supplies, ['opc'])
      if (toner) result.toner = { percent: toner.percent, level: toner.level, max: toner.max, description: toner.description }
      if (drum) result.drum = { percent: drum.percent, level: drum.level, max: drum.max, description: drum.description }

      // Brother ozel MIB (varsa) - model/seri/durum metni + sayac bloklari
      try {
        const br = await get(session, [
          BROTHER.model, BROTHER.serial, BROTHER.statusText, BROTHER.firmware,
          BROTHER.counters, BROTHER.nextCare, BROTHER.replaceCounts
        ])
        const brModel = asString(br[BROTHER.model])
        const brSerial = asString(br[BROTHER.serial])
        if (brModel) result.model = brModel
        if (brSerial) result.serial = brSerial
        result.statusText = asString(br[BROTHER.statusText]) || result.consoleText || ''
        result.firmware = asString(br[BROTHER.firmware])
        result.brother = {
          counters: blob.decode(br[BROTHER.counters]),
          nextCare: blob.decode(br[BROTHER.nextCare]),
          replaceCounts: blob.decode(br[BROTHER.replaceCounts])
        }
      } catch (e) {
        result.statusText = result.consoleText || ''
      }

      // Kullanicinin Teshis ekranindan esledigi kodlar (ayarlar.codeMap)
      const codeMap = opts.codeMap || {}
      for (const [field, cfg] of Object.entries(codeMap)) {
        if (!cfg || !cfg.code) continue
        const source = result.brother[cfg.source || 'counters']
        const v = blob.valueOf(source, cfg.code)
        if (v != null) result.mapped[field] = v
      }

      result.ok = true
    })
  } catch (e) {
    result.error = e && e.message ? e.message : String(e)
  }

  // SNMP'den gelenleri isaretle
  if (result.toner.percent != null) result.sources.toner = 'snmp'
  if (result.drum.percent != null) result.sources.drum = 'snmp'
  if (result.pages != null) result.sources.pages = 'snmp'
  if (result.mapped.tonerReplaceCount != null) result.sources.tonerReplaceCount = 'snmp'

  // Web arayuzu: SNMP'nin vermedigi degerleri yazicinin kendi sayfasindan tamamla.
  // (Kullanicinin arayuzde gordugu "toner azaldi / degisim sayisi" bilgisi buradadir.)
  if (opts.web !== false && opts.web) {
    try {
      const w = await readWebFields(host, { knownPath: opts.webPath, timeoutMs: opts.webTimeoutMs || 5000 })
      if (w) {
        result.web = w
        if (result.toner.percent == null && w.tonerPercent != null) {
          result.toner.percent = w.tonerPercent
          result.sources.toner = 'web'
        }
        if (result.drum.percent == null && w.drumPercent != null) {
          result.drum.percent = w.drumPercent
          result.sources.drum = 'web'
        }
        if (result.pages == null && w.pages != null) {
          result.pages = w.pages
          result.sources.pages = 'web'
        }
        if (result.mapped.tonerReplaceCount == null && w.tonerReplaceCount != null) {
          result.mapped.tonerReplaceCount = w.tonerReplaceCount
          result.sources.tonerReplaceCount = 'web'
        }
        if (!result.statusText && w.statusText) result.statusText = w.statusText
        if (!result.ok && (w.pages != null || w.tonerPercent != null)) {
          // SNMP kapali ama web arayuzu cevap veriyor: cihaz ayakta sayilir
          result.ok = true
          result.error = (result.error || '') + ' (SNMP yanit vermedi, degerler web arayuzunden okundu)'
        }
      }
    } catch (e) { /* web arayuzu yoksa sorun degil */ }
  }

  // Toner durumu: "azaldi" / "bitti" tek yerde belirlensin
  result.tonerState = classifyToner(result)

  result.durationMs = Date.now() - started
  return result
}

// Yazicinin kendi bildirdigi toner durumu (hata bitleri + durum metni + yuzde)
const EMPTY_RE = /replace\s*toner|toner\s*(ended|empty|life\s*end)|toner.*bit|toneri?\s*(değiştir|degistir)/i
const LOW_RE = /toner\s*low|low\s*toner|toner\s*az|az\s*toner|toner\s*bitmek/i

function classifyToner (r) {
  const errs = (r.errors || []).map((e) => e.key)
  const text = [r.statusText, r.consoleText].filter(Boolean).join(' ')
  if (errs.includes('noToner') || EMPTY_RE.test(text) || r.toner.percent === 0) return 'bitti'
  if (errs.includes('lowToner') || LOW_RE.test(text)) return 'azaldi'
  return null
}

// Teshis: ham SNMP agaclarini dok
async function probePrinter (host, opts = {}) {
  const out = { host, at: new Date().toISOString(), trees: [], error: null }
  try {
    await withSession(host, opts, async (session) => {
      for (const tree of WALK_TREES) {
        try {
          const rows = await walk(session, tree.oid, 400)
          out.trees.push({
            name: tree.name,
            oid: tree.oid,
            rows: rows.map((r) => ({
              oid: r.oid,
              value: Buffer.isBuffer(r.value) ? asString(r.value) : String(r.value),
              hex: Buffer.isBuffer(r.value) ? r.value.toString('hex') : null
            }))
          })
        } catch (e) {
          out.trees.push({ name: tree.name, oid: tree.oid, rows: [], error: e.message })
        }
      }
    })
  } catch (e) {
    out.error = e.message
  }
  return out
}

module.exports = { pollPrinter, probePrinter, decodeErrorState, toPercent, buildSupplies, classifyToner, ERROR_BITS }
