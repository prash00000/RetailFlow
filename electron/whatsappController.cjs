const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

/**
 * Resolves an existing Chromium/Chrome/Edge/Brave executable path on the host system.
 * Checks env overrides, Puppeteer's cache, standard system browsers, and Playwright Chromium.
 */
function getChromiumExecutablePath() {
  const envCandidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH
  ].filter(Boolean);

  for (const candidate of envCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const puppeteer = require('puppeteer');
    const pPath = puppeteer.executablePath();
    if (pPath && fs.existsSync(pPath)) {
      return pPath;
    }
  } catch {
    // Ignore fallback
  }

  const candidatePaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : null,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env['PROGRAMFILES(X86)'] ? path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft\\Edge\\Application\\msedge.exe') : null,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft\\Edge\\Application\\msedge.exe') : null,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Chromium\\Application\\chrome.exe') : null,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ].filter(Boolean);

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Scan Playwright's downloaded Chromium builds (prefer full chromium over headless shell)
  const playwrightDirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
    process.env.HOME ? path.join(process.env.HOME, '.cache', 'ms-playwright') : null,
    process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.cache', 'ms-playwright') : null
  ].filter(Boolean);

  for (const pwRoot of playwrightDirs) {
    if (!fs.existsSync(pwRoot)) continue;
    try {
      const entries = fs.readdirSync(pwRoot).sort().reverse();
      for (const prefix of ['chromium-', 'chromium_headless_shell-']) {
        for (const entry of entries) {
          if (!entry.startsWith(prefix)) continue;
          const relBins = prefix === 'chromium-'
            ? ['chrome-win64\\chrome.exe', 'chrome-win\\chrome.exe', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']
            : ['chrome-headless-shell-win64\\chrome-headless-shell.exe', 'chrome-headless-shell-linux/chrome-headless-shell'];
          for (const rel of relBins) {
            const full = path.join(pwRoot, entry, rel);
            if (fs.existsSync(full)) return full;
          }
        }
      }
    } catch {
      // Ignore unreadable directories
    }
  }

  // Fallback to Chromium-based Brave browser if installed
  const bravePaths = [
    'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'BraveSoftware\\Brave-Browser\\Application\\brave.exe') : null,
    '/usr/bin/brave-browser',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
  ].filter(Boolean);

  for (const candidate of bravePaths) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

/**
 * Frees stale Chromium lockfiles and terminates ONLY orphaned background processes
 * that were specifically spawned with this app's WhatsApp session directory.
 * Never touches the user's personal Chrome, Edge, or Brave browser windows.
 */
function cleanupStaleSessionLocks(sessionPath) {
  try {
    if (process.platform === 'win32' && sessionPath) {
      try {
        // Normalize path for matching in PowerShell WMI process command line
        const escapedPath = sessionPath.replace(/\\/g, '\\\\').replace(/'/g, "''");
        const psCmd = `Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { ($_.Name -in @('chrome.exe','msedge.exe','brave.exe','chrome-headless-shell.exe')) -and ($_.CommandLine -like '*${escapedPath}*' -or $_.CommandLine -like '*whatsapp_session*') } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }`;
        execSync(`powershell -NoProfile -Command "${psCmd}"`, { stdio: 'ignore', timeout: 4000 });
      } catch {
        // ignore benign process termination errors
      }
    }

    const lockFiles = [
      path.join(sessionPath, 'session', 'lockfile'),
      path.join(sessionPath, 'session', 'SingletonLock'),
      path.join(sessionPath, 'session', 'SingletonCookie'),
      path.join(sessionPath, 'session', 'SingletonSocket'),
      path.join(sessionPath, 'session', 'DevToolsActivePort')
    ];
    for (const f of lockFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // file may still be busy
        }
      }
    }
  } catch (err) {
    console.warn('[WhatsApp] Session cleanup warning:', err.message);
  }
}

/**
 * Windows-safe LocalAuth wrapper: Chromium holds lockfiles under session/ until
 * browser.close() finishes, so whatsapp-web.js's framenavigated LOGOUT hook can throw
 * EBUSY and crash the host process if not caught cleanly and deferred until destroy().
 */
class SafeLocalAuth extends LocalAuth {
  async logout() {
    try {
      await super.logout();
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('EBUSY') || msg.includes('EPERM') || msg.includes('ENOENT')) {
        console.warn('[WhatsApp] Deferred busy session lockfile cleanup:', msg);
        return;
      }
      throw err;
    }
  }
}

class WhatsAppController {
  constructor() {
    this.client = null;
    this.status = 'DISCONNECTED'; // DISCONNECTED, INITIALIZING, WAITING_FOR_QR, CONNECTED, ERROR
    this.lastQrDataUrl = null;
    this.lastCanvasDataUrl = null;
    this.hasNativeQrEvent = false;
    this.lastError = null;
    this.connectedInfo = null;
    this.mainWindow = null;
    this.userDataPath = null;
    this.sessionPath = null;
    this.initPromise = null;
    this.canvasPoller = null;
    this.listeners = new Set();
  }

  setMainWindow(window, userDataPath) {
    this.mainWindow = window;
    if (userDataPath) this.userDataPath = userDataPath;
  }

  addListener(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  broadcast(channel, data) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
    for (const listener of this.listeners) {
      try {
        listener(channel, data);
      } catch (e) {
        console.error('[WhatsApp] Listener callback error:', e);
      }
    }
  }

  broadcastStatus() {
    this.broadcast('openwa:status', this.getStatus());
  }

  getStatus() {
    return {
      status: this.status,
      isPaired: this.status === 'CONNECTED',
      phone: this.connectedInfo?.phone || null,
      pushname: this.connectedInfo?.pushname || null,
      platform: this.connectedInfo?.platform || null,
      qrCode: this.lastQrDataUrl || null,
      error: this.lastError || null,
      updatedAt: new Date().toISOString()
    };
  }

  startCanvasQrPoller() {
    this.stopCanvasQrPoller();
    let pollCount = 0;
    this.canvasPoller = setInterval(async () => {
      try {
        pollCount++;
        // Stop automatically if connected, errored, disconnected, client destroyed, or after 180 seconds
        if (!this.client || this.status === 'CONNECTED' || this.status === 'ERROR' || this.status === 'DISCONNECTED' || pollCount > 180) {
          this.stopCanvasQrPoller();
          return;
        }

        // Wait a few ticks for whatsapp-web.js native 'qr' event unless still missing
        if (this.hasNativeQrEvent && this.lastQrDataUrl) {
          return;
        }

        const page = this.client.pupPage;
        if (!page || page.isClosed()) {
          return;
        }

        // Evaluate with a 2-second timeout guard to prevent hung promises
        const canvasData = await Promise.race([
          page.evaluate(() => {
            const canvas = document.querySelector('canvas');
            if (canvas && canvas.width > 50 && canvas.height > 50) {
              try {
                return canvas.toDataURL('image/png');
              } catch {
                return null;
              }
            }
            return null;
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000))
        ]).catch(() => null);

        if (canvasData && canvasData !== this.lastCanvasDataUrl && !this.hasNativeQrEvent) {
          this.lastCanvasDataUrl = canvasData;
          this.status = 'WAITING_FOR_QR';
          this.lastQrDataUrl = canvasData;
          this.broadcast('openwa:qr', canvasData);
          this.broadcastStatus();
        }
      } catch {
        // ignore poller tick errors
      }
    }, 1000);
  }

  stopCanvasQrPoller() {
    if (this.canvasPoller) {
      clearInterval(this.canvasPoller);
      this.canvasPoller = null;
    }
  }

  async init() {
    if (this.status === 'CONNECTED' && this.client) {
      return this.getStatus();
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        this.lastError = null;
        this.lastQrDataUrl = null;
        this.lastCanvasDataUrl = null;
        this.hasNativeQrEvent = false;
        this.status = 'INITIALIZING';
        this.broadcastStatus();

        const sessionPath = this.userDataPath
          ? path.join(this.userDataPath, 'whatsapp_session')
          : path.join(__dirname, '../.whatsapp_session');
        this.sessionPath = sessionPath;

        if (!fs.existsSync(sessionPath)) {
          fs.mkdirSync(sessionPath, { recursive: true });
        }

        // Clean up previous client instance if any
        if (this.client) {
          try {
            this.stopCanvasQrPoller();
            await this.client.destroy();
          } catch {
            // ignore cleanup error
          }
          this.client = null;
        }

        // Free lockfiles and orphaned browser processes
        cleanupStaleSessionLocks(sessionPath);

        const execPath = getChromiumExecutablePath();
        if (!execPath) {
          throw new Error(
            'No Chromium, Chrome, Edge, or Brave executable was found on this machine. Install Chrome/Edge or run "npx puppeteer browsers install chrome".'
          );
        }

        const puppeteerConfig = {
          headless: true,
          executablePath: execPath,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
          ]
        };

        this.client = new Client({
          authStrategy: new SafeLocalAuth({
            dataPath: sessionPath
          }),
          authTimeoutMs: 90000,
          puppeteer: puppeteerConfig
        });

        // 1. QR Code Event
        this.client.on('qr', async (qr) => {
          try {
            this.hasNativeQrEvent = true;
            this.lastError = null;
            this.status = 'WAITING_FOR_QR';
            this.lastQrDataUrl = await qrcode.toDataURL(qr, {
              margin: 2,
              scale: 6,
              color: { dark: '#0f172a', light: '#ffffff' }
            });

            this.broadcast('openwa:qr', this.lastQrDataUrl);
            this.broadcastStatus();
          } catch (qrErr) {
            console.error('[WhatsApp] Failed to generate QR data URL:', qrErr);
          }
        });

        // 2. Authenticated Event
        this.client.on('authenticated', () => {
          this.lastError = null;
          this.status = 'INITIALIZING';
          this.broadcastStatus();
        });

        // 3. Ready Event
        this.client.on('ready', () => {
          this.stopCanvasQrPoller();
          this.lastError = null;
          this.status = 'CONNECTED';
          this.lastQrDataUrl = null;

          const hostNumber = this.client.info?.wid?.user || '';
          this.connectedInfo = {
            phone: hostNumber,
            pushname: this.client.info?.pushname || 'Store WhatsApp',
            platform: this.client.info?.platform || 'MultiDevice'
          };

          this.broadcastStatus();
        });

        // 4. Disconnected / Auth Failure
        this.client.on('disconnected', (reason) => {
          console.warn('[WhatsApp] Disconnected:', reason);
          this.stopCanvasQrPoller();
          this.status = 'DISCONNECTED';
          this.connectedInfo = null;
          this.lastQrDataUrl = null;
          this.lastError = reason && reason !== 'LOGOUT' ? String(reason) : null;
          this.broadcastStatus();
          if (reason === 'LOGOUT') {
            setTimeout(() => {
              this.destroy().then(() => {
                if (this.sessionPath) cleanupStaleSessionLocks(this.sessionPath);
              }).catch(() => {});
            }, 150);
          }
        });

        this.client.on('auth_failure', (msg) => {
          console.error('[WhatsApp] Auth failure:', msg);
          this.stopCanvasQrPoller();
          this.status = 'ERROR';
          this.lastQrDataUrl = null;
          this.lastError = msg || 'WhatsApp authentication failed';
          this.broadcastStatus();
        });

        // Launch background canvas poller alongside initialize
        this.startCanvasQrPoller();

        await this.client.initialize();
        return this.getStatus();
      } catch (err) {
        console.error('[WhatsApp] Initialization error:', err);
        this.stopCanvasQrPoller();
        this.status = 'ERROR';
        this.lastQrDataUrl = null;
        this.lastError = err?.message || 'WhatsApp initialization failed';
        this.broadcastStatus();
        return this.getStatus();
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  sanitizeChatId(phone) {
    if (!phone) return null;
    let digits = String(phone).replace(/\D/g, '');
    if (!digits) return null;

    // Handle Indian 10-digit mobile numbers
    if (digits.length === 10) {
      digits = `91${digits}`;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = `91${digits.slice(1)}`;
    }

    if (digits.endsWith('@c.us')) return digits;
    return `${digits}@c.us`;
  }

  async sendText(phone, message) {
    if (this.status !== 'CONNECTED' || !this.client) {
      throw new Error('WhatsApp is not paired yet. Please scan the QR code in My Business.');
    }

    const chatId = this.sanitizeChatId(phone);
    if (!chatId) {
      throw new Error(`Invalid mobile number format: "${phone}"`);
    }

    try {
      const response = await this.client.sendMessage(chatId, message);
      return {
        success: true,
        messageId: response.id?._serialized || null,
        recipient: chatId
      };
    } catch (err) {
      console.error('[WhatsApp] Error sending message to', chatId, err);
      throw new Error(`WhatsApp send failed: ${err.message}`);
    }
  }

  async sendFile(phone, base64Data, filename, caption = '') {
    if (this.status !== 'CONNECTED' || !this.client) {
      throw new Error('WhatsApp is not paired yet.');
    }

    const chatId = this.sanitizeChatId(phone);
    if (!chatId) {
      throw new Error(`Invalid mobile number: "${phone}"`);
    }

    try {
      // Determine mimetype from filename
      let mimetype = 'application/octet-stream';
      if (filename.endsWith('.pdf')) mimetype = 'application/pdf';
      else if (filename.endsWith('.png')) mimetype = 'image/png';
      else if (filename.endsWith('.jpg') || filename.endsWith('.jpeg')) mimetype = 'image/jpeg';

      // Strip data uri header if present
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const media = new MessageMedia(mimetype, cleanBase64, filename);

      const response = await this.client.sendMessage(chatId, media, { caption });
      return {
        success: true,
        messageId: response.id?._serialized || null,
        recipient: chatId
      };
    } catch (err) {
      console.error('[WhatsApp] Error sending file to', chatId, err);
      throw new Error(`WhatsApp file send failed: ${err.message}`);
    }
  }

  async logout() {
    this.stopCanvasQrPoller();
    const sessionPath = this.sessionPath;
    try {
      if (this.client) {
        await this.client.logout().catch(() => {});
        await this.client.destroy().catch(() => {});
      }
      if (sessionPath) {
        cleanupStaleSessionLocks(sessionPath);
        const sessionDir = path.join(sessionPath, 'session');
        if (fs.existsSync(sessionDir)) {
          try {
            fs.rmSync(sessionDir, { recursive: true, force: true, maxRetries: 3 });
          } catch {
            // deferred cleanup already attempted
          }
        }
      }
    } catch (err) {
      console.warn('[WhatsApp] Logout cleanup warning:', err);
    } finally {
      this.client = null;
      this.status = 'DISCONNECTED';
      this.connectedInfo = null;
      this.lastQrDataUrl = null;
      this.lastError = null;
      this.broadcastStatus();
    }
    return { success: true };
  }

  async destroy() {
    this.stopCanvasQrPoller();
    if (this.client) {
      try {
        await this.client.destroy();
      } catch {
        // ignore
      }
      this.client = null;
    }
  }
}

module.exports = new WhatsAppController();
