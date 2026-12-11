'use strict'

const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')

const { Store } = require('./lib/store')
const { Poller } = require('./lib/poller')
const { pollPrinter, probePrinter } = require('./lib/printer')
const { scanSubnet, localSubnets } = require('./lib/discovery')
const { readWebInfo } = require('./lib/web-scrape')
const { tonerHistoryCsv, devicesCsv } = require('./lib/csv')

let store
let poller
let win = null
let tray = null
let quitting = false

function send (channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function createWindow () {
  win = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: 'Brother Toner Takip',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#f9f9f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  Menu.setApplicationMenu(null)
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'))

  // Dis baglantilar varsayilan tarayicida acilsin
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })

  win.on('close', (e) => {
    if (!quitting && store.settings.minimizeToTray) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => { win = null })
}

function createTray () {
  const iconPath = path.join(__dirname, 'renderer', 'icon.png')
  let image = nativeImage.createFromPath(iconPath)
  if (!image.isEmpty()) image = image.resize({ width: 16, height: 16 })
  tray = new Tray(image)
  tray.setToolTip('Brother Toner Takip')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Pencereyi goster', click: () => { if (!win) createWindow(); else { win.show(); win.focus() } } },
    { label: 'Simdi sorgula', click: () => poller.pollAll() },
    { type: 'separator' },
    { label: 'Cikis', click: () => { quitting = true; app.quit() } }
  ]))
  tray.on('double-click', () => { if (!win) createWindow(); else { win.show(); win.focus() } })
}

function registerIpc () {
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) }
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) }
    }
  })

  h('overview', () => ({
    devices: store.overview(),
    settings: store.settings,
    lastRunAt: poller.lastRunAt,
    busy: poller.busy
  }))
  h('device-view', (id) => store.deviceView(id))
  h('samples', (id, limit) => (store.samples[id] || []).slice(-(limit || 300)))
  h('events', (filter) => {
    let evs = store.events.slice()
    if (filter && filter.deviceId) evs = evs.filter((e) => e.deviceId === filter.deviceId)
    if (filter && filter.type) evs = evs.filter((e) => e.type === filter.type)
    return evs.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, filter && filter.limit ? filter.limit : 500)
  })

  h('device-add', (d) => {
    const device = store.addDevice(d)
    // Eklenince arka planda sorgula: arayuz beklemesin, sonuc poll olayiyla gelsin
    poller.pollOne(device.id).catch(() => null)
    return store.deviceView(device.id)
  })
  h('device-update', (id, patch) => store.updateDevice(id, patch))
  h('device-remove', (id) => { store.removeDevice(id); return true })
  h('device-poll', (id) => poller.pollOne(id))
  h('poll-all', () => { poller.pollAll(); return true })
  h('toner-change', (id, payload) => store.manualTonerChange(id, payload || {}))
  h('event-delete', (id) => { store.deleteEvent(id); return true })

  h('settings-get', () => store.settings)
  h('settings-save', (patch) => {
    Object.assign(store.settings, patch || {})
    store.saveSettings()
    if ('startWithWindows' in (patch || {}) && process.platform === 'win32') {
      app.setLoginItemSettings({ openAtLogin: !!patch.startWithWindows })
    }
    poller.restart()
    return store.settings
  })

  // Test baglantisi: kaydetmeden bir IP'yi dene
  h('test-host', (host) => pollPrinter(host, {
    community: store.settings.community,
    port: store.settings.snmpPort,
    timeoutMs: store.settings.timeoutMs,
    retries: 0,
    codeMap: store.settings.codeMap,
    web: store.settings.webEnabled !== false,
    webTimeoutMs: store.settings.webTimeoutMs || 5000
  }))

  h('probe', (host) => probePrinter(host, {
    community: store.settings.community,
    port: store.settings.snmpPort,
    timeoutMs: store.settings.timeoutMs
  }))
  h('web-info', (host) => readWebInfo(host, { timeoutMs: 5000 }))
  h('open-web-ui', (host) => shell.openExternal('http://' + host + '/'))

  h('subnets', () => localSubnets())
  h('scan', (base, range) => scanSubnet(base, {
    community: store.settings.community,
    port: store.settings.snmpPort,
    from: (range && range.from) || 1,
    to: (range && range.to) || 254,
    timeoutMs: 1200
  }, (p) => send('scan-progress', p)))

  h('export-csv', async (kind) => {
    const isHistory = kind === 'history'
    const data = isHistory ? tonerHistoryCsv(store) : devicesCsv(store)
    const stamp = new Date().toISOString().slice(0, 10)
    const res = await dialog.showSaveDialog(win, {
      title: isHistory ? 'Toner gecmisini kaydet' : 'Cihaz listesini kaydet',
      defaultPath: (isHistory ? 'toner-gecmisi-' : 'cihazlar-') + stamp + '.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (res.canceled || !res.filePath) return { saved: false }
    fs.writeFileSync(res.filePath, data, 'utf8')
    return { saved: true, file: res.filePath }
  })

  h('data-folder', () => { shell.openPath(store.dir); return store.dir })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!win) createWindow()
    else { if (win.isMinimized()) win.restore(); win.show(); win.focus() }
  })

  app.whenReady().then(() => {
    const dir = path.join(app.getPath('userData'), 'veri')
    fs.mkdirSync(dir, { recursive: true })
    store = new Store(dir)
    if (store.settings.minimizeToTray == null) store.settings.minimizeToTray = true
    poller = new Poller(store, (ev) => send('poller', ev))

    registerIpc()
    createWindow()
    try { createTray() } catch (e) { /* tepsi yoksa sorun degil */ }
    poller.start()
  })

  app.on('before-quit', () => { quitting = true; if (poller) poller.stop() })
  app.on('window-all-closed', () => {
    if (!store || !store.settings.minimizeToTray) app.quit()
  })
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
}
