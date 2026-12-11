'use strict'

// Excel (TR) ile uyumlu CSV: UTF-8 BOM + noktali virgul ayirici
function toCsv (headers, rows) {
  const esc = (v) => {
    if (v == null) return ''
    const s = String(v)
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const lines = [headers.map(esc).join(';')]
  for (const r of rows) lines.push(r.map(esc).join(';'))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

function fmtDate (iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return String(iso)
  const p = (n) => String(n).padStart(2, '0')
  return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

// Toner degisim gecmisi CSV'si
function tonerHistoryCsv (store) {
  const headers = ['Tarih', 'Cihaz', 'IP', 'Model', 'Seri No', 'Sayac (toplam sayfa)',
    'Onceki tonerde basilan', 'Deger kesin mi', 'Tespit', 'Not']
  const rows = store.events
    .filter((e) => e.type === 'toner_change')
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .map((e) => {
      const d = store.getDevice(e.deviceId) || {}
      return [fmtDate(e.at), d.name || '', d.host || '', d.model || '', d.serial || '',
        e.pages, e.pagesOnPrevToner, e.approximate ? 'en az (tahmini)' : 'kesin',
        e.by, e.note || e.detail || '']
    })
  return toCsv(headers, rows)
}

// Cihaz durum ozeti CSV'si
function devicesCsv (store) {
  const headers = ['Cihaz', 'IP', 'Model', 'Seri No', 'Konum', 'Toner %', 'Dram %',
    'Toplam sayfa', 'Bu tonerde basilan', 'Toner degisim sayisi', 'Toner basina ortalama', 'Durum', 'Son okuma']
  const rows = store.devices.map((d) => {
    const v = store.deviceView(d.id)
    const l = v.lastOk || {}
    const latest = v.last || {}
    return [d.name, d.host, d.model, d.serial, d.location, l.toner, l.drum, l.pages,
      v.pagesOnCurrentToner, v.tonerStats.count, v.tonerStats.avgPages,
      latest.ok ? (latest.status || 'Hazir') : 'erisilemiyor', fmtDate(latest.t)]
  })
  return toCsv(headers, rows)
}

module.exports = { toCsv, tonerHistoryCsv, devicesCsv, fmtDate }
