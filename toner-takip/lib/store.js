'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { forecastToner } = require('./forecast')

const DEFAULT_SETTINGS = {
  community: 'public',
  snmpPort: 161,
  timeoutMs: 4000,
  retries: 1,
  pollMinutes: 10,
  tonerLowPercent: 15,
  tonerJumpPercent: 20, // toner yuzdesi bu kadar artarsa "degistirildi" sayilir
  rawSampleDays: 7, // bu suredan eskisi gunde 1 kayda indirilir
  maxSamplesPerDevice: 4000,
  codeMap: {}, // Teshis ekranindan eslenen Brother sayac kodlari
  webEnabled: true, // yazicinin web arayuzunden de oku (SNMP eksik kalirsa)
  webTimeoutMs: 5000
}

function newId () {
  return crypto.randomBytes(6).toString('hex')
}

function dayKey (iso) {
  return String(iso).slice(0, 10)
}

function monthKey (iso) {
  return String(iso).slice(0, 7)
}

// --- Toner degisimi tespiti (saf fonksiyon, test edilebilir) ---
// prev/cur: { toner: yuzde|null, pages: sayi|null, tonerReplaceCount: sayi|null }
function detectTonerChange (prev, cur, jumpPercent = 20) {
  if (!prev || !cur) return null
  const pr = prev.tonerReplaceCount
  const cr = cur.tonerReplaceCount
  if (Number.isFinite(pr) && Number.isFinite(cr) && cr > pr) {
    return { by: 'sayac', detail: 'Yazicinin toner degisim sayaci ' + pr + ' -> ' + cr }
  }
  const pt = prev.toner
  const ct = cur.toner
  if (Number.isFinite(pt) && Number.isFinite(ct) && ct - pt >= jumpPercent) {
    return { by: 'seviye', detail: 'Toner seviyesi %' + pt + ' -> %' + ct }
  }
  return null
}

class Store {
  constructor (dir) {
    this.dir = dir
    this.settingsFile = path.join(dir, 'ayarlar.json')
    this.historyFile = path.join(dir, 'gecmis.json')
    this.settings = Object.assign({}, DEFAULT_SETTINGS)
    this.devices = []
    this.samples = {} // deviceId -> [ {t, pages, toner, drum, status, rc} ]
    this.events = [] // toner degisim ve uyari olaylari
    this.load()
  }

  load () {
    try {
      const raw = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'))
      this.settings = Object.assign({}, DEFAULT_SETTINGS, raw.settings || {})
      this.devices = Array.isArray(raw.devices) ? raw.devices : []
    } catch (e) { /* ilk calistirma */ }
    try {
      const raw = JSON.parse(fs.readFileSync(this.historyFile, 'utf8'))
      this.samples = raw.samples && typeof raw.samples === 'object' ? raw.samples : {}
      this.events = Array.isArray(raw.events) ? raw.events : []
    } catch (e) { /* ilk calistirma */ }
  }

  writeAtomic (file, data) {
    fs.mkdirSync(this.dir, { recursive: true })
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1))
    fs.renameSync(tmp, file)
  }

  saveSettings () {
    this.writeAtomic(this.settingsFile, { settings: this.settings, devices: this.devices })
  }

  saveHistory () {
    this.writeAtomic(this.historyFile, { samples: this.samples, events: this.events })
  }

  save () {
    this.saveSettings()
    this.saveHistory()
  }

  // --- Cihazlar ---
  addDevice (d) {
    const host = String(d.host || '').trim()
    if (!host) throw new Error('IP adresi veya ana makine adi gerekli')
    if (this.devices.some((x) => x.host.toLowerCase() === host.toLowerCase())) {
      throw new Error(host + ' zaten ekli')
    }
    const device = {
      id: newId(),
      name: String(d.name || '').trim() || host,
      host,
      location: String(d.location || '').trim(),
      model: d.model || '',
      serial: d.serial || '',
      note: d.note || '',
      addedAt: new Date().toISOString(),
      // Mevcut tonerin baslangic sayaci: ilk okuma ya da elle girilen deger
      tonerStartPages: Number.isFinite(d.tonerStartPages) ? d.tonerStartPages : null,
      tonerStartAt: d.tonerStartAt || null,
      tonerStartExact: false // true: toner degisimi gercekten gozlendi
    }
    this.devices.push(device)
    this.samples[device.id] = this.samples[device.id] || []
    this.saveSettings()
    return device
  }

  updateDevice (id, patch) {
    const d = this.devices.find((x) => x.id === id)
    if (!d) throw new Error('Cihaz bulunamadi')
    const allowed = ['name', 'host', 'location', 'note', 'tonerStartPages', 'tonerStartAt', 'tonerStartExact', 'model', 'serial']
    for (const k of allowed) if (k in patch) d[k] = patch[k]
    this.saveSettings()
    return d
  }

  removeDevice (id) {
    this.devices = this.devices.filter((x) => x.id !== id)
    delete this.samples[id]
    this.events = this.events.filter((e) => e.deviceId !== id)
    this.save()
  }

  getDevice (id) {
    return this.devices.find((x) => x.id === id) || null
  }

  lastSample (id) {
    const arr = this.samples[id]
    return arr && arr.length ? arr[arr.length - 1] : null
  }

  // Son BASARILI okuma: cihaz su an kapaliysa bile deger gosterebilmek icin
  lastOkSample (id) {
    const arr = this.samples[id] || []
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i].ok) return arr[i]
    return null
  }

  // --- Olcum kaydi + toner degisimi tespiti ---
  // snapshot: lib/printer.js pollPrinter sonucu
  recordSnapshot (deviceId, snapshot) {
    const device = this.getDevice(deviceId)
    if (!device) throw new Error('Cihaz bulunamadi')
    if (!this.samples[deviceId]) this.samples[deviceId] = []
    const arr = this.samples[deviceId]
    const prev = arr.length ? arr[arr.length - 1] : null

    const sample = {
      t: snapshot.at || new Date().toISOString(),
      ok: !!snapshot.ok,
      pages: Number.isFinite(snapshot.pages) ? snapshot.pages : null,
      toner: snapshot.toner && Number.isFinite(snapshot.toner.percent) ? snapshot.toner.percent : null,
      drum: snapshot.drum && Number.isFinite(snapshot.drum.percent) ? snapshot.drum.percent : null,
      status: snapshot.statusText || snapshot.printerStatus || '',
      err: (snapshot.errors || []).map((e) => e.key).join(',') || '',
      rc: Number.isFinite(snapshot.mapped && snapshot.mapped.tonerReplaceCount) ? snapshot.mapped.tonerReplaceCount : null,
      ts: snapshot.tonerState || null, // yazicinin kendi bildirdigi durum: azaldi | bitti
      src: snapshot.sources || {} // hangi deger SNMP'den, hangisi web arayuzunden
    }

    const created = []

    // Cihaz bilgilerini SNMP'den tazele
    if (snapshot.ok) {
      let dirty = false
      if (snapshot.model && device.model !== snapshot.model) { device.model = snapshot.model; dirty = true }
      if (snapshot.serial && device.serial !== snapshot.serial) { device.serial = snapshot.serial; dirty = true }
      if (snapshot.web && snapshot.web.path && device.webPath !== snapshot.web.path) { device.webPath = snapshot.web.path; dirty = true }
      if (dirty) this.saveSettings()
    }

    // Toner degisimi?
    if (snapshot.ok && prev && prev.ok) {
      const hit = detectTonerChange(prev, sample, this.settings.tonerJumpPercent)
      if (hit) {
        created.push(this.logTonerChange(device, {
          at: sample.t,
          pages: sample.pages,
          by: hit.by,
          detail: hit.detail,
          manual: false
        }))
      }
    }

    // Ilk gecerli okumada mevcut tonerin baslangicini isaretle (tahmini)
    if (snapshot.ok && device.tonerStartPages == null && Number.isFinite(sample.pages)) {
      device.tonerStartPages = sample.pages
      device.tonerStartAt = sample.t
      device.tonerStartExact = false
      this.saveSettings()
    }

    // Toner azaldi / bitti uyarilari (ayni toner icin birer kez).
    // Kaynak: yazicinin kendi bildirdigi durum (hata biti ya da ekran metni)
    // ya da yuzde esigi. Boylece yuzde bilinmese de uyari uretilir.
    if (snapshot.ok) {
      const lowByPercent = Number.isFinite(sample.toner) && sample.toner <= this.settings.tonerLowPercent
      if (sample.ts === 'azaldi' || sample.ts === 'bitti' || lowByPercent) {
        const ev = this.addOncePerToner(device, {
          type: 'toner_low', at: sample.t, pages: sample.pages, percent: sample.toner,
          by: sample.ts ? 'yazıcı bildirimi' : 'yüzde eşiği'
        })
        if (ev) created.push(ev)
      }
      if (sample.ts === 'bitti') {
        const ev = this.addOncePerToner(device, {
          type: 'toner_empty', at: sample.t, pages: sample.pages, percent: sample.toner,
          by: 'yazıcı bildirimi'
        })
        if (ev) created.push(ev)
      }
    }

    arr.push(sample)
    this.compact(deviceId)
    this.saveHistory()
    return { sample, events: created }
  }

  // Mevcut toner icin bu turden olay yoksa ekler
  addOncePerToner (device, payload) {
    const since = device.tonerStartAt || ''
    const exists = this.events.some((e) => e.deviceId === device.id && e.type === payload.type && (!since || e.at >= since))
    if (exists) return null
    const ev = Object.assign({ id: newId(), deviceId: device.id }, payload)
    this.events.push(ev)
    return ev
  }

  // Toner degisimi olayini kaydeder ve "onceki tonerde kac sayfa" hesabini yapar
  logTonerChange (device, { at, pages, by, detail, manual, note }) {
    const startPages = Number.isFinite(device.tonerStartPages) ? device.tonerStartPages : null
    let pagesOnPrev = null
    if (Number.isFinite(pages) && startPages != null && pages >= startPages) pagesOnPrev = pages - startPages
    const ev = {
      id: newId(),
      deviceId: device.id,
      type: 'toner_change',
      at: at || new Date().toISOString(),
      pages: Number.isFinite(pages) ? pages : null,
      prevStartPages: startPages,
      prevStartAt: device.tonerStartAt || null,
      pagesOnPrevToner: pagesOnPrev,
      daysOnPrevToner: device.tonerStartAt
        ? Math.max(0, Math.round((new Date(at || Date.now()) - new Date(device.tonerStartAt)) / 86400000))
        : null,
      // onceki tonerin baslangici gozlenmemisse sayi "en az" degerdir
      approximate: !device.tonerStartExact,
      by: by || (manual ? 'elle' : 'bilinmiyor'),
      detail: detail || '',
      manual: !!manual,
      note: note || ''
    }
    this.events.push(ev)
    // Yeni toner buradan baslar
    device.tonerStartPages = Number.isFinite(pages) ? pages : null
    device.tonerStartAt = ev.at
    device.tonerStartExact = true
    this.saveSettings()
    return ev
  }

  // Kullanici "toneri degistirdim" dedi
  manualTonerChange (deviceId, { at, pages, note } = {}) {
    const device = this.getDevice(deviceId)
    if (!device) throw new Error('Cihaz bulunamadi')
    const last = this.lastSample(deviceId)
    const usePages = Number.isFinite(pages) ? pages : (last && Number.isFinite(last.pages) ? last.pages : null)
    const ev = this.logTonerChange(device, {
      at: at || new Date().toISOString(),
      pages: usePages,
      by: 'elle',
      detail: 'Elle kaydedildi',
      manual: true,
      note
    })
    this.saveHistory()
    return ev
  }

  deleteEvent (id) {
    this.events = this.events.filter((e) => e.id !== id)
    this.saveHistory()
  }

  // Eski olcumleri gunde bir kayda indir, ust siniri uygula
  compact (deviceId) {
    const arr = this.samples[deviceId]
    if (!arr || arr.length < 50) return
    const cutoff = Date.now() - this.settings.rawSampleDays * 86400000
    const keep = []
    const dailyLast = new Map()
    for (const s of arr) {
      if (new Date(s.t).getTime() >= cutoff) keep.push(s)
      else dailyLast.set(dayKey(s.t), s) // gunun son kaydi kalir
    }
    const merged = [...dailyLast.values(), ...keep]
      .sort((a, b) => new Date(a.t) - new Date(b.t))
    this.samples[deviceId] = merged.length > this.settings.maxSamplesPerDevice
      ? merged.slice(merged.length - this.settings.maxSamplesPerDevice)
      : merged
  }

  // --- Raporlar ---
  // Aylik basilan sayfa: ayin son sayac degeri - onceki ayin son sayac degeri.
  // Takibin basladigi ilk ay icin: ayin son degeri - ayin ilk degeri (kismi).
  monthlyUsage (deviceId, months = 6) {
    const arr = (this.samples[deviceId] || []).filter((s) => Number.isFinite(s.pages))
    const firstOf = new Map()
    const lastOf = new Map()
    for (const s of arr) {
      const k = monthKey(s.t)
      if (!firstOf.has(k)) firstOf.set(k, s.pages)
      lastOf.set(k, s.pages)
    }
    const keys = [...lastOf.keys()].sort()
    const out = []
    keys.forEach((k, i) => {
      if (i === 0) {
        const delta = lastOf.get(k) - firstOf.get(k)
        if (delta > 0) out.push({ month: k, pages: delta, partial: true })
      } else {
        const delta = lastOf.get(k) - lastOf.get(keys[i - 1])
        out.push({ month: k, pages: delta >= 0 ? delta : null })
      }
    })
    return out.slice(-months)
  }

  tonerStats (deviceId) {
    const changes = this.events
      .filter((e) => e.deviceId === deviceId && e.type === 'toner_change' && Number.isFinite(e.pagesOnPrevToner))
    const exact = changes.filter((e) => !e.approximate)
    const base = exact.length ? exact : changes
    if (!base.length) return { count: changes.length, avgPages: null, exactCount: exact.length }
    const sum = base.reduce((a, e) => a + e.pagesOnPrevToner, 0)
    return {
      count: changes.length,
      exactCount: exact.length,
      avgPages: Math.round(sum / base.length),
      lastPages: base[base.length - 1].pagesOnPrevToner
    }
  }

  deviceView (deviceId) {
    const d = this.getDevice(deviceId)
    if (!d) return null
    const last = this.lastSample(deviceId)
    const lastOk = this.lastOkSample(deviceId)
    const pagesOnCurrentToner = lastOk && Number.isFinite(lastOk.pages) && Number.isFinite(d.tonerStartPages)
      ? lastOk.pages - d.tonerStartPages
      : null
    return {
      device: d,
      last,
      lastOk,
      pagesOnCurrentToner,
      tonerStats: this.tonerStats(deviceId),
      monthly: this.monthlyUsage(deviceId, 6),
      changes: this.events
        .filter((e) => e.deviceId === deviceId && e.type === 'toner_change')
        .sort((a, b) => (a.at < b.at ? 1 : -1)),
      timeline: this.events
        .filter((e) => e.deviceId === deviceId)
        .sort((a, b) => (a.at < b.at ? 1 : -1))
        .slice(0, 50),
      forecast: forecastToner({
        samples: this.samples[deviceId] || [],
        tonerPercent: lastOk ? lastOk.toner : null,
        pagesOnCurrentToner,
        avgPagesPerToner: this.tonerStats(deviceId).avgPages
      })
    }
  }

  overview () {
    return this.devices.map((d) => this.deviceView(d.id))
  }
}

module.exports = { Store, detectTonerChange, DEFAULT_SETTINGS, newId }
