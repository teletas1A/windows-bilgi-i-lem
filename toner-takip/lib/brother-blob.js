'use strict'

// Brother ozel MIB'deki bakim/sayac bloklari OCTET STRING olarak gelir ve
// icinde "kod + uzunluk + deger" ucluleri bulunur (TLV benzeri yapi).
// Modelden modele kod anlamlari degistigi icin burada SADECE yapiyi cozumleyip
// "kod -> sayi" listesi uretiyoruz. Hangi kodun ne oldugunu kullanici
// Teshis ekranindan bir kez eslestirir (ayarlar.codeMap) - boylece yanlis
// varsayim yapmadan dogru sayaci okuyoruz.

function toHex (value) {
  if (value == null) return ''
  if (Buffer.isBuffer(value)) return value.toString('hex')
  return String(value).replace(/[^0-9a-fA-F]/g, '')
}

// 1. deneme: gercek TLV cozumu (1 bayt kod, 1 bayt uzunluk, N bayt deger)
function parseTlv (buf) {
  const out = []
  let i = 0
  while (i + 2 <= buf.length) {
    const code = buf[i]
    const len = buf[i + 1]
    if (code === 0x00) break
    if (len === 0 || len > 8) return null // yapi uymadi
    if (i + 2 + len > buf.length) return null
    let value = 0
    for (let k = 0; k < len; k++) value = value * 256 + buf[i + 2 + k]
    out.push({ code, len, value, raw: buf.slice(i + 2, i + 2 + len).toString('hex') })
    i += 2 + len
  }
  return out.length ? out : null
}

// 2. deneme: sabit 7 baytlik kayitlar (kod 1B + 2B dolgu + 4B deger)
function parseFixed7 (buf) {
  const out = []
  for (let i = 0; i + 7 <= buf.length; i += 7) {
    const code = buf[i]
    if (code === 0x00) break
    const value = buf.readUInt32BE(i + 3)
    out.push({ code, len: 4, value, raw: buf.slice(i + 3, i + 7).toString('hex') })
  }
  return out.length ? out : null
}

function decode (snmpValue) {
  const hex = toHex(snmpValue)
  if (!hex || hex.length < 4) return { hex, entries: [], method: 'bos' }
  const buf = Buffer.from(hex, 'hex')
  let entries = parseTlv(buf)
  let method = 'tlv'
  if (!entries) {
    entries = parseFixed7(buf)
    method = 'sabit7'
  }
  if (!entries) return { hex, entries: [], method: 'cozulemedi' }
  return { hex, entries, method }
}

// Cozulen girdilerden kod ile deger arama (kod ondalik ya da "0x6f" yazimi)
function valueOf (decoded, code) {
  if (!decoded || !decoded.entries) return null
  const want = typeof code === 'string' ? parseInt(code, code.startsWith('0x') ? 16 : 10) : code
  if (!Number.isFinite(want)) return null
  const hit = decoded.entries.find((e) => e.code === want)
  return hit ? hit.value : null
}

function codeLabel (code) {
  return '0x' + Number(code).toString(16).padStart(2, '0')
}

module.exports = { decode, valueOf, codeLabel, toHex }
