import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
let whatsappController = null
try {
  whatsappController = require('./electron/whatsappController.cjs')
} catch (err) {
  console.warn('[Vite] Could not load whatsappController:', err.message)
}

function attachOpenWaMiddleware(server) {
  if (!whatsappController) return;

  const sseClients = new Set();

  const sendSse = (res, payloadObj) => {
    res.write(`data: ${JSON.stringify(payloadObj)}\n\n`);
  };

  const unsubscribe = whatsappController.addListener((channel, data) => {
    const payload = JSON.stringify({ channel, data });
    for (const res of sseClients) {
      try {
        res.write(`data: ${payload}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
  });

  const heartbeat = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  if (server.httpServer) {
    server.httpServer.once('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      sseClients.clear();
    });
  }

  // 1. SSE Events stream
  server.middlewares.use('/api/openwa/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*'
    });
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    sseClients.add(res);

    // Stream current status immediately on connect
    try {
      const st = whatsappController.getStatus();
      sendSse(res, { channel: 'openwa:status', data: st });
      if (st?.qrCode) {
        sendSse(res, { channel: 'openwa:qr', data: st.qrCode });
      }
    } catch {
      sseClients.delete(res);
    }

    const cleanup = () => sseClients.delete(res);
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('error', cleanup);
  });

  // 2. Get status
  server.middlewares.use('/api/openwa/status', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ...whatsappController.getStatus(), bridgeAvailable: true }));
  });

  // 3. Init / Start / Refresh
  server.middlewares.use('/api/openwa/init', async (req, res) => {
    try {
      const result = await whatsappController.init();
      const statusPayload = { ...result, bridgeAvailable: true };
      if (result?.status === 'ERROR') {
        res.statusCode = 500;
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(statusPayload));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ERROR', error: err.message, bridgeAvailable: true }));
    }
  });

  // 4. Logout / Disconnect
  server.middlewares.use('/api/openwa/logout', async (req, res) => {
    try {
      const result = await whatsappController.logout();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  const readJsonBody = (req) => new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('error', reject);
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (err) {
        reject(err);
      }
    });
  });

  // 5. Send Text
  server.middlewares.use('/api/openwa/send-text', async (req, res) => {
    try {
      const { phone, message } = await readJsonBody(req);
      const result = await whatsappController.sendText(phone, message);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  // 6. Send File
  server.middlewares.use('/api/openwa/send-file', async (req, res) => {
    try {
      const { phone, base64, filename, caption } = await readJsonBody(req);
      const result = await whatsappController.sendFile(phone, base64, filename, caption);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'openwa-bridge',
      configureServer(server) {
        attachOpenWaMiddleware(server);
      },
      configurePreviewServer(server) {
        attachOpenWaMiddleware(server);
      }
    }
  ],
  server: {
    watch: {
      ignored: ['**/release/**', '**/dist/**', '**/*.exe', '**/*.zip', '**/whatsapp_session/**', '**/.whatsapp_session/**']
    }
  }
})
