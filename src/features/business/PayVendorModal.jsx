import { useState, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { today, fmt } from '../../engine/calc.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Field, Combobox, Badge, toast } from '../../components/ui/index.jsx';
import { Wallet, CreditCard, Zap, Building2, Check, Copy, ExternalLink } from 'lucide-react';

export default function PayVendorModal({ isOpen, onClose, initialVendorId = null, onSaved }) {
  const { vendors, recordVendorPayment } = useStore();
  const formRef = useRef(null);

  const [selectedVendorId, setSelectedVendorId] = useState(initialVendorId || (vendors?.[0]?.id || ''));
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'online' | 'bank'
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState(null);

  if (!isOpen) return null;

  const currentVendor = (vendors || []).find(v => v.id === selectedVendorId) || vendors?.[0];
  const outstandingDue = Number(currentVendor?.outstanding || 0);

  const handleSetFullPayment = () => {
    if (outstandingDue > 0) {
      setAmount(String(outstandingDue));
    }
  };

  const handleCopy = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast(`${fieldName} copied to clipboard ✓`, 'success', 1500);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numAmt = parseFloat(amount);
    if (isNaN(numAmt) || numAmt <= 0) {
      toast('Please enter a valid payment amount', 'error');
      return;
    }
    if (!currentVendor) {
      toast('Please select a supplier / vendor', 'error');
      return;
    }

    setIsSubmitting(true);
    const res = await recordVendorPayment({
      vendor_id: currentVendor.id,
      vendor_name: currentVendor.name,
      amount: numAmt,
      date,
      payment_method: paymentMethod,
      reference: reference.trim(),
      note: note.trim()
    });
    setIsSubmitting(false);

    if (res.error) {
      toast(res.error, 'error');
    } else {
      toast(`Paid ₹${numAmt} to ${currentVendor.name} ✓`, 'success');
      onSaved?.(res.payment);
      onClose();
    }
  };

  const hasBankDetails = currentVendor?.account_no || currentVendor?.upi_id || currentVendor?.bank_name;

  return (
    <Modal onClose={onClose} maxWidth="560px">
      <div
        ref={formRef}
        onKeyDown={(e) => handleLinearFormKeyDown(e, formRef.current, { onSubmit: () => handleSubmit({ preventDefault: () => {} }) })}
        className="modal-form-flex"
      >
        {/* Header */}
        <ModalHeader
          icon={<Wallet size={20} strokeWidth={2.2} />}
          title="Pay Vendor (Payment Out)"
          subtitle="Clear supplier credit dues via Cash, Bank Transfer, or UPI"
          onClose={onClose}
        />

        {/* Modal Body */}
        <ModalBody style={{ gap: 14 }}>
          {/* Searchable Vendor Combobox (Active Keyboard Typing) */}
          <Combobox
            label="Select Supplier / Vendor"
            required
            placeholder="Type supplier name, phone, or bank account…"
            value={selectedVendorId}
            onChange={val => {
              setSelectedVendorId(val);
              const v = (vendors || []).find(x => x.id === val);
              if (v && Number(v.outstanding) > 0) {
                setAmount(String(v.outstanding));
              }
            }}
            options={(vendors || []).map(v => {
              const due = Number(v.outstanding || 0);
              return {
                value: v.id,
                label: v.name,
                sublabel: `${v.phone ? `Phone: ${v.phone}` : ''} ${v.bank_name ? `· ${v.bank_name}` : ''} · Balance: ${fmt(due)}`,
                badge: <Badge v={due > 0 ? 'red' : 'grn'}>{due > 0 ? `You Owe: ${fmt(due)}` : 'Cleared'}</Badge>
              };
            })}
          />

          {/* Current Due Banner */}
          {currentVendor && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              borderRadius: 'var(--r-sm)',
              background: outstandingDue > 0 ? 'var(--rdb)' : 'var(--gnb)',
              border: `1px solid ${outstandingDue > 0 ? 'var(--red)' : 'var(--grn)'}`
            }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: outstandingDue > 0 ? 'var(--red)' : 'var(--grn)' }}>
                  {outstandingDue > 0 ? 'Current Balance You Owe (To Pay)' : 'Account Fully Cleared'}
                </span>
                <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 2 }}>
                  {currentVendor.name} {currentVendor.phone && `· ${currentVendor.phone}`}
                </div>
              </div>
              <div className="num-mono" style={{ fontSize: 20, fontWeight: 800, color: outstandingDue > 0 ? 'var(--red)' : 'var(--grn)' }}>
                {fmt(outstandingDue)}
              </div>
            </div>
          )}

          {/* Supplier Bank Details Box for Quick Remittance */}
          {currentVendor && (
            <div style={{
              background: 'var(--surf2)',
              borderRadius: 'var(--r-sm)',
              border: '1px solid var(--bor)',
              padding: '12px 14px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Building2 size={13} style={{ color: 'var(--acc)' }} />
                  Supplier Bank Details &amp; Remittance Info
                </span>
                {currentVendor.upi_id && (
                  <a
                    href={`upi://pay?pa=${currentVendor.upi_id}&pn=${encodeURIComponent(currentVendor.name)}&am=${amount || outstandingDue}&cu=INR`}
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 10.5, padding: '2px 8px', color: 'var(--acc)', fontWeight: 700, textDecoration: 'none' }}
                  >
                    <ExternalLink size={11} /> Open UPI App
                  </a>
                )}
              </div>

              {hasBankDetails ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, fontSize: 11.5 }}>
                  {currentVendor.bank_name && (
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Bank Name</span>
                      <span style={{ fontWeight: 700, color: 'var(--tx)' }}>{currentVendor.bank_name}</span>
                    </div>
                  )}

                  {currentVendor.account_holder && (
                    <div>
                      <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 10 }}>Beneficiary Name</span>
                      <span style={{ fontWeight: 700, color: 'var(--tx)' }}>{currentVendor.account_holder}</span>
                    </div>
                  )}

                  {currentVendor.account_no && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surf)', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bor)' }}>
                      <div>
                        <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 9.5 }}>Account No</span>
                        <span className="num-mono" style={{ fontWeight: 800, fontSize: 12 }}>{currentVendor.account_no}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentVendor.account_no, 'Account No')}
                        className="btn btn-ghost"
                        style={{ padding: 4, height: 'auto' }}
                        title="Copy Account Number"
                      >
                        {copiedField === 'Account No' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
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
                        {copiedField === 'IFSC Code' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                      </button>
                    </div>
                  )}

                  {currentVendor.upi_id && (
                    <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surf)', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bor)' }}>
                      <div>
                        <span style={{ color: 'var(--tx3)', display: 'block', fontSize: 9.5 }}>UPI VPA</span>
                        <span className="num-mono" style={{ fontWeight: 800, color: 'var(--acc)', fontSize: 12 }}>{currentVendor.upi_id}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentVendor.upi_id, 'UPI ID')}
                        className="btn btn-ghost"
                        style={{ padding: 4, height: 'auto' }}
                        title="Copy UPI ID"
                      >
                        {copiedField === 'UPI ID' ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--tx3)', fontStyle: 'italic' }}>
                  No bank account details saved for this supplier yet. You can add them under Supplier Khata.
                </div>
              )}
            </div>
          )}

          {/* Payment Amount */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)' }}>Amount Being Paid (₹) *</label>
              {outstandingDue > 0 && (
                <button
                  type="button"
                  onClick={handleSetFullPayment}
                  style={{ background: 'none', border: 'none', color: 'var(--acc)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                >
                  Pay Full Balance (₹{outstandingDue.toLocaleString('en-IN')})
                </button>
              )}
            </div>
            <input
              className="input"
              type="number"
              step="0.01"
              required
              placeholder="0.00"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--ffm)', color: 'var(--grn)' }}
            />
          </div>

          {/* Tender Mode */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx2)', marginBottom: 8 }}>
              Paid From (Payment Tender)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {[
                ['cash', 'Cash', <CreditCard key="c" size={14} />],
                ['online', 'UPI / QR', <Zap key="u" size={14} />],
                ['bank', 'Bank Transfer', <Building2 key="b" size={14} />]
              ].map(([mode, label, icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMethod(mode)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '8px 10px',
                    borderRadius: 'var(--r-sm)',
                    cursor: 'pointer',
                    background: paymentMethod === mode ? 'var(--gnb)' : 'var(--surf2)',
                    border: `1.5px solid ${paymentMethod === mode ? 'var(--grn)' : 'var(--bor)'}`,
                    color: paymentMethod === mode ? 'var(--grn)' : 'var(--tx2)',
                    fontWeight: 700,
                    fontSize: 12,
                    transition: 'all 120ms ease'
                  }}
                >
                  {icon}
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Date & Ref */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="Payment Date" required>
              <input
                className="input"
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </Field>

            <Field label="Cheque / UTR / Reference No.">
              <input
                className="input"
                placeholder="e.g. UTR12345678"
                value={reference}
                onChange={e => setReference(e.target.value)}
              />
            </Field>
          </div>

          <Field label="Note / Payment Remark">
            <input
              className="input"
              placeholder="e.g. Paid bill BILL-401 partially"
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          </Field>
        </ModalBody>

        {/* Modal Footer */}
        <ModalFooter>
          <Btn v="ghost" sz="md" tabIndex={-1} onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            v="pri"
            sz="md"
            data-submit="true"
            onClick={() => handleSubmit({ preventDefault: () => {} })}
            disabled={isSubmitting}
            icon={<Check size={14} />}
            style={{ fontWeight: 600, background: 'var(--grn)', borderColor: 'var(--grn)', color: '#fff' }}
          >
            {isSubmitting ? 'Recording Payment' : 'Confirm & Save Payment'}
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
