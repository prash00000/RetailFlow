import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { useStore } from '../../store/index.js';
import { Card, Btn, Field, Tabs, Badge, toast } from '../../components/ui/index.jsx';
import { STATES, BUSINESS_TYPES, GST_SLABS } from '../../lib/constants.js';
import {
  whatsappBridge,
  isDesktopWhatsAppAvailable,
  buildBusinessVisitingCardText,
  sendWhatsAppMessage
} from '../../lib/whatsapp.js';
import DataManagementTab from '../../components/firm/DataManagementTab.jsx';
import {
  Building2,
  Store,
  FileSpreadsheet,
  Landmark,
  Save,
  QrCode,
  Upload,
  CheckCircle2,
  HardDrive,
  MessageSquare,
  Share2,
  Copy,
  RefreshCw,
  Power,
  Send,
  Smartphone,
  Phone,
  Mail,
  MapPin,
  Globe,
  ShieldCheck,
  Download,
  AlertCircle
} from 'lucide-react';

export default function MyBusinessMode() {
  const store = useStore();
  const { firm, updateFirm, myBizTabRequest } = store;

  const [activeTab, setActiveTab] = useState(() => myBizTabRequest?.tab || 'profile');
  const [prevTabReq, setPrevTabReq] = useState(myBizTabRequest);
  const [profileSubTab, setProfileSubTab] = useState('branding');

  if (myBizTabRequest !== prevTabReq) {
    setPrevTabReq(myBizTabRequest);
    if (myBizTabRequest?.tab) {
      setActiveTab(myBizTabRequest.tab);
    }
  }

  // WhatsApp Pairing & Live Engine State
  const [waStatus, setWaStatus] = useState({
    status: 'DISCONNECTED',
    isPaired: false,
    phone: null,
    pushname: null,
    platform: null,
    qrCode: null,
    error: null,
    bridgeAvailable: isDesktopWhatsAppAvailable()
  });
  const [waLoading, setWaLoading] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('Hello! This is a test invoice message from RetailFlow ERP.');
  const [sendingTest, setSendingTest] = useState(false);
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(() => {
    return localStorage.getItem('retailflow_auto_whatsapp') === 'true';
  });

  // Web Mode WhatsApp QR State
  const [webWaQr, setWebWaQr] = useState('');
  const [webPhoneInput, setWebPhoneInput] = useState('');

  // Share Profile State
  const [copiedProfile, setCopiedProfile] = useState(false);
  const visitingCardRef = useRef(null);

  // Form State for Store Profile
  const [form, setForm] = useState({
    firm_name: firm?.firm_name || '',
    logo: firm?.logo || '',
    qr_code_image: firm?.qr_code_image || '',
    business_nature: firm?.business_nature || 'retail',
    gst_scheme: firm?.gst_scheme || (firm?.gst_registered ? 'regular' : 'unregistered'),
    composition_category: firm?.composition_category || 'trader',
    state: firm?.state || '',
    address: firm?.address || '',
    phone: firm?.phone || '',
    email: firm?.email || '',
    website: firm?.website || '',
    gst_registered: firm?.gst_registered ?? false,
    gstin: firm?.gstin || '',
    default_gst_rate: firm?.default_gst_rate ?? 18,
    inv_prefix: firm?.inv_prefix || 'POS',
    default_notes: firm?.default_notes || '',
    default_tnc: firm?.default_tnc || '',
    bank_name: firm?.bank_name || '',
    account_no: firm?.account_no || '',
    ifsc: firm?.ifsc || '',
    upi_id: firm?.upi_id || ''
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [prevFirm, setPrevFirm] = useState(firm);

  // Sync firm changes during render (React 19 pure synchronization)
  if (firm !== prevFirm) {
    setPrevFirm(firm);
    if (firm) {
      setForm((prev) => ({
        ...prev,
        firm_name: firm.firm_name || prev.firm_name,
        logo: firm.logo || prev.logo,
        qr_code_image: firm.qr_code_image || prev.qr_code_image,
        business_nature: firm.business_nature || prev.business_nature,
        gst_scheme: firm.gst_scheme || prev.gst_scheme,
        state: firm.state || prev.state,
        address: firm.address || prev.address,
        phone: firm.phone || prev.phone,
        email: firm.email || prev.email,
        website: firm.website || prev.website,
        gst_registered: firm.gst_registered ?? prev.gst_registered,
        gstin: firm.gstin || prev.gstin,
        default_gst_rate: firm.default_gst_rate ?? prev.default_gst_rate,
        inv_prefix: firm.inv_prefix || prev.inv_prefix,
        default_notes: firm.default_notes || prev.default_notes,
        default_tnc: firm.default_tnc || prev.default_tnc,
        bank_name: firm.bank_name || prev.bank_name,
        account_no: firm.account_no || prev.account_no,
        ifsc: firm.ifsc || prev.ifsc,
        upi_id: firm.upi_id || prev.upi_id
      }));
    }
  }

  // OpenWA Status & Event Subscription (Desktop IPC + Web Bridge)
  useEffect(() => {
    whatsappBridge.getStatus().then((st) => {
      if (st) setWaStatus((prev) => ({ ...prev, ...st }));
    }).catch(() => {});

    const unsubStatus = whatsappBridge.onStatus((st) => {
      if (st) setWaStatus((prev) => ({ ...prev, ...st, bridgeAvailable: st.bridgeAvailable ?? true }));
    });

    const unsubQR = whatsappBridge.onQR((qr) => {
      setWaStatus((prev) => ({
        ...prev,
        status: 'WAITING_FOR_QR',
        qrCode: qr,
        error: null,
        bridgeAvailable: true
      }));
    });

    return () => {
      unsubStatus?.();
      unsubQR?.();
    };
  }, []);

  // Poll status as safety net while engine is starting or awaiting QR scan
  useEffect(() => {
    if (waStatus.status !== 'INITIALIZING' && waStatus.status !== 'WAITING_FOR_QR') {
      return;
    }
    const timer = setInterval(() => {
      whatsappBridge.getStatus().then((st) => {
        if (st && (st.status !== 'DISCONNECTED' || st.isPaired || st.error)) {
          setWaStatus((prev) => ({ ...prev, ...st }));
        }
      }).catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [waStatus.status]);

  // Generate scannable WhatsApp Store/Counter QR Code
  useEffect(() => {
    const rawPhone = webPhoneInput.trim() || form.phone || firm?.phone || '';
    const digits = rawPhone.replace(/\D/g, '');
    const cleanPhone = digits.length === 10 ? `91${digits}` : digits;
    const storeName = form.firm_name || firm?.firm_name || 'Retail Store';
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(`Hello ${storeName}, please share my bill details and store catalog.`)}`
      : 'https://web.whatsapp.com/';

    QRCode.toDataURL(waUrl, {
      margin: 2,
      scale: 6,
      color: { dark: '#0f172a', light: '#ffffff' }
    }).then((url) => {
      setWebWaQr(url);
    }).catch((err) => {
      console.warn('Web WhatsApp QR generation error:', err);
    });
  }, [webPhoneInput, form.phone, form.firm_name, firm?.phone, firm?.firm_name]);

  const handleStartWhatsApp = async () => {
    setWaLoading(true);
    setWaStatus((prev) => ({ ...prev, status: 'INITIALIZING', error: null, qrCode: null }));
    try {
      const res = await whatsappBridge.init();
      if (res) setWaStatus((prev) => ({ ...prev, ...res }));
      if (res?.status === 'ERROR') {
        toast(res.error || 'Failed to start WhatsApp', 'error');
      } else if (res?.isPaired) {
        toast('WhatsApp session already connected.', 'success');
      } else if (res?.qrCode) {
        toast('WhatsApp pairing QR code ready. Scan with Linked Devices.', 'success');
      } else {
        toast('WhatsApp engine active! Generating live QR code...', 'info');
      }
    } catch (err) {
      toast(err.message || 'Failed to start WhatsApp', 'error');
      setWaStatus((prev) => ({ ...prev, status: 'ERROR', error: err.message || 'Failed to start WhatsApp' }));
    } finally {
      setWaLoading(false);
    }
  };

  const handleDisconnectWhatsApp = async () => {
    setWaLoading(true);
    try {
      await whatsappBridge.logout();
      setWaStatus((prev) => ({
        ...prev,
        status: 'DISCONNECTED',
        isPaired: false,
        phone: null,
        pushname: null,
        platform: null,
        qrCode: null,
        error: null
      }));
      toast('WhatsApp unlinked successfully.', 'success');
    } catch (err) {
      toast(err.message || 'Failed to disconnect WhatsApp', 'error');
    } finally {
      setWaLoading(false);
    }
  };

  const handleDownloadQr = (dataUrl, filename = 'whatsapp_store_qr.png') => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast('WhatsApp QR code downloaded.', 'success');
  };

  const handleCopyWaLink = (url) => {
    navigator.clipboard.writeText(url);
    toast('WhatsApp chat link copied to clipboard.', 'success');
  };


  const handleSendTestMessage = async (e) => {
    e?.preventDefault();
    if (!testPhone.trim()) {
      toast('Please enter a 10-digit mobile number for testing', 'warn');
      return;
    }
    setSendingTest(true);
    try {
      const res = await sendWhatsAppMessage({ phone: testPhone.trim(), text: testMessage });
      if (res.method === 'direct') {
        toast(`Test message sent directly via WhatsApp to ${testPhone}.`, 'success');
      } else {
        toast(`Opening WhatsApp link for ${testPhone}...`, 'info');
      }
    } catch (err) {
      toast(err.message || 'Failed to send test message', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e?.preventDefault();
    if (!form.firm_name?.trim()) {
      toast('Store name is required', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateFirm({
        ...form,
        firm_name: form.firm_name.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        upi_id: form.upi_id.trim().toLowerCase(),
        inv_prefix: form.inv_prefix.trim().toUpperCase() || 'POS'
      });
      toast('Business profile updated successfully! ✓', 'success');
    } catch (err) {
      toast(err.message || 'Failed to save profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleShareBusinessCard = async () => {
    const text = buildBusinessVisitingCardText(firm);
    if (form.phone) {
      await sendWhatsAppMessage({ phone: form.phone, text });
      toast('Opening WhatsApp to share your store visiting card...', 'info');
    } else {
      navigator.clipboard.writeText(text);
      setCopiedProfile(true);
      toast('Store Profile card copied to clipboard!', 'success');
      setTimeout(() => setCopiedProfile(false), 2500);
    }
  };

  const handleCopyProfileText = () => {
    const text = buildBusinessVisitingCardText(firm);
    navigator.clipboard.writeText(text);
    setCopiedProfile(true);
    toast('Business profile card copied to clipboard! ✓', 'success');
    setTimeout(() => setCopiedProfile(false), 2500);
  };

  const handleImageUpload = (file, targetField) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please select an image file (PNG, JPEG, WebP, SVG)', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast('Image file size must be under 2MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setForm((prev) => ({ ...prev, [targetField]: e.target.result }));
      toast(`${targetField === 'logo' ? 'Logo' : 'Payment QR image'} attached ✓`, 'success');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Page Title & Navigation Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--r-sm)',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)'
            }}
          >
            <Building2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{firm?.firm_name || 'My Business'}</span>
              <Badge v={firm?.gstin ? 'acc' : 'gray'}>
                {firm?.gstin ? `GST: ${firm.gstin}` : 'Non-GST Retail'}
              </Badge>
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>
              Store profile, WhatsApp pairing, digital card &amp; data backup
            </div>
          </div>
        </div>

        {/* WhatsApp Connectivity Indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 99,
              background: waStatus.isPaired ? 'var(--gnb)' : 'var(--surf2)',
              border: `1px solid ${waStatus.isPaired ? 'var(--grn)' : 'var(--bor)'}`,
              fontSize: 12,
              fontWeight: 700,
              color: waStatus.isPaired ? 'var(--grn)' : 'var(--tx2)'
            }}
          >
            <MessageSquare size={14} style={{ color: waStatus.isPaired ? 'var(--grn)' : 'var(--tx3)' }} />
            <span>
              {waStatus.isPaired
                ? `WhatsApp: +${waStatus.phone || 'Connected'}`
                : (waStatus.status === 'WAITING_FOR_QR' || waStatus.qrCode)
                ? 'WhatsApp: Scan QR Code'
                : (waLoading || waStatus.status === 'INITIALIZING')
                ? 'WhatsApp: Connecting...'
                : waStatus.status === 'ERROR'
                ? 'WhatsApp: Session Error'
                : (isDesktopWhatsAppAvailable() || waStatus.bridgeAvailable)
                ? 'WhatsApp: Ready to Pair'
                : 'WhatsApp: Web Link Mode'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Tabs Strip */}
      <Tabs
        active={activeTab}
        onChange={setActiveTab}
        tabs={[
          ['profile', 'Store Profile & Settings', <Store size={14} key="prf" />],
          ['whatsapp', 'WhatsApp Pairing Hub (OpenWA)', <MessageSquare size={14} key="wa" />],
          ['share', 'Share My Business Profile', <Share2 size={14} key="shr" />],
          ['data', 'Data (Import / Export / Reset)', <HardDrive size={14} key="dat" />]
        ]}
      />

      {/* ══════════════════════════════════════════════════════════
          TAB 1: STORE PROFILE & SETTINGS
          ══════════════════════════════════════════════════════════ */}
      {activeTab === 'profile' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Sub Navigation Strip */}
          <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--bor)', paddingBottom: 10 }}>
            {[
              ['branding', 'Store Identity & Branding', <Building2 size={13} key="b" />],
              ['tax', 'GST & Invoicing Standards', <FileSpreadsheet size={13} key="t" />],
              ['banking', 'Bank Account & UPI QR', <Landmark size={13} key="k" />]
            ].map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setProfileSubTab(id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  borderRadius: 'var(--r-sm)',
                  border: 'none',
                  background: profileSubTab === id ? 'var(--surf2)' : 'transparent',
                  color: profileSubTab === id ? 'var(--acc)' : 'var(--tx2)',
                  fontWeight: profileSubTab === id ? 700 : 600,
                  fontSize: 12.5,
                  cursor: 'pointer'
                }}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Sub-tab 1: Branding & Identity */}
            {profileSubTab === 'branding' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    Store Identity
                  </div>
                  <Field label="Business / Legal Entity Name" required hint="Printed on all tax invoices">
                    <input
                      type="text"
                      className="input"
                      value={form.firm_name}
                      onChange={(e) => setForm({ ...form, firm_name: e.target.value })}
                      placeholder="e.g. Ramesh Supermarket"
                      required
                    />
                  </Field>

                  <Field label="Business Category / Nature">
                    <select
                      className="input"
                      value={form.business_nature}
                      onChange={(e) => setForm({ ...form, business_nature: e.target.value })}
                    >
                      {BUSINESS_TYPES.map((b) => (
                        <option key={b.value} value={b.value}>{b.label}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Contact Phone / WhatsApp" hint="Customer support number">
                    <input
                      type="text"
                      className="input"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="e.g. 9876543210"
                    />
                  </Field>

                  <Field label="Official Email Address">
                    <input
                      type="email"
                      className="input"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="e.g. contact@mystore.in"
                    />
                  </Field>

                  <Field label="Website / Online Store Link">
                    <input
                      type="text"
                      className="input"
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                      placeholder="e.g. https://www.mystore.in"
                    />
                  </Field>
                </Card>

                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    Physical Address &amp; Store Logo
                  </div>

                  <Field label="State / Jurisdiction (Place of Supply)" required>
                    <select
                      className="input"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      required
                    >
                      <option value="">Select State</option>
                      {STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Complete Store Address" hint="Printed on thermal and A4 bill headers">
                    <textarea
                      className="input"
                      rows={3}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="Shop No. 12, Main Bazaar, City, PIN Code"
                    />
                  </Field>

                  <Field label="Store Logo (Print & Visiting Card)">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 'var(--r-sm)',
                          border: '1px dashed var(--bor)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'var(--surf2)',
                          overflow: 'hidden'
                        }}
                      >
                        {form.logo ? (
                          <img src={form.logo} alt="Store Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <Store size={22} style={{ color: 'var(--tx3)' }} />
                        )}
                      </div>
                      <div style={{ flex: 1, display: 'flex', gap: 8 }}>
                        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', padding: '6px 12px', fontSize: 12 }}>
                          <Upload size={13} />
                          <span>Upload Logo</span>
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleImageUpload(e.target.files?.[0], 'logo')}
                          />
                        </label>
                        {form.logo && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--red)', fontSize: 12 }}
                            onClick={() => setForm({ ...form, logo: '' })}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </Field>
                </Card>
              </div>
            )}

            {/* Sub-tab 2: GST & Invoicing Standards */}
            {profileSubTab === 'tax' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    GST Tax Profile
                  </div>

                  <Field label="GST Registration Type">
                    <select
                      className="input"
                      value={form.gst_scheme}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm({
                          ...form,
                          gst_scheme: val,
                          gst_registered: val !== 'unregistered'
                        });
                      }}
                    >
                      <option value="regular">Regular GST Registered (Tax Invoice with CGST+SGST/IGST)</option>
                      <option value="composition">Composition Scheme (Bill of Supply)</option>
                      <option value="unregistered">Unregistered / Non-GST Retailer</option>
                    </select>
                  </Field>

                  {form.gst_registered && (
                    <Field label="GSTIN (15-Digit GST Number)" required hint="Format: 22AAAAA0000A1Z5">
                      <input
                        type="text"
                        className="input"
                        value={form.gstin}
                        maxLength={15}
                        onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                        placeholder="22AAAAA0000A1Z5"
                        style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}
                      />
                    </Field>
                  )}

                  <Field label="Default Catalog GST Tax Rate">
                    <select
                      className="input"
                      value={form.default_gst_rate}
                      onChange={(e) => setForm({ ...form, default_gst_rate: Number(e.target.value) })}
                    >
                      {GST_SLABS.map((s) => (
                        <option key={s.rate} value={s.rate}>{s.label}</option>
                      ))}
                    </select>
                  </Field>
                </Card>

                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    Invoice Numbering &amp; Terms
                  </div>

                  <Field label="Invoice Number Prefix" hint="e.g. POS -> POS-001">
                    <input
                      type="text"
                      className="input"
                      value={form.inv_prefix}
                      maxLength={8}
                      onChange={(e) => setForm({ ...form, inv_prefix: e.target.value.toUpperCase() })}
                      placeholder="POS"
                    />
                  </Field>

                  <Field label="Default Invoice Footer / Greeting">
                    <input
                      type="text"
                      className="input"
                      value={form.default_notes}
                      onChange={(e) => setForm({ ...form, default_notes: e.target.value })}
                      placeholder="Thank you for your visit!"
                    />
                  </Field>

                  <Field label="Terms &amp; Conditions (Printed on Bill)">
                    <textarea
                      className="input"
                      rows={2}
                      value={form.default_tnc}
                      onChange={(e) => setForm({ ...form, default_tnc: e.target.value })}
                      placeholder="Goods once sold will not be taken back without bill."
                    />
                  </Field>
                </Card>
              </div>
            )}

            {/* Sub-tab 3: Bank Account & UPI */}
            {profileSubTab === 'banking' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    Bank Account Details (Printed on Invoices)
                  </div>

                  <Field label="Bank Name">
                    <input
                      type="text"
                      className="input"
                      value={form.bank_name}
                      onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                      placeholder="e.g. State Bank of India"
                    />
                  </Field>

                  <Field label="Account Number">
                    <input
                      type="text"
                      className="input"
                      value={form.account_no}
                      onChange={(e) => setForm({ ...form, account_no: e.target.value })}
                      placeholder="e.g. 30012345678"
                    />
                  </Field>

                  <Field label="IFSC Code">
                    <input
                      type="text"
                      className="input"
                      value={form.ifsc}
                      maxLength={11}
                      onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                      placeholder="e.g. SBIN0001234"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </Field>
                </Card>

                <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--tx)', borderBottom: '1px solid var(--bor-subtle)', paddingBottom: 8 }}>
                    UPI ID &amp; Payment QR Code
                  </div>

                  <Field label="Store UPI ID / VPA (GPay / PhonePe / Paytm / BHIM)" hint="Instant customer payment handle">
                    <input
                      type="text"
                      className="input"
                      value={form.upi_id}
                      onChange={(e) => setForm({ ...form, upi_id: e.target.value.toLowerCase() })}
                      placeholder="e.g. storename@okhdfcbank"
                    />
                  </Field>

                  <Field label="Custom UPI QR Code Image">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div
                        style={{
                          width: 64,
                          height: 64,
                          borderRadius: 'var(--r-sm)',
                          border: '1px dashed var(--bor)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'var(--surf2)',
                          overflow: 'hidden'
                        }}
                      >
                        {form.qr_code_image ? (
                          <img src={form.qr_code_image} alt="UPI QR" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <QrCode size={24} style={{ color: 'var(--tx3)' }} />
                        )}
                      </div>
                      <div style={{ flex: 1, display: 'flex', gap: 8 }}>
                        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', padding: '6px 12px', fontSize: 12 }}>
                          <Upload size={13} />
                          <span>Upload QR Code</span>
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleImageUpload(e.target.files?.[0], 'qr_code_image')}
                          />
                        </label>
                        {form.qr_code_image && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--red)', fontSize: 12 }}
                            onClick={() => setForm({ ...form, qr_code_image: '' })}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </Field>
                </Card>
              </div>
            )}

            {/* Save Button Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10, borderTop: '1px solid var(--bor)' }}>
              <Btn v="pri" type="submit" loading={savingProfile} style={{ gap: 8, padding: '8px 24px', fontWeight: 800 }}>
                <Save size={16} />
                <span>Save Store Profile</span>
              </Btn>
            </div>
          </form>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 2: WHATSAPP INTEGRATION & QR HUB (WEB & DESKTOP)
          ══════════════════════════════════════════════════════════ */}
      {activeTab === 'whatsapp' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Main Status & Live Pairing Card */}
          <Card style={{ padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MessageSquare size={20} style={{ color: waStatus.isPaired ? 'var(--grn)' : 'var(--acc)' }} />
                  <span>WhatsApp Integration</span>
                  <Badge v={waStatus.isPaired ? 'grn' : (waStatus.status === 'WAITING_FOR_QR' || waStatus.qrCode) ? 'ylw' : waStatus.status === 'INITIALIZING' ? 'blu' : waStatus.status === 'ERROR' ? 'red' : 'gray'}>
                    {waStatus.isPaired ? `Paired (+${waStatus.phone})` : (waStatus.status === 'WAITING_FOR_QR' || waStatus.qrCode) ? 'Scan Pairing QR' : waStatus.status === 'INITIALIZING' ? 'Connecting...' : waStatus.status === 'ERROR' ? 'Session Error' : 'Ready'}
                  </Badge>
                </div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 4 }}>
                  Pair via Linked Devices to send bills and payment reminders directly from your store WhatsApp.
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: 8 }}>
                {waStatus.isPaired ? (
                  <Btn v="danger" onClick={handleDisconnectWhatsApp} loading={waLoading} style={{ gap: 6, fontSize: 12 }}>
                    <Power size={14} />
                    <span>Disconnect</span>
                  </Btn>
                ) : (
                  <Btn v="pri" onClick={handleStartWhatsApp} loading={waLoading || waStatus.status === 'INITIALIZING'} style={{ gap: 6, fontSize: 12 }}>
                    <RefreshCw size={14} className={(waLoading || waStatus.status === 'INITIALIZING') ? 'spin' : ''} />
                    <span>{(waStatus.status === 'WAITING_FOR_QR' || waStatus.qrCode) ? 'Refresh QR' : 'Connect WhatsApp'}</span>
                  </Btn>
                )}
              </div>
            </div>

            {/* Connection States */}
            {waStatus.isPaired ? (
              /* State 1: Connected */
              <div
                style={{
                  padding: 18,
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--gnb)',
                  border: '1px solid var(--grn)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 14
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'var(--grn)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <CheckCircle2 size={24} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--tx)' }}>
                      Connected to +{waStatus.phone}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 2 }}>
                      Host Profile: {waStatus.pushname || 'Retail Store'} · Status: Ready for 1-click invoice dispatch
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--grn)', background: 'var(--surf)', padding: '4px 10px', borderRadius: 99, border: '1px solid var(--grn)' }}>
                    Active Multi-Device Session
                  </span>
                </div>
              </div>
            ) : waStatus.qrCode ? (
              /* State 2: Live Multi-Device QR Code Scanning */
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 20,
                  alignItems: 'center',
                  padding: 20,
                  background: 'var(--surf2)',
                  borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--bor)'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      background: '#ffffff',
                      padding: 14,
                      borderRadius: 12,
                      boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                      border: '1px solid var(--bor)'
                    }}
                  >
                    <img
                      src={waStatus.qrCode}
                      alt="WhatsApp Web Pairing QR Code"
                      style={{ width: 220, height: 220, display: 'block', objectFit: 'contain' }}
                    />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--tx2)', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <RefreshCw size={12} className="spin" style={{ color: 'var(--acc)' }} />
                    <span>Pairing QR (Auto-refreshes every 20s)</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--tx)' }}>
                    Scan with WhatsApp on your phone:
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, color: 'var(--tx)' }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--acc)', color: '#fff', fontSize: 10.5, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>1</span>
                      <span>Open <strong>WhatsApp</strong> on your mobile phone</span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--acc)', color: '#fff', fontSize: 10.5, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>2</span>
                      <span>Tap <strong>Linked Devices</strong> in Settings or Menu</span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--acc)', color: '#fff', fontSize: 10.5, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>3</span>
                      <span>Tap <strong>Link a Device</strong> and scan this QR code</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (waLoading || waStatus.status === 'INITIALIZING') ? (
              /* State 3: Initializing Loading Banner */
              <div
                style={{
                  padding: 32,
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--surf2)',
                  border: '1px solid var(--bor)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 14
                }}
              >
                <RefreshCw size={32} className="spin" style={{ color: 'var(--acc)' }} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>Starting OpenWA Engine...</div>
                  <div style={{ fontSize: 12.5, color: 'var(--tx2)', marginTop: 4, maxWidth: 440 }}>
                    Launching secure headless WhatsApp session and generating live pairing QR code. Please wait 5-10 seconds...
                  </div>
                </div>
              </div>
            ) : waStatus.status === 'ERROR' ? (
              /* State 4: Error with 1-Click Retry */
              <div
                style={{
                  padding: 24,
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--rdb)',
                  border: '1px solid var(--red)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12
                }}
              >
                <AlertCircle size={28} style={{ color: 'var(--red)' }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--red)' }}>Session Startup Notice</div>
                  <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 4, maxWidth: 520 }}>
                    {waStatus.error
                      ? waStatus.error
                      : 'Click below to clear session locks and request a fresh live pairing QR code.'}
                  </div>
                </div>
                <Btn v="pri" onClick={handleStartWhatsApp} loading={waLoading} style={{ gap: 8, padding: '8px 20px', fontWeight: 700 }}>
                  <RefreshCw size={14} />
                  <span>Retry WhatsApp Connection</span>
                </Btn>
              </div>
            ) : (
              /* State 5: Standby / Disconnected */
              <div
                style={{
                  padding: 24,
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--surf2)',
                  border: '1px dashed var(--bor)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12
                }}
              >
                <div style={{ width: 50, height: 50, borderRadius: '50%', background: 'var(--surf)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx3)' }}>
                  <Smartphone size={24} />
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>WhatsApp is Not Paired</div>
                  <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 4, maxWidth: 440 }}>
                    Click below to launch the OpenWA pairing daemon. Once paired, bills and reminders dispatch directly without opening external tabs.
                  </div>
                </div>
                <Btn v="pri" onClick={handleStartWhatsApp} loading={waLoading} style={{ gap: 8, padding: '8px 20px', fontWeight: 700 }}>
                  <Power size={15} />
                  <span>Connect WhatsApp (OpenWA)</span>
                </Btn>
              </div>
            )}
          </Card>

          {/* Secondary Card: Store Customer Chat QR Sticker */}
          <Card style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <QrCode size={16} style={{ color: 'var(--acc)' }} />
                  <span>Store Customer Chat QR (Printable Counter Sticker)</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>
                  Customers can scan this sticker at your billing counter to open your store's WhatsApp chat and request digital receipts.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {webWaQr && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11.5, gap: 5 }}
                    onClick={() => handleDownloadQr(webWaQr, `${(form.firm_name || 'store').replace(/\s+/g, '_')}_whatsapp_qr.png`)}
                  >
                    <Download size={13} />
                    <span>Download Sticker QR</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11.5, gap: 5 }}
                  onClick={() => {
                    const rawPhone = webPhoneInput.trim() || form.phone || firm?.phone || '';
                    const digits = rawPhone.replace(/\D/g, '');
                    const cleanPhone = digits.length === 10 ? `91${digits}` : digits;
                    const url = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://web.whatsapp.com/';
                    handleCopyWaLink(url);
                  }}
                >
                  <Copy size={13} />
                  <span>Copy Chat Link</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
              <div style={{ background: '#ffffff', padding: 8, borderRadius: 8, border: '1px solid var(--bor)', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                {webWaQr ? (
                  <img src={webWaQr} alt="Customer Chat QR" style={{ width: 110, height: 110, display: 'block' }} />
                ) : (
                  <div style={{ width: 110, height: 110, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <RefreshCw size={16} className="spin" />
                  </div>
                )}
              </div>
              <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Field label="Store WhatsApp Phone Number">
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="tel"
                      className="input"
                      placeholder="e.g. 9876543210"
                      value={webPhoneInput || form.phone}
                      onChange={(e) => setWebPhoneInput(e.target.value)}
                      style={{ maxWidth: 200, fontWeight: 700 }}
                    />
                    <Btn
                      v="ghost"
                      onClick={() => {
                        if (webPhoneInput && webPhoneInput !== form.phone) {
                          setForm({ ...form, phone: webPhoneInput });
                          toast('Store phone updated for chat QR! ✓', 'success');
                        }
                      }}
                      style={{ fontSize: 12 }}
                    >
                      Save
                    </Btn>
                  </div>
                </Field>
                <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
                  Encoded Target: <code>{webPhoneInput || form.phone ? `https://wa.me/91${(webPhoneInput || form.phone).replace(/\D/g, '').slice(-10)}` : 'web.whatsapp.com'}</code>
                </div>
              </div>
            </div>
          </Card>

          {/* Test Sender & Dispatch Preferences */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            {/* Card 1: Test Message Ping */}
            <Card style={{ padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Send size={15} style={{ color: 'var(--acc)' }} />
                <span>Test WhatsApp Message Sender</span>
              </div>
              <form onSubmit={handleSendTestMessage} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Field label="Recipient Mobile Number" hint="10-digit Indian phone">
                  <input
                    type="text"
                    className="input"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    required
                  />
                </Field>

                <Field label="Message Text">
                  <textarea
                    className="input"
                    rows={2}
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                  />
                </Field>

                <Btn v="pri" type="submit" loading={sendingTest} style={{ gap: 6, fontWeight: 700, alignSelf: 'flex-start' }}>
                  <Send size={13} />
                  <span>Send Test WhatsApp</span>
                </Btn>
              </form>
            </Card>

            {/* Card 2: Automatic Billing Preferences */}
            <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone size={15} style={{ color: 'var(--grn)' }} />
                <span>WhatsApp Billing Preferences</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surf2)', borderRadius: 'var(--r-sm)' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>Auto-Send Bill on Sale Complete</div>
                  <div style={{ fontSize: 11, color: 'var(--tx3)' }}>Dispatches WhatsApp invoice right after saving a bill</div>
                </div>
                <input
                  type="checkbox"
                  checked={autoSendWhatsApp}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoSendWhatsApp(checked);
                    localStorage.setItem('retailflow_auto_whatsapp', checked ? 'true' : 'false');
                    toast(`Auto-send WhatsApp ${checked ? 'enabled' : 'disabled'}`, 'info');
                  }}
                  style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--acc)' }}
                />
              </div>

              <div style={{ padding: '10px 12px', background: 'var(--surf2)', borderRadius: 'var(--r-sm)', fontSize: 11.5, color: 'var(--tx2)', display: 'flex', gap: 8 }}>
                <ShieldCheck size={16} style={{ color: 'var(--grn)', flexShrink: 0 }} />
                <span>All messages are dispatched peer-to-peer using WhatsApp Web end-to-end encryption. No third-party servers see your messages.</span>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 3: SHARE MY BUSINESS PROFILE (VISITING CARD)
          ══════════════════════════════════════════════════════════ */}
      {activeTab === 'share' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
            {/* Visiting Card Visual Preview */}
            <Card style={{ padding: 0, overflow: 'hidden', border: '1px solid var(--bor)', boxShadow: '0 8px 24px rgba(0,0,0,0.06)' }}>
              {/* Card Banner */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  padding: '24px 20px',
                  color: '#ffffff',
                  position: 'relative'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: '-0.02em' }}>
                    {firm?.firm_name || 'My Store'}
                  </div>
                  <div style={{ fontSize: 10.5, fontWeight: 800, background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: 99 }}>
                    {firm?.business_nature ? firm.business_nature.toUpperCase() : 'RETAIL'}
                  </div>
                </div>
                {firm?.gstin && (
                  <div style={{ fontSize: 11.5, opacity: 0.9, marginTop: 4, letterSpacing: '0.04em' }}>
                    GSTIN: {firm.gstin}
                  </div>
                )}
              </div>

              {/* Card Body Details */}
              <div ref={visitingCardRef} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--surf)' }}>
                {firm?.phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <Phone size={15} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                    <span style={{ fontWeight: 600 }}>{firm.phone}</span>
                  </div>
                )}

                {firm?.email && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <Mail size={15} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                    <span>{firm.email}</span>
                  </div>
                )}

                {firm?.address && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12 }}>
                    <MapPin size={15} style={{ color: 'var(--acc)', flexShrink: 0, marginTop: 2 }} />
                    <span style={{ color: 'var(--tx2)' }}>{firm.address}{firm?.state ? `, ${firm.state}` : ''}</span>
                  </div>
                )}

                {firm?.website && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <Globe size={15} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                    <a href={firm.website} target="_blank" rel="noreferrer" style={{ color: 'var(--acc)', fontWeight: 600 }}>
                      {firm.website}
                    </a>
                  </div>
                )}

                {/* Instant UPI Payment Box */}
                {firm?.upi_id && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '12px 14px',
                      background: 'var(--surf2)',
                      borderRadius: 'var(--r-sm)',
                      border: '1px solid var(--bor)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                        Instant UPI Payment
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--acc)', marginTop: 2 }}>
                        {firm.upi_id}
                      </div>
                    </div>
                    {firm?.qr_code_image && (
                      <img src={firm.qr_code_image} alt="UPI QR" style={{ width: 44, height: 44, borderRadius: 6 }} />
                    )}
                  </div>
                )}
              </div>
            </Card>

            {/* Quick Share Triggers & Actions */}
            <Card style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>Share Business Profile</div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>
                  Send your business visiting card to customers, distributors, or suppliers via WhatsApp or clipboard.
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  onClick={handleShareBusinessCard}
                  className="btn btn-pri"
                  style={{
                    padding: '12px 18px',
                    fontSize: 13,
                    fontWeight: 800,
                    gap: 10,
                    justifyContent: 'center',
                    background: '#16a34a',
                    border: 'none',
                    boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)'
                  }}
                >
                  <MessageSquare size={16} />
                  <span>Share Profile on WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyProfileText}
                  className="btn btn-ghost"
                  style={{
                    padding: '10px 16px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    gap: 8,
                    justifyContent: 'center',
                    background: 'var(--surf2)'
                  }}
                >
                  <Copy size={15} />
                  <span>{copiedProfile ? 'Copied to Clipboard! ✓' : 'Copy Visiting Card Text'}</span>
                </button>
              </div>

              {/* Formatted Text Preview */}
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', marginBottom: 6 }}>
                  Message Preview
                </div>
                <pre
                  style={{
                    padding: 12,
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--surf2)',
                    fontSize: 11,
                    color: 'var(--tx2)',
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'var(--font-mono)',
                    maxHeight: 180,
                    overflowY: 'auto',
                    border: '1px solid var(--bor-subtle)'
                  }}
                >
                  {buildBusinessVisitingCardText(firm)}
                </pre>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 4: DATA MANAGEMENT & BACKUPS
          ══════════════════════════════════════════════════════════ */}
      {activeTab === 'data' && (
        <DataManagementTab onClose={() => setActiveTab('profile')} />
      )}
    </div>
  );
}
