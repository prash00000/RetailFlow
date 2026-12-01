/**
 * RetailFlow ERP — Excel (.xlsx / .xls), CSV & Backup (.rfbackup / .json) Engine
 * Powered by SheetJS (xlsx) with leading title-row header detection,
 * single-entity shortcuts, multi-sheet export, and snapshot serialization.
 */

import * as XLSX from 'xlsx';
import { generateAllCSVs, downloadCSV } from './csv-exporter.js';
import { parseCSV, cleanHeader, ENTITY_FIELD_SPECS } from './csv-importer.js';
import { r2 } from '../engine/calc.js';

function aoaToFormattedSheet(aoa = []) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const colWidths = [];
  aoa.forEach(row => {
    (row || []).forEach((cell, cIdx) => {
      const len = String(cell ?? '').length;
      colWidths[cIdx] = Math.min(42, Math.max(colWidths[cIdx] || 10, len + 3));
    });
  });
  ws['!cols'] = colWidths.map(wch => ({ wch }));
  return ws;
}

const KNOWN_HEADER_TERMS = new Set(
  Object.values(ENTITY_FIELD_SPECS).flat().flatMap(f => f.aliases)
);

/**
 * Detects the best header row within the top 10 rows of a sheet so Tally/Busy exports
 * with title banners in rows 1–3 automatically normalize cleanly.
 */
export function findBestHeaderRowIndex(rawRows = []) {
  const limit = Math.min(rawRows.length, 10);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = rawRows[i] || [];
    const nonEmpty = row.filter(c => String(c ?? '').trim() !== '');
    if (nonEmpty.length < 2) continue;

    let aliasHits = 0;
    nonEmpty.forEach(cell => {
      const cleaned = cleanHeader(cell);
      if (!cleaned) return;
      if (KNOWN_HEADER_TERMS.has(cleaned) || [...KNOWN_HEADER_TERMS].some(t => t.length >= 4 && cleaned.includes(t))) {
        aliasHits++;
      }
    });

    const score = aliasHits * 10 + nonEmpty.length;
    if (aliasHits > 0 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

function trimToHeaderRow(rows = []) {
  if (!rows || rows.length < 2) return rows;
  const headerIdx = findBestHeaderRowIndex(rows);
  return headerIdx > 0 ? rows.slice(headerIdx) : rows;
}

/**
 * Builds detailed Purchase Line Items sheet (1 row per item line on every purchase bill)
 */
export function buildPurchaseLineItemsAOA(purchases = []) {
  const headers = [
    'Bill No',
    'Invoice Date',
    'Supplier Name',
    'Supplier GSTIN',
    'Supplier State',
    'Challan No',
    'Transporter',
    'Bill Payment Mode',
    'Category',
    'Make',
    'Product Name',
    'Pcs',
    'Mtr',
    'Unit',
    'Rate (₹)',
    'HSN Code',
    'GST %',
    'Retail SP (₹)',
    'MRP (₹)',
    'Line Taxable (₹)',
    'Bill Disc/Scheme (₹)',
    'Bill CD Amt (₹)',
    'Bill Packing (₹)',
    'Bill CGST (₹)',
    'Bill SGST (₹)',
    'Bill IGST (₹)',
    'Bill TCS (₹)',
    'Bill Round Off (₹)',
    'Bill Grand Total (₹)'
  ];

  const rows = [];
  (purchases || []).forEach(p => {
    const items = Array.isArray(p.items) && p.items.length > 0 ? p.items : [{}];
    items.forEach(it => {
      const qty = Number(it.mtr || 0) > 0 ? Number(it.mtr) : Number(it.pcs ?? it.qty ?? 0);
      const rate = Number(it.rate || it.purchase_rate || 0);
      rows.push([
        p.bill_no || p.id || '',
        p.date || '',
        p.supplier_name || '',
        p.supplier_gstin || '',
        p.supplier_state || '',
        p.challan_no || '',
        p.transporter || '',
        p.payment_method || 'credit',
        it.category || '',
        it.make || '',
        it.name || '',
        Number(it.pcs ?? it.qty ?? 0),
        Number(it.mtr || 0),
        it.unit || 'pcs',
        r2(rate),
        it.hsn || '',
        Number(it.gst_rate ?? p.gst_rate ?? 0),
        Number(it.selling_rate || 0) || '',
        Number(it.mrp || 0) || '',
        r2(it.taxable ?? (qty * rate)),
        r2(p.disc_scheme || 0),
        r2(p.cd_amt || 0),
        r2(p.packing || 0),
        r2(p.cgst_amount || 0),
        r2(p.sgst_amount || 0),
        r2(p.igst_amount || 0),
        r2(p.tcs_amount || 0),
        r2(p.round_off || 0),
        r2(p.amount || 0)
      ]);
    });
  });

  return [headers, ...rows];
}

/**
 * Generates and downloads a multi-sheet .xlsx Excel workbook containing all ledgers
 */
export function exportAllToXLSX(store) {
  const wb = XLSX.utils.book_new();
  const sheets = generateAllCSVs(store);

  const sheetTitleMap = {
    customers: 'Customers',
    suppliers: 'Suppliers',
    inventory_stock: 'Inventory Stock',
    sales_invoices: 'Sales Invoices',
    purchases: 'Purchase Bills',
    customer_payments: 'Customer Payments',
    supplier_payments: 'Supplier Payments',
    shop_expenses: 'Store Expenses',
    personal_expenses: 'Personal Expenses',
    family_members: 'Family Members'
  };

  sheets.forEach(sheet => {
    const aoa = parseCSV(sheet.content);
    const ws = aoaToFormattedSheet(aoa.length ? aoa : [['No records']]);
    const tabName = (sheetTitleMap[sheet.id] || sheet.title || sheet.id).slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, tabName);
  });

  const purItemsAOA = buildPurchaseLineItemsAOA(store.purchases || []);
  XLSX.utils.book_append_sheet(wb, aoaToFormattedSheet(purItemsAOA), 'Purchase Line Items');

  const dateStr = new Date().toISOString().slice(0, 10);
  const firmSlug = (store.firm?.firm_name || 'RetailFlow').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 24);
  const filename = `${firmSlug}_Ledger_${dateStr}.xlsx`;
  XLSX.writeFile(wb, filename);
  return { filename, sheetCount: wb.SheetNames.length };
}

/**
 * Downloads a single ledger sheet as an .xlsx file
 */
export function downloadSingleSheetXLSX(filenameBase, csvContent, sheetName = 'Sheet1') {
  const wb = XLSX.utils.book_new();
  const aoa = parseCSV(csvContent);
  const ws = aoaToFormattedSheet(aoa.length ? aoa : [['No records']]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const outName = filenameBase.replace(/\.csv$/i, '') + '.xlsx';
  XLSX.writeFile(wb, outName);
  return outName;
}

/**
 * Exports one specific module ledger directly from any tab as .xlsx or .csv
 */
export function exportSingleEntity(store, entityKey = 'inventory', format = 'xlsx') {
  const entityToSheetId = {
    inventory: 'inventory_stock',
    customers: 'customers',
    suppliers: 'suppliers',
    shop_expenses: 'shop_expenses',
    personal_expenses: 'personal_expenses',
    sales_invoices: 'sales_invoices',
    purchases_summary: 'purchases',
  };

  if (entityKey === 'purchases') {
    const aoa = buildPurchaseLineItemsAOA(store.purchases || []);
    const dateStr = new Date().toISOString().slice(0, 10);
    const base = `purchase_line_items_${dateStr}`;
    if (format === 'csv') {
      const csvText = '\uFEFF' + aoa.map(r => r.map(c => {
        const s = String(c ?? '');
        return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(',')).join('\r\n');
      downloadCSV(`${base}.csv`, csvText);
      return { filename: `${base}.csv`, count: Math.max(0, aoa.length - 1) };
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, aoaToFormattedSheet(aoa), 'Purchase Line Items');
    XLSX.writeFile(wb, `${base}.xlsx`);
    return { filename: `${base}.xlsx`, count: Math.max(0, aoa.length - 1) };
  }

  const all = generateAllCSVs(store);
  const sheetId = entityToSheetId[entityKey] || entityKey;
  const target = all.find(s => s.id === sheetId);
  if (!target) {
    throw new Error(`Unknown export sheet: ${entityKey}`);
  }
  if (format === 'csv') {
    downloadCSV(target.filename, target.content);
    return { filename: target.filename, count: target.count };
  }
  const outName = downloadSingleSheetXLSX(target.filename, target.content, target.title);
  return { filename: outName, count: target.count };
}

/**
 * Serializes & downloads full store JSON backup (.rfbackup)
 */
export function downloadStoreBackupFile(snapshot) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const firmSlug = (snapshot?.firm_name || 'RetailFlow').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 24);
  const filename = `${firmSlug}_Backup_${dateStr}.rfbackup`;
  const jsonText = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename };
}

/**
 * Parses an uploaded .xlsx, .xls, .csv, .rfbackup, or .json File cleanly
 */
export async function parseSpreadsheetFile(file) {
  if (!file) throw new Error('No file provided');
  const name = (file.name || '').toLowerCase();

  if (name.endsWith('.rfbackup') || name.endsWith('.json')) {
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid RetailFlow backup JSON file');
    }
    const counts = {
      customers: Array.isArray(data.customers) ? data.customers.length : 0,
      vendors: Array.isArray(data.vendors) ? data.vendors.length : 0,
      inventory: Array.isArray(data.inventory) ? data.inventory.length : 0,
      invoices: Array.isArray(data.invoices) ? data.invoices.length : 0,
      purchases: Array.isArray(data.purchases) ? data.purchases.length : 0,
      expenses: Array.isArray(data.expenses) ? data.expenses.length : 0,
      personal_expenses: Array.isArray(data.personal_expenses) ? data.personal_expenses.length : 0,
    };
    return {
      format: 'backup',
      filename: file.name,
      snapshot: parsed,
      summary: {
        firmName: data.firm?.firm_name || parsed?.firm_name || 'RetailFlow Store',
        exportedAt: parsed?.exported_at || null,
        counts,
      }
    };
  }

  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text();
    const rows = trimToHeaderRow(parseCSV(text));
    return {
      format: 'csv',
      filename: file.name,
      sheetNames: ['Sheet1'],
      sheets: { Sheet1: rows },
      primaryRows: rows
    };
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheets = {};
  const sheetNames = wb.SheetNames || [];

  sheetNames.forEach(sName => {
    const ws = wb.Sheets[sName];
    const rawRows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    const cleaned = rawRows
      .map(r => (r || []).map(cell => String(cell ?? '').trim()))
      .filter(r => r.some(c => c !== ''));
    sheets[sName] = trimToHeaderRow(cleaned);
  });

  const firstNonEmpty = sheetNames.find(n => (sheets[n] || []).length >= 2) || sheetNames[0];
  return {
    format: 'xlsx',
    filename: file.name,
    sheetNames,
    sheets,
    primaryRows: sheets[firstNonEmpty] || []
  };
}

const IMPORT_TEMPLATES = {
  customers: {
    filename: 'RetailFlow_Customers_Template.xlsx',
    sheetName: 'Customers',
    aoa: [
      ['Customer Name', 'Mobile Phone', 'Email Address', 'Billing Address', 'State', 'GSTIN', 'Opening Balance (₹)', 'Credit Limit (₹)'],
      ['Shiv Kumar Gouri Shankar', '8081717276', '', 'Nai Aabadi, Shahganj', 'Uttar Pradesh', '09BILPA2292N1ZV', '0', '50000']
    ]
  },
  suppliers: {
    filename: 'RetailFlow_Suppliers_Template.xlsx',
    sheetName: 'Suppliers',
    aoa: [
      ['Supplier / Vendor Name', 'Mobile Phone', 'Address', 'State', 'GSTIN', 'PAN', 'Bank Name', 'Bank Account Number', 'IFSC Code', 'UPI ID', 'Opening Balance (₹)'],
      ['Goverdhan Saree Centre', '9839000000', '55/57 Kahu Kothi, Kanpur', 'Uttar Pradesh', '09AACCR6099R3Z9', 'AACCR6099R', 'ICICI Bank', '099805003075', 'ICIC0000998', '', '0']
    ]
  },
  inventory: {
    filename: 'RetailFlow_Inventory_Template.xlsx',
    sheetName: 'Inventory Stock',
    aoa: [
      ['Item Name', 'Make', 'Category', 'Barcode / SKU', 'HSN / SAC Code', 'Measurement Unit', 'Purchase Cost (₹)', 'Selling Rate (₹)', 'MRP (₹)', 'Tax Rate (%)', 'Current Stock Balance', 'Min Stock Alert Level', 'Godown'],
      ['10000 NO.', 'KHANNA', 'LOHI', '', '62141010', 'pcs', '243', '320', '350', '5', '10', '5', 'Main']
    ]
  },
  purchases: {
    filename: 'RetailFlow_Purchase_Bills_Template.xlsx',
    sheetName: 'Purchase Line Items',
    aoa: [
      ['Bill No', 'Invoice Date', 'Supplier Name', 'Supplier GSTIN', 'Supplier State', 'Challan No', 'Transporter', 'Bill Payment Mode', 'Category', 'Make', 'Product Name', 'Pcs', 'Mtr', 'Unit', 'Rate (₹)', 'HSN Code', 'GST %', 'Retail SP (₹)', 'MRP (₹)', 'Bill Disc/Scheme (₹)', 'Bill CD Amt (₹)', 'Bill Packing (₹)', 'Bill Round Off (₹)'],
      ['GS-GSTI-60692', '2026-11-25', 'Goverdhan Saree Centre', '09AACCR6099R3Z9', 'Uttar Pradesh', '9384 PP', 'JAUNPUR SHAHGANJ TRANSPORT', 'credit', 'LOHI', 'KHANNA', '10000 NO.', '10', '0', 'pcs', '243', '62141010', '5', '320', '350', '0', '0', '280', '0.22']
    ]
  },
  shop_expenses: {
    filename: 'RetailFlow_Shop_Expenses_Template.xlsx',
    sheetName: 'Store Expenses',
    aoa: [
      ['Date', 'Category', 'Description', 'Amount (₹)', 'Payment Mode', 'Remarks'],
      ['2026-11-25', 'Transport', 'Freight charges inward', '450', 'cash', 'Paid to driver']
    ]
  },
  personal_expenses: {
    filename: 'RetailFlow_Personal_Expenses_Template.xlsx',
    sheetName: 'Personal Expenses',
    aoa: [
      ['Date', 'Category', 'Description / Remarks', 'Amount (₹)', 'Payment Mode', 'Beneficiary (Family Member)'],
      ['2026-11-25', 'Household', 'Groceries', '1200', 'cash', 'Whole Family']
    ]
  }
};

export function downloadImportTemplateXLSX(entityType = 'inventory') {
  const tpl = IMPORT_TEMPLATES[entityType] || IMPORT_TEMPLATES.inventory;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, aoaToFormattedSheet(tpl.aoa), tpl.sheetName);
  XLSX.writeFile(wb, tpl.filename);
  return tpl.filename;
}

export function downloadAllTemplatesWorkbookXLSX() {
  const wb = XLSX.utils.book_new();
  Object.values(IMPORT_TEMPLATES).forEach(tpl => {
    XLSX.utils.book_append_sheet(wb, aoaToFormattedSheet(tpl.aoa), tpl.sheetName.slice(0, 31));
  });
  const filename = 'RetailFlow_All_Templates.xlsx';
  XLSX.writeFile(wb, filename);
  return filename;
}
