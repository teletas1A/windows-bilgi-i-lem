'use strict'

const snmp = require('net-snmp')

function asString (value) {
  if (value == null) return ''
  if (Buffer.isBuffer(value)) return value.toString('latin1').replace(/\u0000+$/, '').trim()
  return String(value).trim()
}

function asNumber (value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'bigint') return Number(value)
  if (Buffer.isBuffer(value)) {
    if (value.length === 0) return null
    // Yazdirilabilir metin ise metin olarak coz ("12500"), degilse Counter64
    // gibi ikili sayi olarak big-endian coz.
    const text = value.toString('latin1')
    if (/^[\x20-\x7e]+$/.test(text)) {
      const n = Number(text.trim())
      return Number.isFinite(n) && text.trim() !== '' ? n : null
    }
    if (value.length > 8) return null
    let n = 0
    for (const b of value) n = n * 256 + b
    return n
  }
  const str = asString(value)
  if (str === '') return null
  const n = Number(str)
  return Number.isFinite(n) ? n : null
}

function openSession (host, opts = {}) {
  return snmp.createSession(host, opts.community || 'public', {
    port: opts.port || 161,
    retries: opts.retries == null ? 1 : opts.retries,
    timeout: opts.timeoutMs || 4000,
    version: snmp.Version2c,
    backwardsGetNexts: true,
    idBitsSize: 32
  })
}

// Tek seferde birden fazla OID okur. Okunamayan OID icin deger null doner,
// boylece bir OID'in yoklugu tum sorguyu bozmaz.
function get (session, oids) {
  return new Promise((resolve, reject) => {
    session.get(oids, (error, varbinds) => {
      if (error) return reject(error)
      const out = {}
      varbinds.forEach((vb, i) => {
        if (snmp.isVarbindError(vb)) out[oids[i]] = null
        else out[oids[i]] = vb.value
      })
      resolve(out)
    })
  })
}

// Bir alt agaci yurur: [{oid, value}]
function walk (session, baseOid, maxResults = 600) {
  return new Promise((resolve, reject) => {
    const rows = []
    session.subtree(
      baseOid,
      20,
      (varbinds) => {
        for (const vb of varbinds) {
          if (snmp.isVarbindError(vb)) continue
          if (rows.length < maxResults) rows.push({ oid: vb.oid, value: vb.value, type: vb.type })
        }
      },
      (error) => {
        if (error && rows.length === 0) return reject(error)
        resolve(rows)
      }
    )
  })
}

async function withSession (host, opts, fn) {
  const session = openSession(host, opts)
  try {
    return await fn(session)
  } finally {
    try { session.close() } catch (e) { /* yoksay */ }
  }
}

// Cihaz ayakta mi? (kesif taramasi icin kisa zaman asimli tek OID sorgusu)
async function ping (host, opts = {}) {
  const o = Object.assign({ timeoutMs: 1200, retries: 0 }, opts)
  try {
    const res = await withSession(host, o, (s) => get(s, ['1.3.6.1.2.1.1.1.0']))
    const descr = asString(res['1.3.6.1.2.1.1.1.0'])
    return descr ? { host, ok: true, sysDescr: descr } : { host, ok: false }
  } catch (e) {
    return { host, ok: false }
  }
}

module.exports = { snmp, openSession, get, walk, withSession, ping, asString, asNumber }
