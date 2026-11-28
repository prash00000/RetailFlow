const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, isolated desktop IPC bridge to the frontend renderer
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getDefaultExportPath: () => ipcRenderer.invoke('get-default-export-path'),
  selectExportDirectory: (defaultPath) => ipcRenderer.invoke('select-export-directory', defaultPath),
  saveCSVExports: (payload) => ipcRenderer.invoke('save-csv-exports', payload),
  openExportFolder: (folderPath) => ipcRenderer.invoke('open-export-folder', folderPath),
  whatsapp: {
    init: () => ipcRenderer.invoke('openwa:init'),
    getStatus: () => ipcRenderer.invoke('openwa:get-status'),
    sendText: (phone, message) => ipcRenderer.invoke('openwa:send-text', { phone, message }),
    sendFile: (phone, base64, filename, caption) => ipcRenderer.invoke('openwa:send-file', { phone, base64, filename, caption }),
    logout: () => ipcRenderer.invoke('openwa:logout'),
    onQR: (callback) => {
      const listener = (_event, qrDataUrl) => callback(qrDataUrl);
      ipcRenderer.on('openwa:qr', listener);
      return () => ipcRenderer.removeListener('openwa:qr', listener);
    },
    onStatus: (callback) => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('openwa:status', listener);
      return () => ipcRenderer.removeListener('openwa:status', listener);
    }
  }
});
