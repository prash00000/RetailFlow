/**
 * RetailFlow ERP — Complete CSV Export & Data Serialization Engine
 * Complies with RFC 4180 standard and prepends UTF-8 BOM (\uFEFF)
 * for native Microsoft Excel and Google Sheets compatibility.
 */

import { calculateCustomerLedger, calculateVendorLedger, r2, fmtDate } from '../engine/calc.js';

/**
 * Escapes individual CSV cell value according to RFC 4180
 */
export function escapeCSVCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts headers array and 2D rows array into an RFC 4180 CSV string with UTF-8 BOM
 */
export function buildCSV(headers, rows) {
  const headerLine = headers.map(escapeCSVCell).join(',');
  const rowLines = rows.map(row => row.map(escapeCSVCell).join(','));
  return '\uFEFF' + [headerLine, ...rowLines].join('\r\n');
}

/* ─────────────────────────────────────────────────────────────
 * 1. CUSTOMERS KHATA EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportCustomersCSV(customers = [], invoices = [], payments = [], creditNotes = []) {
  const headers = [
    'Customer ID',
    'Customer Name',
    'Mobile Phone',
    'Email Address',
    'Billing Address',
    'State',
    'GSTIN',
    'Opening Balance (₹)',
    'Total Invoiced (₹)',
    'Total Paid (₹)',
    'Outstanding Balance Due (₹)',
    'Credit Limit (₹)',
    'Registration Date'
  ];

  const rows = (customers || []).map(cust => {
    const ledger = calculateCustomerLedger(cust, invoices, payments, creditNotes);
    return [
      cust.id || '',
      cust.name || 'Unnamed Customer',
      cust.phone || '',
      cust.email || '',
      cust.address || '',
      cust.state || '',
      cust.gstin || '',
      r2(cust.opening_outstanding || 0),
      r2(ledger.totalDebit || 0),
      r2(ledger.totalCredit || 0),
      r2(ledger.balance || 0),
      r2(cust.credit_limit || 0),
      cust.created_at ? fmtDate(cust.created_at) : ''
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 2. SUPPLIERS / VENDORS KHATA EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportSuppliersCSV(vendors = [], purchases = [], paymentsOut = []) {
  const headers = [
    'Supplier ID',
    'Supplier / Vendor Name',
    'Contact Person',
    'Mobile Phone',
    'Email Address',
    'Address',
    'State',
    'State Code',
    'GSTIN',
    'PAN',
    'Bank Name',
    'Bank Account Number',
    'IFSC Code',
    'UPI ID',
    'Opening Balance (₹)',
    'Total Purchases (₹)',
    'Total Paid (₹)',
    'Payable Balance Due (₹)',
    'Created At'
  ];

  const rows = (vendors || []).map(vend => {
    const ledger = calculateVendorLedger(vend, purchases, paymentsOut);
    return [
      vend.id || '',
      vend.name || 'Unnamed Supplier',
      vend.contact_person || '',
      vend.phone || '',
      vend.email || '',
      vend.address || '',
      vend.state || '',
      vend.state_code || '',
      vend.gstin || '',
      vend.pan || '',
      vend.bank_name || '',
      vend.account_no || '',
      vend.ifsc_code || vend.ifsc || '',
      vend.upi_id || '',
      r2(vend.opening_balance || 0),
      r2(ledger.totalPurchases || 0),
      r2(ledger.totalPaid || 0),
      r2(ledger.balance || 0),
      vend.created_at ? fmtDate(vend.created_at) : ''
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 3. PERSONAL & HOUSEHOLD EXPENSES EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportPersonalExpensesCSV(personalExpenses = [], familyMembers = []) {
  const headers = [
    'Expense ID',
    'Date',
    'Category',
    'Description / Remarks',
    'Amount (₹)',
    'Payment Mode',
    'Beneficiary (Family Member)',
    'Bank / Cash Source',
    'Proprietor Drawing Accounting Flag',
    'Created Timestamp'
  ];

  const memberMap = (familyMembers || []).reduce((acc, m) => {
    acc[m.id] = m.name;
    return acc;
  }, {});

  const rows = (personalExpenses || []).map(exp => {
    const beneficiary = exp.member_name || memberMap[exp.member_id] || 'General Household';
    return [
      exp.id || '',
      exp.date || '',
      exp.category || 'General',
      exp.desc || exp.description || '',
      r2(exp.amount || 0),
      exp.mode || 'Cash',
      beneficiary,
      exp.account_id || exp.bank_account || 'Main Shop Cash Drawer',
      'Proprietor Household Drawing (Owner Equity Debit)',
      exp.created_at ? String(exp.created_at).slice(0, 19).replace('T', ' ') : ''
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 4. STORE / SHOP OPERATING EXPENSES EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportShopExpensesCSV(expenses = []) {
  const headers = [
    'Expense ID',
    'Date',
    'Category',
    'Description',
    'Amount (₹)',
    'Payment Mode',
    'Payee / Vendor',
    'Tax Rate (%)',
    'GST Amount (₹)',
    'Reference / Receipt No',
    'Remarks'
  ];

  const rows = (expenses || []).map(exp => [
    exp.id || '',
    exp.date || '',
    exp.category || exp.cat || 'General Shop Expense',
    exp.name || exp.desc || exp.description || exp.note || '',
    r2(exp.amount || 0),
    exp.payment_method || exp.mode || 'cash',
    exp.payee || exp.vendor || '',
    exp.tax_rate ?? exp.gst_rate ?? 0,
    r2(exp.gst_amt || exp.tax_amount || 0),
    exp.ref || exp.receipt_no || '',
    exp.note || exp.notes || ''
  ]);

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 5. SALES INVOICES & POS BILLS EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportSalesInvoicesCSV(invoices = []) {
  const headers = [
    'Invoice Number',
    'Invoice Date',
    'Due Date',
    'Customer Name',
    'Customer Phone',
    'Customer GSTIN',
    'Doc Type',
    'Pricing Scheme',
    'Payment Mode',
    'Payment Status',
    'Items Count',
    'Items Summary',
    'Taxable Total (₹)',
    'Discount',
    'CGST Amount (₹)',
    'SGST Amount (₹)',
    'IGST Amount (₹)',
    'Total Tax Amount (₹)',
    'Round Off (₹)',
    'Grand Total (₹)',
    'Amount Paid (₹)',
    'Balance Due (₹)'
  ];

  const rows = (invoices || []).map(inv => {
    const total = r2(inv.total ?? inv.grand_total ?? 0);
    const paid = r2(inv.paid_amount ?? inv.paid_amt ?? inv.received_amount ?? total);
    const gst = r2(inv.gst_amount ?? inv.tax_total ?? 0);
    const cgst = inv.is_igst ? 0 : r2(gst / 2);
    const sgst = inv.is_igst ? 0 : r2(gst - cgst);
    const igst = inv.is_igst ? gst : 0;

    const itemsSummary = (inv.items || [])
      .map(i => `${i.name || 'Item'} x ${i.qty || 1} (${r2((i.rate ?? i.price ?? 0) * (i.qty || 1))})`)
      .join('; ');

    return [
      inv.invoice_no || inv.inv_no || inv.id || '',
      inv.date || '',
      inv.due_date || '',
      inv.customer_name || 'Walk-in Customer',
      inv.customer_phone || '',
      inv.customer_gstin || '',
      inv.doc_type || inv.billing_type || 'invoice',
      (inv.price_mode || 'incl') === 'incl' ? 'MRP-Inclusive GST' : 'Base + GST Excl.',
      inv.payment_method || inv.pay_mode || 'cash',
      inv.status || 'paid',
      inv.items?.length || 0,
      itemsSummary,
      r2(inv.total_taxable ?? inv.taxable_total ?? total),
      r2(inv.inv_discount ?? inv.disc_amt ?? inv.discount ?? 0),
      cgst,
      sgst,
      igst,
      gst,
      r2(inv.round_off || 0),
      total,
      paid,
      r2(Math.max(0, total - paid))
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 6. PURCHASES & VENDOR BILLS EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportPurchasesCSV(purchases = []) {
  const headers = [
    'Purchase Bill No',
    'Challan No',
    'Date',
    'Supplier / Vendor Name',
    'Supplier GSTIN',
    'Supplier State',
    'Transporter',
    'Taxable Amount (₹)',
    'CGST (₹)',
    'SGST (₹)',
    'IGST (₹)',
    'Packing (₹)',
    'Round Off (₹)',
    'Tax Amount (₹)',
    'Total Bill Amount (₹)',
    'Amount Paid (₹)',
    'Balance Due (₹)',
    'Payment Mode',
    'Notes'
  ];

  const rows = (purchases || []).map(po => {
    const total = r2(po.amount || po.total_amount || po.total || 0);
    const paid = r2(po.paid_amount || po.paid || 0);
    return [
      po.bill_no || po.id || '',
      po.challan_no || '',
      po.date || '',
      po.supplier_name || po.vendor_name || 'Vendor',
      po.supplier_gstin || po.vendor_gstin || '',
      po.supplier_state || '',
      po.transporter || '',
      r2(po.taxable_amount || po.taxable_total || 0),
      r2(po.cgst_amount || 0),
      r2(po.sgst_amount || 0),
      r2(po.igst_amount || 0),
      r2(po.packing || 0),
      r2(po.round_off || 0),
      r2(po.gst_amount || po.tax_amount || po.tax_total || 0),
      total,
      paid,
      r2(po.balance_due ?? Math.max(0, total - paid)),
      po.payment_method || po.payment_mode || 'cash',
      po.note || po.notes || ''
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 7. CUSTOMER PAYMENTS (MONEY IN) EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportCustomerPaymentsCSV(payments = []) {
  const headers = [
    'Payment ID',
    'Receipt No',
    'Date',
    'Customer Name',
    'Amount Received (₹)',
    'Payment Mode',
    'Account / Destination Ledger',
    'Transaction / Cheque Ref',
    'Notes'
  ];

  const rows = (payments || []).map(p => [
    p.id || '',
    p.receipt_no || '',
    p.date || '',
    p.customer_name || 'Customer',
    r2(p.amount || 0),
    p.method || p.mode || 'cash',
    p.ledger_account || p.account_id || 'Cash Drawer',
    p.reference || p.ref || '',
    p.note || p.notes || ''
  ]);

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 8. SUPPLIER PAYMENTS (MONEY OUT) EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportSupplierPaymentsCSV(paymentsOut = []) {
  const headers = [
    'Payment ID',
    'Voucher No',
    'Date',
    'Supplier Name',
    'Amount Paid (₹)',
    'Payment Mode',
    'Account / Source Ledger',
    'Transaction / UTR Ref',
    'Notes'
  ];

  const rows = (paymentsOut || []).map(p => [
    p.id || '',
    p.voucher_no || p.bill_no || '',
    p.date || '',
    p.vendor_name || 'Supplier',
    r2(p.amount || 0),
    p.method || p.mode || 'cash',
    p.ledger_account || p.account_id || 'Bank Account',
    p.reference || p.ref || '',
    p.note || p.notes || ''
  ]);

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 9. INVENTORY STOCK & ITEM CATALOG EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportInventoryStockCSV(inventory = []) {
  const headers = [
    'Item ID',
    'Barcode / SKU',
    'Item Name',
    'Make',
    'Category',
    'HSN / SAC Code',
    'Measurement Unit',
    'Purchase Cost (₹)',
    'Selling Rate (₹)',
    'MRP (₹)',
    'Tax Rate (%)',
    'Current Stock Balance',
    'Min Stock Alert Level',
    'Godown',
    'Stock Valuation Cost (₹)',
    'Stock Status'
  ];

  const rows = (inventory || []).map(item => {
    const stock = Number(item.stock || 0);
    const buyPrice = Number(item.purchase_rate ?? item.buy_price ?? 0);
    const sellPrice = Number(item.rate ?? item.sell_price ?? 0);
    const mrp = Number(item.mrp || sellPrice || 0);
    const minStock = Number(item.low_stock_alert ?? item.min_stock ?? 5);
    const valuation = stock * buyPrice;
    const status = stock <= 0 ? 'Out of Stock' : (stock <= minStock ? 'Low Stock' : 'In Stock');

    return [
      item.id || '',
      item.barcode || item.code || '',
      item.name || 'Unnamed Item',
      item.make || '',
      item.category || 'General',
      item.hsn || '',
      item.unit || 'pcs',
      r2(buyPrice),
      r2(sellPrice),
      r2(mrp),
      item.gst_rate ?? item.tax_rate ?? 0,
      stock,
      minStock,
      item.godown || 'Main',
      r2(valuation),
      status
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * 10. FAMILY MEMBERS & ALLOTMENT EXPORT
 * ───────────────────────────────────────────────────────────── */
export function exportFamilyMembersCSV(familyMembers = [], personalExpenses = []) {
  const headers = [
    'Member ID',
    'Full Name',
    'Relationship',
    'Mobile Phone',
    'Monthly Allowance Target (₹)',
    'Total Allotted / Spent This Month (₹)',
    'Remaining Balance (₹)',
    'Created At'
  ];

  // Calculate current month's expenses per member
  const currentMonthStr = new Date().toISOString().slice(0, 7); // 'YYYY-MM'
  const monthlySpent = (personalExpenses || []).reduce((acc, exp) => {
    if (exp.member_id && exp.date && exp.date.startsWith(currentMonthStr)) {
      acc[exp.member_id] = (acc[exp.member_id] || 0) + Number(exp.amount || 0);
    }
    return acc;
  }, {});

  const rows = (familyMembers || []).map(m => {
    const spent = monthlySpent[m.id] || 0;
    const budget = Number(m.monthly_budget || 0);
    const remaining = Math.max(0, budget - spent);

    return [
      m.id || '',
      m.name || 'Family Member',
      m.relation || '',
      m.phone || '',
      r2(budget),
      r2(spent),
      r2(remaining),
      m.created_at ? fmtDate(m.created_at) : ''
    ];
  });

  return buildCSV(headers, rows);
}

/* ─────────────────────────────────────────────────────────────
 * BUNDLED EXPORT GENERATOR
 * Generates all 10 distinct sheets with metadata
 * ───────────────────────────────────────────────────────────── */
export function generateAllCSVs(store) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const {
    customers = [],
    vendors = [],
    personal_expenses = [],
    expenses = [],
    invoices = [],
    purchases = [],
    payments = [],
    payments_out = [],
    inventory = [],
    family_members = [],
    credit_notes = []
  } = store;

  return [
    {
      id: 'customers',
      filename: `customers_${dateStr}.csv`,
      title: 'Customer Khata',
      count: customers.length,
      content: exportCustomersCSV(customers, invoices, payments, credit_notes)
    },
    {
      id: 'suppliers',
      filename: `suppliers_${dateStr}.csv`,
      title: 'Supplier Khata',
      count: vendors.length,
      content: exportSuppliersCSV(vendors, purchases, payments_out)
    },
    {
      id: 'personal_expenses',
      filename: `personal_expenses_${dateStr}.csv`,
      title: 'Personal & Household Expenses',
      count: personal_expenses.length,
      content: exportPersonalExpensesCSV(personal_expenses, family_members)
    },
    {
      id: 'shop_expenses',
      filename: `shop_expenses_${dateStr}.csv`,
      title: 'Store / Shop Expenses',
      count: expenses.length,
      content: exportShopExpensesCSV(expenses)
    },
    {
      id: 'sales_invoices',
      filename: `sales_invoices_${dateStr}.csv`,
      title: 'Sales Bills History',
      count: invoices.length,
      content: exportSalesInvoicesCSV(invoices)
    },
    {
      id: 'purchases',
      filename: `purchases_${dateStr}.csv`,
      title: 'Purchase Bills',
      count: purchases.length,
      content: exportPurchasesCSV(purchases)
    },
    {
      id: 'customer_payments',
      filename: `customer_payments_${dateStr}.csv`,
      title: 'Customer Payments Received',
      count: payments.length,
      content: exportCustomerPaymentsCSV(payments)
    },
    {
      id: 'supplier_payments',
      filename: `supplier_payments_${dateStr}.csv`,
      title: 'Supplier Payments Paid',
      count: payments_out.length,
      content: exportSupplierPaymentsCSV(payments_out)
    },
    {
      id: 'inventory_stock',
      filename: `inventory_stock_${dateStr}.csv`,
      title: 'Inventory Stock & Valuation',
      count: inventory.length,
      content: exportInventoryStockCSV(inventory)
    },
    {
      id: 'family_members',
      filename: `family_members_${dateStr}.csv`,
      title: 'Family Members & Allotment',
      count: family_members.length,
      content: exportFamilyMembersCSV(family_members, personal_expenses)
    }
  ];
}

/**
 * Downloads a single CSV file directly in browser
 */
export function downloadCSV(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Downloads all CSVs in browser sequentially with small staggering
 */
export function downloadAllCSVsSequentially(files = []) {
  files.forEach((file, index) => {
    setTimeout(() => {
      downloadCSV(file.filename, file.content);
    }, index * 250);
  });
}
