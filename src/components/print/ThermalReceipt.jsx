import { fmt, fmtDate, r2, formatPhone, calcItem } from '../../engine/calc.js';
import { resolveFirmTaxProfile } from '../../engine/gst.js';

export default function ThermalReceipt({ inv, firm }) {
  if (!inv) return null;

  const upiId = firm?.upi_id || '';
  const storeName = firm?.firm_name || 'Retail Store';
  const totalAmount = Number(inv.total || 0);
  const paidAmount = inv.status === 'paid'
    ? (Number(inv.paid_amount || 0) > 0 ? Number(inv.paid_amount) : totalAmount)
    : Number(inv.paid_amount || 0);
  const balanceDue = Math.max(0, r2(totalAmount - paidAmount));
  const isPartiallyPaid = inv.status === 'partial' || (paidAmount > 0 && balanceDue > 0);
  const isFullyPaid = inv.status === 'paid' || (totalAmount > 0 && balanceDue <= 0);

  const taxProfile = resolveFirmTaxProfile(firm);
  const isRegistered = taxProfile.isRegistered;
  const isComposition = taxProfile.isComposition || inv.is_composition;
  const docTitle = !isRegistered || isComposition ? 'BILL OF SUPPLY' : 'TAX INVOICE';

  const computedSub = r2(Number(inv.total_taxable || 0) + Number(inv.gst_amount || 0) + Number(inv.extra_charges || 0) - Number(inv.inv_discount || 0));
  const roundOffAmt = inv.round_off !== undefined ? Number(inv.round_off) : r2(Number(inv.total || 0) - computedSub);

  // Generate standard NPCI UPI QR string: upi://pay?pa=...&pn=...&am=...&cu=INR
  // For unpaid or partially paid bills, the QR code requests the remaining balance due!
  const upiPayAmount = balanceDue > 0 ? balanceDue : totalAmount;
  const upiUrl = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(storeName)}&am=${upiPayAmount.toFixed(2)}&cu=INR`
    : '';
  const qrImageSrc = upiUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=130x130&margin=2&data=${encodeURIComponent(upiUrl)}`
    : '';

  const tenderLabel = {
    cash: 'Cash',
    online: 'UPI / Online',
    upi: 'UPI / Online',
    credit: 'Store Credit / Khata',
    card: 'Card'
  }[inv.payment_method?.toLowerCase()] || inv.payment_method?.toUpperCase();

  return (
    <div className="thermal-receipt">
      {/* Store Header */}
      <div className="thermal-header">
        {firm?.logo && (
          <img
            src={firm.logo}
            alt="Store Logo"
            className="thermal-logo"
            style={{
              maxHeight: '44px',
              maxWidth: '140px',
              objectFit: 'contain',
              margin: '0 auto 6px',
              display: 'block'
            }}
          />
        )}
        <div className="thermal-store-name">{storeName}</div>
        <div style={{ fontSize: '10.5px', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#333', marginTop: 1 }}>
          {docTitle}
        </div>
        {isComposition && (
          <div style={{ fontSize: '8.5px', fontWeight: 700, color: '#444', textAlign: 'center', lineHeight: 1.25, marginTop: 2, textTransform: 'uppercase' }}>
            Composition taxable person, not eligible to collect tax on supplies
          </div>
        )}
        {inv.is_rcm && (
          <div style={{ fontSize: '8.5px', fontWeight: 700, color: '#b45309', textAlign: 'center', marginTop: 2 }}>
            Whether tax is payable on Reverse Charge: YES
          </div>
        )}
        {firm?.address && <div className="thermal-sub">{firm.address}</div>}
        {firm?.phone && <div className="thermal-sub">Mob: {firm.phone}</div>}
        {firm?.gstin && <div className="thermal-sub">GSTIN: {firm.gstin}</div>}
      </div>

      <div className="thermal-divider-double" />

      {/* Bill Meta */}
      <div className="thermal-meta-grid">
        <div><b>Bill No:</b> {inv.invoice_no}</div>
        <div style={{ textAlign: 'right' }}><b>Date:</b> {fmtDate(inv.date)}</div>
        <div><b>Customer:</b> {inv.customer_name || 'Walk-in Customer'}</div>
        {inv.customer_phone && <div style={{ textAlign: 'right' }}><b>Mob / ID:</b> {formatPhone(inv.customer_phone)}</div>}
        {inv.customer_gstin && <div style={{ gridColumn: 'span 2' }}><b>GSTIN:</b> {inv.customer_gstin}</div>}
        <div style={{ fontSize: '9px', color: '#555' }}>RCM: {inv.is_rcm ? 'Yes' : 'No'}</div>
        <div style={{ fontSize: '9px', color: '#555', textAlign: 'right' }}>POS: {inv.place_of_supply || firm?.state || 'Local'}</div>
      </div>

      <div className="thermal-divider" />

      {/* Items Table */}
      <table className="thermal-table">
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Item</th>
            <th style={{ textAlign: 'center' }}>Qty</th>
            <th style={{ textAlign: 'right' }}>Rate</th>
            <th style={{ textAlign: 'right' }}>Amt</th>
          </tr>
        </thead>
        <tbody>
          {(inv.items || []).map((it, idx) => {
            const effectiveWithGst = isRegistered && !isComposition && inv.inv_with_gst !== false;
            const itemCalc = calcItem(it, effectiveWithGst, false, inv.price_mode || 'incl');
            return (
              <tr key={idx}>
                <td style={{ textAlign: 'left', fontWeight: 600 }}>
                  {it.name}
                  {Number(it.discount || 0) > 0 && <span style={{ fontSize: '9px', display: 'block', color: '#059669' }}>Disc: {it.discount}% off</span>}
                  {it.hsn ? <span style={{ fontSize: '9px', display: 'block', color: '#555' }}>HSN: {it.hsn}</span> : null}
                </td>
                <td style={{ textAlign: 'center' }}>{it.qty}</td>
                <td style={{ textAlign: 'right' }}>{Number(it.rate || 0).toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{itemCalc.total.toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="thermal-divider" />

      {/* Totals Breakdown */}
      <div className="thermal-summary">
        {Number(inv.total_taxable || 0) > 0 && (
          <div className="thermal-summary-row">
            <span>Taxable Value:</span>
            <span>₹{Number(inv.total_taxable || 0).toFixed(2)}</span>
          </div>
        )}
        {Number(inv.gst_amount || 0) > 0 && (
          <div className="thermal-summary-row">
            <span>GST Amount:</span>
            <span>₹{Number(inv.gst_amount || 0).toFixed(2)}</span>
          </div>
        )}
        {Number(inv.extra_charges || 0) > 0 && (
          <div className="thermal-summary-row">
            <span>Freight / Other:</span>
            <span>₹{Number(inv.extra_charges || 0).toFixed(2)}</span>
          </div>
        )}
        {Number(inv.inv_discount || 0) > 0 && (
          <div className="thermal-summary-row">
            <span>Discount:</span>
            <span>-₹{Number(inv.inv_discount || 0).toFixed(2)}</span>
          </div>
        )}
        {Math.abs(roundOffAmt) > 0.001 && (
          <div className="thermal-summary-row">
            <span>Round Off (Sec 170):</span>
            <span>{roundOffAmt > 0 ? `+₹${roundOffAmt.toFixed(2)}` : `-₹${Math.abs(roundOffAmt).toFixed(2)}`}</span>
          </div>
        )}

        <div className="thermal-grand-total">
          <span>NET TOTAL:</span>
          <span>{fmt(inv.total)}</span>
        </div>

        {/* Payment Received & Balance Due breakdown - Always shown for audit trail */}
        <div style={{ marginTop: 5, paddingTop: 4, borderTop: '1px dashed #666' }}>
          <div className="thermal-summary-row" style={{ fontWeight: 700, color: '#15803d' }}>
            <span>AMOUNT PAID:</span>
            <span>₹{paidAmount.toFixed(2)}</span>
          </div>
          <div className="thermal-summary-row" style={{ fontWeight: 900, fontSize: '13px', color: balanceDue > 0 ? '#b91c1c' : '#15803d', marginTop: 2 }}>
            <span>BALANCE DUE:</span>
            <span>{balanceDue > 0 ? `₹${balanceDue.toFixed(2)}` : '₹0.00 (FULLY PAID ✓)'}</span>
          </div>
        </div>
      </div>

      <div className="thermal-divider" />

      {/* Payment Tender & Status */}
      <div className="thermal-tender-row">
        <span>Payment Mode: <b>{tenderLabel}</b></span>
        <span
          className="thermal-status-tag"
          style={{
            fontWeight: 800,
            padding: '2px 6px',
            borderRadius: '3px',
            fontSize: '9.5px',
            letterSpacing: '0.04em',
            border: '1px solid',
            borderColor: isFullyPaid ? '#15803d' : isPartiallyPaid ? '#b45309' : '#b91c1c',
            color: isFullyPaid ? '#15803d' : isPartiallyPaid ? '#b45309' : '#b91c1c',
            background: isFullyPaid ? '#dcfce7' : isPartiallyPaid ? '#fef3c7' : '#fee2e2'
          }}
        >
          [{isPartiallyPaid ? 'PARTIALLY PAID' : isFullyPaid ? 'PAID' : inv.status?.toUpperCase()}]
        </span>
      </div>

      {/* Dynamic Scan & Pay UPI QR Code or Custom Standee QR */}
      {((firm?.qr_code_image) || (upiId && qrImageSrc)) && !isFullyPaid && balanceDue > 0 && (
        <div className="thermal-qr-box">
          <div style={{ fontSize: '10px', fontWeight: 800, marginBottom: 2 }}>
            SCAN TO PAY BALANCE DUE: ₹{balanceDue.toFixed(2)}
          </div>
          <div style={{ fontSize: '8.5px', color: '#555', marginBottom: 4 }}>
            Via Any UPI App (GPay / PhonePe / Paytm / BHIM)
          </div>
          <img
            src={firm?.qr_code_image || qrImageSrc}
            alt="UPI QR Code"
            style={{ width: 110, height: 110, margin: '0 auto', display: 'block', objectFit: 'contain' }}
          />
          {upiId && <div style={{ fontSize: '9px', fontFamily: 'monospace', color: '#444', marginTop: 3 }}>{upiId}</div>}
        </div>
      )}

      {/* Footer Notes */}
      <div className="thermal-footer">
        <div>{firm?.default_notes || 'Thank you for shopping with us!'}</div>
        <div style={{ fontSize: '8px', color: '#777', marginTop: 4 }}>Powered by RetailFlow</div>
      </div>
    </div>
  );
}
