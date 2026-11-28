export const r2  = n => Math.round((Number(n)||0)*100)/100;
export const fmt = n => '₹'+Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
export const esc = s => String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export const today = () => new Date().toISOString().split('T')[0];
let _seq = 0;
export const uid = () => {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 7);
  _seq = (_seq + 1) % 1000;
  return `${ts}-${rnd}${_seq.toString(36)}`;
};

export const fmtDate = d => {
  if (!d) return '—';
  try {
    const s = String(d).trim();
    const dt = new Date(s.includes('T') ? s : `${s}T00:00:00`);
    if (isNaN(dt.getTime())) return s;
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return String(d);
  }
};

export const getFY = d => {
  if (!d) return '';
  try {
    const s = String(d).trim();
    const dt = new Date(s.includes('T') ? s : `${s}T00:00:00`);
    if (isNaN(dt.getTime())) return '';
    const y = dt.getFullYear(), m = dt.getMonth();
    return m >= 3 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
  } catch {
    return '';
  }
};

export const fyLabel = fy => {
  if(!fy) return '';
  const [a,b] = fy.split('-');
  return `FY ${a}-${String(b).slice(-2)}`;
};

export const validateGSTIN = g =>
  /^\d{2}[A-Z]{5}\d{4}[A-Z]\d[Z][A-Z\d]$/.test((g||'').toUpperCase());

/**
 * Normalizes Indian mobile phone numbers:
 * Strips non-digits, leading +91 / 91 / 0, and returns 10-digit standard
 */
export function normalizePhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function isValidMobile(phone) {
  const norm = normalizePhone(phone);
  return /^[6-9]\d{9}$/.test(norm);
}

export function formatPhone(phone) {
  const norm = normalizePhone(phone);
  if (norm.length === 10) {
    return `${norm.slice(0, 5)} ${norm.slice(5)}`;
  }
  return phone || '';
}

export function calculateCustomerLedger(customer, invoices = [], payments = [], creditNotes = []) {
  if (!customer) return { entries: [], totalDebit: 0, totalCredit: 0, balance: 0 };
  const cleanPhone = normalizePhone(customer.phone);
  const list = [];

  // 1. Opening balance
  const op = Number(customer.opening_outstanding || 0);
  if (op > 0) {
    list.push({
      id: 'ob_' + customer.id,
      date: customer.created_at ? String(customer.created_at).slice(0, 10) : '2026-04-01',
      desc: 'Opening Balance (Credit Carried Forward)',
      type: 'debit',
      amount: op,
      ref: 'Opening Balance'
    });
  } else if (op < 0) {
    list.push({
      id: 'ob_' + customer.id,
      date: customer.created_at ? String(customer.created_at).slice(0, 10) : '2026-04-01',
      desc: 'Opening Advance Credit',
      type: 'credit',
      amount: Math.abs(op),
      ref: 'Opening Advance'
    });
  }

  const isCustMatch = (cId, cPhone, cName) => {
    if (customer.id && cId && cId === customer.id) return true;
    const cleanP = normalizePhone(cPhone);
    if (cleanPhone && cleanP && cleanP === cleanPhone) return true;
    if (customer.name && cName && customer.name.toLowerCase().trim() === cName.toLowerCase().trim()) return true;
    return false;
  };

  // 2. Invoices / Bills
  (invoices || []).forEach(inv => {
    if (inv.status === 'void') return;
    if (isCustMatch(inv.customer_id, inv.customer_phone, inv.customer_name)) {
      if (inv.payment_method === 'credit' || inv.is_diary_entry || inv.status === 'unpaid' || inv.status === 'partial') {
        list.push({
          id: 'inv_' + inv.id,
          date: inv.date || today(),
          desc: inv.notes || inv.items?.[0]?.name || 'Credit Invoice',
          type: 'debit',
          amount: Number(inv.total || 0),
          ref: inv.invoice_no || 'BILL',
          is_diary: !!inv.is_diary_entry
        });

        const paidAdv = Number(inv.paid_amount || 0);
        if (paidAdv > 0) {
          const hasExplicitPmt = (payments || []).some(p => p.invoice_id === inv.id);
          if (!hasExplicitPmt) {
            list.push({
              id: 'adv_' + inv.id,
              date: inv.date || today(),
              desc: `Advance paid on bill #${inv.invoice_no || ''}`,
              type: 'credit',
              amount: paidAdv,
              ref: 'ADV/' + (inv.invoice_no || inv.id.slice(-4))
            });
          }
        }
      }
    }
  });

  // 3. Customer Payments Received
  (payments || []).forEach(p => {
    if (isCustMatch(p.customer_id, p.customer_phone, p.customer_name)) {
      list.push({
        id: 'pmt_' + p.id,
        date: p.date || (p.created_at ? String(p.created_at).slice(0, 10) : today()),
        desc: p.note || `Payment Received via ${(p.method || 'cash').toUpperCase()}`,
        type: 'credit',
        amount: Number(p.amount || 0),
        ref: p.reference || (p.method || 'CASH').toUpperCase()
      });
    }
  });

  // 4. Credit notes / Returns
  (creditNotes || []).forEach(cn => {
    if (isCustMatch(cn.customer_id, cn.customer_phone, cn.customer_name)) {
      list.push({
        id: 'cn_' + cn.id,
        date: cn.date || today(),
        desc: `Credit Note #${cn.cn_no || ''}`,
        type: 'credit',
        amount: Number(cn.total || cn.amount || 0),
        ref: cn.cn_no || 'CN'
      });
    }
  });

  // Sort chronologically
  list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  let running = 0;
  const entries = list.map(item => {
    const amt = Number(item.amount || 0);
    if (item.type === 'debit') {
      running = r2(running + amt);
    } else {
      running = r2(running - amt);
    }
    return { ...item, amount: amt, balance: running };
  });

  const totalDebit = r2(entries.filter(e => e.type === 'debit').reduce((a, b) => a + b.amount, 0));
  const totalCredit = r2(entries.filter(e => e.type === 'credit').reduce((a, b) => a + b.amount, 0));
  const balance = entries.length > 0 ? entries[entries.length - 1].balance : Number(customer.outstanding || customer.opening_outstanding || 0);

  return {
    entries,
    totalDebit,
    totalCredit,
    balance: r2(balance)
  };
}

export function calculateVendorLedger(vendor, purchases = [], paymentsOut = []) {
  if (!vendor) return { entries: [], totalPurchases: 0, totalPaid: 0, balance: 0 };
  const list = [];

  // 1. Opening balance
  const op = Number(vendor.opening_balance || 0);
  if (op > 0) {
    list.push({
      id: 'op_' + vendor.id,
      date: vendor.created_at ? String(vendor.created_at).slice(0, 10) : '2026-04-01',
      desc: 'Opening Balance (Payable Dues)',
      type: 'opening',
      billAmount: op,
      paidAmount: 0
    });
  }

  const isVendorMatch = (vId, vName) => {
    if (vendor.id && vId && vId === vendor.id) return true;
    if (vendor.name && vName && vendor.name.toLowerCase().trim() === vName.toLowerCase().trim()) return true;
    return false;
  };

  // 2. Purchases
  (purchases || []).forEach(p => {
    if (isVendorMatch(p.vendor_id, p.supplier_name)) {
      const isCredit = p.payment_method === 'credit';
      list.push({
        id: p.id,
        date: p.date || (p.created_at ? String(p.created_at).slice(0, 10) : today()),
        desc: `Purchase Bill #${p.bill_no || 'BILL'}`,
        type: 'purchase',
        mode: p.payment_method || 'cash',
        billAmount: Number(p.amount || 0),
        paidAmount: isCredit ? 0 : Number(p.amount || 0)
      });
    }
  });

  // 3. Payments Out
  (paymentsOut || []).forEach(pmt => {
    if (isVendorMatch(pmt.vendor_id, pmt.vendor_name)) {
      list.push({
        id: pmt.id,
        date: pmt.date || (pmt.created_at ? String(pmt.created_at).slice(0, 10) : today()),
        desc: `Payment Out (${(pmt.method || 'cash').toUpperCase()}) ${pmt.reference ? '· Ref: ' + pmt.reference : ''}`,
        type: 'payment',
        mode: pmt.method || 'cash',
        billAmount: 0,
        paidAmount: Number(pmt.amount || 0)
      });
    }
  });

  list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  let running = 0;
  const entries = list.map(item => {
    if (item.type === 'purchase') {
      const netChange = Number(item.billAmount || 0) - Number(item.paidAmount || 0);
      running = r2(running + netChange);
    } else if (item.type === 'payment') {
      running = r2(running - Number(item.paidAmount || 0));
    } else if (item.type === 'opening') {
      running = r2(running + Number(item.billAmount || 0));
    }
    return { ...item, balance: running };
  });

  const totalPurchases = r2(entries.reduce((a, b) => a + Number(b.billAmount || 0), 0));
  const totalPaid = r2(entries.reduce((a, b) => a + Number(b.paidAmount || 0), 0));
  const balance = entries.length > 0 ? entries[entries.length - 1].balance : Number(vendor.outstanding || vendor.opening_balance || 0);

  return {
    entries,
    totalPurchases,
    totalPaid,
    balance: r2(balance)
  };
}

export function calcItem(item, withGST=true, isIGST=false, defaultPmode='incl') {
  const qty=Number(item.qty||0), rate=Number(item.rate||0);
  const disc=Math.min(100,Math.max(0,Number(item.discount||0)));
  const gst=Number(item.gst_rate||0), pmode=item.price_mode||defaultPmode||'incl';
  const base=r2(qty*rate*(1-disc/100));
  if(!withGST||gst===0) return {taxable:base,gstAmt:0,cgst:0,sgst:0,igst:0,total:base};
  let taxable,gstAmt,total;
  if(pmode==='incl'){taxable=r2(base/(1+gst/100));gstAmt=r2(base-taxable);total=base;}
  else{taxable=base;gstAmt=r2(base*gst/100);total=r2(taxable+gstAmt);}
  const cgst = isIGST ? 0 : r2(gstAmt / 2);
  // Statutory rule: SGST is residual so CGST + SGST strictly equals gstAmt without odd-paisa divergence
  const sgst = isIGST ? 0 : r2(gstAmt - cgst);
  return {taxable,gstAmt,cgst,sgst,igst:isIGST?gstAmt:0,total};
}

export function buildTotals(items=[], withGST=true, isIGST=false, opts={}) {
  const {
    inv_discount=0,
    inv_discount_type='pct',
    extra_charges=0,
    tcs_rate=0,
    round_off=true,
    is_rcm=false,
    price_mode='incl'
  } = opts;

  // 1. Calculate raw line totals before overall invoice discount
  const lineDetails = items.map(it => {
    const qty = Number(it.qty || 0), rate = Number(it.rate || 0);
    const disc = Math.min(100, Math.max(0, Number(it.discount || 0)));
    const gstRate = Number(it.gst_rate || 0);
    const pmode = it.price_mode || price_mode || 'incl';
    const base = r2(qty * rate * (1 - disc / 100));
    return { ...it, qty, rate, gstRate, pmode, base };
  });

  const rawTaxableTotal = r2(lineDetails.reduce((a, it) => {
    if (!withGST || it.gstRate === 0) return a + it.base;
    if (it.pmode === 'incl') return a + r2(it.base / (1 + it.gstRate / 100));
    return a + it.base;
  }, 0));

  // 2. Compute invoice-level discount amount (Section 15(3) CGST Act)
  let discAmt = 0;
  if (Number(inv_discount) > 0 && rawTaxableTotal > 0) {
    discAmt = inv_discount_type === 'amt'
      ? Math.min(Number(inv_discount), rawTaxableTotal)
      : r2((rawTaxableTotal * Number(inv_discount)) / 100);
  }

  // 3. Apportion discount across line items before GST computation
  let totalTaxable = 0, totalGST = 0;
  const gstSummary = {};

  lineDetails.forEach(it => {
    let itemTaxable = it.base;
    if (withGST && it.gstRate > 0 && it.pmode === 'incl') {
      itemTaxable = r2(it.base / (1 + it.gstRate / 100));
    }
    // Apportion invoice discount proportionally across taxable value
    if (discAmt > 0 && rawTaxableTotal > 0) {
      const itemDiscAmt = r2((itemTaxable / rawTaxableTotal) * discAmt);
      itemTaxable = Math.max(0, r2(itemTaxable - itemDiscAmt));
    }

    let gstAmt = 0;
    if (withGST && it.gstRate > 0) {
      if (it.pmode === 'incl' && (!discAmt || rawTaxableTotal <= 0)) {
        gstAmt = r2(it.base - itemTaxable);
      } else {
        gstAmt = r2((itemTaxable * it.gstRate) / 100);
      }
    }

    const cgst = isIGST ? 0 : r2(gstAmt / 2);
    const sgst = isIGST ? 0 : r2(gstAmt - cgst);
    totalTaxable = r2(totalTaxable + itemTaxable);
    totalGST = r2(totalGST + gstAmt);

    if (it.gstRate > 0 && withGST) {
      if (!gstSummary[it.gstRate]) gstSummary[it.gstRate] = { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
      gstSummary[it.gstRate].taxable = r2(gstSummary[it.gstRate].taxable + itemTaxable);
      gstSummary[it.gstRate].cgst = r2(gstSummary[it.gstRate].cgst + cgst);
      gstSummary[it.gstRate].sgst = r2(gstSummary[it.gstRate].sgst + sgst);
      gstSummary[it.gstRate].igst = r2(gstSummary[it.gstRate].igst + (isIGST ? gstAmt : 0));
    }
  });

  const extraCharges = r2(Number(extra_charges || 0));
  // Under Reverse Charge (RCM), buyer remits tax; seller does not add GST to invoice total
  const billGSTAmt = is_rcm ? 0 : totalGST;
  const tcsAmt = r2(((totalTaxable + billGSTAmt + extraCharges) * Number(tcs_rate || 0)) / 100);
  const unroundedTotal = r2(totalTaxable + billGSTAmt + extraCharges + tcsAmt);

  // 4. Section 170 CGST Act Round Off to nearest Rupee
  let roundOff = 0;
  let grandTotal = unroundedTotal;
  if (round_off !== false) {
    const rounded = Math.round(unroundedTotal);
    roundOff = r2(rounded - unroundedTotal);
    grandTotal = rounded;
  }

  return {
    totalTaxable,
    totalGST,
    gstSummary,
    extraCharges,
    tcsAmt,
    discAmt,
    roundOff,
    grandTotal
  };
}

/**
 * Returns the billing quantity for a purchase line item.
 * When Mtr > 0 (fabric/running length), uses Mtr; otherwise uses Pcs/Qty.
 */
export function getEffectivePurchaseQty(item = {}) {
  const mtr = Number(item.mtr || 0);
  if (mtr > 0) return mtr;
  return Number(item.pcs ?? item.qty ?? 0);
}

/**
 * Computes line-level taxable value and GST breakdown for a purchase item.
 */
export function calcPurchaseItem(item = {}, isIGST = false) {
  const pcs = Number(item.pcs ?? item.qty ?? 0);
  const mtr = Number(item.mtr || 0);
  const effectiveQty = mtr > 0 ? mtr : pcs;
  const rate = Number(item.rate || 0);
  const gstRate = Math.max(0, Number(item.gst_rate ?? 0));
  const taxable = r2(effectiveQty * rate);
  const gstAmt = gstRate > 0 ? r2((taxable * gstRate) / 100) : 0;
  const cgst = isIGST ? 0 : r2(gstAmt / 2);
  const sgst = isIGST ? 0 : r2(gstAmt - cgst);
  const igst = isIGST ? gstAmt : 0;
  return {
    pcs,
    mtr,
    effectiveQty,
    taxable,
    gstRate,
    gstAmt,
    cgst,
    sgst,
    igst,
    total: r2(taxable + gstAmt),
  };
}

/**
 * Computes full wholesale purchase bill totals matching tax-invoice breakdowns:
 * itemsSubtotal, Disc/Scheme, CD Amt, Packing (+ optional Packing GST%),
 * per-slab GST summary, CGST/SGST or IGST (with optional manual overrides),
 * TCS, Round Off (auto or manual), and Grand Total.
 */
export function buildPurchaseTotals(items = [], opts = {}) {
  const {
    is_igst = false,
    disc_scheme = 0,
    cd_amt = 0,
    packing = 0,
    packing_gst_rate = 5,
    tcs_rate = 0,
    round_off = null,
    round_off_manual = false,
    cgst_override = null,
    sgst_override = null,
    igst_override = null,
  } = opts;

  let totalPcs = 0;
  let totalMtr = 0;
  let itemsSubtotal = 0;

  const lines = (items || []).map(it => {
    const pcs = Number(it.pcs ?? it.qty ?? 0);
    const mtr = Number(it.mtr || 0);
    const effectiveQty = mtr > 0 ? mtr : pcs;
    const rate = Number(it.rate || 0);
    const gstRate = Math.max(0, Number(it.gst_rate ?? 0));
    const lineBase = r2(effectiveQty * rate);
    totalPcs = r2(totalPcs + pcs);
    totalMtr = r2(totalMtr + mtr);
    itemsSubtotal = r2(itemsSubtotal + lineBase);
    return { ...it, pcs, mtr, effectiveQty, rate, gstRate, lineBase };
  });

  const discScheme = Math.max(0, r2(Number(disc_scheme || 0)));
  const cdAmt = Math.max(0, r2(Number(cd_amt || 0)));
  const totalBillDisc = Math.min(itemsSubtotal, r2(discScheme + cdAmt));
  const packingAmt = Math.max(0, r2(Number(packing || 0)));
  const packingGstRate = Math.max(0, Number(packing_gst_rate || 0));

  const gstSummary = {};
  let autoCgst = 0;
  let autoSgst = 0;
  let autoIgst = 0;

  const addSlabTax = (slabRate, taxableVal) => {
    if (taxableVal <= 0) return;
    const gstAmt = slabRate > 0 ? r2((taxableVal * slabRate) / 100) : 0;
    const cgst = is_igst ? 0 : r2(gstAmt / 2);
    const sgst = is_igst ? 0 : r2(gstAmt - cgst);
    const igst = is_igst ? gstAmt : 0;
    autoCgst = r2(autoCgst + cgst);
    autoSgst = r2(autoSgst + sgst);
    autoIgst = r2(autoIgst + igst);
    if (!gstSummary[slabRate]) {
      gstSummary[slabRate] = { taxable: 0, cgst: 0, sgst: 0, igst: 0, taxValue: 0 };
    }
    gstSummary[slabRate].taxable = r2(gstSummary[slabRate].taxable + taxableVal);
    gstSummary[slabRate].cgst = r2(gstSummary[slabRate].cgst + cgst);
    gstSummary[slabRate].sgst = r2(gstSummary[slabRate].sgst + sgst);
    gstSummary[slabRate].igst = r2(gstSummary[slabRate].igst + igst);
    gstSummary[slabRate].taxValue = r2(gstSummary[slabRate].taxValue + gstAmt);
  };

  lines.forEach(it => {
    let lineTaxable = it.lineBase;
    if (totalBillDisc > 0 && itemsSubtotal > 0) {
      const propDisc = r2((it.lineBase / itemsSubtotal) * totalBillDisc);
      lineTaxable = Math.max(0, r2(it.lineBase - propDisc));
    }
    addSlabTax(it.gstRate, lineTaxable);
  });

  if (packingAmt > 0) {
    addSlabTax(packingGstRate, packingAmt);
  }

  const hasCgstOverride = !is_igst && cgst_override !== null && cgst_override !== '' && !isNaN(Number(cgst_override));
  const hasSgstOverride = !is_igst && sgst_override !== null && sgst_override !== '' && !isNaN(Number(sgst_override));
  const hasIgstOverride = is_igst && igst_override !== null && igst_override !== '' && !isNaN(Number(igst_override));

  const cgstAmt = is_igst ? 0 : (hasCgstOverride ? r2(Number(cgst_override)) : autoCgst);
  const sgstAmt = is_igst ? 0 : (hasSgstOverride ? r2(Number(sgst_override)) : autoSgst);
  const igstAmt = is_igst ? (hasIgstOverride ? r2(Number(igst_override)) : autoIgst) : 0;

  const totalTaxable = r2(Math.max(0, itemsSubtotal - totalBillDisc) + packingAmt);
  const totalGST = is_igst ? igstAmt : r2(cgstAmt + sgstAmt);
  const tcsAmt = r2(((totalTaxable + totalGST) * Number(tcs_rate || 0)) / 100);
  const unroundedTotal = r2(totalTaxable + totalGST + tcsAmt);

  const hasManualRound = round_off_manual && round_off !== null && round_off !== '' && !isNaN(Number(round_off));
  const roundOff = hasManualRound ? r2(Number(round_off)) : r2(Math.round(unroundedTotal) - unroundedTotal);
  const grandTotal = r2(unroundedTotal + roundOff);

  const effectiveGstRate = totalTaxable > 0 ? r2((totalGST / totalTaxable) * 100) : 0;

  return {
    totalPcs,
    totalMtr,
    itemsSubtotal,
    discScheme,
    cdAmt,
    packingAmt,
    packingGstRate,
    totalTaxable,
    cgstAmt,
    sgstAmt,
    igstAmt,
    autoCgst,
    autoSgst,
    autoIgst,
    totalGST,
    effectiveGstRate,
    gstSummary,
    tcsAmt,
    unroundedTotal,
    roundOff,
    grandTotal,
  };
}

/**
 * Converts a numerical amount into Indian currency in words
 * e.g. 14500.50 => "Rupees Fourteen Thousand Five Hundred and Fifty Paise Only"
 * Safely handles arbitrary amounts (including multi-hundred crore totals) and negative amounts.
 */
export function amountToWordsIndian(num) {
  const n = Number(num || 0);
  if (isNaN(n) || n === 0) return 'Rupees Zero Only';

  const isNegative = n < 0;
  const absN = Math.abs(n);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertTwoDigits(v) {
    if (v < 20) return ones[v];
    const t = Math.floor(v / 10);
    const o = v % 10;
    return tens[t] + (o ? ' ' + ones[o] : '');
  }

  function convertGroup(val) {
    if (val === 0) return '';
    if (val >= 10000000) {
      const cr = Math.floor(val / 10000000);
      const rem = val % 10000000;
      return (convertGroup(cr) + ' Crore ' + convertGroup(rem)).trim();
    }
    if (val >= 100000) {
      const lk = Math.floor(val / 100000);
      const rem = val % 100000;
      return (convertTwoDigits(lk) + ' Lakh ' + convertGroup(rem)).trim();
    }
    if (val >= 1000) {
      const th = Math.floor(val / 1000);
      const rem = val % 1000;
      return (convertTwoDigits(th) + ' Thousand ' + convertGroup(rem)).trim();
    }
    if (val >= 100) {
      const hd = Math.floor(val / 100);
      const rem = val % 100;
      return (ones[hd] + ' Hundred ' + convertTwoDigits(rem)).trim();
    }
    return convertTwoDigits(val).trim();
  }

  const [rupeesStr, paiseStr] = absN.toFixed(2).split('.');
  const rupees = parseInt(rupeesStr, 10);
  const paise = parseInt(paiseStr, 10);

  const words = convertGroup(rupees) || 'Zero';
  let result = (isNegative ? 'Minus Rupees ' : 'Rupees ') + words;

  if (paise > 0) {
    result += ' and ' + convertTwoDigits(paise) + ' Paise';
  }
  return result + ' Only';
}
