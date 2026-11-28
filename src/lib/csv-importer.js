/**
 * RetailFlow ERP — Complete CSV & Data Import Engine
 * 
 * Supports:
 * - RFC 4180 parsing with quotes, commas, newlines & BOM handling
 * - Auto-detection of ledger type (Customers, Suppliers, Inventory, Expenses)
 * - Safe merging & deduplication against existing database records
 */

import { uid, today, normalizePhone, buildPurchaseTotals, calcPurchaseItem } from '../engine/calc.js';
import { resolveStateFromGSTIN, getStateCodeFromName } from './constants.js';

/**
 * Robust RFC 4180 CSV parser
 */
export function parseCSV(rawText) {
  if (!rawText) return [];

  // Strip UTF-8 BOM if present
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
          // Escaped double quote
          currentCell += '"';
          i += 2;
          continue;
        } else {
          // End of quoted cell
          insideQuotes = false;
          i++;
          continue;
        }
      } else {
        currentCell += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (nextChar === '\n') i++;
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
        continue;
      } else {
        currentCell += char;
        i++;
        continue;
      }
    }
  }

  // Push final trailing cell/row
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  // Filter out empty rows
  return rows.filter(r => r.some(c => c !== ''));
}

/**
 * Normalizes header string to lowercase snake_case
 */
function cleanHeader(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

/**
 * Auto-detects the ledger entity type from the CSV headers
 */
export function detectCSVType(rawHeaders = []) {
  const headers = rawHeaders.map(cleanHeader);

  // 0. Purchase Bills / Line Items detection
  if (
    headers.some(h => h === 'bill_no' || h.includes('purchase_bill') || h === 'challan_no') &&
    headers.some(h => h.includes('product_name') || h.includes('item_name') || h === 'rate' || h === 'pcs')
  ) {
    return 'purchases';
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
    headers.some(h => h.includes('item_name') || h.includes('barcode') || h.includes('sku') || h.includes('sell_price') || h.includes('selling_rate') || h.includes('mrp'))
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
    headers.some(h => h.includes('payee') || h.includes('gst_amount') || h.includes('receipt_no') || h.includes('expense_name'))
  ) {
    return 'shop_expenses';
  }

  return 'generic';
}

/**
 * Helper to match column indices by alternative aliases
 */
function getColIndex(headers, aliases) {
  for (const alias of aliases) {
    const idx = headers.findIndex(h => h === alias || h.includes(alias));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Parses and merges CUSTOMERS
 */
export function importCustomersFromRows(rows, existingCustomers = []) {
  if (!rows || rows.length < 2) return { count: 0, items: [] };

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxName = getColIndex(headers, ['customer_name', 'name', 'party_name', 'party']);
  const idxPhone = getColIndex(headers, ['mobile_phone', 'phone', 'mobile', 'contact']);
  const idxEmail = getColIndex(headers, ['email_address', 'email']);
  const idxAddress = getColIndex(headers, ['billing_address', 'address', 'city']);
  const idxState = getColIndex(headers, ['state']);
  const idxGstin = getColIndex(headers, ['gstin', 'gst']);
  const idxOpening = getColIndex(headers, ['opening_balance', 'opening', 'balance']);
  const idxLimit = getColIndex(headers, ['credit_limit', 'limit']);

  if (idxName === -1 && idxPhone === -1) {
    throw new Error('CSV must contain at least a "Customer Name" or "Phone" column');
  }

  const updatedCustomers = [...existingCustomers];
  let importedCount = 0;

  for (const row of dataRows) {
    const name = (idxName !== -1 ? row[idxName] : '').trim();
    const phone = (idxPhone !== -1 ? row[idxPhone] : '').trim();
    if (!name && !phone) continue;

    const email = idxEmail !== -1 ? row[idxEmail] : '';
    const address = idxAddress !== -1 ? row[idxAddress] : '';
    const state = idxState !== -1 ? row[idxState] : '';
    const gstin = idxGstin !== -1 ? (row[idxGstin] || '').toUpperCase() : '';
    const opening = idxOpening !== -1 ? Number(row[idxOpening]) || 0 : 0;
    const limit = idxLimit !== -1 ? Number(row[idxLimit]) || 0 : 0;

    // Check if customer already exists by phone or name
    const existingIdx = updatedCustomers.findIndex(c => {
      if (phone && c.phone && normalizePhone(c.phone) === normalizePhone(phone)) return true;
      if (name && c.name && c.name.toLowerCase() === name.toLowerCase()) return true;
      return false;
    });

    if (existingIdx !== -1) {
      // Merge / Update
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
      // Append new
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
export function importSuppliersFromRows(rows, existingVendors = []) {
  if (!rows || rows.length < 2) return { count: 0, items: [] };

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxName = getColIndex(headers, ['supplier_vendor_name', 'supplier_name', 'vendor_name', 'name']);
  const idxPerson = getColIndex(headers, ['contact_person', 'person']);
  const idxPhone = getColIndex(headers, ['mobile_phone', 'phone', 'mobile']);
  const idxEmail = getColIndex(headers, ['email_address', 'email']);
  const idxAddress = getColIndex(headers, ['address', 'city']);
  const idxState = getColIndex(headers, ['state']);
  const idxGstin = getColIndex(headers, ['gstin', 'gst']);
  const idxBank = getColIndex(headers, ['bank_name', 'bank']);
  const idxAccount = getColIndex(headers, ['bank_account_number', 'account_number', 'account_no']);
  const idxIfsc = getColIndex(headers, ['ifsc_code', 'ifsc']);
  const idxUpi = getColIndex(headers, ['upi_id', 'upi']);
  const idxOpening = getColIndex(headers, ['opening_balance', 'opening']);

  if (idxName === -1 && idxPhone === -1) {
    throw new Error('CSV must contain at least a "Supplier Name" or "Phone" column');
  }

  const updatedVendors = [...existingVendors];
  let importedCount = 0;

  for (const row of dataRows) {
    const name = (idxName !== -1 ? row[idxName] : '').trim();
    const phone = (idxPhone !== -1 ? row[idxPhone] : '').trim();
    if (!name && !phone) continue;

    const contactPerson = idxPerson !== -1 ? row[idxPerson] : '';
    const email = idxEmail !== -1 ? row[idxEmail] : '';
    const address = idxAddress !== -1 ? row[idxAddress] : '';
    const state = idxState !== -1 ? row[idxState] : '';
    const gstin = idxGstin !== -1 ? (row[idxGstin] || '').toUpperCase() : '';
    const bankName = idxBank !== -1 ? row[idxBank] : '';
    const accountNo = idxAccount !== -1 ? row[idxAccount] : '';
    const ifsc = idxIfsc !== -1 ? (row[idxIfsc] || '').toUpperCase() : '';
    const upiId = idxUpi !== -1 ? row[idxUpi] : '';
    const opening = idxOpening !== -1 ? Number(row[idxOpening]) || 0 : 0;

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
export function importInventoryFromRows(rows, existingInventory = []) {
  if (!rows || rows.length < 2) return { count: 0, items: [] };

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxName = getColIndex(headers, ['item_name', 'product_name', 'name', 'product', 'description']);
  const idxMake = getColIndex(headers, ['make', 'brand', 'manufacturer']);
  const idxCode = getColIndex(headers, ['barcode_sku', 'barcode', 'sku', 'code']);
  const idxCategory = getColIndex(headers, ['category', 'cat']);
  const idxHsn = getColIndex(headers, ['hsn_sac_code', 'hsn_code', 'hsn', 'sac']);
  const idxUnit = getColIndex(headers, ['measurement_unit', 'unit', 'uom']);
  const idxBuy = getColIndex(headers, ['purchase_cost', 'purchase_rate', 'buy_price', 'cost']);
  const idxSell = getColIndex(headers, ['selling_rate', 'selling_price', 'sell_price', 'rate', 'selling_price_mrp']);
  const idxMrp = getColIndex(headers, ['mrp']);
  const idxTax = getColIndex(headers, ['tax_rate', 'gst_rate', 'gst']);
  const idxStock = getColIndex(headers, ['current_stock_balance', 'current_stock', 'stock', 'qty']);
  const idxMin = getColIndex(headers, ['min_stock_alert_level', 'low_stock_alert', 'min_stock', 'low_stock']);
  const idxGodown = getColIndex(headers, ['godown', 'warehouse']);

  if (idxName === -1 && idxCode === -1) {
    throw new Error('Spreadsheet must contain an "Item Name" or "Barcode" column');
  }

  const updatedInventory = [...existingInventory];
  let importedCount = 0;

  for (const row of dataRows) {
    const name = (idxName !== -1 ? row[idxName] : '').trim();
    const make = (idxMake !== -1 ? row[idxMake] : '').trim();
    const barcode = (idxCode !== -1 ? row[idxCode] : '').trim();
    if (!name && !barcode) continue;

    const category = (idxCategory !== -1 ? row[idxCategory] : '').trim();
    const hsn = (idxHsn !== -1 ? row[idxHsn] : '').trim();
    const unit = (idxUnit !== -1 ? (row[idxUnit] || 'pcs') : 'pcs').toLowerCase();
    const buyPrice = idxBuy !== -1 ? Number(row[idxBuy]) || 0 : 0;
    const sellPrice = idxSell !== -1 ? Number(row[idxSell]) || 0 : 0;
    const mrpVal = idxMrp !== -1 ? Number(row[idxMrp]) || 0 : 0;
    const taxRate = idxTax !== -1 ? Number(row[idxTax]) || 5 : 5;
    const stock = idxStock !== -1 ? Number(row[idxStock]) || 0 : 0;
    const minStock = idxMin !== -1 ? Number(row[idxMin]) || 5 : 5;
    const godown = (idxGodown !== -1 ? row[idxGodown] : '').trim() || 'Main';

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
export function importShopExpensesFromRows(rows, existingExpenses = []) {
  if (!rows || rows.length < 2) return { count: 0, items: [] };

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxDate = getColIndex(headers, ['date']);
  const idxCategory = getColIndex(headers, ['category']);
  const idxDesc = getColIndex(headers, ['description', 'name']);
  const idxAmount = getColIndex(headers, ['amount']);
  const idxMode = getColIndex(headers, ['payment_mode', 'mode']);
  const idxPayee = getColIndex(headers, ['payee_vendor', 'payee', 'vendor']);
  const idxTaxRate = getColIndex(headers, ['tax_rate']);
  const idxGstAmt = getColIndex(headers, ['gst_amount']);
  const idxRef = getColIndex(headers, ['reference_receipt_no', 'ref', 'receipt']);

  const updatedExpenses = [...existingExpenses];
  let importedCount = 0;

  for (const row of dataRows) {
    const amount = idxAmount !== -1 ? Number(row[idxAmount]) || 0 : 0;
    if (amount <= 0) continue;

    const date = idxDate !== -1 && row[idxDate] ? row[idxDate] : today();
    const category = idxCategory !== -1 ? row[idxCategory] : 'General Shop Expense';
    const desc = idxDesc !== -1 ? row[idxDesc] : 'Imported expense voucher';
    const mode = idxMode !== -1 ? row[idxMode] : 'Cash';
    const payee = idxPayee !== -1 ? row[idxPayee] : '';
    const taxRate = idxTaxRate !== -1 ? Number(row[idxTaxRate]) || 0 : 0;
    const gstAmt = idxGstAmt !== -1 ? Number(row[idxGstAmt]) || 0 : 0;
    const ref = idxRef !== -1 ? row[idxRef] : '';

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
export function importPersonalExpensesFromRows(rows, existingPersonalExpenses = [], familyMembers = []) {
  if (!rows || rows.length < 2) return { count: 0, items: [] };

  const rawHeaders = rows[0];
  const headers = rawHeaders.map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxDate = getColIndex(headers, ['date']);
  const idxCategory = getColIndex(headers, ['category']);
  const idxDesc = getColIndex(headers, ['description_remarks', 'description', 'desc']);
  const idxAmount = getColIndex(headers, ['amount']);
  const idxMode = getColIndex(headers, ['payment_mode', 'mode']);
  const idxBeneficiary = getColIndex(headers, ['beneficiary_family_member', 'beneficiary', 'member']);

  const memberNameMap = (familyMembers || []).reduce((acc, m) => {
    acc[m.name.toLowerCase()] = m.id;
    return acc;
  }, {});

  const updatedPersonal = [...existingPersonalExpenses];
  let importedCount = 0;

  for (const row of dataRows) {
    const amount = idxAmount !== -1 ? Number(row[idxAmount]) || 0 : 0;
    if (amount <= 0) continue;

    const date = idxDate !== -1 && row[idxDate] ? row[idxDate] : today();
    const category = idxCategory !== -1 ? row[idxCategory] : 'Household';
    const desc = idxDesc !== -1 ? row[idxDesc] : 'Personal drawing';
    const mode = idxMode !== -1 ? row[idxMode] : 'Cash';
    const beneficiary = idxBeneficiary !== -1 ? row[idxBeneficiary] : 'General Household';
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
 * and posts each bill through store.addPurchaseRecord so stock & vendor khata sync atomically.
 */
export async function importPurchasesFromRows(rows, addPurchaseRecord, firm = null) {
  if (!rows || rows.length < 2) return { count: 0 };

  const headers = rows[0].map(cleanHeader);
  const dataRows = rows.slice(1);

  const idxBill = getColIndex(headers, ['bill_no', 'invoice_no', 'purchase_bill_no']);
  const idxDate = getColIndex(headers, ['invoice_date', 'date']);
  const idxSupplier = getColIndex(headers, ['supplier_name', 'vendor_name', 'supplier']);
  const idxGstin = getColIndex(headers, ['supplier_gstin', 'gstin']);
  const idxState = getColIndex(headers, ['supplier_state', 'state']);
  const idxChallan = getColIndex(headers, ['challan_no', 'challan']);
  const idxTransporter = getColIndex(headers, ['transporter']);
  const idxPayMode = getColIndex(headers, ['bill_payment_mode', 'payment_mode', 'bill_type']);
  const idxCat = getColIndex(headers, ['category']);
  const idxMake = getColIndex(headers, ['make', 'brand']);
  const idxItem = getColIndex(headers, ['product_name', 'item_name', 'name']);
  const idxPcs = getColIndex(headers, ['pcs', 'qty', 'quantity']);
  const idxMtr = getColIndex(headers, ['mtr', 'meters']);
  const idxUnit = getColIndex(headers, ['unit', 'uom']);
  const idxRate = getColIndex(headers, ['rate', 'purchase_rate', 'cost']);
  const idxHsn = getColIndex(headers, ['hsn_code', 'hsn']);
  const idxGst = getColIndex(headers, ['gst', 'gst_rate', 'tax_rate']);
  const idxSp = getColIndex(headers, ['retail_sp', 'selling_rate', 'selling_price']);
  const idxMrp = getColIndex(headers, ['mrp']);
  const idxDisc = getColIndex(headers, ['bill_disc_scheme', 'disc_scheme', 'discount']);
  const idxCd = getColIndex(headers, ['bill_cd_amt', 'cd_amt']);
  const idxPack = getColIndex(headers, ['bill_packing', 'packing']);
  const idxRound = getColIndex(headers, ['bill_round_off', 'round_off']);

  if (idxSupplier === -1 || idxItem === -1) {
    throw new Error('Purchase sheet must contain "Supplier Name" and "Product Name" columns');
  }

  const firmCode = resolveStateFromGSTIN(firm?.gstin).code || getStateCodeFromName(firm?.state) || '';
  const groups = new Map();

  for (const row of dataRows) {
    const supplier = (row[idxSupplier] || '').trim();
    const itemName = (row[idxItem] || '').trim();
    if (!supplier || !itemName) continue;

    const billNo = (idxBill !== -1 ? row[idxBill] : '').trim() || ('IMP/' + uid().toUpperCase());
    const dateVal = (idxDate !== -1 ? row[idxDate] : '').trim() || today();
    const key = `${billNo.toLowerCase()}__${supplier.toLowerCase()}`;

    if (!groups.has(key)) {
      const gstin = (idxGstin !== -1 ? row[idxGstin] : '').trim().toUpperCase();
      const gstState = resolveStateFromGSTIN(gstin);
      const stName = (idxState !== -1 ? row[idxState] : '').trim() || gstState.state || '';
      const stCode = gstState.code || getStateCodeFromName(stName) || '';
      const rawMode = (idxPayMode !== -1 ? row[idxPayMode] : '').trim().toLowerCase();
      const payMode = rawMode.includes('cash') ? 'cash' : (rawMode.includes('bank') || rawMode.includes('online') || rawMode.includes('upi')) ? 'online' : 'credit';

      groups.set(key, {
        bill_no: billNo,
        date: dateVal,
        supplier_name: supplier,
        supplier_gstin: gstin,
        supplier_state: stName,
        supplier_state_code: stCode,
        is_igst: Boolean(firmCode && stCode && firmCode !== stCode),
        challan_no: (idxChallan !== -1 ? row[idxChallan] : '').trim(),
        transporter: (idxTransporter !== -1 ? row[idxTransporter] : '').trim(),
        payment_method: payMode,
        disc_scheme: idxDisc !== -1 ? Number(row[idxDisc]) || 0 : 0,
        cd_amt: idxCd !== -1 ? Number(row[idxCd]) || 0 : 0,
        packing: idxPack !== -1 ? Number(row[idxPack]) || 0 : 0,
        round_off: idxRound !== -1 && row[idxRound] !== '' ? Number(row[idxRound]) : null,
        items: []
      });
    }

    const bill = groups.get(key);
    const pcs = idxPcs !== -1 ? Number(row[idxPcs]) || 0 : 1;
    const mtr = idxMtr !== -1 ? Number(row[idxMtr]) || 0 : 0;
    const rate = idxRate !== -1 ? Number(row[idxRate]) || 0 : 0;
    const gstRate = idxGst !== -1 ? Number(row[idxGst]) || 5 : 5;
    const lineCalc = calcPurchaseItem({ pcs, mtr, rate, gst_rate: gstRate }, bill.is_igst);

    bill.items.push({
      category: (idxCat !== -1 ? row[idxCat] : '').trim(),
      make: (idxMake !== -1 ? row[idxMake] : '').trim(),
      name: itemName,
      pcs,
      mtr,
      qty: lineCalc.effectiveQty || 1,
      unit: (idxUnit !== -1 ? row[idxUnit] : '').trim() || (mtr > 0 ? 'metre' : 'pcs'),
      rate,
      purchase_rate: rate,
      hsn: (idxHsn !== -1 ? row[idxHsn] : '').trim(),
      gst_rate: gstRate,
      taxable: lineCalc.taxable,
      gst_amount: lineCalc.gstAmt,
      selling_rate: idxSp !== -1 && Number(row[idxSp]) > 0 ? Number(row[idxSp]) : undefined,
      mrp: idxMrp !== -1 && Number(row[idxMrp]) > 0 ? Number(row[idxMrp]) : undefined,
      update_selling_price: idxSp !== -1 && Number(row[idxSp]) > 0
    });
  }

  let billsImported = 0;
  for (const bill of groups.values()) {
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

  return { count: billsImported };
}
