const { app, BrowserWindow, shell, Menu } = require('electron')
const path = require('path')

const START_URL = 'https://xn--gvenlibilgiilem-zvb80o.com/'
const INTERNAL_HOSTS = ['xn--gvenlibilgiilem-zvb80o.com']

function isInternal(url) {
  try {
    const h = new URL(url).hostname
    return INTERNAL_HOSTS.some((d) => h === d || h.endsWith('.' + d))
  } catch (e) {
    return false
  }
}

let mainWindow

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 500,
    title: 'Guvenli Bilgi Islem',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })

  Menu.setApplicationMenu(null)
  mainWindow.loadURL(START_URL)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) { mainWindow.loadURL(url) } else { shell.openExternal(url) }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isInternal(url)) { event.preventDefault(); shell.openExternal(url) }
  })

  mainWindow.on('closed', () => { mainWindow = null })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus() }
  })
  app.whenReady().then(createWindow)
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
}
