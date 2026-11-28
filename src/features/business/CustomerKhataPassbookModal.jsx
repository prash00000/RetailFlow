import { useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Badge, Num } from '../../components/ui/index.jsx';
import { fmt, fmtDate, formatPhone, calculateCustomerLedger } from '../../engine/calc.js';
import { Plus, ArrowDownLeft, Share2, Phone } from 'lucide-react';

export default function CustomerKhataPassbookModal({
  isOpen,
  onClose,
  customer,
  onOpenCreditBill,
  onOpenReceivePayment
}) {
  const { invoices, payments, credit_notes, firm } = useStore();

  // Compile full chronological passbook ledger for this customer with unified calculation
  const { entries: ledgerEntries, totalDebit, totalCredit, balance: outstanding } = useMemo(() => {
    return calculateCustomerLedger(customer, invoices, payments, credit_notes);
  }, [customer, invoices, payments, credit_notes]);

  if (!isOpen || !customer) return null;

  // WhatsApp reminder message
  const handleWhatsApp = () => {
    const storeName = firm?.firm_name || 'RetailFlow Store';
    const upiId = firm?.upi_id || '';
    const phone = (customer.phone || '').replace(/\D/g, '');

    let text = `*Khata Statement*\n`;
    text += `Store: *${storeName}*\n`;
    text += `Customer: *${customer.name}*\n`;
    text += `Date: *${new Date().toLocaleDateString('en-IN')}*\n`;
    text += `--------------------------------\n`;
    text += `Total Credit Given: ₹${totalDebit.toLocaleString('en-IN')}\n`;
    text += `Total Received: ₹${totalCredit.toLocaleString('en-IN')}\n`;
    text += `*Net Due: ₹${outstanding.toLocaleString('en-IN')}*\n`;
    text += `--------------------------------\n`;
    if (upiId && outstanding > 0) {
      text += `Please pay the pending balance via UPI:\n`;
      text += `UPI ID: *${upiId}*\n`;
      text += `Pay Link: upi://pay?pa=${upiId}&pn=${encodeURIComponent(storeName)}&am=${outstanding}&cu=INR\n\n`;
    }
    text += `Thank you!`;

    const url = phone
      ? `https://wa.me/91${phone.slice(-10)}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  const initial = customer.name?.[0]?.toUpperCase() || 'C';

  return (
    <Modal onClose={onClose} maxWidth="720px">
      <div className="modal-inner-flex">
        {/* Customer Header */}
        <ModalHeader
          icon={
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {initial}
            </div>
          }
          title={customer.name}
          subtitle={
            customer.phone ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Phone size={11} /> {formatPhone(customer.phone)} · Customer Khata Passbook
              </span>
            ) : 'Customer Khata Passbook'
          }
          badge={
            <Badge v={outstanding > 0 ? 'red' : 'grn'} dot>
              {outstanding > 0 ? 'Dues Pending' : 'Nil Dues (Cleared)'}
            </Badge>
          }
          onClose={onClose}
        />

        {/* Modal Body */}
        <ModalBody style={{ gap: 14 }}>
          {/* Khata Summary Bento */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 12,
            background: 'var(--surf2)',
            padding: '14px 16px',
            borderRadius: 'var(--r-sm)',
            border: '1px solid var(--bor)'
          }}>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                Total Credit Given
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--red)', marginTop: 2 }}>
                <Num value={totalDebit} currency />
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                Total Received
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--grn)', marginTop: 2 }}>
                <Num value={totalCredit} currency />
              </div>
            </div>
            <div style={{ borderLeft: '1px solid var(--bor)', paddingLeft: 14 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                Net Balance Due
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: outstanding > 0 ? 'var(--red)' : 'var(--grn)', marginTop: 2 }}>
                <Num value={outstanding} currency />
              </div>
            </div>
          </div>

          {/* Quick Action Bar */}
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn
              v="pri"
              sz="sm"
              icon={<Plus size={14} />}
              onClick={() => {
                onClose();
                onOpenCreditBill?.(customer.id);
              }}
              style={{ background: 'var(--red)', borderColor: 'var(--red)', flex: 1, justifyContent: 'center' }}
            >
              + Credit Bill
            </Btn>

            <Btn
              v="pri"
              sz="sm"
              icon={<ArrowDownLeft size={14} />}
              onClick={() => {
                onClose();
                onOpenReceivePayment?.(customer.id);
              }}
              style={{ background: 'var(--grn)', borderColor: 'var(--grn)', flex: 1, justifyContent: 'center' }}
            >
              + Receive Payment
            </Btn>

            <Btn
              v="ghost"
              sz="sm"
              icon={<Share2 size={14} />}
              onClick={handleWhatsApp}
              style={{ padding: '0 12px' }}
              title="Send statement via WhatsApp"
            >
              WhatsApp
            </Btn>
          </div>

          {/* Ledger Transaction History */}
          <div style={{ border: '1px solid var(--bor)', borderRadius: 'var(--r-sm)', overflow: 'hidden', background: 'var(--surf)' }}>
            <div style={{ padding: '10px 14px', background: 'var(--surf2)', borderBottom: '1px solid var(--bor)', fontWeight: 700, fontSize: 12 }}>
              Customer Passbook Ledger ({ledgerEntries.length} entries)
            </div>
            {ledgerEntries.length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--tx3)' }}>
                No transactions recorded for this customer yet.
              </div>
            ) : (
              <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                <table className="tbl-fintech" style={{ width: '100%', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '8px 10px' }}>Date</th>
                      <th style={{ padding: '8px 10px' }}>Details</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right' }}>Given</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right' }}>Received</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right' }}>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerEntries.map(e => (
                      <tr key={e.id}>
                        <td style={{ padding: '8px 10px', color: 'var(--tx2)' }}>{fmtDate(e.date)}</td>
                        <td style={{ padding: '8px 10px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--tx)' }}>{e.desc}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>
                            {e.ref}
                          </div>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: e.type === 'debit' ? 'var(--red)' : 'var(--tx3)' }} className="num-mono">
                          {e.type === 'debit' ? fmt(e.amount) : '—'}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: e.type === 'credit' ? 'var(--grn)' : 'var(--tx3)' }} className="num-mono">
                          {e.type === 'credit' ? fmt(e.amount) : '—'}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: e.balance > 0 ? 'var(--red)' : (e.balance < 0 ? 'var(--acc)' : 'var(--grn)') }} className="num-mono">
                          {e.balance > 0 ? `${fmt(e.balance)} Dr` : (e.balance < 0 ? `${fmt(Math.abs(e.balance))} Cr (Adv)` : '₹0.00')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ModalBody>

        {/* Modal Footer */}
        <ModalFooter>
          <div style={{ fontSize: 12, fontWeight: 700, color: outstanding > 0 ? 'var(--red)' : 'var(--grn)' }}>
            {outstanding > 0 ? `Total Due from ${customer.name}: ${fmt(outstanding)}` : 'Customer account is fully settled'}
          </div>
          <Btn v="ghost" sz="md" onClick={onClose}>
            Close
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
