/**
 * Statutory Goods and Services Tax (GST) Engine
 * Implements Indian GST Law (CGST Act 2017, IGST Act 2017, GST Rules 2017)
 * Fully compliant with GST 2.0 Reforms (56th & 57th GST Council Meetings, Notif 12/2024-CT & Notif 78/2020-CT)
 */

import { r2 } from './calc.js';
import { COMPOSITION_CATEGORIES } from '../lib/constants.js';

/**
 * Resolves the statutory tax profile of a firm.
 * Decouples operational trade vertical from the GST tax scheme with full backwards compatibility.
 */
export function resolveFirmTaxProfile(firm) {
  const isLegacyComp = firm?.business_nature === 'composition';
  const scheme = isLegacyComp
    ? 'composition'
    : (firm?.gst_scheme || (firm?.gst_registered ? 'regular' : 'unregistered'));

  const isComposition = scheme === 'composition';
  const isRegistered = scheme !== 'unregistered' && Boolean(firm?.gst_registered);
  const isRegular = isRegistered && !isComposition;
  const isUnregistered = !isRegistered;

  const categoryKey = firm?.composition_category || 'trader';
  const catDef = COMPOSITION_CATEGORIES.find(c => c.value === categoryKey) || COMPOSITION_CATEGORIES[0];

  return {
    isRegistered,
    isComposition,
    isRegular,
    isUnregistered,
    scheme,
    compositionCategory: catDef.value,
    compositionLabel: catDef.label,
    turnoverTaxRate: catDef.rate,
    turnoverCgstRate: catDef.cgst,
    turnoverSgstRate: catDef.sgst,
    turnoverBasis: catDef.basis,
    docTitle: isComposition || isUnregistered ? 'BILL OF SUPPLY' : 'TAX INVOICE',
    docSubtitle: isComposition
      ? '(Composition taxable person, not eligible to collect tax on supplies)'
      : isUnregistered
      ? '(Commercial Retail Bill - Below GST Threshold)'
      : '(Original for Recipient)'
  };
}

/**
 * Validates Indian GSTIN (15 Alphanumeric Characters)
 * Structure: 2-digit State Code + 10-char PAN + 1 Entity No + 'Z' + 1 Check Digit
 */
export function validateGSTIN(gstin) {
  if (!gstin) return false;
  return /^\d{2}[A-Z]{5}\d{4}[A-Z]\d[Z][A-Z\d]$/.test(String(gstin).trim().toUpperCase());
}

/**
 * Validates HSN / SAC Code length as per Notification No. 78/2020-Central Tax
 * Mandatory: 4, 6, or 8 digits
 */
export function validateHSN(hsn) {
  if (!hsn) return { valid: false, message: 'HSN is missing' };
  const clean = String(hsn).trim();
  if (!/^\d+$/.test(clean)) {
    return { valid: false, message: 'HSN must contain digits only' };
  }
  if (clean.length === 4 || clean.length === 6 || clean.length === 8) {
    return { valid: true, digits: clean.length };
  }
  return {
    valid: false,
    digits: clean.length,
    message: 'HSN must be 4 digits (turnover ≤ ₹5 Cr), 6 digits (> ₹5 Cr), or 8 digits (chemical/export)'
  };
}

/**
 * Classifies an invoice under statutory GSTR-1 schedules:
 * - 'b2b': Registered buyer with GSTIN (Table 4)
 * - 'b2c_large': Unregistered interstate with total invoice value > ₹1,00,000 (Notification 12/2024-CT Table 5)
 * - 'b2c_small': Intra-state B2C (any value) OR Interstate B2C ≤ ₹1,00,000 (Table 7)
 */
export function classifyInvoiceSchedule(inv) {
  const hasGstin = Boolean(inv?.customer_gstin && String(inv.customer_gstin).trim());
  if (hasGstin) return 'b2b';

  const isInterstate = Boolean(inv?.is_igst);
  const total = Number(inv?.total || 0);

  // Under Notification No. 12/2024-CT (effective from 53rd GST Council),
  // B2C Large reporting threshold is ₹1,00,000 (reduced from ₹2,50,000).
  if (isInterstate && total > 100000) {
    return 'b2c_large';
  }

  return 'b2c_small';
}

/**
 * Returns Indian Financial Year quarter for a date:
 * Q1: Apr-Jun, Q2: Jul-Sep, Q3: Oct-Dec, Q4: Jan-Mar
 */
export function getQuarter(dateStr) {
  if (!dateStr) return 'Q1';
  const m = new Date(dateStr + 'T00:00:00').getMonth(); // 0-11
  if (m >= 3 && m <= 5) return 'Q1'; // Apr, May, Jun
  if (m >= 6 && m <= 8) return 'Q2'; // Jul, Aug, Sep
  if (m >= 9 && m <= 11) return 'Q3'; // Oct, Nov, Dec
  return 'Q4'; // Jan, Feb, Mar
}

/**
 * Computes Statement CMP-08 self-assessed tax summary under Section 10 CGST Act
 */
export function computeCMP08({ invoices = [], purchases = [], quarter = 'all', fy = null, category = 'trader' }) {
  const catDef = COMPOSITION_CATEGORIES.find(c => c.value === category) || COMPOSITION_CATEGORIES[0];

  // Filter invoices for quarter and FY
  const qInvoices = invoices.filter(inv => {
    if (inv.status === 'void') return false;
    if (fy && inv.fy !== fy) return false;
    if (quarter !== 'all' && getQuarter(inv.date) !== quarter) return false;
    return true;
  });

  // Filter purchases for inward RCM liability
  const qPurchases = purchases.filter(p => {
    if (fy && p.fy !== fy) return false;
    if (quarter !== 'all' && getQuarter(p.date) !== quarter) return false;
    return Boolean(p.is_rcm);
  });

  // Table 3(1): Outward supplies
  const totalTurnover = r2(qInvoices.reduce((sum, inv) => sum + Number(inv.total || 0), 0));
  const taxableTurnover = r2(qInvoices.reduce((sum, inv) => sum + Number(inv.total_taxable || inv.total || 0), 0));

  const assessmentTurnover = catDef.basis === 'taxable' ? taxableTurnover : totalTurnover;
  const taxRate = catDef.rate;
  const outwardTax = r2((assessmentTurnover * taxRate) / 100);
  const outwardCgst = r2(outwardTax / 2);
  const outwardSgst = r2(outwardTax - outwardCgst);

  // Table 3(2): Inward supplies attracting reverse charge (RCM)
  let rcmTaxable = 0, rcmCgst = 0, rcmSgst = 0, rcmIgst = 0;
  qPurchases.forEach(p => {
    const amt = Number(p.amount || 0);
    const gRate = Number(p.gst_rate || 18);
    const base = r2(amt / (1 + gRate / 100));
    const tax = r2(amt - base);
    rcmTaxable = r2(rcmTaxable + base);
    if (p.is_igst) {
      rcmIgst = r2(rcmIgst + tax);
    } else {
      const half = r2(tax / 2);
      rcmCgst = r2(rcmCgst + half);
      rcmSgst = r2(rcmSgst + (tax - half));
    }
  });

  const totalCgst = r2(outwardCgst + rcmCgst);
  const totalSgst = r2(outwardSgst + rcmSgst);
  const totalIgst = rcmIgst;
  const grandTaxPayable = r2(totalCgst + totalSgst + totalIgst);

  return {
    quarter,
    categoryDef: catDef,
    invoiceCount: qInvoices.length,
    totalTurnover,
    taxableTurnover,
    assessmentTurnover,
    taxRate,
    outwardTax,
    outwardCgst,
    outwardSgst,
    rcmPurchasesCount: qPurchases.length,
    rcmTaxable,
    rcmCgst,
    rcmSgst,
    rcmIgst,
    totalCgst,
    totalSgst,
    totalIgst,
    grandTaxPayable
  };
}
