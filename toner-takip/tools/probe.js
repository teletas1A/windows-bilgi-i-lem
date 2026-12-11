#!/usr/bin/env node
'use strict'

// Komut satirindan tek bir yaziciyi inceler ve ciktiyi dosyaya yazar.
// Kullanim:  node tools/probe.js 192.168.1.50 [topluluk] [snmp-portu]
// Uretilen dosya: probe-<ip>.txt  (destek icin paylasilabilir)

const fs = require('fs')
const path = require('path')
const { pollPrinter, probePrinter } = require('../lib/printer')
const { readWebInfo } = require('../lib/web-scrape')

const host = process.argv[2]
const community = process.argv[3] || 'public'
const port = Number(process.argv[4]) || 161

if (!host) {
  console.log('Kullanim: node tools/probe.js <ip> [topluluk] [snmp-portu]')
  process.exit(1)
}

const lines = []
const log = (s = '') => { lines.push(s); console.log(s) }

;(async () => {
  log('# Brother Toner Takip - cihaz teshisi')
  log('Tarih   : ' + new Date().toISOString())
  log('Cihaz   : ' + host)
  log('Topluluk: ' + community)
  log()

  const opts = { community, port, timeoutMs: 5000, retries: 1 }

  log('## Ozet (SNMP)')
  const s = await pollPrinter(host, opts)
  if (!s.ok) {
    log('SNMP ile ulasilamadi: ' + s.error)
  } else {
    log('Model          : ' + s.model)
    log('Seri no        : ' + s.serial)
    log('Yazilim        : ' + s.firmware)
    log('Durum          : ' + (s.statusText || s.printerStatus))
    log('Toplam sayfa   : ' + s.pages)
    log('Toner          : ' + (s.toner.percent == null ? 'bilinmiyor' : '%' + s.toner.percent) +
      ' (ham: ' + s.toner.level + '/' + s.toner.max + ') ' + s.toner.description)
    log('Dram           : ' + (s.drum.percent == null ? 'bilinmiyor' : '%' + s.drum.percent))
    log('Hatalar        : ' + (s.errors.map((e) => e.label).join(', ') || 'yok'))
    log()
    log('### Sarf malzemeleri')
    for (const su of s.supplies) {
      log('  [' + su.index + '] ' + su.typeName + ' | ' + su.description + ' | seviye ' + su.level + '/' + su.max +
        ' | ' + (su.percent == null ? 'yuzde yok' : '%' + su.percent))
    }
    log()
    log('### Brother sayac bloklari (kod = deger)')
    for (const key of ['counters', 'nextCare', 'replaceCounts']) {
      const b = s.brother[key]
      if (!b) continue
      log('  -- ' + key + ' (cozum: ' + b.method + ')')
      log('     ham: ' + (b.hex || '').slice(0, 400))
      for (const e of b.entries || []) {
        log('     0x' + e.code.toString(16).padStart(2, '0') + ' = ' + e.value)
      }
    }
  }

  log()
  log('## SNMP agaci')
  const p = await probePrinter(host, opts)
  for (const t of p.trees || []) {
    log('### ' + t.name + ' (' + t.rows.length + ' kayit)' + (t.error ? ' HATA: ' + t.error : ''))
    for (const r of t.rows) log('  ' + r.oid + ' = ' + String(r.value).slice(0, 160))
  }

  log()
  log('## Web arayuzu')
  const w = await readWebInfo(host, { timeoutMs: 5000 })
  if (w.login) log('(Bazi sayfalar parola istiyor)')
  for (const pg of w.pages) {
    log('  ' + pg.path + ' -> ' + (pg.error ? pg.error : 'HTTP ' + pg.status) + ' / ' + pg.rowCount + ' satir')
  }
  if (w.best) {
    log('### ' + w.best.path + ' icerigi')
    for (const r of w.best.rows) log('  ' + r.label + ' = ' + r.value)
  }

  const file = path.join(process.cwd(), 'probe-' + host.replace(/[^0-9a-zA-Z.-]/g, '_') + '.txt')
  fs.writeFileSync(file, lines.join('\n'), 'utf8')
  console.log('\nDosyaya yazildi: ' + file)
  process.exit(0)
})()
