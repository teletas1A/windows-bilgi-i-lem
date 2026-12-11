'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args)

contextBridge.exposeInMainWorld('api', {
  overview: () => call('overview'),
  deviceView: (id) => call('device-view', id),
  samples: (id, limit) => call('samples', id, limit),
  events: (filter) => call('events', filter),
  addDevice: (d) => call('device-add', d),
  updateDevice: (id, patch) => call('device-update', id, patch),
  removeDevice: (id) => call('device-remove', id),
  pollDevice: (id) => call('device-poll', id),
  pollAll: () => call('poll-all'),
  tonerChange: (id, payload) => call('toner-change', id, payload),
  deleteEvent: (id) => call('event-delete', id),
  getSettings: () => call('settings-get'),
  saveSettings: (patch) => call('settings-save', patch),
  testHost: (host) => call('test-host', host),
  probe: (host) => call('probe', host),
  webInfo: (host) => call('web-info', host),
  openWebUi: (host) => call('open-web-ui', host),
  subnets: () => call('subnets'),
  scan: (base, range) => call('scan', base, range),
  exportCsv: (kind) => call('export-csv', kind),
  openDataFolder: () => call('data-folder'),
  on: (channel, cb) => {
    const allowed = ['poller', 'scan-progress']
    if (!allowed.includes(channel)) return () => {}
    const listener = (_e, payload) => cb(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
})
