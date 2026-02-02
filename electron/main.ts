import { app, BrowserWindow, ipcMain, shell } from 'electron'
import path from 'path'
import os from 'os'
import { initializeDatabase, closeDatabase } from './database/db'
import { registerDatabaseHandlers } from './ipc/database-handlers'
import { registerDialogHandlers } from './ipc/dialog-handlers'
import { registerScannerHandlers } from './ipc/scanner-handlers'
import { registerFilesystemHandlers } from './ipc/filesystem-handlers'
import { registerProcessHandlers, cleanupStaleProcesses } from './ipc/process-handlers'
import { registerGenerationHandlers } from './ipc/generation-handlers'
import { registerChatHandlers } from './ipc/chat-handlers'
import { registerProgressHandlers } from './ipc/progress-handlers'

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

// Register app-level handlers
function registerAppHandlers() {
  ipcMain.handle('app:getHomePath', () => os.homedir())
  ipcMain.handle('shell:openExternal', (_event, url: string) => {
    // Only allow http/https URLs for security
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
  })
}

app.whenReady().then(() => {
  initializeDatabase()
  cleanupStaleProcesses()
  registerAppHandlers()
  registerDatabaseHandlers()
  registerDialogHandlers()
  registerScannerHandlers()
  registerFilesystemHandlers()
  registerProcessHandlers()
  registerGenerationHandlers()
  registerChatHandlers()
  registerProgressHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  closeDatabase()
})
