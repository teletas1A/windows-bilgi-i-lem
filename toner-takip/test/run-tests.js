'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const assert = require('assert')
const { Store, detectTonerChange } = require('../lib/store')
const { pollPrinter } = require('../lib/printer')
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

setTimeout(() => {
  console.log('\n' + pass + ' test gecti, ' + fails.length + ' basarisiz')
  if (fails.length) { fails.forEach(([n, e]) => console.log(' - ' + n + ': ' + e.stack.split('\n')[0])); process.exit(1) }
  process.exit(0)
}, 6000)
