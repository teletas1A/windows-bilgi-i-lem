'use strict'

const os = require('os')
const { ping } = require('./snmp-client')

// Yerel aglardan /24 taban adresleri cikarir: "192.168.1"
function localSubnets () {
  const out = []
  const ifaces = os.networkInterfaces()
  for (const name of Object.keys(ifaces)) {
    for (const i of ifaces[name] || []) {
      if (i.family !== 'IPv4' || i.internal) continue
      out.push({ iface: name, address: i.address, base: i.address.split('.').slice(0, 3).join('.') })
    }
  }
  return out
}

function parseBase (input) {
  const s = String(input || '').trim()
  const m = s.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})(\.\d{1,3})?(\/\d{1,2})?$/)
  if (!m) throw new Error('Ag adresi "192.168.1" ya da "192.168.1.0/24" biciminde olmali')
  return m[1]
}

// Alt agi SNMP ile tarar; yaniti Brother/yazici gibi gorunenleri dondurur.
async function scanSubnet (input, opts = {}, onProgress = () => {}) {
  const base = parseBase(input)
  const from = opts.from || 1
  const to = opts.to || 254
  const community = opts.community || 'public'
  const port = opts.port || 161
  const concurrency = opts.concurrency || 32
  const hosts = []
  for (let i = from; i <= to; i++) hosts.push(base + '.' + i)

  const found = []
  let done = 0
  for (let i = 0; i < hosts.length; i += concurrency) {
    const chunk = hosts.slice(i, i + concurrency)
    const results = await Promise.all(chunk.map((h) => ping(h, { community, port, timeoutMs: opts.timeoutMs || 1200 })))
    for (const r of results) {
      if (r.ok) {
        const descr = r.sysDescr || ''
        found.push({
          host: r.host,
          sysDescr: descr,
          brother: /brother/i.test(descr),
          printer: /brother|printer|laser|mfc|dcp|hl-/i.test(descr)
        })
      }
    }
    done += chunk.length
    onProgress({ done, total: hosts.length, found: found.length })
  }
  return found
}

module.exports = { scanSubnet, localSubnets, parseBase }
