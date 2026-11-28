const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const whatsappController = require('./whatsappController.cjs');

// Global Process Defensive Error Handlers
process.on('uncaughtException', (err) => {
  console.error('[Electron Main] Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Electron Main] Unhandled Rejection:', reason);
});

// Enforce single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    autoHideMenuBar: true,
    title: 'RetailFlow ERP — Offline Retail & Billing POS',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      spellcheck: false,
    },
    show: false
  });

  // Attach window to WhatsApp controller
  whatsappController.setMainWindow(mainWindow, app.getPath('userData'));

  // Gracefully show when page content is loaded
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Load the built production HTML
  const indexPath = path.join(__dirname, '../dist/index.html');
  mainWindow.loadFile(indexPath);

  // External links open in default web browser or desktop handler (e.g. WhatsApp)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:') || url.startsWith('whatsapp:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ── IPC Handlers for CSV Auto-Export & Desktop File Operations ──
ipcMain.handle('get-default-export-path', () => {
  return path.join(app.getPath('documents'), 'RetailFlow_Exports');
});

ipcMain.handle('select-export-directory', async (event, defaultPath) => {
  const fallback = path.join(app.getPath('documents'), 'RetailFlow_Exports');
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Destination Folder for Daily CSV Exports',
    defaultPath: defaultPath || fallback,
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('save-csv-exports', async (event, { folderPath, files, storeName }) => {
  try {
    const targetDir = folderPath || path.join(app.getPath('documents'), 'RetailFlow_Exports');
    await fs.promises.mkdir(targetDir, { recursive: true });

    // Also create a history subfolder for timestamped daily archives
    const historyDir = path.join(targetDir, 'history');
    await fs.promises.mkdir(historyDir, { recursive: true });

    for (const file of files) {
      // 1. Write the dated file atomically (e.g. customers_2026-11-13.csv)
      const datedFilePath = path.join(targetDir, file.filename);
      const datedTmp = datedFilePath + '.tmp';
      await fs.promises.writeFile(datedTmp, file.content, 'utf8');
      await fs.promises.rename(datedTmp, datedFilePath);

      // 2. Also maintain an un-dated master sheet (e.g. customers.csv) for external spreadsheets
      const unDatedName = file.filename.replace(/_\d{4}-\d{2}-\d{2}\.csv$/, '.csv');
      const masterFilePath = path.join(targetDir, unDatedName);
      const masterTmp = masterFilePath + '.tmp';
      await fs.promises.writeFile(masterTmp, file.content, 'utf8');
      await fs.promises.rename(masterTmp, masterFilePath);
    }

    return { success: true, folderPath: targetDir, filesCount: files.length };
  } catch (err) {
    console.error('Error saving CSV files:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-export-folder', async (event, folderPath) => {
  try {
    const targetDir = folderPath || path.join(app.getPath('documents'), 'RetailFlow_Exports');
    await fs.promises.mkdir(targetDir, { recursive: true });
    await shell.openPath(targetDir);
    return true;
  } catch (err) {
    console.error('Error opening folder:', err);
    return false;
  }
});

// ── IPC Handlers for WhatsApp Direct Engine (OpenWA / Embedded WhatsApp Web) ──
ipcMain.handle('openwa:init', async () => {
  return await whatsappController.init();
});

ipcMain.handle('openwa:get-status', () => {
  return whatsappController.getStatus();
});

ipcMain.handle('openwa:send-text', async (event, { phone, message }) => {
  return await whatsappController.sendText(phone, message);
});

ipcMain.handle('openwa:send-file', async (event, { phone, base64, filename, caption }) => {
  return await whatsappController.sendFile(phone, base64, filename, caption);
});

ipcMain.handle('openwa:logout', async () => {
  return await whatsappController.logout();
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  whatsappController.destroy();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
