'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const assert = require('assert')
const { Store, detectTonerChange } = require('../lib/store')
const { pollPrinter, classifyToner } = require('../lib/printer')
const { mapWebRows, parseNumber } = require('../lib/web-scrape')
const { forecastToner } = require('../lib/forecast')
const http = require('http')
const fake = require('./fake-printer')

let pass = 0
const fails = []
function test (name, fn) {
  try {
    const r = fn()
    if (r && typeof r.then === 'function') return r.then(() => { pass++; console.log('  ok  ' + name) }, (e) => { fails.push([name, e]); console.log('FAIL  ' + name + ' -> ' + e.message) })
    pass++
    console.log('  ok  ' + name)
  } catch (e) {
    fails.push([name, e])
    console.log('FAIL  ' + name + ' -> ' + e.message)
  }
}

function tmpStore () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'toner-test-'))
  return new Store(dir)
}
function snap (over = {}) {
  return Object.assign({
    at: new Date().toISOString(), ok: true, pages: 1000, statusText: 'Hazir',
    toner: { percent: 50 }, drum: { percent: 80 }, errors: [], mapped: {}
  }, over)
}

// --- 1. Tespit mantigi ---
test('toner degisim sayaci artarsa degisim tespit edilir', () => {
  const hit = detectTonerChange({ toner: 5, pages: 100, rc: 1, tonerReplaceCount: 1 }, { toner: 5, pages: 100, tonerReplaceCount: 2 })
  assert.ok(hit && hit.by === 'sayac')
})
test('toner seviyesi ziplayinca degisim tespit edilir', () => {
  const hit = detectTonerChange({ toner: 8 }, { toner: 100 })
  assert.ok(hit && hit.by === 'seviye')
})
test('kucuk seviye dalgalanmasi degisim sayilmaz', () => {
  assert.strictEqual(detectTonerChange({ toner: 60 }, { toner: 64 }), null)
})
test('seviye bilinmiyorsa (null) yanlis alarm uretmez', () => {
  assert.strictEqual(detectTonerChange({ toner: null }, { toner: null }), null)
  assert.strictEqual(detectTonerChange({ toner: null }, { toner: 100 }), null)
})

// --- 2. Cihaz yonetimi ---
test('ayni IP iki kez eklenemez', () => {
  const st = tmpStore()
  st.addDevice({ name: 'Muhasebe', host: '192.168.1.50' })
  assert.throws(() => st.addDevice({ name: 'Kopya', host: '192.168.1.50' }), /zaten ekli/)
})
test('IP bos olamaz', () => {
  const st = tmpStore()
  assert.throws(() => st.addDevice({ name: 'X', host: '  ' }), /gerekli/)
})

// --- 3. Toner degisimi ve "tonerde kac sayfa" hesabi ---
test('ilk okuma mevcut tonerin baslangicini tahmini olarak isaretler', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.1' })
  st.recordSnapshot(d.id, snap({ pages: 5000, toner: { percent: 40 } }))
  assert.strictEqual(st.getDevice(d.id).tonerStartPages, 5000)
  assert.strictEqual(st.getDevice(d.id).tonerStartExact, false)
})
test('toner degisimi: onceki tonerde basilan sayfa dogru hesaplanir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.2' })
  st.recordSnapshot(d.id, snap({ pages: 5000, toner: { percent: 40 } }))
  st.recordSnapshot(d.id, snap({ pages: 6200, toner: { percent: 6 } }))
  const r = st.recordSnapshot(d.id, snap({ pages: 6210, toner: { percent: 100 } }))
  const ev = r.events.find((e) => e.type === 'toner_change')
  assert.ok(ev, 'degisim olayi olusmali')
  assert.strictEqual(ev.pagesOnPrevToner, 1210) // 6210 - 5000
  assert.strictEqual(ev.approximate, true) // ilk tonerin basi gozlenmedi
  assert.strictEqual(st.getDevice(d.id).tonerStartPages, 6210)
  assert.strictEqual(st.getDevice(d.id).tonerStartExact, true)
})
test('ikinci degisim kesin (approximate=false) ve tam sayfa verir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.3' })
  st.recordSnapshot(d.id, snap({ pages: 1000, toner: { percent: 90 } }))
  st.recordSnapshot(d.id, snap({ pages: 2000, toner: { percent: 5 } }))
  st.recordSnapshot(d.id, snap({ pages: 2000, toner: { percent: 100 } })) // 1. degisim
  st.recordSnapshot(d.id, snap({ pages: 3600, toner: { percent: 4 } }))
  const r = st.recordSnapshot(d.id, snap({ pages: 3600, toner: { percent: 100 } })) // 2. degisim
  const ev = r.events.find((e) => e.type === 'toner_change')
  assert.strictEqual(ev.pagesOnPrevToner, 1600)
  assert.strictEqual(ev.approximate, false)
  const stats = st.tonerStats(d.id)
  assert.strictEqual(stats.count, 2)
  assert.strictEqual(stats.exactCount, 1)
  assert.strictEqual(stats.avgPages, 1600) // kesin olan baz alinir
})
test('elle toner degisimi kaydi calisir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.4' })
  st.recordSnapshot(d.id, snap({ pages: 800, toner: { percent: 12 } }))
  const ev = st.manualTonerChange(d.id, { note: 'TN-2420 takildi' })
  assert.strictEqual(ev.pages, 800)
  assert.strictEqual(ev.by, 'elle')
  assert.strictEqual(st.getDevice(d.id).tonerStartPages, 800)
})
test('toner az uyarisi ayni toner icin bir kez uretilir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.5' })
  st.recordSnapshot(d.id, snap({ pages: 100, toner: { percent: 50 } }))
  const a = st.recordSnapshot(d.id, snap({ pages: 110, toner: { percent: 10 } }))
  const b = st.recordSnapshot(d.id, snap({ pages: 120, toner: { percent: 8 } }))
  assert.strictEqual(a.events.filter((e) => e.type === 'toner_low').length, 1)
  assert.strictEqual(b.events.filter((e) => e.type === 'toner_low').length, 0)
})
test('cihaz erisilemezse (ok=false) degisim uretilmez', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.6' })
  st.recordSnapshot(d.id, snap({ pages: 500, toner: { percent: 9 } }))
  st.recordSnapshot(d.id, { at: new Date().toISOString(), ok: false, pages: null, toner: {}, drum: {}, errors: [], mapped: {} })
  const r = st.recordSnapshot(d.id, snap({ pages: 505, toner: { percent: 100 } }))
  // ok=false olan orneksen sonra gelen gercek ziplama yine yakalanmali degil:
  // onceki ornek basarisiz oldugu icin karsilastirma yapilmaz
  assert.strictEqual(r.events.filter((e) => e.type === 'toner_change').length, 0)
})

// --- 4. Raporlar ---
test('aylik sayfa kullanimi sayac farkindan hesaplanir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.7' })
  st.samples[d.id] = [
    { t: '2026-08-31T20:00:00.000Z', pages: 10000, ok: true },
    { t: '2026-09-30T20:00:00.000Z', pages: 11200, ok: true },
    { t: '2026-10-31T20:00:00.000Z', pages: 12000, ok: true }
  ]
  const m = st.monthlyUsage(d.id, 6)
  assert.deepStrictEqual(m, [{ month: '2026-09', pages: 1200 }, { month: '2026-10', pages: 800 }])
})
test('takibin basladigi ilk ay kismi olarak raporlanir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.71' })
  st.samples[d.id] = [
    { t: '2026-12-01T08:00:00.000Z', pages: 1000, ok: true },
    { t: '2026-12-10T08:00:00.000Z', pages: 1500, ok: true }
  ]
  assert.deepStrictEqual(st.monthlyUsage(d.id, 6), [{ month: '2026-12', pages: 500, partial: true }])
})
test('tek olcum varsa aylik rapor bos doner', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.72' })
  st.samples[d.id] = [{ t: '2026-12-01T08:00:00.000Z', pages: 1000, ok: true }]
  assert.deepStrictEqual(st.monthlyUsage(d.id, 6), [])
})
test('eski olcumler gunde bir kayda indirilir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.8' })
  const arr = []
  for (let i = 0; i < 60; i++) {
    arr.push({ t: new Date(Date.now() - 30 * 86400000 + i * 3600000).toISOString(), pages: 1000 + i, ok: true })
  }
  st.samples[d.id] = arr
  st.compact(d.id)
  const days = new Set(st.samples[d.id].map((s) => s.t.slice(0, 10)))
  assert.strictEqual(st.samples[d.id].length, days.size, 'her gun icin tek kayit kalmali')
  assert.ok(st.samples[d.id].length < 60)
})
test('veriler diske yazilip geri okunur', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'Muhasebe', host: '10.0.0.9' })
  st.recordSnapshot(d.id, snap({ pages: 321, toner: { percent: 77 } }))
  const st2 = new Store(st.dir)
  assert.strictEqual(st2.devices.length, 1)
  assert.strictEqual(st2.devices[0].name, 'Muhasebe')
  assert.strictEqual(st2.lastSample(d.id).pages, 321)
})

// --- 5. Gercek SNMP ajanina karsi uctan uca ---
test('sahte yaziciya SNMP ile baglanip toner degisimi yakalanir', async () => {
  const srv = fake.start(1171)
  await new Promise((r) => setTimeout(r, 250))
  const st = tmpStore()
  const d = st.addDevice({ name: 'Test', host: '127.0.0.1' })
  const opts = { port: 1171, community: 'public', timeoutMs: 2000 }

  const s1 = await pollPrinter('127.0.0.1', opts)
  assert.strictEqual(s1.ok, true)
  assert.strictEqual(s1.pages, 12500)
  assert.strictEqual(s1.toner.percent, 64)
  assert.strictEqual(s1.model, 'Brother HL-L2375DW series')
  st.recordSnapshot(d.id, s1)

  srv.setToner(5)
  srv.setPages(13900)
  const s2 = await pollPrinter('127.0.0.1', opts)
  assert.strictEqual(s2.toner.percent, 5)
  st.recordSnapshot(d.id, s2)

  srv.setToner(100) // toner degistirildi
  const s3 = await pollPrinter('127.0.0.1', opts)
  const r3 = st.recordSnapshot(d.id, s3)
  const ev = r3.events.find((e) => e.type === 'toner_change')
  assert.ok(ev, 'toner degisimi yakalanmali')
  assert.strictEqual(ev.pagesOnPrevToner, 1400) // 13900 - 12500
  srv.close()
})
test('erisilemeyen cihaz hata mesajiyla doner, cokmez', async () => {
  const res = await pollPrinter('127.0.0.1', { port: 1199, timeoutMs: 600, retries: 0 })
  assert.strictEqual(res.ok, false)
  assert.ok(res.error && res.error.length > 0)
})

// --- 6. Web arayuzu okuma ---
test('web arayuzundeki Ingilizce etiketler cozulur', () => {
  const m = mapWebRows([
    { label: 'Page Counter', value: '12,500' },
    { label: 'Toner Replace Count', value: '3' },
    { label: 'Drum Remaining Life', value: '75%' },
    { label: 'Status', value: 'Toner Low' }
  ])
  assert.strictEqual(m.pages, 12500)
  assert.strictEqual(m.tonerReplaceCount, 3)
  assert.strictEqual(m.drumPercent, 75)
  assert.strictEqual(m.statusText, 'Toner Low')
})
test('web arayuzundeki Turkce etiketler cozulur', () => {
  const m = mapWebRows([
    { label: 'Sayfa Sayacı', value: '31.255' },
    { label: 'Toner Değiştirme Sayısı', value: '5' },
    { label: 'Tambur Kalan Ömrü', value: '%44' }
  ])
  assert.strictEqual(m.pages, 31255)
  assert.strictEqual(m.tonerReplaceCount, 5)
  assert.strictEqual(m.drumPercent, 44)
})
test('sayfa sayisi yuzde alanina yazilmaz', () => {
  const m = mapWebRows([{ label: 'Drum Remaining Pages', value: '9000' }])
  assert.strictEqual(m.drumPercent, undefined)
  assert.strictEqual(m.drumRemainingPages, 9000)
})
test('binlik ayiraclari dogru cozulur', () => {
  assert.strictEqual(parseNumber('12,500'), 12500)
  assert.strictEqual(parseNumber('12.500'), 12500)
  assert.strictEqual(parseNumber('%9'), 9)
  assert.strictEqual(parseNumber('Hazır'), null)
})
test('SNMP kapaliyken degerler web arayuzunden okunur', async () => {
  const html = '<html><body><table>' +
    '<tr><th>Page Counter</th><td>8,120</td></tr>' +
    '<tr><th>Toner Remaining</th><td>12%</td></tr>' +
    '<tr><th>Toner Replace Count</th><td>7</td></tr>' +
    '<tr><th>Status</th><td>Toner Low</td></tr></table></body></html>'
  const srv = http.createServer((req, res) => {
    if (req.url === '/etc/mnt_info.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html) } else { res.writeHead(404); res.end('') }
  })
  await new Promise((r) => srv.listen(80, '127.0.0.1', r))
  try {
    const res = await pollPrinter('127.0.0.1', { port: 1198, timeoutMs: 500, retries: 0, web: true, webTimeoutMs: 2000 })
    assert.strictEqual(res.ok, true, 'web arayuzu yanit verince cihaz ayakta sayilmali')
    assert.strictEqual(res.pages, 8120)
    assert.strictEqual(res.toner.percent, 12)
    assert.strictEqual(res.sources.pages, 'web')
    assert.strictEqual(res.mapped.tonerReplaceCount, 7)
    assert.strictEqual(res.tonerState, 'azaldi')
  } finally { srv.close() }
})

// --- 7. Toner durumu ve uyarilar ---
test('yazicinin bildirdigi durum azaldi/bitti olarak siniflanir', () => {
  assert.strictEqual(classifyToner({ errors: [{ key: 'noToner' }], toner: {} }), 'bitti')
  assert.strictEqual(classifyToner({ errors: [], statusText: 'Toneri Değiştir', toner: {} }), 'bitti')
  assert.strictEqual(classifyToner({ errors: [{ key: 'lowToner' }], toner: {} }), 'azaldi')
  assert.strictEqual(classifyToner({ errors: [], statusText: 'Hazır', toner: { percent: 60 } }), null)
})
test('yuzde bilinmese de yazici bildirimiyle uyari uretilir', () => {
  const st = tmpStore()
  const d = st.addDevice({ name: 'A', host: '10.0.0.81' })
  const base = { at: new Date().toISOString(), ok: true, pages: 1000, toner: { percent: null }, drum: {}, errors: [], mapped: {}, sources: {} }
  const a = st.recordSnapshot(d.id, Object.assign({}, base, { tonerState: 'azaldi' }))
  assert.deepStrictEqual(a.events.map((e) => e.type), ['toner_low'])
  const b = st.recordSnapshot(d.id, Object.assign({}, base, { tonerState: 'bitti', pages: 1050 }))
  assert.deepStrictEqual(b.events.map((e) => e.type), ['toner_empty'])
  const c = st.recordSnapshot(d.id, Object.assign({}, base, { tonerState: 'bitti', pages: 1060 }))
  assert.deepStrictEqual(c.events.map((e) => e.type), [], 'ayni toner icin tekrar uyarmamali')
  st.manualTonerChange(d.id, {})
  const e2 = st.recordSnapshot(d.id, Object.assign({}, base, { tonerState: 'azaldi', pages: 1200 }))
  assert.deepStrictEqual(e2.events.map((x) => x.type), ['toner_low'], 'yeni toner icin yeniden uyarmali')
})

// --- 8. Tahmin ---
test('toner bitis tahmini gunluk baski hizindan hesaplanir', () => {
  const G = 86400000
  const samples = []
  for (let d = 30; d >= 0; d--) samples.push({ t: new Date(Date.now() - d * G).toISOString(), ok: true, pages: 10000 + (30 - d) * 50 })
  const f = forecastToner({ samples, tonerPercent: 40, pagesOnCurrentToner: 900, avgPagesPerToner: 2400 })
  assert.strictEqual(f.dailyRate, 50)
  assert.strictEqual(f.remainingPages, 600) // 900 * 40 / 60
  assert.strictEqual(f.daysLeft, 12)
  assert.strictEqual(f.confidence, 'yüksek')
})
test('veri azsa tahmin yapilmaz, uydurma deger donmez', () => {
  const f = forecastToner({ samples: [{ t: new Date().toISOString(), ok: true, pages: 100 }], tonerPercent: 50, pagesOnCurrentToner: 100 })
  assert.strictEqual(f.daysLeft, null)
  assert.strictEqual(f.date, null)
})
test('sayac sifirlanirsa negatif hiz uretilmez', () => {
  const G = 86400000
  const samples = [
    { t: new Date(Date.now() - 10 * G).toISOString(), ok: true, pages: 9000 },
    { t: new Date().toISOString(), ok: true, pages: 100 }
  ]
  const f = forecastToner({ samples, tonerPercent: 50, pagesOnCurrentToner: 100, avgPagesPerToner: 2000 })
  assert.strictEqual(f.daysLeft, null)
})

setTimeout(() => {
  console.log('\n' + pass + ' test gecti, ' + fails.length + ' basarisiz')
  if (fails.length) { fails.forEach(([n, e]) => console.log(' - ' + n + ': ' + e.stack.split('\n')[0])); process.exit(1) }
  process.exit(0)
}, 6000)
