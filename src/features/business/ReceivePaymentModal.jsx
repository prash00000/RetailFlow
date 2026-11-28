import { useState, useCallback, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Input, Combobox, Field, Badge, toast } from '../../components/ui/index.jsx';
import { today, fmt, normalizePhone, formatPhone } from '../../engine/calc.js';
import { Wallet, Check, Calendar } from 'lucide-react';

export default function ReceivePaymentModal({ isOpen, onClose, initialCustomerId, onSaved }) {
  const { customers, invoices, recordCustomerPayment } = useStore();
  const formRef = useRef(null);

  const [customerId, setCustomerId] = useState(initialCustomerId || '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [paymentMethod, setPaymentMethod] = useState('cash'); // cash | upi | bank
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const getCustomerDue = useCallback((c) => {
    if (!c) return 0;
    const cleanPhone = normalizePhone(c.phone);
    const invDues = (invoices || [])
      .filter(i => (
        i.customer_id === c.id ||
        (cleanPhone && i.customer_phone && normalizePhone(i.customer_phone) === cleanPhone) ||
        (i.customer_name && c.name && i.customer_name.toLowerCase().trim() === c.name.toLowerCase().trim())
      ) && i.status !== 'void' && i.status !== 'paid')
      .reduce((sum, i) => sum + Math.max(0, Number(i.total || 0) - Number(i.paid_amount || 0)), 0);
    const op = Number(c.opening_outstanding || 0);
    return Math.max(Number(c.outstanding || 0), invDues + op);
  }, [invoices]);

  const [prevInitialId, setPrevInitialId] = useState(initialCustomerId);
  if (initialCustomerId !== prevInitialId) {
    setPrevInitialId(initialCustomerId);
    setCustomerId(initialCustomerId || '');
    if (initialCustomerId) {
      const c = (customers || []).find(x => x.id === initialCustomerId);
      if (c) {
        const due = getCustomerDue(c);
        if (due > 0) setAmount(String(due));
      }
    }
  }

  if (!isOpen) return null;

  const selectedCustomer = (customers || []).find(c => c.id === customerId);

  const handleSelectCustomer = (id) => {
    setCustomerId(id);
    const c = (customers || []).find(x => x.id === id);
    if (c) {
      const due = getCustomerDue(c);
      if (due > 0) setAmount(String(due));
    }
  };

  const handleSave = async () => {
    if (!selectedCustomer) {
      toast('Please select a customer', 'error');
      return;
    }
    const num = Number(amount);
    if (!num || num <= 0) {
      toast('Please enter a valid amount', 'error');
      return;
    }

    setBusy(true);
    try {
      const res = await recordCustomerPayment({
        customer_id: selectedCustomer.id,
        customer_name: selectedCustomer.name,
        customer_phone: selectedCustomer.phone || '',
        amount: num,
        date: date || today(),
        payment_method: paymentMethod,
        reference: reference.trim(),
        note: note.trim() || 'Payment received against credit'
      });

      if (res.error) {
        toast(res.error, 'error');
      } else {
        toast(`₹${num.toLocaleString('en-IN')} payment recorded from ${selectedCustomer.name}!`, 'success');
        onSaved?.();
        onClose();
      }
    } catch (err) {
      toast(err.message || 'Failed to record payment', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} maxWidth="540px">
      <div
        ref={formRef}
        onKeyDown={(e) => handleLinearFormKeyDown(e, formRef.current, { onSubmit: handleSave })}
        className="modal-inner-flex"
      >
        {/* Header */}
        <ModalHeader
          icon={<Wallet size={20} strokeWidth={2.2} />}
          title="Receive Customer Payment"
          subtitle="Record money received against credit sales to clear khata balance"
          onClose={onClose}
        />

        {/* Modal Body */}
        <ModalBody style={{ gap: 14 }}>
          {/* Customer Combobox (Active Keyboard Typing & Search) */}
          <Combobox
            label="Select Customer"
            required
            placeholder="Type customer name or mobile number…"
            value={customerId}
            onChange={val => handleSelectCustomer(val)}
            options={(customers || []).map(c => {
              const due = getCustomerDue(c);
              return {
                value: c.id,
                label: c.name,
                sublabel: c.phone ? `Mobile: ${formatPhone(c.phone)} · Due: ${fmt(due)}` : `Due: ${fmt(due)}`,
                badge: <Badge v={due > 0 ? 'red' : 'grn'}>{due > 0 ? `Due: ${fmt(due)}` : 'Cleared'}</Badge>
              };
            })}
          />

          {/* Selected Customer Outstanding Card */}
          {selectedCustomer && (() => {
            const due = getCustomerDue(selectedCustomer);
            return (
              <div style={{
                background: 'var(--surf2)',
                padding: '12px 14px',
                borderRadius: 'var(--r-sm)',
                border: '1px solid var(--bor)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--tx)' }}>{selectedCustomer.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--tx2)' }}>{selectedCustomer.phone ? formatPhone(selectedCustomer.phone) : 'No phone registered'}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                    Total Outstanding Due
                  </div>
                  <div className="num-mono" style={{ fontSize: 17, fontWeight: 800, color: due > 0 ? 'var(--red)' : 'var(--grn)' }}>
                    {fmt(due)}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Amount Input */}
          <div>
            <Field label="Amount Received (₹)" required>
              <div style={{ position: 'relative' }}>
                <span style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 20,
                  fontWeight: 800,
                  color: 'var(--grn)'
                }}>
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="input"
                  style={{
                    paddingLeft: 34,
                    fontSize: 20,
                    fontWeight: 800,
                    fontFamily: 'var(--ffm)',
                    color: 'var(--grn)',
                  }}
                />
              </div>
            </Field>
            {selectedCustomer && getCustomerDue(selectedCustomer) > 0 && (
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11, padding: '2px 8px', color: 'var(--acc)', fontWeight: 700 }}
                  onClick={() => setAmount(String(getCustomerDue(selectedCustomer)))}
                >
                  Pay Full Balance: {fmt(getCustomerDue(selectedCustomer))}
                </button>
              </div>
            )}
          </div>

          {/* Payment Mode Pills */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx2)', display: 'block', marginBottom: 6 }}>
              Payment Mode (Tender)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {[
                ['cash', 'Cash'],
                ['upi', 'UPI / QR'],
                ['bank', 'Bank Transfer']
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPaymentMethod(k)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--r-sm)',
                    border: `1.5px solid ${paymentMethod === k ? 'var(--grn)' : 'var(--bor)'}`,
                    background: paymentMethod === k ? 'var(--gnb)' : 'var(--surf2)',
                    color: paymentMethod === k ? 'var(--grn)' : 'var(--tx2)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 120ms ease'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Date & Reference */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Payment Date">
              <Input
                type="date"
                icon={<Calendar size={14} />}
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </Field>
            <Field label="Reference / UTR / Note (Optional)">
              <Input
                placeholder="e.g. UTR or remarks"
                value={reference}
                onChange={e => {
                  setReference(e.target.value);
                  setNote(e.target.value);
                }}
              />
            </Field>
          </div>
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
            loading={busy}
            onClick={handleSave}
            icon={<Check size={14} />}
            style={{ background: 'var(--grn)', borderColor: 'var(--grn)', color: '#fff', fontWeight: 600 }}
          >
            Record Payment
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
