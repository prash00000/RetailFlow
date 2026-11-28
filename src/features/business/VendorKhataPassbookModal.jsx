import { useState, useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate, calculateVendorLedger } from '../../engine/calc.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Badge, Field, toast } from '../../components/ui/index.jsx';
import {
  Building2,
  Wallet,
  ShoppingBag,
  Share2,
  Edit3,
  Copy,
  Check,
  MapPin,
  FileText
} from 'lucide-react';

export default function VendorKhataPassbookModal({ isOpen, onClose, vendor, onOpenAddPurchase, onOpenPayVendor }) {
  const { purchases, payments_out, firm, createOrUpdateVendor, vendors } = useStore();

  const [activeTab, setActiveTab] = useState('passbook'); // 'passbook' | 'edit_profile'
  const [filterType, setFilterType] = useState('all'); // 'all' | 'purchases' | 'payments'
  const [copiedKey, setCopiedKey] = useState(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Live vendor record
  const currentVendor = (vendors || []).find(v => v.id === vendor?.id) || vendor;

  // Edit Profile Form State
  const [profileForm, setProfileForm] = useState({
    name: currentVendor?.name || '',
    phone: currentVendor?.phone || '',
    email: currentVendor?.email || '',
    address: currentVendor?.address || '',
    gstin: currentVendor?.gstin || '',
    pan: currentVendor?.pan || '',
    bank_name: currentVendor?.bank_name || '',
    account_no: currentVendor?.account_no || '',
    ifsc_code: currentVendor?.ifsc_code || '',
    account_holder: currentVendor?.account_holder || '',
    upi_id: currentVendor?.upi_id || '',
    credit_period_days: currentVendor?.credit_period_days || 0,
    category: currentVendor?.category || 'Wholesaler / Goods',
  });

  const [prevVendorId, setPrevVendorId] = useState(currentVendor?.id);
  if (currentVendor?.id !== prevVendorId) {
    setPrevVendorId(currentVendor?.id);
    if (currentVendor) {
      setProfileForm({
        name: currentVendor.name || '',
        phone: currentVendor.phone || '',
        email: currentVendor.email || '',
        address: currentVendor.address || '',
        gstin: currentVendor.gstin || '',
        pan: currentVendor.pan || '',
        bank_name: currentVendor.bank_name || '',
        account_no: currentVendor.account_no || '',
        ifsc_code: currentVendor.ifsc_code || '',
        account_holder: currentVendor.account_holder || '',
        upi_id: currentVendor.upi_id || '',
        credit_period_days: currentVendor.credit_period_days || 0,
        category: currentVendor.category || 'Wholesaler / Goods',
      });
    }
  }

  // Unified Vendor Ledger Calculation
  const { entries, totalPurchases, totalPaid, balance: outstanding } = useMemo(() => {
    return calculateVendorLedger(currentVendor, purchases, payments_out);
  }, [currentVendor, purchases, payments_out]);

  if (!isOpen || !currentVendor) return null;

  const filteredEntries = entries.filter(e => {
    if (filterType === 'purchases') return e.type === 'purchase' || e.type === 'opening';
    if (filterType === 'payments') return e.type === 'payment';
    return true;
  });

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast(`${key} copied to clipboard ✓`, 'success', 1500);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!profileForm.name.trim()) {
      toast('Supplier name is required', 'error');
      return;
    }

    setIsSavingProfile(true);
    const res = await createOrUpdateVendor({
      ...currentVendor,
      ...profileForm,
      id: currentVendor.id
    });
    setIsSavingProfile(false);

    if (res.error) {
      toast(res.error, 'error');
    } else {
      toast('Supplier profile & banking details updated ✓', 'success');
      setActiveTab('passbook');
    }
  };

  const handleShareWhatsApp = () => {
    const firmName = firm?.firm_name || 'Our Store';
    let text = `*Supplier Ledger Statement from ${firmName}*\n`;
    text += `Supplier: *${currentVendor.name}*\n`;
    text += `Current Balance We Owe: *${fmt(outstanding)}*\n`;
    text += `Date: ${new Date().toLocaleDateString('en-IN')}\n\n`;
    if (currentVendor.bank_name || currentVendor.account_no) {
      text += `*Registered Bank Details:*\n`;
      if (currentVendor.bank_name) text += `Bank: ${currentVendor.bank_name}\n`;
      if (currentVendor.account_no) text += `A/C: ${currentVendor.account_no}\n`;
      if (currentVendor.ifsc_code) text += `IFSC: ${currentVendor.ifsc_code}\n`;
      if (currentVendor.upi_id) text += `UPI: ${currentVendor.upi_id}\n`;
      text += `--------------------------------\n`;
    }
    text += `*Recent Transactions:*\n`;

    entries.slice(-5).forEach(e => {
      if (e.type === 'purchase') {
        text += `• ${fmtDate(e.date)}: Bill ${e.desc} - ${fmt(e.billAmount)} (${e.mode})\n`;
      } else if (e.type === 'payment') {
        text += `• ${fmtDate(e.date)}: Paid ${fmt(e.paidAmount)} (${e.mode})\n`;
      }
    });

    text += `\nNet Pending Due: *${fmt(outstanding)}*`;
    const cleanPhone = (currentVendor.phone || '').replace(/\D/g, '');
    const url = cleanPhone
      ? `https://wa.me/91${cleanPhone.slice(-10)}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  const initial = currentVendor.name?.[0]?.toUpperCase() || 'V';
  const hasBankDetails = currentVendor.account_no || currentVendor.upi_id || currentVendor.bank_name;

  return (
    <Modal onClose={onClose} maxWidth="780px">
      <div className="modal-inner-flex">
        {/* Header */}
        <ModalHeader
          icon={
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {initial}
            </div>
          }
          title={currentVendor.name}
          subtitle={`Supplier Khata · ${currentVendor.category || 'Wholesaler / Goods'} ${currentVendor.phone ? `· ${currentVendor.phone}` : ''}`}
          badge={
            <Badge v={outstanding > 0 ? 'red' : 'grn'} dot>
              {outstanding > 0 ? `You Owe: ${fmt(outstanding)}` : 'Account Cleared'}
            </Badge>
          }
          onClose={onClose}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn
              v={activeTab === 'passbook' ? 'pri' : 'ghost'}
              sz="sm"
              onClick={() => setActiveTab('passbook')}
            >
              Passbook &amp; Bank
            </Btn>
            <Btn
              v={activeTab === 'edit_profile' ? 'pri' : 'ghost'}
              sz="sm"
              icon={<Edit3 size={13} />}
              onClick={() => setActiveTab('edit_profile')}
            >
              Edit Profile
            </Btn>
          </div>
        </ModalHeader>

        {/* Modal Body */}
        <ModalBody style={{ gap: 14 }}>
          {activeTab === 'passbook' ? (
            <>
              {/* Supplier Profiling & Bank Bento Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12 }}>
                {/* Bank Account Details Card */}
                <div style={{
                  background: 'var(--surf2)',
                  borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--bor)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Building2 size={13} style={{ color: 'var(--acc)' }} />
                      Bank Account &amp; Remittance Details
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('edit_profile')}
                      style={{ background: 'none', border: 'none', color: 'var(--acc)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    >
                      {hasBankDetails ? 'Edit' : '+ Add Details'}
                    </button>
                  </div>

                  {hasBankDetails ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, fontSize: 11.5 }}>
                      <div>
                        <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Bank Name</span>
                        <span style={{ fontWeight: 700, color: 'var(--tx)' }}>{currentVendor.bank_name || '—'}</span>
                      </div>
                      <div>
                        <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Beneficiary Name</span>
                        <span style={{ fontWeight: 700, color: 'var(--tx)' }}>{currentVendor.account_holder || currentVendor.name}</span>
                      </div>

                      {currentVendor.account_no && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surf)', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bor)' }}>
                          <div>
                            <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 9.5 }}>A/C Number</span>
                            <span className="num-mono" style={{ fontWeight: 800, fontSize: 12 }}>{currentVendor.account_no}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(currentVendor.account_no, 'Account No')}
                            className="btn btn-ghost"
                            style={{ padding: 4, height: 'auto' }}
                            title="Copy Account Number"
                          >
                            {copiedKey === 'Account No' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                          </button>
                        </div>
                      )}

                      {currentVendor.ifsc_code && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surf)', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bor)' }}>
                          <div>
                            <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 9.5 }}>IFSC Code</span>
                            <span className="num-mono" style={{ fontWeight: 800, fontSize: 12 }}>{currentVendor.ifsc_code}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(currentVendor.ifsc_code, 'IFSC Code')}
                            className="btn btn-ghost"
                            style={{ padding: 4, height: 'auto' }}
                            title="Copy IFSC Code"
                          >
                            {copiedKey === 'IFSC Code' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                          </button>
                        </div>
                      )}

                      {currentVendor.upi_id && (
                        <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surf)', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bor)' }}>
                          <div>
                            <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 9.5 }}>UPI VPA ID</span>
                            <span className="num-mono" style={{ fontWeight: 800, color: 'var(--acc)', fontSize: 12 }}>{currentVendor.upi_id}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              onClick={() => handleCopy(currentVendor.upi_id, 'UPI ID')}
                              className="btn btn-ghost"
                              style={{ padding: 4, height: 'auto' }}
                              title="Copy UPI VPA"
                            >
                              {copiedKey === 'UPI ID' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: '8px 0', fontSize: 11.5, color: 'var(--tx3)' }}>
                      No bank details registered yet. Click &ldquo;Edit Profile&rdquo; to add their Account Number, IFSC, and UPI for 1-click payouts.
                    </div>
                  )}
                </div>

                {/* Tax, PAN & Commercial Profile Card */}
                <div style={{
                  background: 'var(--surf2)',
                  borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--bor)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                    Commercial &amp; Tax Profile
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11.5 }}>
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>GSTIN</span>
                      <span className="num-mono" style={{ fontWeight: 700, color: currentVendor.gstin ? 'var(--tx)' : 'var(--tx3)' }}>
                        {currentVendor.gstin || 'Unregistered'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>PAN (194Q TDS)</span>
                      <span className="num-mono" style={{ fontWeight: 700, color: currentVendor.pan ? 'var(--tx)' : 'var(--tx3)' }}>
                        {currentVendor.pan || '—'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Credit Period</span>
                      <span style={{ fontWeight: 700 }}>
                        {currentVendor.credit_period_days ? `${currentVendor.credit_period_days} Days` : 'Immediate / COD'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Supplier Type</span>
                      <span style={{ fontWeight: 700 }}>{currentVendor.category || 'Wholesaler / Goods'}</span>
                    </div>
                  </div>
                  {currentVendor.address && (
                    <div style={{ borderTop: '1px solid var(--bor-subtle)', paddingTop: 6, fontSize: 11, color: 'var(--tx2)', display: 'flex', alignItems: 'flex-start', gap: 4 }}>
                      <MapPin size={12} style={{ flexShrink: 0, marginTop: 2, color: 'var(--tx3)' }} />
                      <span>{currentVendor.address}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Financial Position Bento */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 12,
                background: 'var(--surf2)',
                padding: '12px 16px',
                borderRadius: 'var(--r-sm)',
                border: '1px solid var(--bor)'
              }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                    Total Purchases Billed
                  </div>
                  <div className="num-mono" style={{ fontSize: 18, fontWeight: 800, color: 'var(--red)', marginTop: 2 }}>
                    {fmt(totalPurchases)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                    Total Payments Made
                  </div>
                  <div className="num-mono" style={{ fontSize: 18, fontWeight: 800, color: 'var(--grn)', marginTop: 2 }}>
                    {fmt(totalPaid)}
                  </div>
                </div>
                <div style={{ borderLeft: '1px solid var(--bor)', paddingLeft: 14 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                    Net Balance You Owe
                  </div>
                  <div className="num-mono" style={{ fontSize: 20, fontWeight: 800, color: outstanding > 0 ? 'var(--red)' : 'var(--grn)', marginTop: 2 }}>
                    {fmt(outstanding)}
                  </div>
                </div>
              </div>

              {/* Action & Filter Bar */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Btn
                    v="pri"
                    sz="sm"
                    icon={<ShoppingBag size={14} />}
                    onClick={() => {
                      onClose();
                      onOpenAddPurchase?.(currentVendor.id);
                    }}
                    style={{ background: 'var(--acc)', borderColor: 'var(--acc)', color: '#fff', fontWeight: 700 }}
                  >
                    + Record Purchase Bill
                  </Btn>

                  <Btn
                    v="pri"
                    sz="sm"
                    icon={<Wallet size={14} />}
                    onClick={() => {
                      onClose();
                      onOpenPayVendor?.(currentVendor.id);
                    }}
                    style={{ background: 'var(--grn)', borderColor: 'var(--grn)', color: '#fff', fontWeight: 700 }}
                  >
                    + Pay Vendor (Payment Out)
                  </Btn>

                  <Btn
                    v="ghost"
                    sz="sm"
                    icon={<Share2 size={14} style={{ color: 'var(--grn)' }} />}
                    onClick={handleShareWhatsApp}
                    style={{ fontWeight: 700 }}
                  >
                    WhatsApp Statement
                  </Btn>
                </div>

                {/* Filter Pills */}
                <div style={{ display: 'flex', gap: 4, background: 'var(--surf2)', padding: 3, borderRadius: 6, border: '1px solid var(--bor)' }}>
                  {[
                    ['all', 'All'],
                    ['purchases', 'Bills (Cr)'],
                    ['payments', 'Payments (Dr)']
                  ].map(([f, label]) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilterType(f)}
                      style={{
                        padding: '3px 8px',
                        fontSize: 11,
                        fontWeight: 700,
                        border: 'none',
                        borderRadius: 4,
                        cursor: 'pointer',
                        background: filterType === f ? 'var(--surf)' : 'transparent',
                        color: filterType === f ? 'var(--acc)' : 'var(--tx2)',
                        boxShadow: filterType === f ? '0 1px 2px rgba(0,0,0,0.06)' : 'none'
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ledger Passbook Table */}
              <div style={{ border: '1px solid var(--bor)', borderRadius: 'var(--r-sm)', overflow: 'hidden', background: 'var(--surf)' }}>
                <div style={{ padding: '8px 12px', background: 'var(--surf2)', borderBottom: '1px solid var(--bor)', fontWeight: 700, fontSize: 11.5, display: 'flex', justifyContent: 'space-between' }}>
                  <span>Supplier Ledger Passbook</span>
                  <span style={{ color: 'var(--tx3)' }}>{filteredEntries.length} records</span>
                </div>
                {filteredEntries.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--tx3)', fontSize: 12.5 }}>
                    No purchase bills or payments matching the filter.
                  </div>
                ) : (
                  <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: 'var(--surf2)', textAlign: 'left', fontSize: 10.5, color: 'var(--tx2)', textTransform: 'uppercase' }}>
                          <th style={{ padding: '8px 10px' }}>Date</th>
                          <th style={{ padding: '8px 10px' }}>Details / Bill #</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Bill Amt (Cr)</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Paid (Dr)</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEntries.map(e => (
                          <tr key={e.id} style={{ borderTop: '1px solid var(--bor-subtle)' }}>
                            <td style={{ padding: '8px 10px', color: 'var(--tx2)' }}>{fmtDate(e.date)}</td>
                            <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                              <div>{e.desc}</div>
                              {e.mode && <span style={{ fontSize: 10, color: 'var(--tx3)', textTransform: 'uppercase' }}>Mode: {e.mode}</span>}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: e.billAmount > 0 ? 700 : 400, color: e.billAmount > 0 ? 'var(--red)' : 'var(--tx3)' }} className="num-mono">
                              {e.billAmount > 0 ? fmt(e.billAmount) : '—'}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: e.paidAmount > 0 ? 700 : 400, color: e.paidAmount > 0 ? 'var(--grn)' : 'var(--tx3)' }} className="num-mono">
                              {e.paidAmount > 0 ? fmt(e.paidAmount) : '—'}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: e.balance > 0 ? 'var(--red)' : (e.balance < 0 ? 'var(--acc)' : 'var(--grn)') }} className="num-mono">
                              {e.balance > 0 ? `${fmt(e.balance)} Cr (Due)` : (e.balance < 0 ? `${fmt(Math.abs(e.balance))} Dr (Adv)` : '₹0.00')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Edit Supplier Profile & Banking Details Form */
            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ background: 'var(--surf2)', padding: '10px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)', fontSize: 12, color: 'var(--tx2)' }}>
                Update full profiling, payment terms, and bank remittance coordinates for <b>{currentVendor.name}</b>.
              </div>

              {/* Bank Details Group */}
              <div style={{ background: 'var(--surf)', padding: '12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--acc)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  <Building2 size={14} /> Bank Account &amp; UPI Remittance Information
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 10 }}>
                  <Field label="Bank Name">
                    <input
                      className="input"
                      placeholder="e.g. HDFC Bank, SBI, ICICI"
                      value={profileForm.bank_name}
                      onChange={e => setProfileForm({ ...profileForm, bank_name: e.target.value })}
                    />
                  </Field>
                  <Field label="Account Holder / Beneficiary Name">
                    <input
                      className="input"
                      placeholder="Account holder name"
                      value={profileForm.account_holder}
                      onChange={e => setProfileForm({ ...profileForm, account_holder: e.target.value })}
                    />
                  </Field>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 10, marginBottom: 10 }}>
                  <Field label="Bank Account Number">
                    <input
                      className="input num-mono"
                      placeholder="e.g. 5010023456789"
                      value={profileForm.account_no}
                      onChange={e => setProfileForm({ ...profileForm, account_no: e.target.value.replace(/\s/g, '') })}
                    />
                  </Field>
                  <Field label="IFSC Code (11 Chars)">
                    <input
                      className="input num-mono"
                      placeholder="HDFC0000123"
                      maxLength={11}
                      value={profileForm.ifsc_code}
                      onChange={e => setProfileForm({ ...profileForm, ifsc_code: e.target.value.toUpperCase().replace(/\s/g, '') })}
                    />
                  </Field>
                </div>
                <Field label="Supplier UPI ID (VPA)">
                  <input
                    className="input num-mono"
                    placeholder="e.g. supplier@icici or 9876543210@paytm"
                    value={profileForm.upi_id}
                    onChange={e => setProfileForm({ ...profileForm, upi_id: e.target.value.trim() })}
                  />
                </Field>
              </div>

              {/* General & Tax Profiling */}
              <div style={{ background: 'var(--surf)', padding: '12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  <FileText size={14} style={{ color: 'var(--acc)' }} /> Commercial &amp; Tax Profiling
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 10, marginBottom: 10 }}>
                  <Field label="Supplier / Company Name" required>
                    <input
                      className="input"
                      required
                      value={profileForm.name}
                      onChange={e => setProfileForm({ ...profileForm, name: e.target.value })}
                    />
                  </Field>
                  <Field label="Phone / Mobile Number">
                    <input
                      className="input"
                      placeholder="10-digit mobile"
                      value={profileForm.phone}
                      onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })}
                    />
                  </Field>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
                  <Field label="GSTIN">
                    <input
                      className="input num-mono"
                      placeholder="07AAAAA0000A1Z5"
                      maxLength={15}
                      value={profileForm.gstin}
                      onChange={e => setProfileForm({ ...profileForm, gstin: e.target.value.toUpperCase() })}
                    />
                  </Field>
                  <Field label="PAN (194Q TDS)">
                    <input
                      className="input num-mono"
                      placeholder="AAAAA0000A"
                      maxLength={10}
                      value={profileForm.pan}
                      onChange={e => setProfileForm({ ...profileForm, pan: e.target.value.toUpperCase() })}
                    />
                  </Field>
                  <Field label="Credit Period (Days)">
                    <input
                      className="input"
                      type="number"
                      placeholder="e.g. 15 or 30"
                      min="0"
                      value={profileForm.credit_period_days || ''}
                      onChange={e => setProfileForm({ ...profileForm, credit_period_days: e.target.value })}
                    />
                  </Field>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Field label="Supplier Category">
                    <select
                      className="select"
                      value={profileForm.category}
                      onChange={e => setProfileForm({ ...profileForm, category: e.target.value })}
                    >
                      <option value="Wholesaler / Goods">Wholesaler / Goods</option>
                      <option value="Manufacturer">Manufacturer</option>
                      <option value="Distributor">Distributor</option>
                      <option value="Packaging & Consumables">Packaging &amp; Consumables</option>
                      <option value="Transporter / Logistics">Transporter / Logistics</option>
                      <option value="Service Provider">Service Provider</option>
                    </select>
                  </Field>
                  <Field label="Email Address">
                    <input
                      className="input"
                      type="email"
                      placeholder="accounts@supplier.com"
                      value={profileForm.email}
                      onChange={e => setProfileForm({ ...profileForm, email: e.target.value })}
                    />
                  </Field>
                </div>
                <div style={{ marginTop: 10 }}>
                  <Field label="Registered Address">
                    <input
                      className="input"
                      placeholder="Shop / Warehouse address and city"
                      value={profileForm.address}
                      onChange={e => setProfileForm({ ...profileForm, address: e.target.value })}
                    />
                  </Field>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <Btn v="ghost" sz="md" onClick={() => setActiveTab('passbook')}>
                  Cancel
                </Btn>
                <Btn v="pri" sz="md" type="submit" loading={isSavingProfile} icon={<Check size={14} />}>
                  Save Profile &amp; Banking Details
                </Btn>
              </div>
            </form>
          )}
        </ModalBody>

        {/* Modal Footer */}
        <ModalFooter>
          <div style={{ fontSize: 12, fontWeight: 700, color: outstanding > 0 ? 'var(--red)' : 'var(--grn)' }}>
            {outstanding > 0 ? `Total Balance Due to ${currentVendor.name}: ${fmt(outstanding)}` : 'Supplier account is fully cleared'}
          </div>
          <Btn v="ghost" sz="md" onClick={onClose}>
            Close
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
