import { useState, useEffect, useCallback, useMemo } from 'react';
import ThermalReceipt from './ThermalReceipt.jsx';
import A4TaxInvoice from './A4TaxInvoice.jsx';
import { Btn } from '../ui/index.jsx';
import {
  Printer,
  Receipt,
  FileText,
  CheckCircle2,
  Ban,
  Wallet,
  X,
  Copy,
  Check,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CreditCard,
  QrCode,
  Banknote,
  ArrowRight
} from 'lucide-react';
import { fmt, fmtDate, r2, today, calcItem } from '../../engine/calc.js';
import { useStore } from '../../store/index.js';
import { getBusinessType } from '../../lib/constants.js';
import { resolveFirmTaxProfile } from '../../engine/gst.js';
import { sendWhatsAppMessage } from '../../lib/whatsapp.js';
import { toast } from 'sonner';

// Official Crisp SVG WhatsApp Icon
function WhatsAppIcon({ size = 15, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} style={{ flexShrink: 0 }}>
      <path d="M17.472 14.382c-.301-.15-1.78-.878-2.056-.978-.276-.101-.477-.15-.678.15-.2.301-.777.978-.953 1.18-.175.201-.351.226-.652.075-.301-.151-1.272-.469-2.423-1.496-.895-.799-1.5-1.786-1.676-2.087-.176-.301-.019-.464.132-.614.136-.135.301-.351.452-.527.15-.175.2-.301.3-.502.1-.2.05-.376-.025-.526-.075-.15-.678-1.631-.929-2.233-.244-.587-.493-.507-.678-.517-.175-.01-.376-.01-.577-.01-.201 0-.527.075-.803.376-.276.301-1.054 1.03-1.054 2.511s1.079 2.912 1.23 3.113c.15.201 2.123 3.242 5.143 4.547.718.31 1.279.496 1.716.635.722.23 1.379.197 1.898.12.578-.087 1.78-.727 2.031-1.43.251-.703.251-1.305.176-1.43-.075-.126-.276-.201-.577-.352zM12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2.054 22l4.974-1.306A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.003c-1.628 0-3.14-.504-4.394-1.365l-.315-.215-3.262.856.871-3.178-.236-.339A8.006 8.006 0 014 12c0-4.411 3.589-8 8-8s8 3.589 8 8-3.589 8.003-8 8.003z"/>
    </svg>
  );
}

export default function PrintBillContainer({
  inv,
  firm,
  onClose,
  meta,
  onMarkPaid,
  onVoid,
  onRecordPayment,
  isBusy,
}) {
  const bType = getBusinessType(firm?.business_nature);
  const [format, setFormat] = useState(bType.defaultPrint || 'thermal'); // 'thermal' | 'a4'
  const [zoom, setZoom] = useState(1);
  const [showPayInput, setShowPayInput] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash'); // 'cash' | 'upi' | 'card'
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedInvoiceNo, setCopiedInvoiceNo] = useState(false);
  
  // WhatsApp States
  const [showWhatsAppPrompt, setShowWhatsAppPrompt] = useState(false);
  const [customWhatsAppPhone, setCustomWhatsAppPhone] = useState(inv?.customer_phone || '');

  const storeInvoices = useStore(s => s.invoices);
  const liveInv = (storeInvoices || []).find(i => i.id === inv?.id) || inv;

  const { totalAmt, paidAmt, dueAmt, isFullyPaid, isPartial } = useMemo(() => {
    if (!liveInv) return { totalAmt: 0, paidAmt: 0, dueAmt: 0, isFullyPaid: false, isPartial: false };

    // 1. Calculate sum from line items as resilient fallback
    const items = Array.isArray(liveInv.items) ? liveInv.items : [];
    const computedItemsSum = items.reduce((sum, it) => {
      const qty = Number(it.qty || 1);
      const rate = Number(it.rate ?? it.price ?? it.mrp ?? it.selling_price ?? 0);
      const lineTotal = it.total !== undefined && Number(it.total) > 0
        ? Number(it.total)
        : (rate * qty);
      return sum + lineTotal;
    }, 0);

    // 2. Resolve total amount across all possible schema fields
    const rawTotal = Number(
      liveInv.total ??
      liveInv.grand_total ??
      liveInv.total_amount ??
      liveInv.net_total ??
      liveInv.amount ??
      0
    );

    const total = rawTotal > 0 ? rawTotal : r2(computedItemsSum);

    // 3. Resolve paid amount
    const rawPaid = Number(
      liveInv.paid_amount ??
      liveInv.received_amount ??
      liveInv.paid_amt ??
      liveInv.paid ??
      0
    );

    // 4. Resolve due balance
    const rawDue = Number(
      liveInv.balance_due ??
      liveInv.due_amt ??
      liveInv.due ??
      0
    );

    const isStatusPaid = liveInv.status === 'paid' || liveInv.payment_status === 'paid';

    let paid = rawPaid;
    if (isStatusPaid) {
      paid = rawPaid > 0 ? rawPaid : total;
    }

    let due = rawDue;
    if (due <= 0 && !isStatusPaid) {
      due = Math.max(0, r2(total - paid));
    }
    if (isStatusPaid) {
      due = 0;
    }

    const fullyPaid = isStatusPaid || (total > 0 && due <= 0);
    const partial = liveInv.status === 'partial' || (paid > 0 && due > 0);

    return { totalAmt: total, paidAmt: paid, dueAmt: due, isFullyPaid: fullyPaid, isPartial: partial };
  }, [liveInv]);

  const taxProfile = resolveFirmTaxProfile(firm);
  const isComposition = taxProfile.isComposition || liveInv?.is_composition;
  const isUnregistered = !taxProfile.isRegistered;
  const docTitle = isComposition || isUnregistered ? 'BILL OF SUPPLY' : 'TAX INVOICE';

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  // Format WhatsApp Share Text with itemized details and complete GST charges breakdown
  const shareText = useMemo(() => {
    if (!liveInv) return '';
    const items = Array.isArray(liveInv.items) ? liveInv.items : [];
    const isTaxInvoice = !isComposition && !isUnregistered;
    const isIGST = Boolean(liveInv.is_igst);

    const itemsList = items
      .filter(it => it.name || it.rate || it.mrp || it.price)
      .map(it => {
        const qty = Number(it.qty || 1);
        const rate = Number(it.rate ?? it.price ?? it.mrp ?? it.selling_price ?? 0);
        const lineTotal = it.total !== undefined && Number(it.total) > 0
          ? Number(it.total)
          : (rate * qty);
        const unit = it.unit ? ` ${it.unit}` : '';
        const gstBadge = (isTaxInvoice && Number(it.gst_rate) > 0) ? ` [GST ${it.gst_rate}%]` : '';
        return `• ${it.name || 'Item'} x ${qty}${unit} = ${fmt(lineTotal)}${gstBadge}`;
      })
      .join('\n');

    // Taxable and GST charges resolution
    let resolvedTaxable = Number(liveInv.total_taxable ?? liveInv.taxable_total ?? 0);
    let resolvedGST = Number(liveInv.gst_amount ?? liveInv.total_gst ?? liveInv.tax_amount ?? 0);
    let resolvedCGST = Number(liveInv.cgst_amount ?? liveInv.cgst ?? 0);
    let resolvedSGST = Number(liveInv.sgst_amount ?? liveInv.sgst ?? 0);
    let resolvedIGST = Number(liveInv.igst_amount ?? liveInv.igst ?? 0);

    // Dynamic item-level computation if missing on invoice record
    if (isTaxInvoice && (resolvedTaxable <= 0 || (resolvedGST <= 0 && items.some(it => Number(it.gst_rate) > 0)))) {
      let calcTaxable = 0;
      let calcGST = 0;
      let calcCGST = 0;
      let calcSGST = 0;
      let calcIGST = 0;

      items.forEach(it => {
        const c = calcItem(it, true, isIGST, liveInv.price_mode || 'incl');
        calcTaxable = r2(calcTaxable + (c.taxable || 0));
        calcGST = r2(calcGST + (c.gstAmt || 0));
        calcCGST = r2(calcCGST + (c.cgst || 0));
        calcSGST = r2(calcSGST + (c.sgst || 0));
        calcIGST = r2(calcIGST + (c.igst || 0));
      });

      if (resolvedTaxable <= 0) resolvedTaxable = calcTaxable;
      if (resolvedGST <= 0) resolvedGST = calcGST;
      if (resolvedCGST <= 0 && !isIGST) resolvedCGST = calcCGST;
      if (resolvedSGST <= 0 && !isIGST) resolvedSGST = calcSGST;
      if (resolvedIGST <= 0 && isIGST) resolvedIGST = calcIGST;
    }

    if (resolvedGST > 0) {
      if (isIGST) {
        if (resolvedIGST <= 0) resolvedIGST = resolvedGST;
      } else {
        if (resolvedCGST <= 0 && resolvedSGST <= 0) {
          resolvedCGST = r2(resolvedGST / 2);
          resolvedSGST = r2(resolvedGST - resolvedCGST);
        }
      }
    }

    const extraCharges = Number(liveInv.extra_charges || 0);
    const invDiscount = Number(liveInv.inv_discount || 0);
    const roundOffAmt = liveInv.round_off !== undefined
      ? Number(liveInv.round_off)
      : r2(totalAmt - (resolvedTaxable + resolvedGST + extraCharges - invDiscount));

    const tenderLabel = {
      cash: 'Cash',
      online: 'UPI / Online',
      upi: 'UPI / Online',
      credit: 'Store Credit / Khata',
      card: 'Card'
    }[liveInv.payment_method?.toLowerCase()] || (liveInv.payment_method ? liveInv.payment_method.toUpperCase() : '');

    // GST & Charges breakdown block
    let taxChargesBlock = '';
    if (isTaxInvoice && (resolvedTaxable > 0 || resolvedGST > 0 || extraCharges > 0 || invDiscount > 0)) {
      const taxLines = [];
      if (resolvedTaxable > 0) taxLines.push(`Taxable Value: ${fmt(resolvedTaxable)}`);
      if (resolvedGST > 0) {
        if (isIGST) {
          taxLines.push(`IGST: ${fmt(resolvedIGST)}`);
        } else {
          taxLines.push(`CGST: ${fmt(resolvedCGST)}`);
          taxLines.push(`SGST: ${fmt(resolvedSGST)}`);
        }
        taxLines.push(`Total GST Tax: ${fmt(resolvedGST)}`);
      }
      if (extraCharges > 0) taxLines.push(`Freight / Charges: ${fmt(extraCharges)}`);
      if (invDiscount > 0) taxLines.push(`Invoice Discount: -${fmt(invDiscount)}`);
      if (Math.abs(roundOffAmt) > 0.001) {
        taxLines.push(`Round Off: ${roundOffAmt > 0 ? '+' : ''}${fmt(roundOffAmt)}`);
      }
      taxChargesBlock = `*Tax & Charges (GST):*\n${taxLines.join('\n')}\n━━━━━━━━━━━━━━━━━━━━\n`;
    } else if (isComposition) {
      taxChargesBlock = `_(Composition taxable person, not eligible to collect tax on supplies)_\n━━━━━━━━━━━━━━━━━━━━\n`;
    }

    const upiNotice = (dueAmt > 0 && firm?.upi_id)
      ? `Pay via UPI: ${firm.upi_id}\n`
      : '';

    return `*${firm?.firm_name || 'RetailFlow Store'}*
${firm?.gstin ? `GSTIN: ${firm.gstin}\n` : ''}*${docTitle}* #${liveInv.invoice_no || liveInv.id || 'BILL'}
Date: ${fmtDate(liveInv.date || today())}
Customer: ${liveInv.customer_name || 'Valued Customer'}${liveInv.customer_gstin ? `\nBuyer GSTIN: ${liveInv.customer_gstin}` : ''}
━━━━━━━━━━━━━━━━━━━━
${itemsList ? `*Items:*\n${itemsList}\n━━━━━━━━━━━━━━━━━━━━\n` : ''}${taxChargesBlock}Total Amount: *${fmt(totalAmt)}*
Amount Paid: ${fmt(paidAmt)}
Balance Due: *${dueAmt > 0 ? fmt(dueAmt) : '₹0.00 (Fully Paid ✓)'}*
Status: *${isFullyPaid ? 'PAID IN FULL ✓' : isPartial ? 'PARTIALLY PAID' : 'UNPAID / CREDIT'}*
${tenderLabel ? `Payment Mode: ${tenderLabel}\n` : ''}${upiNotice}━━━━━━━━━━━━━━━━━━━━
Thank you for your business!`;
  }, [liveInv, firm?.firm_name, firm?.gstin, firm?.upi_id, docTitle, totalAmt, paidAmt, dueAmt, isFullyPaid, isPartial, isComposition, isUnregistered]);

  // Generates wa.me URL
  const getWhatsAppUrl = useCallback((targetPhone) => {
    const digits = (targetPhone || '').replace(/\D/g, '');
    const cleanNumber = digits.length === 10 ? '91' + digits : (digits.length > 10 ? digits : '');
    if (cleanNumber) {
      return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(shareText)}`;
    }
    return `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  }, [shareText]);

  // Handle WhatsApp Button Click (Embedded 1-Click Direct or Web Link Fallback)
  const handleWhatsAppClick = useCallback(async () => {
    const cleanPhone = (liveInv.customer_phone || '').replace(/\D/g, '');
    if (cleanPhone.length >= 10) {
      try {
        const res = await sendWhatsAppMessage({ phone: cleanPhone, text: shareText });
        if (res.method === 'direct') {
          toast.success(`Bill sent directly to +91 ${cleanPhone.slice(-10)} via WhatsApp! ✓`);
        } else {
          toast.success(`Opening WhatsApp for +91 ${cleanPhone.slice(-10)}…`);
        }
      } catch (err) {
        toast.error(err.message || 'Failed to send WhatsApp message');
      }
    } else {
      setShowWhatsAppPrompt(prev => !prev);
    }
  }, [liveInv.customer_phone, shareText]);

  // Send WhatsApp to custom typed number
  const handleSendCustomWhatsApp = async () => {
    const digits = customWhatsAppPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return;
    }
    setShowWhatsAppPrompt(false);
    try {
      const res = await sendWhatsAppMessage({ phone: digits, text: shareText });
      if (res.method === 'direct') {
        toast.success(`Bill sent directly to +91 ${digits.slice(-10)} via WhatsApp! ✓`);
      } else {
        toast.success(`Opening WhatsApp for +91 ${digits.slice(-10)}…`);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to send WhatsApp message');
    }
  };

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handlePrint();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handlePrint();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setFormat('thermal');
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setFormat('a4');
      } else if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        handleWhatsAppClick();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrint, handleWhatsAppClick]);

  if (!liveInv) return null;

  const handleCopyInvoiceNo = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(liveInv.invoice_no);
    setCopiedInvoiceNo(true);
    toast.success(`Invoice #${liveInv.invoice_no} copied to clipboard`);
    setTimeout(() => setCopiedInvoiceNo(false), 1800);
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(shareText);
    setCopiedSummary(true);
    toast.success('Bill breakdown text copied to clipboard');
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const handleQuickPayFullDue = () => {
    setPayAmount(dueAmt.toFixed(2));
  };

  const handleExecutePayment = () => {
    if (!payAmount || Number(payAmount) <= 0) {
      toast.error('Please enter a valid payment amount');
      return;
    }
    onRecordPayment(payAmount, payMethod);
    setShowPayInput(false);
    setPayAmount('');
  };

  return (
    <div className="print-modal-layout" data-format={format}>
      {/* ── Decluttered Modern Header ─────────────────────────────── */}
      <div className="print-modal-header no-print" style={{ padding: '12px 18px', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          {/* Identity & Badges */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--acb)',
                color: 'var(--acc)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {format === 'thermal' ? <Receipt size={17} /> : <FileText size={17} />}
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--tx)' }}>
                  Bill #{liveInv.invoice_no}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInvoiceNo}
                  className="btn btn-ghost"
                  style={{ width: 22, height: 22, padding: 0 }}
                  title="Copy Invoice Number"
                >
                  {copiedInvoiceNo ? <Check size={12} style={{ color: 'var(--grn)' }} /> : <Copy size={12} />}
                </button>
                <span className={`print-doc-pill ${isComposition || isUnregistered ? 'composition' : 'tax-invoice'}`}>
                  {docTitle}
                </span>
                <span className={`print-status-pill ${isFullyPaid ? 'status-paid' : isPartial ? 'status-partial' : 'status-unpaid'}`}>
                  <span className="print-status-dot" />
                  {isFullyPaid ? 'Paid in Full' : isPartial ? `Due ${fmt(dueAmt)}` : `Unpaid ${fmt(dueAmt)}`}
                </span>
              </div>

              <div style={{ fontSize: 11, color: 'var(--tx3)', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                <span>{fmtDate(liveInv.date)}</span>
                <span>•</span>
                <span style={{ color: 'var(--tx)', fontWeight: 600 }}>
                  {liveInv.customer_name || 'Walk-in'}
                  {liveInv.customer_phone ? ` (${liveInv.customer_phone})` : ''}
                </span>
                <span>•</span>
                <span style={{ fontWeight: 700, color: 'var(--acc)' }}>
                  Total: {fmt(totalAmt)}
                </span>
              </div>
            </div>
          </div>

          {/* Action Center: Switcher + WhatsApp + Print + Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Format Switcher */}
            <div className="print-format-switcher" role="tablist">
              <button
                type="button"
                className={`print-tab-btn ${format === 'thermal' ? 'active' : ''}`}
                onClick={() => setFormat('thermal')}
                title="Thermal Receipt (T)"
              >
                <Receipt size={13} />
                <span>Thermal (80mm)</span>
              </button>
              <button
                type="button"
                className={`print-tab-btn ${format === 'a4' ? 'active' : ''}`}
                onClick={() => setFormat('a4')}
                title="A4 GST Bill (A)"
              >
                <FileText size={13} />
                <span>A4 Bill</span>
              </button>
            </div>

            {/* WhatsApp Share Button (Prominent & Always Visible) */}
            <button
              type="button"
              onClick={handleWhatsAppClick}
              className="whatsapp-primary-btn"
              title="Share bill on WhatsApp (Hotkey: W)"
            >
              <WhatsAppIcon size={15} color="#ffffff" />
              <span>WhatsApp</span>
              <span className="print-kbd-badge" style={{ background: 'rgba(255,255,255,0.25)', color: '#fff' }}>W</span>
            </button>

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="print-primary-btn"
              style={{ padding: '7px 16px', fontSize: 12.5 }}
              title="Print Bill (Ctrl+P / P / Enter)"
            >
              <Printer size={15} />
              <span>Print Bill</span>
              <span className="print-kbd-badge">P</span>
            </button>

            {/* Close Preview */}
            <button
              type="button"
              onClick={onClose}
              className="print-close-btn"
              title="Close Preview (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Optional Settle Balance Bar (Only if due balance exists) */}
        {dueAmt > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              background: 'rgba(245, 158, 11, 0.08)',
              borderRadius: 'var(--r-sm)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              fontSize: 11.5,
              marginTop: 4
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#d97706' }}>
              <Wallet size={13} />
              <span>Customer Balance Due: <strong>{fmt(dueAmt)}</strong></span>
            </div>
            {meta?.canRecordPayment && !showPayInput && (
              <button
                type="button"
                onClick={() => { setShowPayInput(true); setPayAmount(dueAmt.toFixed(2)); }}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 11, padding: '3px 8px', gap: 4 }}
              >
                <span>Settle Balance Now</span>
                <ArrowRight size={11} />
              </button>
            )}
          </div>
        )}

        {/* WhatsApp Prompt Drawer (When no phone is on the bill or user wants to enter number) */}
        {showWhatsAppPrompt && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              background: 'rgba(37, 211, 102, 0.08)',
              borderRadius: 'var(--r-sm)',
              border: '1px solid rgba(37, 211, 102, 0.3)',
              gap: 10,
              flexWrap: 'wrap',
              marginTop: 4
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 240 }}>
              <WhatsAppIcon size={16} color="#25D366" />
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)' }}>Send Bill on WhatsApp:</span>
              <input
                type="tel"
                placeholder="10-digit mobile number"
                value={customWhatsAppPhone}
                onChange={e => setCustomWhatsAppPhone(e.target.value)}
                className="input input-sm"
                style={{ width: 170, height: 30, fontSize: 12 }}
                autoFocus
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={handleSendCustomWhatsApp}
                className="btn btn-sm"
                style={{ background: '#25D366', color: '#fff', border: 'none', fontWeight: 700, fontSize: 11.5, padding: '5px 12px' }}
              >
                Send WhatsApp →
              </button>
              <button
                type="button"
                onClick={() => { window.open(getWhatsAppUrl(''), '_blank'); setShowWhatsAppPrompt(false); }}
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 11, padding: '4px 8px' }}
                title="Open WhatsApp Web and choose contact"
              >
                Choose Any Contact
              </button>
              <button
                type="button"
                onClick={() => setShowWhatsAppPrompt(false)}
                className="btn btn-ghost btn-sm"
                style={{ width: 24, height: 24, padding: 0 }}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Printable Paper Canvas Workbench ───────────────────────── */}
      <div className="print-preview-scroller">
        {/* Floating Zoom Controls */}
        <div className="print-zoom-controls no-print">
          <button
            type="button"
            className="zoom-btn"
            onClick={() => setZoom(z => Math.max(0.65, r2(z - 0.1)))}
            disabled={zoom <= 0.65}
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <span className="zoom-label" title="Current preview zoom scale">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => setZoom(z => Math.min(1.4, r2(z + 0.1)))}
            disabled={zoom >= 1.4}
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              className="zoom-reset-btn"
              onClick={() => setZoom(1)}
              title="Reset Zoom to 100%"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>

        {/* Document Rendering Wrapper */}
        <div
          id="printable-bill"
          className={format === 'thermal' ? 'thermal-mode' : 'a4-mode'}
          style={{
            transform: zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: 'top center',
            transition: 'transform 140ms ease-out'
          }}
        >
          {format === 'thermal' ? (
            <div className="thermal-paper-wrapper">
              <div className="thermal-zigzag-top no-print" />
              <ThermalReceipt inv={liveInv} firm={firm} />
              <div className="thermal-zigzag-bottom no-print" />
            </div>
          ) : (
            <div className="a4-paper-wrapper">
              <A4TaxInvoice inv={liveInv} firm={firm} />
            </div>
          )}
        </div>
      </div>

      {/* ── Inline Settle Balance Drawer (When triggered) ─────────── */}
      {showPayInput && (
        <div className="print-pay-drawer no-print">
          <div className="pay-drawer-header">
            <div className="pay-drawer-title">
              <Wallet size={15} style={{ color: 'var(--acc)' }} />
              <span>Record Customer Payment / Balance Clearance</span>
            </div>
            <div className="pay-due-reminder">
              Remaining Balance: <b>{fmt(dueAmt)}</b>
            </div>
          </div>

          <div className="pay-drawer-body">
            {/* Quick Balance Preset Chips */}
            <div className="pay-preset-chips">
              <button
                type="button"
                className="preset-chip active"
                onClick={handleQuickPayFullDue}
              >
                Clear Full Balance ({fmt(dueAmt)})
              </button>
              {dueAmt > 100 && (
                <button
                  type="button"
                  className="preset-chip"
                  onClick={() => setPayAmount(r2(dueAmt / 2).toFixed(2))}
                >
                  Pay 50% ({fmt(r2(dueAmt / 2))})
                </button>
              )}
            </div>

            <div className="pay-form-row">
              {/* Payment Mode Selector */}
              <div className="pay-method-selector">
                <button
                  type="button"
                  className={`pay-method-btn ${payMethod === 'cash' ? 'active' : ''}`}
                  onClick={() => setPayMethod('cash')}
                >
                  <Banknote size={13} />
                  <span>Cash</span>
                </button>
                <button
                  type="button"
                  className={`pay-method-btn ${payMethod === 'upi' ? 'active' : ''}`}
                  onClick={() => setPayMethod('upi')}
                >
                  <QrCode size={13} />
                  <span>UPI / QR</span>
                </button>
                <button
                  type="button"
                  className={`pay-method-btn ${payMethod === 'card' ? 'active' : ''}`}
                  onClick={() => setPayMethod('card')}
                >
                  <CreditCard size={13} />
                  <span>Card</span>
                </button>
              </div>

              {/* Amount Input */}
              <div className="pay-input-wrapper">
                <span className="pay-input-prefix">₹</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={dueAmt}
                  className="pay-amount-input"
                  placeholder="Payment Amount"
                  value={payAmount}
                  onChange={e => setPayAmount(e.target.value)}
                  autoFocus
                />
              </div>

              {/* Action Buttons */}
              <div className="pay-actions">
                <Btn
                  v="pri"
                  sz="sm"
                  disabled={isBusy || !payAmount || Number(payAmount) <= 0}
                  onClick={handleExecutePayment}
                  style={{ fontWeight: 700, padding: '7px 16px' }}
                >
                  {isBusy ? 'Saving…' : `Record ₹${Number(payAmount || 0).toFixed(2)}`}
                </Btn>
                <Btn
                  v="ghost"
                  sz="sm"
                  onClick={() => {
                    setShowPayInput(false);
                    setPayAmount('');
                  }}
                >
                  Cancel
                </Btn>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Astryx Modern Action Footer (Non-printed Chrome) ──────── */}
      <div className="print-modal-footer no-print">
        {/* Left Side: Ledger & Transition Controls */}
        <div className="footer-left-actions">
          {meta?.canVoid && (
            <Btn
              v="ghost"
              sz="sm"
              icon={<Ban size={14} />}
              disabled={isBusy}
              onClick={onVoid}
              className="btn-danger-ghost"
              title="Cancel bill and return line items to inventory stock"
            >
              Cancel Bill
            </Btn>
          )}

          {dueAmt > 0 && meta?.canRecordPayment && (
            <Btn
              v="ghost"
              sz="sm"
              icon={<Wallet size={14} />}
              disabled={isBusy}
              onClick={() => {
                setShowPayInput(prev => !prev);
                if (!showPayInput) setPayAmount(dueAmt.toFixed(2));
              }}
              title="Record partial customer payment against credit bill"
            >
              Partial Pay
            </Btn>
          )}

          {dueAmt > 0 && meta?.canMarkPaid && (
            <Btn
              v="grn"
              sz="sm"
              icon={<CheckCircle2 size={14} />}
              disabled={isBusy}
              onClick={onMarkPaid}
              title="Mark customer balance as completely paid (Hotkey: M)"
            >
              Mark as Paid
            </Btn>
          )}
        </div>

        {/* Right Side: Sharing, Copy & Direct Print */}
        <div className="footer-right-actions">
          <button
            type="button"
            onClick={handleCopySummary}
            className="btn btn-ghost btn-sm print-aux-btn"
            title="Copy formatted bill text breakdown to clipboard"
          >
            {copiedSummary ? <Check size={14} style={{ color: 'var(--grn)' }} /> : <Copy size={14} />}
            <span>{copiedSummary ? 'Copied!' : 'Copy Text'}</span>
          </button>

          {/* Prominent Footer WhatsApp Button */}
          <button
            type="button"
            onClick={handleWhatsAppClick}
            className="whatsapp-primary-btn"
            style={{ fontSize: 11.5, padding: '5px 12px' }}
            title="Send bill details to customer on WhatsApp (Hotkey: W)"
          >
            <WhatsAppIcon size={14} color="#ffffff" />
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="btn btn-primary print-primary-btn"
            title="Send to physical printer or Save as PDF (Ctrl+P / P)"
          >
            <Printer size={16} />
            <span>Print Bill</span>
            <span className="print-kbd-badge">P</span>
          </button>
        </div>
      </div>
    </div>
  );
}
