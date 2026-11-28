import { useState, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Field, Tabs, toast } from '../ui/index.jsx';
import { STATES, BUSINESS_TYPES, getBusinessType, GST_SLABS, COMPOSITION_CATEGORIES, GST_REGIMES } from '../../lib/constants.js';
import {
  Building2,
  FileSpreadsheet,
  Landmark,
  Save,
  Info,
  Image,
  QrCode,
  Upload,
  Trash2,
  CheckCircle2,
  HardDrive
} from 'lucide-react';
import DataManagementTab from './DataManagementTab.jsx';

function BusinessDetailsForm({ onClose }) {
  const { firm, updateFirm } = useStore();
  const formRef = useRef(null);
  const [activeTab, setActiveTab] = useState('general');
  const [saving, setSaving] = useState(false);

  const initialScheme = firm?.business_nature === 'composition'
    ? 'composition'
    : (firm?.gst_scheme || (firm?.gst_registered ? 'regular' : 'unregistered'));

  const [form, setForm] = useState({
    firm_name: firm?.firm_name || '',
    logo: firm?.logo || '',
    qr_code_image: firm?.qr_code_image || '',
    business_nature: firm?.business_nature === 'composition' ? 'retail' : (firm?.business_nature || 'retail'),
    gst_scheme: initialScheme,
    composition_category: firm?.composition_category || 'trader',
    state: firm?.state || '',
    address: firm?.address || '',
    phone: firm?.phone || '',
    email: firm?.email || '',
    website: firm?.website || '',
    gst_registered: initialScheme !== 'unregistered',
    gstin: firm?.gstin || '',
    default_gst_rate: firm?.default_gst_rate ?? 18,
    inv_prefix: firm?.inv_prefix || 'POS',
    default_notes: firm?.default_notes || '',
    default_tnc: firm?.default_tnc || '',
    bank_name: firm?.bank_name || '',
    account_no: firm?.account_no || '',
    ifsc: firm?.ifsc || '',
    upi_id: firm?.upi_id || '',
  });

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageUpload = (file, targetField) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please upload an image file (PNG, JPEG, WebP, or SVG)', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast('Image file size must be under 2MB', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      updateField(targetField, dataUrl);
      toast(`${targetField === 'logo' ? 'Store logo' : 'Payment QR image'} attached successfully ✓`, 'success');
    };
    reader.onerror = () => {
      toast('Failed to read image file', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!form.firm_name?.trim()) {
      toast('Business name is required', 'error');
      return;
    }
    if (form.gst_registered && form.gstin && form.gstin.trim().length !== 15) {
      toast('GSTIN must be a 15-character alphanumeric identifier', 'warn');
    }

    setSaving(true);
    try {
      await updateFirm({
        ...form,
        firm_name: form.firm_name.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        upi_id: form.upi_id.trim().toLowerCase(),
        inv_prefix: form.inv_prefix.trim().toUpperCase() || 'INV',
        logo: form.logo || '',
        qr_code_image: form.qr_code_image || ''
      });
      toast('Business profile updated successfully', 'success');
      onClose();
    } catch (err) {
      toast(err.message || 'Failed to update business details', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={formRef}
      onKeyDown={(e) => {
        if (activeTab !== 'data') {
          handleLinearFormKeyDown(e, formRef.current, { onSubmit: () => handleSubmit({ preventDefault: () => {} }) });
        }
      }}
      className="modal-inner-flex"
    >
      {/* Edge-to-Edge Aligned Header */}
      <ModalHeader
        icon={<Building2 size={20} strokeWidth={2.2} />}
        title="Business Profile & Store Settings"
        subtitle="Configure store branding, legal entity, tax compliance & payment handles"
        onClose={onClose}
      />

      {/* Edge-to-Edge Tabs Bar */}
      <div className="modal-tabs-strip">
        <Tabs
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            ['general', 'General & Branding', <Building2 size={13} key="gen" />],
            ['tax', 'GST & Invoicing', <FileSpreadsheet size={13} key="tax" />],
            ['banking', 'Bank & UPI QR', <Landmark size={13} key="bnk" />],
            ['data', 'Data (Import / Export)', <HardDrive size={13} key="dat" />],
          ]}
        />
      </div>

      <form onSubmit={handleSubmit} className="modal-form-flex">
        {/* Padded Scrollable Modal Body */}
        <ModalBody>
          {/* Tab 1: General Info & Branding */}
          {activeTab === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="Business / Legal Entity Name" required hint="Printed as primary header on invoices">
                <input
                  className="input"
                  value={form.firm_name}
                  onChange={(e) => updateField('firm_name', e.target.value)}
                  placeholder="e.g. Apex Electronics & Retail"
                  autoFocus
                />
              </Field>

              {/* Logo Attachment Field */}
              <div className="branding-upload-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--tx)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Image size={15} style={{ color: 'var(--acc)' }} />
                      <span>Store Logo Attachment</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 2 }}>
                      Printed on A4 Tax Invoices &amp; Thermal Receipts (Square or transparent PNG/JPG)
                    </div>
                  </div>
                  {form.logo && (
                    <button
                      type="button"
                      onClick={() => updateField('logo', '')}
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--red)', fontSize: 11, padding: '3px 8px' }}
                      title="Remove current logo"
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>

                {form.logo ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, background: 'var(--surf)', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
                    <div style={{
                      width: 58,
                      height: 58,
                      borderRadius: 6,
                      border: '1px solid var(--bor)',
                      background: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      padding: 4,
                      flexShrink: 0
                    }}>
                      <img src={form.logo} alt="Store Logo Preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)' }}>Active Logo Attached</div>
                      <div style={{ fontSize: 10.5, color: 'var(--grn)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <CheckCircle2 size={12} /> Ready for bill headers &amp; thermal prints
                      </div>
                      <label className="btn btn-secondary btn-sm" style={{ marginTop: 6, display: 'inline-flex', cursor: 'pointer', fontSize: 11 }}>
                        <Upload size={12} /> Replace Logo
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files?.[0], 'logo')} />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '16px',
                      borderRadius: 'var(--r-sm)',
                      border: '1.5px dashed var(--bor)',
                      background: 'var(--surf)',
                      cursor: 'pointer',
                      textAlign: 'center',
                      gap: 6
                    }}
                    className="upload-dropzone"
                  >
                    <Upload size={20} style={{ color: 'var(--tx3)' }} />
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx)' }}>Click to upload store logo</div>
                    <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>PNG, JPG, WebP or SVG up to 2MB</div>
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files?.[0], 'logo')} />
                  </label>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Business Type" hint="Configures billing mode, tax behavior &amp; invoice layout">
                  <select
                    className="select"
                    value={form.business_nature}
                    onChange={(e) => {
                      const val = e.target.value;
                      const bType = getBusinessType(val);
                      const prevBType = getBusinessType(form.business_nature);
                      const isOldPrefixDefault = !form.inv_prefix || form.inv_prefix === prevBType.defaultPrefix;
                      updateField('business_nature', val);
                      if (isOldPrefixDefault) {
                        updateField('inv_prefix', bType.defaultPrefix);
                      }
                      if (bType.isComposition) {
                        updateField('gst_scheme', 'composition');
                        updateField('gst_registered', true);
                      }
                    }}
                  >
                    {BUSINESS_TYPES.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="State Jurisdiction" required hint="Used for CGST/SGST vs IGST calculation">
                  <select
                    className="select"
                    value={form.state}
                    onChange={(e) => updateField('state', e.target.value)}
                    required
                  >
                    <option value="">Select State</option>
                    {STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* Informational badge for selected business nature */}
              {(() => {
                const b = getBusinessType(form.business_nature);
                return (
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--surf2)',
                    border: '1px solid var(--bor)',
                    fontSize: 11.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4
                  }}>
                    <div style={{ fontWeight: 700, color: 'var(--tx)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>Mode Details: {b.label}</span>
                    </div>
                    <div style={{ color: 'var(--tx2)' }}>{b.desc}</div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 4, color: 'var(--tx3)', fontSize: 10.5 }}>
                      <span>Default Prefix: <b>{b.defaultPrefix}</b></span>
                      <span>·</span>
                      <span>Print Format: <b>{b.defaultPrint === 'thermal' ? 'Thermal 80mm' : 'A4 Invoice'}</b></span>
                      <span>·</span>
                      <span>Pricing: <b>{b.priceMode === 'incl' ? 'MRP-Inclusive' : 'Base-Exclusive'}</b></span>
                    </div>
                  </div>
                );
              })()}

              <Field label="Store / Office Address">
                <textarea
                  className="input"
                  rows={2}
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="Street, City, PIN code"
                  style={{ resize: 'vertical' }}
                />
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Contact Phone">
                  <input
                    className="input"
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="10-digit mobile number"
                  />
                </Field>

                <Field label="Support Email">
                  <input
                    className="input"
                    type="email"
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="contact@store.com"
                  />
                </Field>
              </div>

              <Field label="Website (Optional)">
                <input
                  className="input"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                  placeholder="https://www.yourstore.com"
                />
              </Field>
            </div>
          )}

          {/* Tab 2: GST & Invoicing */}
          {activeTab === 'tax' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="Statutory GST Regime" hint="Determines legal tax charging authority, invoice title, and return schedules">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {GST_REGIMES.map((reg) => {
                    const isSelected = form.gst_scheme === reg.value;
                    return (
                      <button
                        type="button"
                        key={reg.value}
                        onClick={() => {
                          updateField('gst_scheme', reg.value);
                          updateField('gst_registered', reg.value !== 'unregistered');
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          padding: '10px 12px',
                          borderRadius: 'var(--r-sm)',
                          border: `1.5px solid ${isSelected ? 'var(--acc)' : 'var(--bor)'}`,
                          background: isSelected ? 'var(--acb)' : 'var(--surf2)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 140ms ease'
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 800, color: isSelected ? 'var(--acc)' : 'var(--tx)', marginBottom: 2 }}>
                          {reg.label}
                        </span>
                        <span style={{ fontSize: 10, color: 'var(--tx3)', lineHeight: 1.3 }}>
                          {reg.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Field>

              {form.gst_scheme === 'composition' && (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--amb, rgba(245, 158, 11, 0.1))',
                  border: '1.5px solid var(--amc, #d97706)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--amc, #d97706)', fontWeight: 800, fontSize: 12.5 }}>
                    <Info size={16} />
                    <span>Section 10 Composition Scheme Rules</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--tx)', lineHeight: 1.45 }}>
                    Under Section 10 of the CGST Act, you <b>cannot collect any tax from customers</b> and cannot claim Input Tax Credit.
                    Invoices are automatically issued as statutory <b>"BILL OF SUPPLY"</b> with mandatory statutory legend.
                  </div>

                  <Field label="Composition Trade Category" hint="Determines turnover tax rate payable in Statement CMP-08">
                    <select
                      className="select"
                      value={form.composition_category}
                      onChange={(e) => updateField('composition_category', e.target.value)}
                    >
                      {COMPOSITION_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label} ({cat.taxRate}% Turnover Tax)
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {form.gst_scheme !== 'unregistered' && (
                <Field label="Goods and Services Tax Identification Number (GSTIN)" hint="15-character alphanumeric statutory GSTIN" required>
                  <input
                    className="input num-mono"
                    value={form.gstin}
                    onChange={(e) => {
                      const v = e.target.value.toUpperCase();
                      updateField('gstin', v);
                      if (v.length >= 2 && !form.state) {
                        const code = v.slice(0, 2);
                        const stateMap = {
                          '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
                          '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
                          '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
                          '10': 'Bihar', '19': 'West Bengal', '24': 'Gujarat',
                          '27': 'Maharashtra', '29': 'Karnataka', '32': 'Kerala',
                          '33': 'Tamil Nadu', '36': 'Telangana', '37': 'Andhra Pradesh'
                        };
                        if (stateMap[code]) updateField('state', stateMap[code]);
                      }
                    }}
                    placeholder="e.g. 07AAAAA0000A1Z5"
                    maxLength={15}
                  />
                </Field>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Invoice Number Prefix" hint="Prefix before the bill sequential counter">
                  <input
                    className="input num-mono"
                    value={form.inv_prefix}
                    onChange={(e) => updateField('inv_prefix', e.target.value.toUpperCase())}
                    placeholder="e.g. POS or INV"
                    maxLength={6}
                  />
                </Field>

                <Field label="Default GST Rate" hint="Pre-selected tax slab for new catalog items">
                  <select
                    className="select"
                    value={form.default_gst_rate}
                    onChange={(e) => updateField('default_gst_rate', Number(e.target.value))}
                  >
                    {GST_SLABS.map((slab) => (
                      <option key={slab.rate} value={slab.rate}>
                        {slab.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="Default Invoice Footer Notes">
                <input
                  className="input"
                  value={form.default_notes}
                  onChange={(e) => updateField('default_notes', e.target.value)}
                  placeholder="Thank you for shopping with us! Visit again."
                />
              </Field>

              <Field label="Standard Terms & Conditions">
                <textarea
                  className="input"
                  rows={2}
                  value={form.default_tnc}
                  onChange={(e) => updateField('default_tnc', e.target.value)}
                  placeholder="Goods once sold cannot be returned without original receipt. All disputes subject to local jurisdiction."
                  style={{ resize: 'vertical' }}
                />
              </Field>
            </div>
          )}

          {/* Tab 3: Bank & UPI QR */}
          {activeTab === 'banking' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="UPI ID (VPA)" hint="Used to generate dynamic scan-to-pay QR codes on digital & printed bills">
                <input
                  className="input num-mono"
                  value={form.upi_id}
                  onChange={(e) => updateField('upi_id', e.target.value)}
                  placeholder="e.g. shopname@okhdfcbank"
                />
              </Field>

              {/* Custom Payment QR Code Attachment Field */}
              <div className="branding-upload-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--tx)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <QrCode size={15} style={{ color: 'var(--acc)' }} />
                      <span>Custom Payment QR Code Standee Attachment</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 2 }}>
                      Upload your official Google Pay, PhonePe, Paytm, or Bank QR standee image
                    </div>
                  </div>
                  {form.qr_code_image && (
                    <button
                      type="button"
                      onClick={() => updateField('qr_code_image', '')}
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--red)', fontSize: 11, padding: '3px 8px' }}
                      title="Remove custom QR"
                    >
                      <Trash2 size={12} /> Remove QR
                    </button>
                  )}
                </div>

                {form.qr_code_image ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, background: 'var(--surf)', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 6,
                      border: '1px solid var(--bor)',
                      background: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      padding: 4,
                      flexShrink: 0
                    }}>
                      <img src={form.qr_code_image} alt="Custom QR Preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)' }}>Official Merchant QR Standee Active</div>
                      <div style={{ fontSize: 10.5, color: 'var(--grn)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <CheckCircle2 size={12} /> Printed directly on all receipts and A4 invoices
                      </div>
                      <label className="btn btn-secondary btn-sm" style={{ marginTop: 6, display: 'inline-flex', cursor: 'pointer', fontSize: 11 }}>
                        <Upload size={12} /> Replace QR Image
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files?.[0], 'qr_code_image')} />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '16px',
                      borderRadius: 'var(--r-sm)',
                      border: '1.5px dashed var(--bor)',
                      background: 'var(--surf)',
                      cursor: 'pointer',
                      textAlign: 'center',
                      gap: 6
                    }}
                    className="upload-dropzone"
                  >
                    <QrCode size={22} style={{ color: 'var(--tx3)' }} />
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx)' }}>Upload Official QR Standee Image (Optional)</div>
                    <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>
                      If not uploaded, scan-to-pay QR is generated dynamically from your UPI ID ({form.upi_id || 'none'})
                    </div>
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleImageUpload(e.target.files?.[0], 'qr_code_image')} />
                  </label>
                )}
              </div>

              <Field label="Bank Name">
                <input
                  className="input"
                  value={form.bank_name}
                  onChange={(e) => updateField('bank_name', e.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, ICICI"
                />
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Bank Account Number">
                  <input
                    className="input num-mono"
                    value={form.account_no}
                    onChange={(e) => updateField('account_no', e.target.value)}
                    placeholder="Account Number"
                  />
                </Field>

                <Field label="IFSC Code">
                  <input
                    className="input num-mono"
                    value={form.ifsc}
                    onChange={(e) => updateField('ifsc', e.target.value.toUpperCase())}
                    placeholder="e.g. HDFC0001234"
                    maxLength={11}
                  />
                </Field>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--acb)', borderRadius: 'var(--r-sm)', color: 'var(--acc)', fontSize: 11.5 }}>
                <Info size={14} style={{ flexShrink: 0 }} />
                <span>Banking information will be printed on Tax Invoices for direct NEFT/RTGS payments.</span>
              </div>
            </div>
          )}

          {/* Tab 4: Data Management & Export Hub */}
          {activeTab === 'data' && (
            <DataManagementTab onClose={onClose} />
          )}
        </ModalBody>

        {/* Edge-to-Edge Aligned Footer */}
        <ModalFooter>
          {activeTab === 'data' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
                CSVs auto-update daily at 10:00 PM (or next startup)
              </div>
              <Btn v="pri" sz="md" onClick={onClose}>
                Done
              </Btn>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
                Auto-saves store details locally
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Btn v="ghost" sz="md" onClick={onClose} disabled={saving}>
                  Cancel
                </Btn>
                <Btn v="pri" sz="md" data-submit="true" onClick={handleSubmit} loading={saving} icon={<Save size={14} />}>
                  Save Changes
                </Btn>
              </div>
            </>
          )}
        </ModalFooter>
      </form>
    </div>
  );
}

export default function BusinessDetailsModal({ isOpen, onClose }) {
  const { activeFirmId } = useStore();
  if (!isOpen) return null;

  return (
    <Modal onClose={onClose} maxWidth="680px">
      <BusinessDetailsForm key={activeFirmId} onClose={onClose} />
    </Modal>
  );
}
