'use strict'

const { pollPrinter } = require('./printer')

// Tum cihazlari belirli araliklarla sorgular. Ayni anda en fazla 5 cihaz.
class Poller {
  constructor (store, onEvent) {
    this.store = store
    this.onEvent = onEvent || (() => {})
    this.timer = null
    this.busy = false
    this.lastRunAt = null
  }

  snmpOpts () {
    const s = this.store.settings
    return {
      community: s.community,
      port: s.snmpPort,
      timeoutMs: s.timeoutMs,
      retries: s.retries,
      codeMap: s.codeMap || {},
      web: s.webEnabled !== false,
      webTimeoutMs: s.webTimeoutMs || 5000
    }
  }

  async pollOne (deviceId) {
    const d = this.store.getDevice(deviceId)
    if (!d) return null
    // Cihazin web arayuzunde daha once ise yarayan adres varsa once o denenir
    const opts = Object.assign(this.snmpOpts(), { webPath: d.webPath })
    const snapshot = await pollPrinter(d.host, opts)
    const res = this.store.recordSnapshot(deviceId, snapshot)
    this.onEvent({ type: 'device-updated', deviceId, snapshot, events: res.events })
    return { snapshot, events: res.events }
  }

  async pollAll () {
    if (this.busy) return
    this.busy = true
    this.onEvent({ type: 'poll-started' })
    try {
      const ids = this.store.devices.map((d) => d.id)
      const limit = 5
      for (let i = 0; i < ids.length; i += limit) {
        await Promise.all(ids.slice(i, i + limit).map((id) => this.pollOne(id).catch(() => null)))
      }
      this.lastRunAt = new Date().toISOString()
    } finally {
      this.busy = false
      this.onEvent({ type: 'poll-finished', at: this.lastRunAt })
    }
  }

  start () {
    this.stop()
    const minutes = Math.max(1, Number(this.store.settings.pollMinutes) || 10)
    this.timer = setInterval(() => { this.pollAll() }, minutes * 60000)
    // Ilk sorgu hemen (acilista pencere yuklensin diye kisa gecikme)
    setTimeout(() => this.pollAll(), 1500)
  }

  stop () {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  restart () {
    this.start()
  }
}

module.exports = { Poller }
