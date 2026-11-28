import { fmt, fmtDate, r2, amountToWordsIndian, formatPhone, calcItem } from '../../engine/calc.js';
import { resolveFirmTaxProfile } from '../../engine/gst.js';

export default function A4TaxInvoice({ inv, firm }) {
  if (!inv) return null;

  const isIGST = Boolean(inv.is_igst);
  const items = inv.items || [];
  const words = amountToWordsIndian(inv.total);

  const taxProfile = resolveFirmTaxProfile(firm);
  const isRegistered = taxProfile.isRegistered;
  const isComposition = taxProfile.isComposition || inv.is_composition;
  const docTitle = !isRegistered || isComposition ? 'BILL OF SUPPLY' : 'TAX INVOICE';
  const docSubtitle = isComposition
    ? '(Composition taxable person, not eligible to collect tax on supplies)'
    : !isRegistered
    ? '(Commercial Retail Bill - Below GST Threshold)'
    : '(Original for Recipient)';

  // 2-digit GST state code from GSTIN or state lookup
  const stateCode = firm?.gstin?.slice(0, 2) || '';
  const placeOfSupply = inv.place_of_supply || firm?.state || '—';
  const displayPOS = stateCode ? `${stateCode} - ${placeOfSupply}` : placeOfSupply;

  const computedSub = r2(Number(inv.total_taxable || 0) + Number(inv.gst_amount || 0) + Number(inv.extra_charges || 0) - Number(inv.inv_discount || 0));
  const roundOffAmt = inv.round_off !== undefined ? Number(inv.round_off) : r2(Number(inv.total || 0) - computedSub);

  const effectivePaid = inv.status === 'paid'
    ? (Number(inv.paid_amount || 0) > 0 ? Number(inv.paid_amount) : Number(inv.total || 0))
    : Number(inv.paid_amount || 0);
  const effectiveDue = Math.max(0, r2(Number(inv.total || 0) - effectivePaid));

  return (
    <div className="a4-invoice">
      {/* Document Header */}
      <div className="a4-header">
        <div className="a4-title">{docTitle}</div>
        <div className="a4-subtitle">{docSubtitle}</div>
      </div>

      {/* Seller & Invoice Meta Two-Column Grid */}
      <div className="a4-meta-grid">
        {/* Seller Info Box */}
        <div className="a4-box">
          <div className="a4-box-title">Billed By (Seller)</div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            {firm?.logo && (
              <img
                src={firm.logo}
                alt="Store Logo"
                style={{
                  maxHeight: '52px',
                  maxWidth: '100px',
                  objectFit: 'contain',
                  borderRadius: '3px',
                  border: '1px solid #ddd',
                  padding: '2px',
                  background: '#ffffff',
                  flexShrink: 0
                }}
              />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="a4-firm-name">{firm?.firm_name || 'Retail Enterprise'}</div>
              <div className="a4-text">{firm?.address || 'Store Location'}</div>
              <div className="a4-text"><b>Phone:</b> {firm?.phone || '—'}</div>
              <div className="a4-text"><b>GSTIN:</b> {firm?.gstin || 'Unregistered'}</div>
              <div className="a4-text"><b>State:</b> {firm?.state ? `${stateCode ? stateCode + ' - ' : ''}${firm.state}` : '—'}</div>
            </div>
          </div>
        </div>

        {/* Invoice & Dispatch Meta Box */}
        <div className="a4-box">
          <div className="a4-box-title">Invoice Details</div>
          <table className="a4-meta-table">
            <tbody>
              <tr>
                <td><b>Invoice No:</b></td>
                <td><b>{inv.invoice_no}</b></td>
              </tr>
              <tr>
                <td><b>Invoice Date:</b></td>
                <td>{fmtDate(inv.date)}</td>
              </tr>
              <tr>
                <td><b>Payment Mode:</b></td>
                <td style={{ textTransform: 'capitalize' }}>{inv.payment_method}</td>
              </tr>
              <tr>
                <td><b>Payment Status:</b></td>
                <td style={{
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  color: inv.status === 'paid' ? '#15803d' : inv.status === 'partial' ? '#b45309' : '#b91c1c'
                }}>
                  {inv.status === 'partial' ? 'PARTIALLY PAID' : (inv.status === 'paid' ? 'PAID IN FULL' : (inv.status === 'unpaid' ? 'CREDIT / UNPAID' : inv.status))}
                </td>
              </tr>
              <tr>
                <td><b>Place of Supply:</b></td>
                <td>{displayPOS}</td>
              </tr>
              <tr>
                <td><b>Reverse Charge (RCM):</b></td>
                <td>{inv.is_rcm ? 'Yes' : 'No (Rule 46(p))'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Buyer Info Box */}
      <div className="a4-box" style={{ marginTop: 8 }}>
        <div className="a4-box-title">Billed To (Buyer)</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '13px' }}>{inv.customer_name || 'Walk-in Customer'}</div>
            {inv.customer_address && <div className="a4-text">{inv.customer_address}</div>}
            <div className="a4-text"><b>Mobile:</b> {inv.customer_phone ? formatPhone(inv.customer_phone) : '—'}</div>
            {inv.customer_id && (
              <div className="a4-text" style={{ fontSize: '10px', color: '#555' }}>
                <b>Unique Book ID:</b> {inv.customer_id}
              </div>
            )}
          </div>
          <div>
            <div className="a4-text"><b>Buyer GSTIN:</b> {inv.customer_gstin || 'Unregistered'}</div>
            {inv.ship_to && <div className="a4-text"><b>Shipped To:</b> {inv.ship_to}</div>}
          </div>
        </div>
      </div>

      {/* GST Itemized Table */}
      <table className="a4-items-table" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th style={{ width: '30px' }}>#</th>
            <th>Description of Goods / Services</th>
            <th style={{ width: '65px' }}>HSN</th>
            <th style={{ width: '45px', textAlign: 'center' }}>Qty</th>
            <th style={{ width: '70px', textAlign: 'right' }}>Rate (₹)</th>
            <th style={{ width: '75px', textAlign: 'right' }}>Taxable (₹)</th>
            {!isIGST && (
              <>
                <th style={{ width: '65px', textAlign: 'right' }}>CGST</th>
                <th style={{ width: '65px', textAlign: 'right' }}>SGST</th>
              </>
            )}
            {isIGST && <th style={{ width: '75px', textAlign: 'right' }}>IGST</th>}
            <th style={{ width: '85px', textAlign: 'right' }}>Total (₹)</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => {
            const effectiveWithGst = isRegistered && !isComposition && inv.inv_with_gst !== false;
            const itemCalc = calcItem(it, effectiveWithGst, isIGST, inv.price_mode || 'incl');
            const qty = Number(it.qty || 1);
            const rate = Number(it.rate || 0);
            const disc = Number(it.discount || 0);
            const gstRate = effectiveWithGst ? Number(it.gst_rate || 0) : 0;

            return (
              <tr key={idx}>
                <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                <td>
                  <div style={{ fontWeight: 600 }}>{it.name}</div>
                  {disc > 0 && <div style={{ fontSize: '10px', color: '#059669', fontWeight: 600 }}>Discount: {disc}% off</div>}
                  {it.description ? <div style={{ fontSize: '10px', color: '#555' }}>{it.description}</div> : null}
                </td>
                <td style={{ textAlign: 'center', fontFamily: 'monospace' }}>{it.hsn || '—'}</td>
                <td style={{ textAlign: 'center', fontFamily: 'monospace' }}>{qty} {it.unit || ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{rate.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{itemCalc.taxable.toFixed(2)}</td>
                {!isIGST && (
                  <>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                      {gstRate > 0 ? `${itemCalc.cgst.toFixed(2)} (${gstRate / 2}%)` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                      {gstRate > 0 ? `${itemCalc.sgst.toFixed(2)} (${gstRate / 2}%)` : '—'}
                    </td>
                  </>
                )}
                {isIGST && (
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                    {gstRate > 0 ? `${itemCalc.igst.toFixed(2)} (${gstRate}%)` : '—'}
                  </td>
                )}
                <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>
                  {itemCalc.total.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Summary Calculation Grid */}
      <div className="a4-summary-grid" style={{ marginTop: 8 }}>
        <div className="a4-words-block">
          <div><b>Invoice Amount in Words:</b></div>
          <div style={{ fontStyle: 'italic', marginTop: 4, fontWeight: 600 }}>{words}</div>

          {/* Bank Account Details */}
          {(firm?.bank_name || firm?.account_no || firm?.upi_id || firm?.qr_code_image) && (
            <div className="a4-bank-details" style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '10.5px' }}>Bank &amp; Payment Details:</div>
                {firm?.bank_name && <div>Bank Name: {firm.bank_name}</div>}
                {firm?.account_no && <div>A/c No: {firm.account_no}</div>}
                {firm?.ifsc && <div>IFSC Code: {firm.ifsc}</div>}
                {firm?.upi_id && <div>UPI ID: {firm.upi_id}</div>}
              </div>
              {(firm?.qr_code_image || (firm?.upi_id && effectiveDue > 0)) && (
                <div style={{ textAlign: 'center', flexShrink: 0 }}>
                  <img
                    src={firm.qr_code_image || `https://api.qrserver.com/v1/create-qr-code/?size=90x90&margin=1&data=${encodeURIComponent(`upi://pay?pa=${firm.upi_id}&pn=${encodeURIComponent(firm.firm_name || 'Store')}&am=${effectiveDue.toFixed(2)}&cu=INR`)}`}
                    alt="Payment QR"
                    style={{ width: 68, height: 68, display: 'block', margin: '0 auto', border: '1px solid #ddd', padding: 2, background: '#fff' }}
                  />
                  <span style={{ fontSize: '8px', color: '#555', display: 'block', marginTop: 2 }}>Scan to Pay</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="a4-totals-block">
          <table className="a4-totals-table">
            <tbody>
              <tr>
                <td>Total Taxable Value:</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>₹{Number(inv.total_taxable || 0).toFixed(2)}</td>
              </tr>
              {Number(inv.gst_amount || 0) > 0 && (
                <tr>
                  <td>Total GST Amount:</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>₹{Number(inv.gst_amount || 0).toFixed(2)}</td>
                </tr>
              )}
              {Number(inv.extra_charges || 0) > 0 && (
                <tr>
                  <td>Freight / Delivery:</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>₹{Number(inv.extra_charges || 0).toFixed(2)}</td>
                </tr>
              )}
              {Number(inv.inv_discount || 0) > 0 && (
                <tr>
                  <td>Invoice Discount:</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>-₹{Number(inv.inv_discount || 0).toFixed(2)}</td>
                </tr>
              )}
              {Math.abs(roundOffAmt) > 0.001 && (
                <tr>
                  <td>Round Off (Sec 170):</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                    {roundOffAmt > 0 ? `+₹${roundOffAmt.toFixed(2)}` : `-₹${Math.abs(roundOffAmt).toFixed(2)}`}
                  </td>
                </tr>
              )}
              <tr className="a4-grand-row">
                <td><b>Grand Total:</b></td>
                <td style={{ textAlign: 'right', fontWeight: 800, fontSize: '15px' }}>{fmt(inv.total)}</td>
              </tr>
              <tr style={{ color: '#15803d' }}>
                <td><b>Amount Received / Paid:</b></td>
                <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>
                  ₹{effectivePaid.toFixed(2)}
                </td>
              </tr>
              <tr style={{
                color: effectiveDue > 0 ? '#b91c1c' : '#15803d',
                borderTop: '2px solid #111'
              }}>
                <td><b>Balance Due:</b></td>
                <td style={{ textAlign: 'right', fontWeight: 800, fontSize: '14.5px', fontFamily: 'monospace' }}>
                  {effectiveDue > 0 ? (
                    `₹${effectiveDue.toFixed(2)} (Credit Due)`
                  ) : (
                    `₹0.00 (Fully Paid ✓)`
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Terms & Signatures */}
      <div className="a4-footer-grid" style={{ marginTop: 14 }}>
        <div className="a4-tnc">
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Terms &amp; Conditions:</div>
          <div style={{ fontSize: '10px', color: '#444' }}>
            {firm?.default_tnc || '1. Goods once sold will not be taken back without original bill. 2. All disputes subject to local jurisdiction.'}
          </div>
        </div>
        <div className="a4-signature-box">
          <div style={{ fontSize: '11px', fontWeight: 600 }}>For {firm?.firm_name || 'RetailFlow Store'}</div>
          <div style={{ height: 45 }}></div>
          <div style={{ borderTop: '1px dashed #777', fontSize: '10px', paddingTop: 3 }}>
            Authorized Signatory
          </div>
        </div>
      </div>
    </div>
  );
}
