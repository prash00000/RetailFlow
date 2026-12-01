/**
 * RetailFlow ERP — Complete CSV & Spreadsheet Import Engine
 *
 * Supports:
 * - RFC 4180 parsing with quotes, commas, newlines & BOM handling
 * - Auto-detection of ledger entity type & Tally / Marg / Vendor column aliases
 * - Editable column mapping + saved localStorage presets + dry-run preview stats
 * - Safe merging, deduplication & duplicate Purchase Bill protection
 */

import { uid, today, normalizePhone, buildPurchaseTotals, calcPurchaseItem } from '../engine/calc.js';
import { resolveStateFromGSTIN, getStateCodeFromName } from './constants.js';

const PRESET_STORAGE_KEY = 'rf_import_mapping_presets_v1';

/**
 * Robust RFC 4180 CSV parser
 */
export function parseCSV(rawText) {
  if (!rawText) return [];

  let text = rawText;
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let insideQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentCell += '"';
          i += 2;
          continue;
        }
        insideQuotes = false;
        i++;
        continue;
      }
      currentCell += char;
      i++;
      continue;
    }

    if (char === '"') {
      insideQuotes = true;
      i++;
      continue;
    }
    if (char === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
      i++;
      continue;
    }
    if (char === '\r') {
      if (nextChar === '\n') i++;
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
      continue;
    }
    if (char === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
      continue;
    }

    currentCell += char;
    i++;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter(r => r.some(c => c !== ''));
}

/**
 * Normalizes header string to lowercase snake_case
 */
export function cleanHeader(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

/**
 * Canonical fields & Indian ERP aliases per entity type
 */
export const ENTITY_FIELD_SPECS = {
  inventory: [
    { key: 'name', label: 'Item Name / SKU', required: true, aliases: ['item_name', 'product_name', 'stock_item', 'particulars', 'item_description', 'name', 'product', 'description'] },
    { key: 'make', label: 'Make / Brand', aliases: ['make', 'brand', 'manufacturer', 'company'] },
    { key: 'category', label: 'Category', aliases: ['category', 'cat', 'item_group', 'group'] },
    { key: 'barcode', label: 'Barcode / Code', aliases: ['barcode_sku', 'barcode', 'sku', 'item_code', 'part_no', 'code'] },
    { key: 'hsn', label: 'HSN / SAC', aliases: ['hsn_sac_code', 'hsn_code', 'hsn', 'sac', 'hsnsac'] },
    { key: 'unit', label: 'Unit', aliases: ['measurement_unit', 'unit', 'uom', 'units'] },
    { key: 'purchase_rate', label: 'Purchase Cost', aliases: ['purchase_cost', 'purchase_rate', 'pur_rate', 'buy_price', 'cost_price', 'cost', 'cp'] },
    { key: 'rate', label: 'Selling Rate', aliases: ['selling_rate', 'selling_price', 'sell_price', 'retail_sp', 'sales_rate', 'sp', 'selling_price_mrp', 'rate'] },
    { key: 'mrp', label: 'MRP', aliases: ['mrp', 'max_retail_price'] },
    { key: 'gst_rate', label: 'GST %', aliases: ['tax_rate', 'gst_rate', 'gst_pct', 'gst', 'tax'] },
    { key: 'stock', label: 'Current Stock', aliases: ['current_stock_balance', 'current_stock', 'closing_stock', 'opening_stock', 'stock', 'qty', 'quantity'] },
    { key: 'low_stock_alert', label: 'Min Stock Alert', aliases: ['min_stock_alert_level', 'low_stock_alert', 'min_stock', 'low_stock', 'reorder_level'] },
    { key: 'godown', label: 'Godown', aliases: ['godown', 'warehouse', 'location'] },
  ],
  purchases: [
    { key: 'bill_no', label: 'Bill / Invoice No.', aliases: ['bill_no', 'invoice_no', 'purchase_bill_no', 'vch_no', 'voucher_no', 'inv_no'] },
    { key: 'date', label: 'Invoice Date', aliases: ['invoice_date', 'bill_date', 'vch_date', 'date'] },
    { key: 'supplier_name', label: 'Supplier Name', required: true, aliases: ['supplier_name', 'vendor_name', 'supplier', 'party_name', 'party'] },
    { key: 'supplier_gstin', label: 'Supplier GSTIN', aliases: ['supplier_gstin', 'gstin', 'gst_no'] },
    { key: 'supplier_state', label: 'Supplier State', aliases: ['supplier_state', 'state', 'place_of_supply'] },
    { key: 'challan_no', label: 'Challan No.', aliases: ['challan_no', 'challan'] },
    { key: 'transporter', label: 'Transporter', aliases: ['transporter', 'transport', 'lr_no'] },
    { key: 'payment_method', label: 'Payment Mode', aliases: ['bill_payment_mode', 'payment_mode', 'bill_type', 'mode'] },
    { key: 'category', label: 'Category', aliases: ['category', 'cat', 'group'] },
    { key: 'make', label: 'Make / Brand', aliases: ['make', 'brand'] },
    { key: 'name', label: 'Product Name', required: true, aliases: ['product_name', 'item_name', 'particulars', 'name', 'item'] },
    { key: 'pcs', label: 'Pcs / Qty', aliases: ['pcs', 'qty', 'quantity', 'pieces'] },
    { key: 'mtr', label: 'Mtr', aliases: ['mtr', 'meters', 'metres'] },
    { key: 'unit', label: 'Unit', aliases: ['unit', 'uom'] },
    { key: 'rate', label: 'Purchase Rate', aliases: ['rate_rs', 'purchase_rate', 'pur_rate', 'rate', 'cost'] },
    { key: 'hsn', label: 'HSN Code', aliases: ['hsn_code', 'hsn', 'sac'] },
    { key: 'gst_rate', label: 'GST %', aliases: ['gst_pct', 'gst_rate', 'tax_rate', 'gst'] },
    { key: 'selling_rate', label: 'Retail SP', aliases: ['retail_sp', 'selling_rate', 'selling_price', 'sp'] },
    { key: 'mrp', label: 'MRP', aliases: ['mrp'] },
    { key: 'disc_scheme', label: 'Bill Disc / Scheme', aliases: ['bill_disc_scheme', 'disc_scheme', 'discount', 'scheme'] },
    { key: 'cd_amt', label: 'Bill CD Amt', aliases: ['bill_cd_amt', 'cd_amt', 'cash_discount'] },
    { key: 'packing', label: 'Bill Packing', aliases: ['bill_packing', 'packing', 'freight'] },
    { key: 'round_off', label: 'Bill Round Off', aliases: ['bill_round_off', 'round_off'] },
  ],
  customers: [
    { key: 'name', label: 'Customer Name', required: true, aliases: ['customer_name', 'party_name', 'party', 'name', 'ledger_name'] },
    { key: 'phone', label: 'Mobile Phone', aliases: ['mobile_phone', 'party_phone', 'mobile_no', 'phone', 'mobile', 'contact'] },
    { key: 'email', label: 'Email Address', aliases: ['email_address', 'email'] },
    { key: 'address', label: 'Billing Address', aliases: ['billing_address', 'address', 'city'] },
    { key: 'state', label: 'State', aliases: ['state', 'place_of_supply'] },
    { key: 'gstin', label: 'GSTIN', aliases: ['gstin', 'gst_no', 'gst'] },
    { key: 'opening_outstanding', label: 'Opening Balance', aliases: ['opening_balance', 'opening_outstanding', 'opening', 'balance', 'due'] },
    { key: 'credit_limit', label: 'Credit Limit', aliases: ['credit_limit', 'limit'] },
  ],
  suppliers: [
    { key: 'name', label: 'Supplier Name', required: true, aliases: ['supplier_vendor_name', 'supplier_name', 'vendor_name', 'party_name', 'name'] },
    { key: 'contact_person', label: 'Contact Person', aliases: ['contact_person', 'person'] },
    { key: 'phone', label: 'Mobile Phone', aliases: ['mobile_phone', 'party_phone', 'mobile_no', 'phone', 'mobile'] },
    { key: 'email', label: 'Email Address', aliases: ['email_address', 'email'] },
    { key: 'address', label: 'Address', aliases: ['address', 'city'] },
    { key: 'state', label: 'State', aliases: ['state'] },
    { key: 'gstin', label: 'GSTIN', aliases: ['gstin', 'gst_no', 'gst'] },
    { key: 'pan', label: 'PAN', aliases: ['pan', 'pan_no'] },
    { key: 'bank_name', label: 'Bank Name', aliases: ['bank_name', 'bank'] },
    { key: 'account_no', label: 'Account Number', aliases: ['bank_account_number', 'account_number', 'account_no', 'ac_no'] },
    { key: 'ifsc_code', label: 'IFSC Code', aliases: ['ifsc_code', 'ifsc'] },
    { key: 'upi_id', label: 'UPI ID', aliases: ['upi_id', 'upi', 'vpa'] },
    { key: 'opening_balance', label: 'Opening Balance', aliases: ['opening_balance', 'opening', 'payable'] },
  ],
  shop_expenses: [
    { key: 'date', label: 'Date', aliases: ['date', 'vch_date', 'expense_date'] },
    { key: 'category', label: 'Category', aliases: ['category', 'expense_category', 'head'] },
    { key: 'desc', label: 'Description', aliases: ['description', 'expense_name', 'particulars', 'remarks', 'name'] },
    { key: 'amount', label: 'Amount', required: true, aliases: ['amount', 'total', 'amt', 'value'] },
    { key: 'mode', label: 'Payment Mode', aliases: ['payment_mode', 'mode'] },
    { key: 'payee', label: 'Payee / Vendor', aliases: ['payee_vendor', 'payee', 'vendor'] },
    { key: 'tax_rate', label: 'GST %', aliases: ['tax_rate', 'gst_rate'] },
    { key: 'gst_amt', label: 'GST Amount', aliases: ['gst_amount', 'gst_amt'] },
    { key: 'ref', label: 'Receipt / Ref No.', aliases: ['reference_receipt_no', 'ref', 'receipt_no', 'receipt'] },
  ],
  personal_expenses: [
    { key: 'date', label: 'Date', aliases: ['date', 'expense_date'] },
    { key: 'category', label: 'Category', aliases: ['category', 'head'] },
    { key: 'desc', label: 'Description', aliases: ['description_remarks', 'description', 'desc', 'particulars', 'remarks'] },
    { key: 'amount', label: 'Amount', required: true, aliases: ['amount', 'amt', 'value'] },
    { key: 'mode', label: 'Payment Mode', aliases: ['payment_mode', 'mode'] },
    { key: 'beneficiary', label: 'Family Member / Beneficiary', aliases: ['beneficiary_family_member', 'beneficiary', 'family_member', 'member'] },
  ],
};

export const IMPORT_ENTITY_LABELS = {
  inventory: 'Inventory Stock',
  purchases: 'Purchase Bills',
  customers: 'Customers Khata',
  suppliers: 'Suppliers Khata',
  shop_expenses: 'Store Expenses',
  personal_expenses: 'Personal Expenses',
};

function getHeaderSignature(rawHeaders = []) {
  return rawHeaders.map(cleanHeader).filter(Boolean).join('|');
}

export function loadImportPresets() {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(PRESET_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function saveImportPreset(rawHeaders = [], entityType, mapping = {}) {
  try {
    if (typeof localStorage === 'undefined') return false;
    const sig = getHeaderSignature(rawHeaders);
    if (!sig) return false;
    const all = loadImportPresets();
    all[`${entityType}::${sig}`] = { entityType, mapping, savedAt: new Date().toISOString() };
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/**
 * Matches alias to column index: prefers exact match across all aliases before partial includes
 */
function findBestHeaderIndex(cleanedHeaders, aliases = [], usedIndices = new Set()) {
  for (const alias of aliases) {
    const idx = cleanedHeaders.findIndex((h, i) => !usedIndices.has(i) && h === alias);
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    if (alias.length < 3) continue;
    const idx = cleanedHeaders.findIndex((h, i) => !usedIndices.has(i) && h.includes(alias));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Suggests column mapping { canonicalKey: colIndex } using saved presets first, then alias matching
 */
export function suggestColumnMapping(rawHeaders = [], entityType = 'inventory') {
  const specs = ENTITY_FIELD_SPECS[entityType] || [];
  const cleaned = rawHeaders.map(cleanHeader);

  const presets = loadImportPresets();
  const sig = getHeaderSignature(rawHeaders);
  const saved = presets[`${entityType}::${sig}`]?.mapping;
  if (saved && typeof saved === 'object') {
    const validated = {};
    specs.forEach(sp => {
      const idx = Number(saved[sp.key]);
      validated[sp.key] = Number.isInteger(idx) && idx >= 0 && idx < rawHeaders.length ? idx : -1;
    });
    return validated;
  }

  const used = new Set();
  const mapping = {};
  specs.forEach(sp => {
    const idx = findBestHeaderIndex(cleaned, sp.aliases, used);
    mapping[sp.key] = idx;
    if (idx !== -1) used.add(idx);
  });
  return mapping;
}

/**
 * Auto-detects the ledger entity type from column headers
 */
export function detectCSVType(rawHeaders = [], sheetName = '') {
  const headers = rawHeaders.map(cleanHeader);
  const lowerSheet = String(sheetName || '').toLowerCase();

  // Summary-only sheets inside exported full workbooks
  if (lowerSheet === 'sales invoices' || (headers.includes('invoice_no') && headers.some(h => h.includes('customer_name')))) {
    return 'sales_invoices';
  }
  if (lowerSheet.includes('payment') || headers.some(h => h === 'receipt_id' || h === 'payment_id')) {
    return 'payments';
  }
  if (lowerSheet.includes('family') || (headers.includes('relationship') && headers.includes('monthly_allowance'))) {
    return 'family_members';
  }

  // 0. Purchase Bills / Line Items detection
  if (
    headers.some(h => h === 'bill_no' || h.includes('purchase_bill') || h === 'challan_no' || h === 'vch_no') &&
    headers.some(h => h.includes('product_name') || h.includes('item_name') || h === 'particulars' || h === 'rate' || h === 'pcs')
  ) {
    return 'purchases';
  }
  if (lowerSheet === 'purchase bills' && headers.some(h => h === 'bill_no' && h.includes('supplier_name'))) {
    return 'purchases_summary';
  }

  // 1. Customers Khata detection
  if (
    headers.some(h => h.includes('customer_name') || h === 'customer' || h.includes('credit_limit'))
  ) {
    return 'customers';
  }

  // 2. Suppliers / Vendors detection
  if (
    headers.some(h => h.includes('supplier') || h.includes('vendor') || h.includes('ifsc') || h.includes('bank_name'))
  ) {
    return 'suppliers';
  }

  // 3. Inventory Items detection
  if (
    headers.some(h => h.includes('item_name') || h.includes('barcode') || h.includes('sku') || h.includes('sell_price') || h.includes('selling_rate') || h === 'mrp' || h === 'particulars')
  ) {
    return 'inventory';
  }

  // 4. Personal Expenses detection
  if (
    headers.some(h => h.includes('beneficiary') || h.includes('family_member') || h.includes('proprietor'))
  ) {
    return 'personal_expenses';
  }

  // 5. Store Expenses detection
  if (
    headers.some(h => h.includes('payee') || h.includes('gst_amount') || h.includes('receipt_no') || h.includes('expense_name')) ||
    lowerSheet.includes('expense')
  ) {
    return 'shop_expenses';
  }

  return 'generic';
}

function valAt(row, idx) {
  if (idx === undefined || idx === null || idx < 0) return '';
  return String(row?.[idx] ?? '').trim();
}

function numAt(row, idx, fallback = 0) {
  const raw = valAt(row, idx).replace(/[,₹\s]/g, '');
  if (raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Pure read-only simulation & validation summary for any mapped import sheet
 */
export function previewMappedImport(rows, entityType, columnMapping, storeState = {}) {
  if (!rows || rows.length < 2) {
    return { totalRows: 0, newCount: 0, updateCount: 0, skippedCount: 0, warnings: ['No data rows found'], previewItems: [] };
  }

  const rawHeaders = rows[0];
  const map = columnMapping || suggestColumnMapping(rawHeaders, entityType);
  const dataRows = rows.slice(1);
  const warnings = [];
  const specs = ENTITY_FIELD_SPECS[entityType] || [];

  const missingReq = specs.filter(sp => sp.required && (map[sp.key] === undefined || map[sp.key] < 0));
  if (missingReq.length > 0 && !(entityType === 'customers' && map.phone >= 0) && !(entityType === 'suppliers' && map.phone >= 0) && !(entityType === 'inventory' && map.barcode >= 0)) {
    warnings.push(`Map required column: ${missingReq.map(m => m.label).join(', ')}`);
  }

  let newCount = 0;
  let updateCount = 0;
  let skippedCount = 0;
  const previewItems = [];

  if (entityType === 'purchases') {
    const existingKeys = new Set(
      (storeState.purchases || []).map(p => `${String(p.bill_no || '').toLowerCase().trim()}__${String(p.supplier_name || '').toLowerCase().trim()}`)
    );
    const seenBills = new Map();

    dataRows.forEach((row, rIdx) => {
      const supplier = valAt(row, map.supplier_name);
      const itemName = valAt(row, map.name);
      const billNo = valAt(row, map.bill_no) || `ROW-${rIdx + 1}`;
      if (!supplier || !itemName) {
        skippedCount++;
        if (previewItems.length < 8) {
          previewItems.push({ action: 'SKIP', title: itemName || supplier || `Row ${rIdx + 2}`, sub: 'Missing Supplier or Product Name', amount: '' });
        }
        return;
      }
      const key = `${billNo.toLowerCase()}__${supplier.toLowerCase()}`;
      const isDup = existingKeys.has(key);
      if (!seenBills.has(key)) {
        seenBills.set(key, isDup ? 'SKIP' : 'NEW');
        if (isDup) skippedCount++;
        else newCount++;
      } else if (isDup) {
        skippedCount++;
      }
      if (previewItems.length < 8) {
        const rate = numAt(row, map.rate, 0);
        const pcs = numAt(row, map.pcs, 1);
        previewItems.push({
          action: isDup ? 'SKIP' : 'NEW',
          title: `${billNo} · ${supplier}`,
          sub: isDup ? `${itemName} (Duplicate bill skipped)` : `${itemName} (${pcs} × ₹${rate})`,
          amount: `₹${(pcs * rate).toFixed(2)}`,
        });
      }
    });

    return { totalRows: dataRows.length, newCount, updateCount: 0, skippedCount, warnings, previewItems };
  }

  dataRows.forEach((row, rIdx) => {
    let action = 'NEW';
    let title = '';
    let sub = '';
    let amount = '';

    if (entityType === 'inventory') {
      const name = valAt(row, map.name);
      const make = valAt(row, map.make);
      const barcode = valAt(row, map.barcode);
      if (!name && !barcode) {
        skippedCount++;
        return;
      }
      const exists = (storeState.inventory || []).some(i =>
        (barcode && i.barcode && i.barcode.toLowerCase() === barcode.toLowerCase()) ||
        (name && i.name && i.name.toLowerCase() === name.toLowerCase() && (!make || !(i.make || '').trim() || (i.make || '').toLowerCase() === make.toLowerCase()))
      );
      action = exists ? 'UPDATE' : 'NEW';
      if (exists) updateCount++; else newCount++;
      title = name || barcode;
      sub = [make, valAt(row, map.category), `Stock: ${numAt(row, map.stock, 0)}`].filter(Boolean).join(' · ');
      amount = numAt(row, map.rate, 0) > 0 ? `₹${numAt(row, map.rate, 0)}` : '';
    } else if (entityType === 'customers') {
      const name = valAt(row, map.name);
      const phone = valAt(row, map.phone);
      if (!name && !phone) {
        skippedCount++;
        return;
      }
      const exists = (storeState.customers || []).some(c =>
        (phone && c.phone && normalizePhone(c.phone) === normalizePhone(phone)) ||
        (name && c.name && c.name.toLowerCase() === name.toLowerCase())
      );
      action = exists ? 'UPDATE' : 'NEW';
      if (exists) updateCount++; else newCount++;
      title = name || phone;
      sub = [phone, valAt(row, map.gstin)].filter(Boolean).join(' · ') || 'Customer account';
    } else if (entityType === 'suppliers') {
      const name = valAt(row, map.name);
      const phone = valAt(row, map.phone);
      if (!name && !phone) {
        skippedCount++;
        return;
      }
      const exists = (storeState.vendors || []).some(v =>
        (phone && v.phone && normalizePhone(v.phone) === normalizePhone(phone)) ||
        (name && v.name && v.name.toLowerCase() === name.toLowerCase())
      );
      action = exists ? 'UPDATE' : 'NEW';
      if (exists) updateCount++; else newCount++;
      title = name || phone;
      sub = [phone, valAt(row, map.gstin)].filter(Boolean).join(' · ') || 'Supplier ledger';
    } else if (entityType === 'shop_expenses' || entityType === 'personal_expenses') {
      const amt = numAt(row, map.amount, 0);
      if (amt <= 0) {
        skippedCount++;
        if (previewItems.length < 8) {
          previewItems.push({ action: 'SKIP', title: valAt(row, map.desc) || `Row ${rIdx + 2}`, sub: 'Zero or missing amount', amount: '₹0' });
        }
        return;
      }
      newCount++;
      title = valAt(row, map.desc) || valAt(row, map.category) || 'Expense';
      sub = [valAt(row, map.date) || today(), valAt(row, map.category), valAt(row, map.beneficiary)].filter(Boolean).join(' · ');
      amount = `₹${amt.toFixed(2)}`;
    }

    if (previewItems.length < 8 && title) {
      previewItems.push({ action, title, sub, amount });
    }
  });

  return { totalRows: dataRows.length, newCount, updateCount, skippedCount, warnings, previewItems };
}

/**
 * Summarizes all tabs inside a multi-sheet workbook for the Multi-Sheet Checklist
 */
export function detectWorkbookSheets(sheets = {}) {
  const sheetNames = Object.keys(sheets || {});
  const items = sheetNames.map((name) => {
    const rows = sheets[name] || [];
    const hasData = rows.length >= 2;
    const rawType = hasData ? detectCSVType(rows[0], name) : 'empty';
    const importable = Boolean(ENTITY_FIELD_SPECS[rawType]);
    return {
      sheetName: name,
      rowCount: Math.max(0, rows.length - 1),
      detectedType: rawType,
      importable,
      selected: importable,
      reason: rawType === 'sales_invoices' || rawType === 'payments' || rawType === 'family_members'
        ? 'Restored via .rfbackup snapshot'
        : rawType === 'purchases_summary'
        ? 'Summary tab — use Purchase Line Items for full import'
        : !hasData
        ? 'No data rows'
        : '',
    };
  });

  // Prefer Purchase Line Items over Purchase Bills summary if both exist
  const hasPurItems = items.some(s => s.sheetName === 'Purchase Line Items' && s.selected);
  if (hasPurItems) {
    items.forEach(s => {
      if (s.sheetName === 'Purchase Bills') {
        s.selected = false;
        s.importable = false;
        s.detectedType = 'purchases_summary';
        s.reason = 'Skipped automatically — Purchase Line Items is selected';
      }
    });
  }

  return items;
}

/**
 * Parses and merges CUSTOMERS
 */
export function importCustomersFromRows(rows, existingCustomers = [], columnMapping = null) {
  if (!rows || rows.length < 2) return { count: 0, items: [...existingCustomers] };

  const map = columnMapping || suggestColumnMapping(rows[0], 'customers');
  if (map.name < 0 && map.phone < 0) {
    throw new Error('Spreadsheet must contain a "Customer Name" or "Phone" column');
  }

  const updatedCustomers = [...existingCustomers];
  let importedCount = 0;

  for (const row of rows.slice(1)) {
    const name = valAt(row, map.name);
    const phone = valAt(row, map.phone);
    if (!name && !phone) continue;

    const email = valAt(row, map.email);
    const address = valAt(row, map.address);
    const state = valAt(row, map.state);
    const gstin = valAt(row, map.gstin).toUpperCase();
    const opening = numAt(row, map.opening_outstanding, 0);
    const limit = numAt(row, map.credit_limit, 0);

    const existingIdx = updatedCustomers.findIndex(c => {
      if (phone && c.phone && normalizePhone(c.phone) === normalizePhone(phone)) return true;
      if (name && c.name && c.name.toLowerCase() === name.toLowerCase()) return true;
      return false;
    });

    if (existingIdx !== -1) {
      updatedCustomers[existingIdx] = {
        ...updatedCustomers[existingIdx],
        name: name || updatedCustomers[existingIdx].name,
        phone: phone || updatedCustomers[existingIdx].phone,
        email: email || updatedCustomers[existingIdx].email,
        address: address || updatedCustomers[existingIdx].address,
        state: state || updatedCustomers[existingIdx].state,
        gstin: gstin || updatedCustomers[existingIdx].gstin,
        credit_limit: limit || updatedCustomers[existingIdx].credit_limit
      };
    } else {
      updatedCustomers.push({
        id: uid(),
        name: name || 'Valued Customer',
        phone,
        email,
        address,
        state,
        gstin,
        opening_outstanding: opening,
        credit_limit: limit,
        created_at: new Date().toISOString()
      });
    }
    importedCount++;
  }

  return { count: importedCount, items: updatedCustomers };
}

/**
 * Parses and merges SUPPLIERS / VENDORS
 */
export function importSuppliersFromRows(rows, existingVendors = [], columnMapping = null) {
  if (!rows || rows.length < 2) return { count: 0, items: [...existingVendors] };

  const map = columnMapping || suggestColumnMapping(rows[0], 'suppliers');
  if (map.name < 0 && map.phone < 0) {
    throw new Error('Spreadsheet must contain a "Supplier Name" or "Phone" column');
  }

  const updatedVendors = [...existingVendors];
  let importedCount = 0;

  for (const row of rows.slice(1)) {
    const name = valAt(row, map.name);
    const phone = valAt(row, map.phone);
    if (!name && !phone) continue;

    const contactPerson = valAt(row, map.contact_person);
    const email = valAt(row, map.email);
    const address = valAt(row, map.address);
    const state = valAt(row, map.state);
    const gstin = valAt(row, map.gstin).toUpperCase();
    const pan = valAt(row, map.pan).toUpperCase();
    const bankName = valAt(row, map.bank_name);
    const accountNo = valAt(row, map.account_no);
    const ifsc = valAt(row, map.ifsc_code).toUpperCase();
    const upiId = valAt(row, map.upi_id).toLowerCase();
    const opening = numAt(row, map.opening_balance, 0);

    const existingIdx = updatedVendors.findIndex(v => {
      if (phone && v.phone && normalizePhone(v.phone) === normalizePhone(phone)) return true;
      if (name && v.name && v.name.toLowerCase() === name.toLowerCase()) return true;
      return false;
    });

    if (existingIdx !== -1) {
      updatedVendors[existingIdx] = {
        ...updatedVendors[existingIdx],
        name: name || updatedVendors[existingIdx].name,
        contact_person: contactPerson || updatedVendors[existingIdx].contact_person,
        phone: phone || updatedVendors[existingIdx].phone,
        email: email || updatedVendors[existingIdx].email,
        address: address || updatedVendors[existingIdx].address,
        state: state || updatedVendors[existingIdx].state,
        gstin: gstin || updatedVendors[existingIdx].gstin,
        pan: pan || updatedVendors[existingIdx].pan,
        bank_name: bankName || updatedVendors[existingIdx].bank_name,
        account_no: accountNo || updatedVendors[existingIdx].account_no,
        ifsc_code: ifsc || updatedVendors[existingIdx].ifsc_code || updatedVendors[existingIdx].ifsc,
        upi_id: upiId || updatedVendors[existingIdx].upi_id
      };
    } else {
      updatedVendors.push({
        id: 'vend_' + uid(),
        name: name || 'Supplier',
        contact_person: contactPerson,
        phone,
        email,
        address,
        state,
        state_code: getStateCodeFromName(state) || resolveStateFromGSTIN(gstin).code || '',
        gstin,
        pan,
        bank_name: bankName,
        account_no: accountNo,
        ifsc_code: ifsc,
        upi_id: upiId,
        opening_balance: opening,
        outstanding: opening,
        created_at: new Date().toISOString()
      });
    }
    importedCount++;
  }

  return { count: importedCount, items: updatedVendors };
}

/**
 * Parses and merges INVENTORY ITEMS
 */
export function importInventoryFromRows(rows, existingInventory = [], columnMapping = null) {
  if (!rows || rows.length < 2) return { count: 0, items: [...existingInventory] };

  const map = columnMapping || suggestColumnMapping(rows[0], 'inventory');
  if (map.name < 0 && map.barcode < 0) {
    throw new Error('Spreadsheet must contain an "Item Name" or "Barcode" column');
  }

  const updatedInventory = [...existingInventory];
  let importedCount = 0;

  for (const row of rows.slice(1)) {
    const name = valAt(row, map.name);
    const make = valAt(row, map.make);
    const barcode = valAt(row, map.barcode);
    if (!name && !barcode) continue;

    const category = valAt(row, map.category);
    const hsn = valAt(row, map.hsn);
    const unit = (valAt(row, map.unit) || 'pcs').toLowerCase();
    const buyPrice = numAt(row, map.purchase_rate, 0);
    const sellPrice = numAt(row, map.rate, 0);
    const mrpVal = numAt(row, map.mrp, 0);
    const taxRate = map.gst_rate >= 0 && valAt(row, map.gst_rate) !== '' ? numAt(row, map.gst_rate, 5) : 5;
    const stock = numAt(row, map.stock, 0);
    const minStock = map.low_stock_alert >= 0 && valAt(row, map.low_stock_alert) !== '' ? numAt(row, map.low_stock_alert, 5) : 5;
    const godown = valAt(row, map.godown) || 'Main';

    const existingIdx = updatedInventory.findIndex(i => {
      if (barcode && i.barcode && i.barcode.toLowerCase() === barcode.toLowerCase()) return true;
      if (name && i.name && i.name.toLowerCase() === name.toLowerCase()) {
        if (!make || !(i.make || '').trim() || (i.make || '').toLowerCase() === make.toLowerCase()) return true;
      }
      return false;
    });

    if (existingIdx !== -1) {
      const ex = updatedInventory[existingIdx];
      updatedInventory[existingIdx] = {
        ...ex,
        name: name || ex.name,
        make: make || ex.make || '',
        barcode: barcode || ex.barcode,
        category: category || ex.category || '',
        hsn: hsn || ex.hsn || '',
        unit: unit || ex.unit || 'pcs',
        purchase_rate: buyPrice > 0 ? buyPrice : (ex.purchase_rate || 0),
        rate: sellPrice > 0 ? sellPrice : (ex.rate || 0),
        mrp: mrpVal > 0 ? mrpVal : (sellPrice > 0 ? sellPrice : (ex.mrp || 0)),
        gst_rate: taxRate,
        stock: stock !== 0 ? stock : ex.stock,
        low_stock_alert: minStock,
        godown: godown || ex.godown || 'Main'
      };
    } else {
      const effectiveRate = sellPrice > 0 ? sellPrice : (mrpVal > 0 ? mrpVal : buyPrice);
      updatedInventory.push({
        id: 'inv_' + uid(),
        name: name || 'Unnamed Item',
        make,
        barcode,
        code: barcode,
        category,
        hsn,
        unit,
        purchase_rate: buyPrice,
        rate: effectiveRate,
        mrp: mrpVal > 0 ? mrpVal : effectiveRate,
        gst_rate: taxRate,
        stock,
        low_stock_alert: minStock,
        godown,
        item_type: 'product',
        price_mode: 'excl',
        created_at: new Date().toISOString()
      });
    }
    importedCount++;
  }

  return { count: importedCount, items: updatedInventory };
}

/**
 * Parses and appends STORE EXPENSES
 */
export function importShopExpensesFromRows(rows, existingExpenses = [], columnMapping = null) {
  if (!rows || rows.length < 2) return { count: 0, items: [...existingExpenses] };

  const map = columnMapping || suggestColumnMapping(rows[0], 'shop_expenses');
  const updatedExpenses = [...existingExpenses];
  let importedCount = 0;

  for (const row of rows.slice(1)) {
    const amount = numAt(row, map.amount, 0);
    if (amount <= 0) continue;

    const date = valAt(row, map.date) || today();
    const category = valAt(row, map.category) || 'General Shop Expense';
    const desc = valAt(row, map.desc) || 'Imported expense voucher';
    const mode = valAt(row, map.mode) || 'Cash';
    const payee = valAt(row, map.payee);
    const taxRate = numAt(row, map.tax_rate, 0);
    const gstAmt = numAt(row, map.gst_amt, 0);
    const ref = valAt(row, map.ref);

    updatedExpenses.push({
      id: uid(),
      date,
      category,
      desc,
      name: desc,
      amount,
      mode,
      payee,
      tax_rate: taxRate,
      gst_amt: gstAmt,
      ref,
      created_at: new Date().toISOString()
    });
    importedCount++;
  }

  return { count: importedCount, items: updatedExpenses };
}

/**
 * Parses and appends PERSONAL & HOUSEHOLD EXPENSES
 */
export function importPersonalExpensesFromRows(rows, existingPersonalExpenses = [], familyMembers = [], columnMapping = null) {
  if (!rows || rows.length < 2) return { count: 0, items: [...existingPersonalExpenses] };

  const map = columnMapping || suggestColumnMapping(rows[0], 'personal_expenses');
  const memberNameMap = (familyMembers || []).reduce((acc, m) => {
    acc[m.name.toLowerCase()] = m.id;
    return acc;
  }, {});

  const updatedPersonal = [...existingPersonalExpenses];
  let importedCount = 0;

  for (const row of rows.slice(1)) {
    const amount = numAt(row, map.amount, 0);
    if (amount <= 0) continue;

    const date = valAt(row, map.date) || today();
    const category = valAt(row, map.category) || 'Household';
    const desc = valAt(row, map.desc) || 'Personal drawing';
    const mode = valAt(row, map.mode) || 'Cash';
    const beneficiary = valAt(row, map.beneficiary) || 'General Household';
    const memberId = memberNameMap[beneficiary.toLowerCase()] || null;

    updatedPersonal.push({
      id: uid(),
      date,
      category,
      desc,
      amount,
      mode,
      member_id: memberId,
      member_name: beneficiary,
      created_at: new Date().toISOString()
    });
    importedCount++;
  }

  return { count: importedCount, items: updatedPersonal };
}

/**
 * Parses and imports Purchase Bills (grouping multi-line rows by Bill No + Supplier Name)
 * Deduplicates against existingPurchases by (bill_no + supplier_name) unless allowDuplicates is set.
 */
export async function importPurchasesFromRows(rows, addPurchaseRecord, firm = null, options = {}) {
  if (!rows || rows.length < 2) return { count: 0, skipped: 0 };

  const { columnMapping = null, existingPurchases = [], allowDuplicates = false } = options;
  const map = columnMapping || suggestColumnMapping(rows[0], 'purchases');

  if (map.supplier_name < 0 || map.name < 0) {
    throw new Error('Purchase sheet must contain "Supplier Name" and "Product Name" columns');
  }

  const existingKeys = new Set(
    (existingPurchases || []).map(p => `${String(p.bill_no || '').toLowerCase().trim()}__${String(p.supplier_name || '').toLowerCase().trim()}`)
  );

  const firmCode = resolveStateFromGSTIN(firm?.gstin).code || getStateCodeFromName(firm?.state) || '';
  const groups = new Map();
  let skippedDuplicates = 0;

  for (const row of rows.slice(1)) {
    const supplier = valAt(row, map.supplier_name);
    const itemName = valAt(row, map.name);
    if (!supplier || !itemName) continue;

    const billNo = valAt(row, map.bill_no) || ('IMP/' + uid().toUpperCase());
    const key = `${billNo.toLowerCase()}__${supplier.toLowerCase()}`;

    if (!allowDuplicates && existingKeys.has(key)) {
      if (!groups.has(key)) {
        groups.set(key, { __skipDuplicate: true });
        skippedDuplicates++;
      }
      continue;
    }

    const dateVal = valAt(row, map.date) || today();
    if (!groups.has(key)) {
      const gstin = valAt(row, map.supplier_gstin).toUpperCase();
      const gstState = resolveStateFromGSTIN(gstin);
      const stName = valAt(row, map.supplier_state) || gstState.state || '';
      const stCode = gstState.code || getStateCodeFromName(stName) || '';
      const rawMode = valAt(row, map.payment_method).toLowerCase();
      const payMode = rawMode.includes('cash') ? 'cash' : (rawMode.includes('bank') || rawMode.includes('online') || rawMode.includes('upi')) ? 'online' : 'credit';

      groups.set(key, {
        bill_no: billNo,
        date: dateVal,
        supplier_name: supplier,
        supplier_gstin: gstin,
        supplier_state: stName,
        supplier_state_code: stCode,
        is_igst: Boolean(firmCode && stCode && firmCode !== stCode),
        challan_no: valAt(row, map.challan_no),
        transporter: valAt(row, map.transporter),
        payment_method: payMode,
        disc_scheme: numAt(row, map.disc_scheme, 0),
        cd_amt: numAt(row, map.cd_amt, 0),
        packing: numAt(row, map.packing, 0),
        round_off: map.round_off >= 0 && valAt(row, map.round_off) !== '' ? numAt(row, map.round_off, 0) : null,
        items: []
      });
    }

    const bill = groups.get(key);
    const pcs = map.pcs >= 0 ? numAt(row, map.pcs, 0) : 1;
    const mtr = numAt(row, map.mtr, 0);
    const rate = numAt(row, map.rate, 0);
    const gstRate = map.gst_rate >= 0 && valAt(row, map.gst_rate) !== '' ? numAt(row, map.gst_rate, 5) : 5;
    const lineCalc = calcPurchaseItem({ pcs, mtr, rate, gst_rate: gstRate }, bill.is_igst);

    bill.items.push({
      category: valAt(row, map.category),
      make: valAt(row, map.make),
      name: itemName,
      pcs,
      mtr,
      qty: lineCalc.effectiveQty || 1,
      unit: valAt(row, map.unit) || (mtr > 0 ? 'metre' : 'pcs'),
      rate,
      purchase_rate: rate,
      hsn: valAt(row, map.hsn),
      gst_rate: gstRate,
      taxable: lineCalc.taxable,
      gst_amount: lineCalc.gstAmt,
      selling_rate: map.selling_rate >= 0 && numAt(row, map.selling_rate, 0) > 0 ? numAt(row, map.selling_rate, 0) : undefined,
      mrp: map.mrp >= 0 && numAt(row, map.mrp, 0) > 0 ? numAt(row, map.mrp, 0) : undefined,
      update_selling_price: map.selling_rate >= 0 && numAt(row, map.selling_rate, 0) > 0
    });
  }

  let billsImported = 0;
  for (const bill of groups.values()) {
    if (bill.__skipDuplicate || !bill.items?.length) continue;
    const totals = buildPurchaseTotals(bill.items, {
      is_igst: bill.is_igst,
      disc_scheme: bill.disc_scheme,
      cd_amt: bill.cd_amt,
      packing: bill.packing,
      packing_gst_rate: 5,
      round_off: bill.round_off,
      round_off_manual: bill.round_off !== null
    });

    const res = await addPurchaseRecord({
      ...bill,
      subtotal: totals.itemsSubtotal,
      taxable_amount: totals.totalTaxable,
      cgst_amount: totals.cgstAmt,
      sgst_amount: totals.sgstAmt,
      igst_amount: totals.igstAmt,
      gst_amount: totals.totalGST,
      gst_rate: totals.effectiveGstRate,
      round_off: totals.roundOff,
      total_pcs: totals.totalPcs,
      total_mtr: totals.totalMtr,
      amount: totals.grandTotal
    });
    if (res?.ok) billsImported++;
  }

  return { count: billsImported, skipped: skippedDuplicates };
}

/**
 * Commits one or more mapped sheets into the ERP store atomically with duplicate protection.
 */
export async function commitMappedSheets(sheetJobs = [], storeActions, getState) {
  const { patch, save, addPurchaseRecord, firm } = storeActions;
  let totalProcessed = 0;
  let totalSkipped = 0;
  const summaryParts = [];

  for (const job of sheetJobs) {
    const { entityType, rows, mapping } = job;
    if (!rows || rows.length < 2) continue;
    const current = typeof getState === 'function' ? getState() : storeActions;

    if (entityType === 'customers') {
      const res = importCustomersFromRows(rows, current.customers || [], mapping);
      patch({ customers: res.items });
      totalProcessed += res.count;
      if (res.count > 0) summaryParts.push(`${res.count} customers`);
    } else if (entityType === 'suppliers') {
      const res = importSuppliersFromRows(rows, current.vendors || [], mapping);
      patch({ vendors: res.items });
      totalProcessed += res.count;
      if (res.count > 0) summaryParts.push(`${res.count} suppliers`);
    } else if (entityType === 'inventory') {
      const res = importInventoryFromRows(rows, current.inventory || [], mapping);
      patch({ inventory: res.items });
      totalProcessed += res.count;
      if (res.count > 0) summaryParts.push(`${res.count} items`);
    } else if (entityType === 'purchases') {
      const res = await importPurchasesFromRows(rows, addPurchaseRecord, firm, {
        columnMapping: mapping,
        existingPurchases: current.purchases || [],
        allowDuplicates: false
      });
      totalProcessed += res.count;
      totalSkipped += res.skipped || 0;
      if (res.count > 0) summaryParts.push(`${res.count} purchase bills`);
    } else if (entityType === 'shop_expenses') {
      const res = importShopExpensesFromRows(rows, current.expenses || [], mapping);
      patch({ expenses: res.items });
      totalProcessed += res.count;
      if (res.count > 0) summaryParts.push(`${res.count} store expenses`);
    } else if (entityType === 'personal_expenses') {
      const res = importPersonalExpensesFromRows(rows, current.personal_expenses || [], current.family_members || [], mapping);
      patch({ personal_expenses: res.items });
      totalProcessed += res.count;
      if (res.count > 0) summaryParts.push(`${res.count} personal expenses`);
    }
  }

  await save();
  return { totalProcessed, totalSkipped, summaryParts };
}
