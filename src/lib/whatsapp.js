/**
 * WhatsApp Integration Service for RetailFlow ERP
 * Supports Embedded OpenWA / Desktop Client (1-Click Direct Delivery)
 * across both Electron Desktop (IPC) and Web Browser (Vite/Node Bridge),
 * with Seamless Web Link Fallback (https://wa.me/).
 */

export const isDesktopWhatsAppAvailable = () => {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.whatsapp);
};

let webBridgeDetected = false;
let sharedEventSource = null;
const qrSubscribers = new Set();
const statusSubscribers = new Set();

function isJsonResponse(res) {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json');
}

function ensureWebEventStream() {
  if (typeof window === 'undefined' || !window.EventSource) return;
  if (sharedEventSource) return;

  try {
    sharedEventSource = new EventSource('/api/openwa/events');
    sharedEventSource.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.channel === 'openwa:qr' && payload.data) {
          for (const cb of qrSubscribers) {
            try { cb(payload.data); } catch {}
          }
        } else if (payload.channel === 'openwa:status' && payload.data) {
          webBridgeDetected = true;
          for (const cb of statusSubscribers) {
            try { cb(payload.data); } catch {}
          }
          if (payload.data.qrCode) {
            for (const cb of qrSubscribers) {
              try { cb(payload.data.qrCode); } catch {}
            }
          }
        }
      } catch {
        // Ignore malformed SSE frames
      }
    };
    sharedEventSource.onerror = () => {
      // Allow browser EventSource built-in reconnect unless no subscribers remain
      if (qrSubscribers.size === 0 && statusSubscribers.size === 0 && sharedEventSource) {
        sharedEventSource.close();
        sharedEventSource = null;
      }
    };
  } catch {
    sharedEventSource = null;
  }
}

function releaseWebEventStreamIfIdle() {
  if (qrSubscribers.size === 0 && statusSubscribers.size === 0 && sharedEventSource) {
    sharedEventSource.close();
    sharedEventSource = null;
  }
}

/**
 * Unified WhatsApp Client Bridge
 * Seamlessly routes through Electron IPC when inside the desktop app,
 * or through the OpenWA dev/HTTP bridge when inside the browser!
 */
export const whatsappBridge = {
  isDesktop() {
    return isDesktopWhatsAppAvailable();
  },

  isBridgeAvailable() {
    return isDesktopWhatsAppAvailable() || webBridgeDetected;
  },

  async init() {
    if (this.isDesktop()) {
      return await window.electronAPI.whatsapp.init();
    }
    const res = await fetch('/api/openwa/init', { method: 'POST' });
    if (!isJsonResponse(res)) {
      throw new Error('OpenWA bridge is not running on this host. Start RetailFlow via Vite dev/preview or Desktop app.');
    }
    const data = await res.json().catch(() => ({}));
    webBridgeDetected = true;
    if (!res.ok || data?.status === 'ERROR') {
      throw new Error(data.error || 'Failed to start OpenWA engine via bridge');
    }
    return data;
  },

  async getStatus() {
    if (this.isDesktop()) {
      const st = await window.electronAPI.whatsapp.getStatus();
      return { ...st, bridgeAvailable: true };
    }
    try {
      const res = await fetch('/api/openwa/status');
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        webBridgeDetected = true;
        return { ...data, bridgeAvailable: true };
      }
    } catch {
      // ignore
    }
    return { status: 'DISCONNECTED', isPaired: false, qrCode: null, error: null, bridgeAvailable: false };
  },

  async logout() {
    if (this.isDesktop()) {
      return await window.electronAPI.whatsapp.logout();
    }
    const res = await fetch('/api/openwa/logout', { method: 'POST' });
    if (!res.ok) {
      const errData = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
      throw new Error(errData.error || 'Failed to disconnect WhatsApp');
    }
    return isJsonResponse(res) ? await res.json() : { success: true };
  },

  async sendText(phone, message) {
    if (this.isDesktop()) {
      return await window.electronAPI.whatsapp.sendText(phone, message);
    }
    const res = await fetch('/api/openwa/send-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, message })
    });
    if (!res.ok) {
      const errData = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
      throw new Error(errData.error || 'Failed to send message via OpenWA');
    }
    return await res.json();
  },

  async sendFile(phone, base64, filename, caption = '') {
    if (this.isDesktop()) {
      return await window.electronAPI.whatsapp.sendFile(phone, base64, filename, caption);
    }
    const res = await fetch('/api/openwa/send-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, base64, filename, caption })
    });
    if (!res.ok) {
      const errData = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
      throw new Error(errData.error || 'Failed to send file via OpenWA');
    }
    return await res.json();
  },

  onQR(callback) {
    if (this.isDesktop()) {
      return window.electronAPI.whatsapp.onQR(callback);
    }
    qrSubscribers.add(callback);
    ensureWebEventStream();
    return () => {
      qrSubscribers.delete(callback);
      releaseWebEventStreamIfIdle();
    };
  },

  onStatus(callback) {
    if (this.isDesktop()) {
      return window.electronAPI.whatsapp.onStatus(callback);
    }
    statusSubscribers.add(callback);
    ensureWebEventStream();
    return () => {
      statusSubscribers.delete(callback);
      releaseWebEventStreamIfIdle();
    };
  }
};

export const normalizePhoneNumber = (phone) => {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
};

export const buildInvoiceWhatsAppText = (bill, firm) => {
  const firmName = firm?.firm_name || 'Retail Store';
  const gstin = firm?.gstin || '';
  const invNo = bill?.invoice_no || 'BILL';
  const billDate = bill?.date || new Date().toISOString().split('T')[0];
  const grandTotal = Number(bill?.total || bill?.grand_total || 0).toFixed(2);
  const paidAmount = Number(bill?.paid_amount ?? bill?.total ?? 0).toFixed(2);
  const dueAmount = Number(bill?.due_amount ?? 0).toFixed(2);
  const customerName = bill?.customer_name || 'Valued Customer';
  const items = Array.isArray(bill?.items) ? bill.items : [];

  let text = `🧾 *TAX INVOICE — ${firmName.toUpperCase()}*\n`;
  if (gstin) text += `📌 *GSTIN:* ${gstin}\n`;
  if (firm?.phone) text += `📞 *Store Contact:* ${firm.phone}\n`;
  if (firm?.address) text += `📍 *Store Address:* ${firm.address}\n`;
  text += `──────────────────────\n`;
  text += `👤 *Customer:* ${customerName}\n`;
  text += `📄 *Bill No:* ${invNo}\n`;
  text += `📅 *Date:* ${billDate}\n`;
  text += `──────────────────────\n`;
  text += `*ITEMS PURCHASED:*\n`;

  items.forEach((it, idx) => {
    const name = it.name || it.item_name || `Item ${idx + 1}`;
    const qty = it.qty || 1;
    const unit = it.unit || 'pcs';
    const rate = Number(it.rate || it.mrp || 0).toFixed(2);
    const itemTotal = Number((it.qty || 1) * (it.rate || it.mrp || 0)).toFixed(2);
    const gstRate = it.gst_rate !== undefined ? `${it.gst_rate}%` : '';
    text += `${idx + 1}. *${name}*\n   ${qty} ${unit} × ₹${rate} = *₹${itemTotal}*${gstRate ? ` (GST ${gstRate})` : ''}\n`;
  });

  text += `──────────────────────\n`;
  if (bill?.tax_total > 0) {
    text += `💰 *GST Tax Total:* ₹${Number(bill.tax_total).toFixed(2)}\n`;
  }
  text += `💳 *Grand Total:* *₹${grandTotal}*\n`;
  text += `💵 *Amount Paid:* ₹${paidAmount}\n`;

  if (Number(dueAmount) > 0) {
    text += `⚠️ *Balance Due:* *₹${dueAmount}*\n`;
  } else {
    text += `✅ *Payment Status:* Full Paid ✓\n`;
  }

  if (firm?.upi_id) {
    text += `──────────────────────\n`;
    text += `📱 *Pay Online via UPI:* ${firm.upi_id}\n`;
  }

  text += `──────────────────────\n`;
  text += `🙏 *Thank you for shopping with us!*\n`;
  if (firm?.default_tnc) {
    text += `_${firm.default_tnc}_\n`;
  }

  return text;
};

export const buildBusinessVisitingCardText = (firm) => {
  const firmName = firm?.firm_name || 'My Business';
  let text = `🏪 *${firmName.toUpperCase()}*\n`;
  if (firm?.business_nature) text += `💼 *Business Category:* ${firm.business_nature.toUpperCase()}\n`;
  if (firm?.gstin) text += `📜 *GSTIN:* ${firm.gstin}\n`;
  text += `──────────────────────\n`;
  if (firm?.phone) text += `📞 *Phone / WhatsApp:* ${firm.phone}\n`;
  if (firm?.email) text += `✉️ *Email:* ${firm.email}\n`;
  if (firm?.website) text += `🌐 *Website:* ${firm.website}\n`;
  if (firm?.address) text += `📍 *Store Location:* ${firm.address}${firm.state ? `, ${firm.state}` : ''}\n`;
  text += `──────────────────────\n`;
  if (firm?.upi_id) {
    text += `💳 *Instant UPI Payment ID:* ${firm.upi_id}\n`;
  }
  if (firm?.bank_name && firm?.account_no) {
    text += `🏦 *Bank Name:* ${firm.bank_name}\n`;
    text += `🔢 *A/C No:* ${firm.account_no}\n`;
    if (firm?.ifsc) text += `🏛️ *IFSC Code:* ${firm.ifsc}\n`;
  }
  text += `──────────────────────\n`;
  text += `✨ *Visit us or contact for inquiries & orders!*`;
  return text;
};

export const sendWhatsAppMessage = async ({ phone, text }) => {
  const normPhone = normalizePhoneNumber(phone);
  if (!normPhone) {
    throw new Error('Please enter a valid mobile number');
  }

  // Check if OpenWA (Desktop IPC or Web Bridge) is available and connected
  try {
    const status = await whatsappBridge.getStatus();
    if (status?.isPaired) {
      const res = await whatsappBridge.sendText(normPhone, text);
      return { success: true, method: 'direct', messageId: res.messageId };
    }
  } catch (err) {
    console.warn('[WhatsApp] Direct send failed, attempting link fallback:', err);
  }

  // Fallback to web link
  const encodedText = encodeURIComponent(text);
  const waUrl = `https://wa.me/${normPhone}?text=${encodedText}`;
  window.open(waUrl, '_blank');
  return { success: true, method: 'link', url: waUrl };
};
