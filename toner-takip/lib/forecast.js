'use strict'

// Toner ne zaman bitecek? Gecmis sayac verisinden gunluk baski hizini,
// toner yuzdesinden ya da gozlenen toner omrunden kalan sayfayi tahmin eder.
// Tahmin tahmindir: hangi veriye dayandigi ve guven duzeyi her zaman birlikte doner.

const GUN = 86400000

// Son `windowDays` gun icindeki gunluk ortalama baski
function dailyRate (samples, windowDays = 30) {
  const ok = (samples || []).filter((s) => s.ok && Number.isFinite(s.pages))
  if (ok.length < 2) return null
  const last = ok[ok.length - 1]
  const tLast = new Date(last.t).getTime()
  const limit = tLast - windowDays * GUN
  // Pencereye giren en eski olcum (yoksa en eski olcum)
  let first = ok.find((s) => new Date(s.t).getTime() >= limit) || ok[0]
  if (first === last) first = ok[0]
  const spanDays = (tLast - new Date(first.t).getTime()) / GUN
  if (spanDays < 0.5) return null
  const delta = last.pages - first.pages
  if (delta < 0) return null // sayac sifirlanmis
  return { perDay: delta / spanDays, spanDays, pages: delta }
}

// opts: { samples, tonerPercent, pagesOnCurrentToner, avgPagesPerToner }
function forecastToner (opts = {}) {
  const rate = dailyRate(opts.samples, 30)
  const pct = Number.isFinite(opts.tonerPercent) ? opts.tonerPercent : null
  const onToner = Number.isFinite(opts.pagesOnCurrentToner) ? opts.pagesOnCurrentToner : null
  const avg = Number.isFinite(opts.avgPagesPerToner) ? opts.avgPagesPerToner : null

  let remaining = null
  let basis = null
  // 1) Toner yuzdesi biliniyorsa: bu tonerde basilan sayfadan kalan kapasiteyi cikar
  if (pct != null && pct > 0 && pct < 95 && onToner != null && onToner >= 50) {
    remaining = Math.round((onToner * pct) / (100 - pct))
    basis = 'yüzde'
  }
  // 2) Yoksa gozlenen ortalama toner omrunden
  if (remaining == null && avg != null && onToner != null) {
    const r = avg - onToner
    if (r > 0) { remaining = Math.round(r); basis = 'ortalama' }
  }
  // 3) Yalnizca yuzde varsa (yeni takilmis toner): kaba tahmin
  if (remaining == null && pct != null && avg != null) {
    remaining = Math.round((avg * pct) / 100)
    basis = 'yüzde+ortalama'
  }
  if (remaining == null || !rate || rate.perDay <= 0) {
    return { remainingPages: remaining, dailyRate: rate ? Math.round(rate.perDay * 10) / 10 : null, daysLeft: null, date: null, basis, confidence: 'yok' }
  }

  const daysLeft = remaining / rate.perDay
  // Guven: veri penceresi ve dayanak
  let confidence = 'orta'
  if (rate.spanDays >= 14 && basis === 'yüzde') confidence = 'yüksek'
  if (rate.spanDays < 3 || basis === 'yüzde+ortalama') confidence = 'düşük'

  return {
    remainingPages: remaining,
    dailyRate: Math.round(rate.perDay * 10) / 10,
    rateSpanDays: Math.round(rate.spanDays * 10) / 10,
    daysLeft: Math.round(daysLeft),
    date: new Date(Date.now() + daysLeft * GUN).toISOString(),
    basis,
    confidence
  }
}

module.exports = { forecastToner, dailyRate }
