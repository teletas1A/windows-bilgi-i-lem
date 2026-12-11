'use strict'
/* global window, document */

// contextBridge window.api'yi degistirilemez tanimlar; ayni adla const kullanilamaz.
const ipc = window.api
const $ = (s, root = document) => root.querySelector(s)
const $$ = (s, root = document) => [...root.querySelectorAll(s)]

let state = { devices: [], settings: {}, lastRunAt: null }

/* ---------- yardımcılar ---------- */
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

function fmtNum (n) {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('tr-TR')
}
function fmtDate (iso, withTime = true) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d)) return '—'
  const p = (x) => String(x).padStart(2, '0')
  const base = p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear()
  return withTime ? base + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) : base
}
function fmtMonth (key) {
  const [y, m] = key.split('-')
  return AYLAR[Number(m) - 1] + ' ' + y.slice(2)
}
function daysSince (iso) {
  if (!iso) return null
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
}
function esc (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
function el (html) {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

/* Durum rengi: renk tek başına anlam taşımaz, her zaman metinle birlikte */
function tonerState (percent, lowLimit) {
  if (percent == null) return { key: 'off', label: 'Seviye bilinmiyor', color: 'var(--axis)' }
  if (percent <= Math.min(5, lowLimit)) return { key: 'critical', label: 'Bitmek üzere', color: 'var(--critical)' }
  if (percent <= lowLimit) return { key: 'warning', label: 'Azaldı', color: 'var(--warning)' }
  return { key: 'good', label: 'Yeterli', color: 'var(--good)' }
}

function meterHtml (title, percent, st) {
  if (percent == null) {
    return '<div class="meter"><div class="meter-top"><span class="label">' + title +
      '</span><span class="v muted">bilinmiyor</span></div><div class="meter-unknown" title="Bu model seviyeyi SNMP ile bildirmiyor"></div></div>'
  }
  const w = Math.max(2, Math.min(100, percent))
  // İz: dolgunun kendi renginin açık tonu (aynı rampa)
  return '<div class="meter"><div class="meter-top"><span class="label">' + title +
    '</span><span class="v">%' + percent + '</span></div>' +
    '<div class="meter-track" style="background: color-mix(in srgb, ' + st.color + ' 16%, var(--surface-1))">' +
    '<div class="meter-fill' + (w >= 100 ? ' full' : '') + '" style="width:' + w + '%; background:' + st.color + '"></div></div></div>'
}

function badgeHtml (view) {
  const last = view.last
  if (!last || !last.ok) return '<span class="badge off"><span class="dot"></span>Erişilemiyor</span>'
  // Önce yazıcının kendi bildirimi (arayüzünde gördüğünüz durum)
  if (last.ts === 'bitti') return '<span class="badge critical"><span class="dot"></span>Toner bitti</span>'
  if (last.ts === 'azaldi') return '<span class="badge warning"><span class="dot"></span>Toner azaldı</span>'
  if (last.err) {
    const crit = /noToner|jammed|doorOpen|noPaper/.test(last.err)
    return '<span class="badge ' + (crit ? 'critical' : 'warning') + '"><span class="dot"></span>' + esc(last.status || 'Uyarı') + '</span>'
  }
  const st = tonerState(last.toner, state.settings.tonerLowPercent || 15)
  if (st.key === 'critical' || st.key === 'warning') {
    return '<span class="badge ' + st.key + '"><span class="dot"></span>Toner ' + st.label.toLowerCase() + '</span>'
  }
  return '<span class="badge good"><span class="dot"></span>' + esc(last.status || 'Hazır') + '</span>'
}

// Tahmini bitiş metni: hangi veriye dayandığı ve güveni ile birlikte
function forecastHtml (v) {
  const f = v.forecast
  if (!f || f.daysLeft == null) {
    return '<div class="stat"><div class="k">Tahmini bitiş</div><div class="v" style="font-size:13px" ' +
      'title="En az birkaç günlük sayaç geçmişi birikince hesaplanır">' +
      '<span class="muted">veri birikiyor</span></div></div>'
  }
  const cls = f.daysLeft <= 7 ? 'critical' : (f.daysLeft <= 21 ? 'warning' : '')
  const title = 'Günlük ortalama ' + fmtNum(f.dailyRate) + ' sayfa (' + fmtNum(f.rateSpanDays) +
    ' günlük veri), kalan ~' + fmtNum(f.remainingPages) + ' sayfa, dayanak: ' + f.basis + ', güven: ' + f.confidence
  return '<div class="stat"><div class="k">Tahmini bitiş</div><div class="v' + (cls ? ' ' + cls + '-text' : '') +
    '" style="font-size:13px" title="' + esc(title) + '">' + fmtDate(f.date, false) +
    ' <span class="muted small">(~' + f.daysLeft + ' gün)</span></div></div>'
}

// Sipariş / müdahale listesi
function alertsHtml (views) {
  const items = []
  for (const v of views) {
    const d = v.device
    const last = v.lastOk || v.last || {}
    const f = v.forecast || {}
    if (v.last && v.last.ts === 'bitti') items.push({ k: 'critical', t: d.name + ': toner bitti, değiştirilmeli' })
    else if (v.last && v.last.ts === 'azaldi') items.push({ k: 'warning', t: d.name + ': toner azaldı' })
    else if (Number.isFinite(f.daysLeft) && f.daysLeft <= 14) {
      items.push({ k: 'warning', t: d.name + ': tahmini ' + f.daysLeft + ' gün sonra bitiyor (' + fmtDate(f.date, false) + ')' })
    }
    if (v.last && v.last.ok === false) items.push({ k: 'off', t: d.name + ': cihaza ulaşılamıyor (' + d.host + ')' })
    if (Number.isFinite(last.drum) && last.drum <= 10) items.push({ k: 'warning', t: d.name + ': dram ünitesi ömrünü tamamlamak üzere (%' + last.drum + ')' })
  }
  if (!items.length) return ''
  const order = { critical: 0, warning: 1, off: 2 }
  items.sort((a, b) => order[a.k] - order[b.k])
  return '<div class="card alerts"><h2>Yapılacaklar</h2>' +
    items.map((i) => '<div class="alert-row"><span class="badge ' + i.k + '"><span class="dot"></span></span>' +
      '<span>' + esc(i.t) + '</span></div>').join('') + '</div>'
}

function sourceLabel (src) {
  if (!src || !Object.keys(src).length) return '—'
  const vals = new Set(Object.values(src))
  if (vals.has('snmp') && vals.has('web')) return 'SNMP + web arayüzü'
  if (vals.has('web')) return 'web arayüzü'
  return 'SNMP'
}

/* ---------- aylık sayfa grafiği (tek seri, mavi) ---------- */
function niceCeil (v) {
  if (!v || v <= 0) return 10
  const mag = Math.pow(10, Math.floor(Math.log10(v)))
  return Math.ceil(v / mag) * mag
}

function barChart (data, opts = {}) {
  const W = 640, H = 190
  const pad = { l: 52, r: 14, t: 16, b: 28 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const vals = data.map((d) => (Number.isFinite(d.value) ? d.value : 0))
  const max = niceCeil(Math.max(1, ...vals))
  const band = plotW / Math.max(1, data.length)
  const barW = Math.min(24, band * 0.55)
  const y = (v) => pad.t + plotH - (v / max) * plotH
  const maxIdx = vals.indexOf(Math.max(...vals))

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.title || 'Aylık basılan sayfa') + '">'
  // ızgara (ince, kesintisiz, geri planda)
  for (const f of [0, 0.5, 1]) {
    const yy = pad.t + plotH - f * plotH
    svg += '<line x1="' + pad.l + '" y1="' + yy + '" x2="' + (W - pad.r) + '" y2="' + yy +
      '" stroke="' + (f === 0 ? 'var(--axis)' : 'var(--grid)') + '" stroke-width="1"/>'
    svg += '<text x="' + (pad.l - 8) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="11" fill="var(--text-secondary)" style="font-variant-numeric:tabular-nums">' +
      fmtNum(Math.round(max * f)) + '</text>'
  }
  data.forEach((d, i) => {
    const v = Number.isFinite(d.value) ? d.value : null
    const cx = pad.l + band * i + band / 2
    const x = cx - barW / 2
    if (v != null && v > 0) {
      const h = Math.max(3, pad.t + plotH - y(v))
      const top = pad.t + plotH - h
      // 4px yuvarlatılmış tepe, tabanda köşeli
      svg += '<rect x="' + x + '" y="' + top + '" width="' + barW + '" height="' + h + '" rx="4" fill="var(--series-1)"/>'
      if (h > 6) svg += '<rect x="' + x + '" y="' + (top + h - 4) + '" width="' + barW + '" height="4" fill="var(--series-1)"/>'
      // yalnızca en yüksek sütuna doğrudan etiket
      if (i === maxIdx) {
        svg += '<text x="' + cx + '" y="' + (top - 5) + '" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-primary)">' + fmtNum(v) + '</text>'
      }
    }
    svg += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="var(--text-secondary)">' + esc(fmtMonth(d.label)) + '</text>'
    // imleç hedefi (işaretten geniş)
    svg += '<rect class="hit" data-tip="' + esc(fmtMonth(d.label) + ': ' + (v == null ? 'veri yok' : fmtNum(v) + ' sayfa') + (d.partial ? ' (kısmi ay — takip bu ay başladı)' : '')) +
      '" x="' + (pad.l + band * i) + '" y="' + pad.t + '" width="' + band + '" height="' + plotH + '" fill="transparent"/>'
  })
  svg += '</svg>'

  const rows = data.map((d) => '<tr><td>' + esc(fmtMonth(d.label)) + '</td><td class="num">' + fmtNum(d.value) + '</td></tr>').join('')
  return '<figure class="chart" style="margin:0">' +
    '<div class="chart-head"><figcaption class="label">' + esc(opts.title || 'Aylık basılan sayfa') + '</figcaption>' +
    '<button class="btn ghost small js-table-toggle">Tablo</button></div>' + svg +
    '<div class="table-wrap hidden js-table"><table><thead><tr><th>Ay</th><th class="num">Sayfa</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></figure>'
}

function wireChart (root) {
  const tip = $('#tooltip')
  $$('.js-table-toggle', root).forEach((b) => {
    b.onclick = () => {
      const t = b.closest('figure').querySelector('.js-table')
      t.classList.toggle('hidden')
      b.textContent = t.classList.contains('hidden') ? 'Tablo' : 'Grafik'
    }
  })
  $$('.chart .hit', root).forEach((r) => {
    r.addEventListener('mousemove', (e) => {
      tip.textContent = r.dataset.tip
      tip.style.left = (e.clientX + 12) + 'px'
      tip.style.top = (e.clientY - 10) + 'px'
      tip.classList.remove('hidden')
    })
    r.addEventListener('mouseleave', () => tip.classList.add('hidden'))
  })
}

/* ---------- panel ---------- */
function monthKeyNow (offset = 0) {
  const d = new Date()
  d.setMonth(d.getMonth() + offset)
  return d.toISOString().slice(0, 7)
}

function renderPanel () {
  const views = state.devices
  const low = state.settings.tonerLowPercent || 15
  const thisMonth = monthKeyNow(0)
  const prevMonth = monthKeyNow(-1)
  let pagesThis = 0, pagesPrev = 0, haveThis = false, havePrev = false
  let offline = 0, lowCount = 0, total = 0

  for (const v of views) {
    const m = v.monthly || []
    const a = m.find((x) => x.month === thisMonth)
    const b = m.find((x) => x.month === prevMonth)
    if (a && Number.isFinite(a.pages)) { pagesThis += a.pages; haveThis = true }
    if (b && Number.isFinite(b.pages)) { pagesPrev += b.pages; havePrev = true }
    const dataSample = v.lastOk || v.last
    if (!v.last || !v.last.ok) offline++
    if (dataSample && Number.isFinite(dataSample.toner) && dataSample.toner <= low) lowCount++
    if (dataSample && Number.isFinite(dataSample.pages)) total += dataSample.pages
  }

  $('#heroPages').textContent = haveThis ? fmtNum(pagesThis) : '—'
  $('#heroPages').classList.toggle('empty', !haveThis)
  if (haveThis && havePrev) {
    const diff = pagesThis - pagesPrev
    const sign = diff > 0 ? '+' : ''
    $('#heroDelta').textContent = sign + fmtNum(diff) + ' · geçen aya göre (' + fmtNum(pagesPrev) + ')'
  } else {
    $('#heroDelta').textContent = haveThis
      ? 'Geçen ay için veri yok (takip yeni başladı)'
      : 'Cihazlar sorgulandıkça bu ayın baskı sayısı burada birikir'
  }
  $('#tileDevices').textContent = views.length
  $('#tileOffline').textContent = offline
  $('#tileLow').textContent = lowCount
  $('#tileTotal').textContent = fmtNum(total)

  let soon = 0
  for (const v of views) {
    const f = v.forecast || {}
    if ((v.last && (v.last.ts === 'bitti' || v.last.ts === 'azaldi')) || (Number.isFinite(f.daysLeft) && f.daysLeft <= 14)) soon++
  }
  $('#tileSoon').textContent = soon
  $('#alerts').innerHTML = alertsHtml(views)

  const wrap = $('#cards')
  wrap.innerHTML = ''
  $('#emptyHint').classList.toggle('hidden', views.length > 0)

  for (const v of views) {
    const d = v.device
    const last = v.last || {}
    const data = v.lastOk || v.last || {} // deger: son basarili okuma
    const stale = last.ok === false && v.lastOk
    const st = tonerState(data.toner, low)
    const lastChange = (v.changes || [])[0]
    const card = el('<div class="card dev-card"></div>')
    card.innerHTML =
      '<div class="dev-head"><div><div class="dev-name">' + esc(d.name) + '</div>' +
      '<div class="dev-sub">' + esc(d.model || 'model bilinmiyor') + ' · ' + esc(d.host) +
      (d.location ? ' · ' + esc(d.location) : '') + '</div></div>' + badgeHtml(v) + '</div>' +
      meterHtml('Toner', data.toner == null ? null : data.toner, st) +
      meterHtml('Dram ünitesi', data.drum == null ? null : data.drum, tonerState(data.drum, 10)) +
      '<div class="dev-stats">' +
      '<div class="stat"><div class="k">Toplam sayaç</div><div class="v">' + fmtNum(data.pages) + '</div></div>' +
      '<div class="stat"><div class="k">Bu tonerde basılan</div><div class="v">' + fmtNum(v.pagesOnCurrentToner) + '</div></div>' +
      '<div class="stat"><div class="k">Toner başına ortalama</div><div class="v">' + fmtNum(v.tonerStats.avgPages) + '</div></div>' +
      '<div class="stat"><div class="k">Son toner değişimi</div><div class="v" style="font-size:13px">' +
      (lastChange ? fmtDate(lastChange.at, false) + ' <span class="muted small">(' + daysSince(lastChange.at) + " gün)</span>" : '—') +
      '</div></div>' + forecastHtml(v) +
      '<div class="stat"><div class="k">Veri kaynağı</div><div class="v" style="font-size:13px">' +
      esc(sourceLabel(data.src)) + '</div></div>' +
      '</div>' +
      '<div class="dev-actions">' +
      '<button class="btn small primary js-change">Toner değiştirdim</button>' +
      '<button class="btn small js-detail">Detay</button>' +
      '<button class="btn small js-poll">Sorgula</button>' +
      '<button class="btn small ghost js-web">Web arayüzü</button></div>' +
      (last.t ? '<div class="muted small">Son okuma: ' + fmtDate(last.t) + '</div>' : '') +
      (last.ok === false
        ? '<div class="msg err">Cihaza SNMP ile ulaşılamadı.' +
          (stale ? ' Gösterilen değerler ' + fmtDate(data.t) + ' tarihli son başarılı okumaya ait.' : '') + '</div>'
        : '')

    $('.js-change', card).onclick = () => askTonerChange(d)
    $('.js-detail', card).onclick = () => openDetail(d.id)
    $('.js-poll', card).onclick = async (e) => { e.target.disabled = true; await ipc.pollDevice(d.id); await refresh(); }
    $('.js-web', card).onclick = () => ipc.openWebUi(d.host)
    wrap.appendChild(card)
  }
}

/* ---------- toner değişimi kaydı ---------- */
function askTonerChange (device) {
  const v = state.devices.find((x) => x.device.id === device.id)
  const pages = v && v.last ? v.last.pages : null
  const body = $('#modalBody')
  body.innerHTML = '<h2>Toner değişimi kaydet — ' + esc(device.name) + '</h2>' +
    '<p class="muted small">Yeni toner takıldığı anı kaydeder. Bu andan sonra basılan sayfalar yeni tonere yazılır.</p>' +
    '<div class="form-grid">' +
    '<label>Tarih <input id="chDate" type="datetime-local"></label>' +
    '<label>Sayaç (toplam sayfa) <input id="chPages" type="number" value="' + (pages == null ? '' : pages) + '"></label>' +
    '<label>Not <input id="chNote" placeholder="TN-2420 takıldı"></label>' +
    '</div><div class="form-row"><button id="chSave" class="btn primary">Kaydet</button>' +
    '<button id="chCancel" class="btn ghost">Vazgeç</button></div>'
  const now = new Date()
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
  $('#chDate').value = now.toISOString().slice(0, 16)
  $('#chCancel').onclick = closeModal
  $('#chSave').onclick = async () => {
    const at = $('#chDate').value ? new Date($('#chDate').value).toISOString() : undefined
    const p = $('#chPages').value === '' ? undefined : Number($('#chPages').value)
    const res = await ipc.tonerChange(device.id, { at, pages: p, note: $('#chNote').value })
    if (!res.ok) return alert('Kaydedilemedi: ' + res.error)
    closeModal()
    await refresh()
  }
  openModal()
}

/* ---------- cihaz detayı ---------- */
async function openDetail (id) {
  const res = await ipc.deviceView(id)
  if (!res.ok || !res.data) return
  const v = res.data
  const d = v.device
  const body = $('#modalBody')
  const rows = (v.changes || []).map((e) =>
    '<tr><td>' + fmtDate(e.at) + '</td><td class="num">' + fmtNum(e.pages) + '</td><td class="num">' +
    fmtNum(e.pagesOnPrevToner) + (e.approximate && e.pagesOnPrevToner != null ? ' <span class="tag">en az</span>' : '') +
    '</td><td class="num">' + (e.daysOnPrevToner == null ? '—' : e.daysOnPrevToner) +
    '</td><td>' + esc(e.by) + '</td><td>' + esc(e.note || e.detail || '') + '</td></tr>').join('')

  body.innerHTML = '<h2>' + esc(d.name) + '</h2>' +
    '<p class="muted small">' + esc(d.model || '—') + ' · ' + esc(d.host) + ' · Seri no: ' + esc(d.serial || '—') + '</p>' +
    '<div class="form-grid" style="margin-top:12px">' +
    '<div class="stat"><div class="k">Toplam sayaç</div><div class="v">' + fmtNum((v.lastOk || v.last || {}).pages) + '</div></div>' +
    '<div class="stat"><div class="k">Bu tonerde basılan</div><div class="v">' + fmtNum(v.pagesOnCurrentToner) + '</div></div>' +
    '<div class="stat"><div class="k">Toner değişim sayısı</div><div class="v">' + fmtNum(v.tonerStats.count) + '</div></div>' +
    '<div class="stat"><div class="k">Toner başına ortalama</div><div class="v">' + fmtNum(v.tonerStats.avgPages) + '</div></div>' +
    '</div>' +
    '<div style="margin:16px 0">' + barChart((v.monthly || []).map((m) => ({ label: m.month, value: m.pages, partial: m.partial })), { title: 'Aylık basılan sayfa' }) + '</div>' +
    '<h3>Zaman çizelgesi</h3>' + timelineHtml(v) +
    '<h3 style="margin-top:16px">Toner değişim geçmişi</h3>' +
    (rows ? '<div class="table-wrap"><table><thead><tr><th>Tarih</th><th class="num">Sayaç</th><th class="num">O tonerde basılan</th><th class="num">Gün</th><th>Tespit</th><th>Not</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="muted small">Henüz kayıtlı toner değişimi yok.</p>') +
    '<h3 style="margin-top:16px">Bu tonerin başlangıcı</h3>' +
    '<div class="form-row"><label>Başlangıç sayacı <input id="edStart" type="number" value="' + (d.tonerStartPages == null ? '' : d.tonerStartPages) + '"></label>' +
    '<button id="edSave" class="btn">Güncelle</button>' +
    '<span class="muted small">' + (d.tonerStartExact ? 'Değişim gözlendi, değer kesin.' : 'Tahmini: toner takıldığı an kayıtlı değil.') + '</span></div>'

  $('#edSave').onclick = async () => {
    const val = $('#edStart').value === '' ? null : Number($('#edStart').value)
    await ipc.updateDevice(d.id, { tonerStartPages: val, tonerStartExact: true })
    closeModal(); await refresh()
  }
  wireChart(body)
  openModal()
}

const OLAY_ADI = {
  toner_change: { t: 'Toner değiştirildi', k: 'good' },
  toner_empty: { t: 'Toner bitti', k: 'critical' },
  toner_low: { t: 'Toner azaldı', k: 'warning' }
}

function timelineHtml (v) {
  const evs = v.timeline || []
  if (!evs.length) return '<p class="muted small">Henüz olay kaydı yok. Uygulama çalıştıkça buraya toner azaldı / bitti / değiştirildi kayıtları düşer.</p>'
  return '<div class="timeline">' + evs.map((e) => {
    const meta = OLAY_ADI[e.type] || { t: e.type, k: 'off' }
    const extra = e.type === 'toner_change' && e.pagesOnPrevToner != null
      ? ' · önceki tonerde ' + fmtNum(e.pagesOnPrevToner) + ' sayfa' + (e.daysOnPrevToner != null ? ', ' + e.daysOnPrevToner + ' gün' : '')
      : (Number.isFinite(e.percent) ? ' · %' + e.percent : '')
    return '<div class="tl-row"><span class="badge ' + meta.k + '"><span class="dot"></span></span>' +
      '<span class="tl-date">' + fmtDate(e.at) + '</span>' +
      '<span class="tl-text">' + esc(meta.t) + esc(extra) +
      (e.by ? ' <span class="muted small">(' + esc(e.by) + ')</span>' : '') + '</span></div>'
  }).join('') + '</div>'
}

function openModal () { $('#modal').classList.remove('hidden') }
function closeModal () { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = '' }

/* ---------- cihazlar sekmesi ---------- */
function renderDevices () {
  const tbody = $('#deviceTable tbody')
  tbody.innerHTML = ''
  for (const v of state.devices) {
    const d = v.device
    const tr = el('<tr></tr>')
    tr.innerHTML = '<td>' + esc(d.name) + '</td><td>' + esc(d.host) + '</td><td>' + esc(d.model || '—') +
      '</td><td>' + esc(d.serial || '—') + '</td><td>' + esc(d.location || '—') + '</td><td>' +
      (v.last && v.last.ok ? esc(v.last.status || 'Hazır') : '<span class="muted">erişilemiyor</span>') + '</td>' +
      '<td><button class="btn small js-rename">Düzenle</button> <button class="btn small danger js-del">Sil</button></td>'
    $('.js-del', tr).onclick = async () => {
      if (!confirm(d.name + ' silinsin mi? Bu cihazın toner geçmişi de silinir.')) return
      await ipc.removeDevice(d.id); await refresh()
    }
    $('.js-rename', tr).onclick = () => editDevice(d)
    tbody.appendChild(tr)
  }
  const sel = $('#histDevice')
  const cur = sel.value
  sel.innerHTML = '<option value="">Tümü</option>' +
    state.devices.map((v) => '<option value="' + v.device.id + '">' + esc(v.device.name) + '</option>').join('')
  sel.value = cur
}

function editDevice (d) {
  $('#modalBody').innerHTML = '<h2>Cihazı düzenle</h2><div class="form-grid">' +
    '<label>Ad <input id="edName" value="' + esc(d.name) + '"></label>' +
    '<label>IP adresi <input id="edHost" value="' + esc(d.host) + '"></label>' +
    '<label>Konum <input id="edLoc" value="' + esc(d.location || '') + '"></label>' +
    '<label>Not <input id="edNote" value="' + esc(d.note || '') + '"></label></div>' +
    '<div class="form-row"><button id="edOk" class="btn primary">Kaydet</button><button id="edCancel" class="btn ghost">Vazgeç</button></div>'
  $('#edCancel').onclick = closeModal
  $('#edOk').onclick = async () => {
    await ipc.updateDevice(d.id, {
      name: $('#edName').value.trim() || d.host,
      host: $('#edHost').value.trim(),
      location: $('#edLoc').value.trim(),
      note: $('#edNote').value.trim()
    })
    closeModal(); await refresh()
  }
  openModal()
}

/* ---------- geçmiş sekmesi ---------- */
async function renderHistory () {
  const deviceId = $('#histDevice').value
  const res = await ipc.events({ deviceId: deviceId || undefined, type: 'toner_change', limit: 500 })
  const tbody = $('#histTable tbody')
  tbody.innerHTML = ''
  if (!res.ok) return
  for (const e of res.data) {
    const v = state.devices.find((x) => x.device.id === e.deviceId)
    const tr = el('<tr></tr>')
    tr.innerHTML = '<td>' + fmtDate(e.at) + '</td><td>' + esc(v ? v.device.name : '—') + '</td>' +
      '<td class="num">' + fmtNum(e.pages) + '</td>' +
      '<td class="num">' + fmtNum(e.pagesOnPrevToner) + (e.approximate && e.pagesOnPrevToner != null ? ' <span class="tag">en az</span>' : '') + '</td>' +
      '<td>' + esc(e.by) + '</td><td>' + esc(e.note || e.detail || '') + '</td>' +
      '<td><button class="btn small danger js-del">Sil</button></td>'
    $('.js-del', tr).onclick = async () => {
      if (!confirm('Bu kayıt silinsin mi?')) return
      await ipc.deleteEvent(e.id); await renderHistory()
    }
    tbody.appendChild(tr)
  }
  if (!res.data.length) {
    tbody.appendChild(el('<tr><td colspan="7" class="muted">Kayıt yok. Toner değiştirdiğinizde panelden "Toner değiştirdim" ile işaretleyin; uygulama açıkken yapılan değişimleri kendi de yakalar.</td></tr>'))
  }
}

/* ---------- teşhis ---------- */
async function runProbe () {
  const host = $('#probeHost').value.trim()
  if (!host) return
  $('#probeStatus').textContent = 'taranıyor...'
  const res = await ipc.probe(host)
  $('#probeStatus').textContent = ''
  const out = $('#probeOut')
  if (!res.ok || (res.data && res.data.error)) {
    out.innerHTML = '<p class="msg err">Okunamadı: ' + esc((res.data && res.data.error) || res.error) + '</p>'
    return
  }
  const trees = res.data.trees || []
  let html = ''
  for (const t of trees) {
    const rows = t.rows.map((r) => '<tr><td>' + esc(r.oid) + '</td><td>' + esc(r.value.slice(0, 120)) + '</td></tr>').join('')
    html += '<h3>' + esc(t.name) + ' <span class="muted small">' + t.rows.length + ' kayıt</span></h3>' +
      (t.error ? '<p class="msg err">' + esc(t.error) + '</p>' : '') +
      '<div class="table-wrap" style="max-height:240px; overflow:auto"><table>' +
      '<thead><tr><th>OID</th><th>Değer</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
  }
  // Brother sayaç bloğunu çöz ve eşleme sun
  const single = await ipc.testHost(host)
  if (single.ok && single.data && single.data.brother && single.data.brother.counters) {
    const c = single.data.brother.counters
    const current = (state.settings.codeMap && state.settings.codeMap.tonerReplaceCount) || {}
    const rows = (c.entries || []).map((e) => {
      const code = '0x' + e.code.toString(16).padStart(2, '0')
      const sel = current.code === code ? ' <span class="tag">eşli</span>' : ''
      return '<tr><td>' + code + '</td><td class="num">' + fmtNum(e.value) + '</td><td>' +
        '<button class="btn small js-map" data-code="' + code + '">Toner değişim sayacı olarak eşle</button>' + sel + '</td></tr>'
    }).join('')
    html = '<h3>Brother sayaç bloğu <span class="muted small">(çözüm: ' + esc(c.method) + ')</span></h3>' +
      '<p class="muted small">Yazıcının web arayüzündeki "Toner Replace Count" değerini burada bulup eşleyin; ' +
      'uygulama toner değişimini bu sayaçtan birebir yakalar.</p>' +
      (rows ? '<div class="table-wrap"><table><thead><tr><th>Kod</th><th class="num">Değer</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="muted small">Bu cihaz sayaç bloğu döndürmedi.</p>') +
      '<pre class="raw">' + esc(c.hex || '') + '</pre>' + html
  }
  out.innerHTML = html
  $$('.js-map', out).forEach((b) => {
    b.onclick = async () => {
      const codeMap = Object.assign({}, state.settings.codeMap, {
        tonerReplaceCount: { source: 'counters', code: b.dataset.code }
      })
      await ipc.saveSettings({ codeMap })
      await refresh()
      runProbe()
    }
  })
}

async function runWebInfo () {
  const host = $('#probeHost').value.trim()
  if (!host) return
  $('#probeStatus').textContent = 'web arayüzü okunuyor...'
  const res = await ipc.webInfo(host)
  $('#probeStatus').textContent = ''
  if (!res.ok) return ($('#probeOut').innerHTML = '<p class="msg err">' + esc(res.error) + '</p>')
  const d = res.data
  let html = '<h3>Web arayüzü (http://' + esc(host) + ')</h3>'
  if (d.login) html += '<p class="msg">Bazı sayfalar için yazıcı parolası isteniyor. Parola korumalı sayfalar okunamaz.</p>'
  if (d.best) {
    html += '<p class="muted small">En çok bilgi veren sayfa: ' + esc(d.best.path) + '</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Alan</th><th>Değer</th></tr></thead><tbody>' +
      d.best.rows.map((r) => '<tr><td>' + esc(r.label) + '</td><td>' + esc(r.value) + '</td></tr>').join('') +
      '</tbody></table></div>'
  } else {
    html += '<p class="muted small">Okunabilir tablo bulunamadı. Denenen adresler:</p><ul class="muted small">' +
      d.pages.map((p) => '<li>' + esc(p.path) + ' → ' + (p.error ? esc(p.error) : 'HTTP ' + p.status) + '</li>').join('') + '</ul>'
  }
  $('#probeOut').innerHTML = html
}

/* ---------- ayarlar ---------- */
function renderSettings () {
  const s = state.settings
  $('#setCommunity').value = s.community || 'public'
  $('#setPort').value = s.snmpPort || 161
  $('#setInterval').value = s.pollMinutes || 10
  $('#setTimeout').value = s.timeoutMs || 4000
  $('#setLow').value = s.tonerLowPercent || 15
  $('#setJump').value = s.tonerJumpPercent || 20
  $('#setWeb').checked = s.webEnabled !== false
  $('#setTray').checked = s.minimizeToTray !== false
  $('#setAutostart').checked = !!s.startWithWindows
}

/* ---------- ağ taraması ---------- */
async function runScan () {
  const base = $('#scanBase').value.trim()
  if (!base) return
  $('#btnScan').disabled = true
  $('#scanResults').innerHTML = ''
  const res = await ipc.scan(base, { from: 1, to: 254 })
  $('#btnScan').disabled = false
  $('#scanStatus').textContent = ''
  if (!res.ok) return ($('#scanResults').innerHTML = '<p class="msg err">' + esc(res.error) + '</p>')
  const found = res.data.filter((f) => f.printer)
  const others = res.data.filter((f) => !f.printer)
  if (!res.data.length) return ($('#scanResults').innerHTML = '<p class="muted small">SNMP yanıtı veren cihaz bulunamadı.</p>')
  const wrap = el('<div></div>')
  for (const f of found.concat(others)) {
    const known = state.devices.some((v) => v.device.host === f.host)
    const row = el('<div class="scan-row"></div>')
    row.innerHTML = '<b>' + esc(f.host) + '</b><span class="muted small" style="flex:1">' + esc(f.sysDescr.slice(0, 80)) + '</span>' +
      (known ? '<span class="tag">ekli</span>' : '<button class="btn small primary js-add">Ekle</button>')
    if (!known) {
      $('.js-add', row).onclick = async () => {
        const r = await ipc.addDevice({ name: f.host, host: f.host })
        if (!r.ok) return alert(r.error)
        await refresh()
        runScan()
      }
    }
    wrap.appendChild(row)
  }
  $('#scanResults').appendChild(wrap)
}

/* ---------- genel ---------- */
async function refresh () {
  const res = await ipc.overview()
  if (!res.ok) return
  state.devices = res.data.devices
  state.settings = res.data.settings
  state.lastRunAt = res.data.lastRunAt
  $('#lastRun').textContent = state.lastRunAt
    ? 'Son sorgu: ' + fmtDate(state.lastRunAt) + ' · her ' + state.settings.pollMinutes + ' dakikada bir'
    : 'İlk sorgu bekleniyor...'
  renderPanel()
  renderDevices()
  renderSettings()
  if ($('#tab-gecmis').classList.contains('active')) renderHistory()
}

function switchTab (name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name))
  $$('.tabpane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name))
  if (name === 'gecmis') renderHistory()
}

function wire () {
  $$('.tab').forEach((t) => { t.onclick = () => switchTab(t.dataset.tab) })
  $('#btnPollAll').onclick = async () => { $('#btnPollAll').disabled = true; await ipc.pollAll() }
  $('#btnTheme').onclick = () => {
    const dark = document.documentElement.dataset.theme === 'dark'
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    $('#btnTheme').textContent = dark ? 'Koyu tema' : 'Açık tema'
    try { window.localStorage.setItem('tema', document.documentElement.dataset.theme) } catch (e) {}
  }
  $('#btnAdd').onclick = async () => {
    const host = $('#newHost').value.trim()
    if (!host) return ($('#addMsg').textContent = 'IP adresi gerekli.')
    $('#addMsg').className = 'msg'; $('#addMsg').textContent = 'ekleniyor...'
    const res = await ipc.addDevice({ name: $('#newName').value.trim(), host, location: $('#newLocation').value.trim() })
    if (!res.ok) { $('#addMsg').className = 'msg err'; $('#addMsg').textContent = res.error; return }
    $('#addMsg').className = 'msg ok'; $('#addMsg').textContent = 'Eklendi.'
    $('#newName').value = ''; $('#newHost').value = ''; $('#newLocation').value = ''
    await refresh()
  }
  $('#btnTest').onclick = async () => {
    const host = $('#newHost').value.trim()
    if (!host) return
    $('#addMsg').className = 'msg'; $('#addMsg').textContent = 'deneniyor...'
    const res = await ipc.testHost(host)
    const d = res.data
    if (!res.ok || !d || !d.ok) {
      $('#addMsg').className = 'msg err'
      $('#addMsg').textContent = 'Ulaşılamadı: ' + esc((d && d.error) || res.error || 'yanıt yok')
      return
    }
    $('#addMsg').className = 'msg ok'
    $('#addMsg').textContent = 'Bulundu: ' + (d.model || 'yazıcı') + ' · sayaç ' + fmtNum(d.pages) +
      ' · toner ' + (d.toner.percent == null ? 'bilinmiyor' : '%' + d.toner.percent)
    if (!$('#newName').value.trim() && d.model) $('#newName').value = d.model
  }
  $('#btnScan').onclick = runScan
  $('#btnProbe').onclick = runProbe
  $('#btnWeb').onclick = runWebInfo
  $('#histDevice').onchange = renderHistory
  $('#btnExportHistory').onclick = async () => {
    const r = await ipc.exportCsv('history')
    if (r.ok && r.data.saved) alert('Kaydedildi:\n' + r.data.file)
  }
  $('#btnExportDevices').onclick = async () => {
    const r = await ipc.exportCsv('devices')
    if (r.ok && r.data.saved) alert('Kaydedildi:\n' + r.data.file)
  }
  $('#btnSaveSettings').onclick = async () => {
    const patch = {
      community: $('#setCommunity').value.trim() || 'public',
      snmpPort: Number($('#setPort').value) || 161,
      pollMinutes: Number($('#setInterval').value) || 10,
      timeoutMs: Number($('#setTimeout').value) || 4000,
      tonerLowPercent: Number($('#setLow').value) || 15,
      tonerJumpPercent: Number($('#setJump').value) || 20,
      webEnabled: $('#setWeb').checked,
      minimizeToTray: $('#setTray').checked,
      startWithWindows: $('#setAutostart').checked
    }
    const res = await ipc.saveSettings(patch)
    $('#settingsMsg').className = res.ok ? 'msg ok' : 'msg err'
    $('#settingsMsg').textContent = res.ok ? 'Kaydedildi.' : res.error
    await refresh()
  }
  $('#btnDataFolder').onclick = () => ipc.openDataFolder()
  $('#modalClose').onclick = closeModal
  $('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal() }

  ipc.on('poller', (ev) => {
    if (ev.type === 'poll-started') $('#lastRun').textContent = 'Cihazlar sorgulanıyor...'
    if (ev.type === 'poll-finished') { $('#btnPollAll').disabled = false; refresh() }
  })
  ipc.on('scan-progress', (p) => {
    $('#scanStatus').textContent = p.done + '/' + p.total + ' adres tarandı, ' + p.found + ' cihaz bulundu'
  })
}

async function init () {
  try {
    const t = window.localStorage.getItem('tema')
    if (t) {
      document.documentElement.dataset.theme = t
      $('#btnTheme').textContent = t === 'dark' ? 'Açık tema' : 'Koyu tema'
    }
  } catch (e) {}
  wire()
  await refresh()
  const subs = await ipc.subnets()
  if (subs.ok && subs.data.length && !$('#scanBase').value) $('#scanBase').value = subs.data[0].base
}

init()
