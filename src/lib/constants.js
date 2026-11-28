export const SUPABASE_CFG = {
  url: import.meta.env?.VITE_SUPABASE_URL || '',
  anonKey: import.meta.env?.VITE_SUPABASE_ANON_KEY || '',
};

export const STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat',
  'Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh',
  'Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan',
  'Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu',
  'Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];

export const GST_STATE_CODES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export function getStateCodeFromName(stateName) {
  if (!stateName) return '';
  const target = String(stateName).trim().toLowerCase();
  for (const [code, name] of Object.entries(GST_STATE_CODES)) {
    if (name.toLowerCase() === target) return code;
  }
  return '';
}

export function resolveStateFromGSTIN(gstin) {
  const clean = String(gstin || '').trim().toUpperCase();
  const code = clean.slice(0, 2);
  if (/^\d{2}$/.test(code) && GST_STATE_CODES[code]) {
    return { code, state: GST_STATE_CODES[code] };
  }
  return { code: '', state: '' };
}

export const UNITS = [
  'pcs','kg','g','litre','ml','box','bag','dozen','pair','set',
  'roll','sheet','metre','ton','quintal','number','bottle','can',
  'carton','pack','strip','tablet','capsule',
];

export const GST_SLABS = [
  // ── GST 2.0 Core Rates (56th & 57th GST Council Overhaul) ────────
  { rate: 0,    label: '0% (Nil / Exempt / Food Grains / Health & Life Insurance)', short: '0%' },
  { rate: 5,    label: '5% (GST 2.0 Merit Rate: Daily Household, FMCG, Essentials, Apparel ≤ ₹1k)', short: '5%' },
  { rate: 18,   label: '18% (GST 2.0 Standard Rate: Consumer Electronics, Durables, Services)', short: '18%' },
  { rate: 40,   label: '40% (GST 2.0 Peak Demerit: Luxury Vehicles, SUVs, Sin Goods, Online Gaming)', short: '40%' },

  // ── Special Statutory Rates ──────────────────────────────────────
  { rate: 3,    label: '3% (Gold, Silver, Bullion & Precious Jewellery - HSN 7113)', short: '3%' },
  { rate: 0.25, label: '0.25% (Rough Diamonds & Precious Stones)', short: '0.25%' },
  { rate: 1.5,  label: '1.5% (Cut & Polished Diamonds & Gemstones)', short: '1.5%' },
  { rate: 0.1,  label: '0.1% (Merchant Exports under LUT)', short: '0.1%' },
  { rate: 6,    label: '6% (Composition Services Sec 10(2A) / Brick Kilns)', short: '6%' },
  { rate: 7.5,  label: '7.5% (Specified Construction / Real Estate)', short: '7.5%' },

  // ── Transitional / Historical Slabs (Pre-GST 2.0) ─────────────────
  { rate: 12,   label: '12% (Transitional / Pre-GST 2.0 Legacy)', short: '12%' },
  { rate: 28,   label: '28% (Transitional / Pre-GST 2.0 Legacy)', short: '28%' },
];

export const GST_RATES = GST_SLABS.map(s => s.rate);

export const GST_REGIMES = [
  {
    value: 'regular',
    label: 'Regular GST Taxpayer',
    badge: 'Regular Tax',
    desc: 'Standard GST registration. Issues Tax Invoices, collects CGST+SGST/IGST, claims ITC, and files monthly/quarterly GSTR-1 & GSTR-3B.',
    isComposition: false,
    docType: 'invoice',
  },
  {
    value: 'composition',
    label: 'Composition Scheme (Section 10)',
    badge: 'Composition (Sec 10)',
    desc: 'Statutory GST Composition under Section 10. Primarily for local B2C retail & food trades. Automatically issues "Bill of Supply" with 0% tax to buyers and flat quarterly turnover tax.',
    isComposition: true,
    docType: 'bill_of_supply',
  },
  {
    value: 'unregistered',
    label: 'Unregistered (Below Exemption Threshold)',
    badge: 'Unregistered',
    desc: 'Turnover below ₹40 Lakhs (goods) / ₹20 Lakhs (services). Issues simple retail commercial bills without GSTIN.',
    isComposition: false,
    docType: 'bill_of_supply',
  },
];

export const COMPOSITION_CATEGORIES = [
  {
    value: 'trader',
    label: 'Retailers & Traders of Goods',
    rate: 1,
    cgst: 0.5,
    sgst: 0.5,
    basis: 'taxable',
    desc: '1% total tax (0.5% CGST + 0.5% SGST) on taxable turnover of goods.',
  },
  {
    value: 'restaurant',
    label: 'Restaurant & Food Service (No Alcohol)',
    rate: 5,
    cgst: 2.5,
    sgst: 2.5,
    basis: 'total',
    desc: '5% total tax (2.5% CGST + 2.5% SGST) on total turnover.',
  },
  {
    value: 'service',
    label: 'Mixed Suppliers / Service Providers (Sec 10(2A))',
    rate: 6,
    cgst: 3.0,
    sgst: 3.0,
    basis: 'total',
    desc: '6% total tax (3% CGST + 3% SGST) on total turnover up to ₹50 Lakhs.',
  },
  {
    value: 'manufacturer',
    label: 'Small Scale Manufacturers',
    rate: 1,
    cgst: 0.5,
    sgst: 0.5,
    basis: 'total',
    desc: '1% total tax (0.5% CGST + 0.5% SGST) on total turnover.',
  },
];

export const BUSINESS_TYPES = [
  {
    value: 'retail',
    label: 'Retail Store / Supermarket (B2C)',
    shortLabel: 'Retail POS',
    badge: 'B2C POS',
    desc: 'Point-of-sale counter billing, barcode scanners, fast cash/UPI checkout, and thermal receipt slips.',
    defaultPrefix: 'POS',
    defaultPrint: 'thermal',
    priceMode: 'incl',
    quickMode: true,
    isComposition: false,
    docType: 'invoice',
  },
  {
    value: 'wholesale',
    label: 'Wholesale / Distribution (B2B)',
    shortLabel: 'Wholesale B2B',
    badge: 'B2B GST',
    desc: 'Bulk supplies, GSTIN itemized tax invoices, A4 print format, and trade credit customer khata.',
    defaultPrefix: 'INV',
    defaultPrint: 'a4',
    priceMode: 'excl',
    quickMode: false,
    isComposition: false,
    docType: 'invoice',
  },
  {
    value: 'composition',
    label: 'Composition Scheme Dealer (Sec 10 GST)',
    shortLabel: 'Composition (Sec 10)',
    badge: 'Bill of Supply',
    desc: 'Statutory GST Composition under Sec 10. Automatically issues "Bill of Supply" with 0% tax to buyers.',
    defaultPrefix: 'BOS',
    defaultPrint: 'thermal',
    priceMode: 'incl',
    quickMode: true,
    isComposition: true,
    docType: 'bill_of_supply',
  },
  {
    value: 'service',
    label: 'Services & Consulting',
    shortLabel: 'Services',
    badge: 'Services',
    desc: 'Professional fees, SAC codes, milestones/hourly contracts, and standard A4 tax invoices without inventory.',
    defaultPrefix: 'SRV',
    defaultPrint: 'a4',
    priceMode: 'excl',
    quickMode: false,
    isComposition: false,
    docType: 'invoice',
  },
  {
    value: 'manufacturing',
    label: 'Manufacturing & Processing',
    shortLabel: 'Manufacturing',
    badge: 'Production',
    desc: 'Raw materials, batch tracking, finished goods inventory, and B2B commercial dispatches.',
    defaultPrefix: 'MFG',
    defaultPrint: 'a4',
    priceMode: 'excl',
    quickMode: false,
    isComposition: false,
    docType: 'invoice',
  },
];

// Alias for backwards compatibility with existing components
export const BUSINESS_NATURES = BUSINESS_TYPES;

export const getBusinessType = (val) =>
  BUSINESS_TYPES.find((b) => b.value === val) || BUSINESS_TYPES[0];

export const ROLE_DEFS = {
  admin:   { label:'Admin' },
  billing: { label:'Billing' },
  viewer:  { label:'Viewer' },
};

export const DEFAULT_LEDGERS = {
  'Cash in Hand':       { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'Bank Account':       { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'Sundry Debtors':     { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'Opening Stock':      { group:'Direct Expenses',      type:'expense',  bs:null,          dr:true  },
  'Closing Stock':      { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'Fixed Assets':       { group:'Fixed Assets',         type:'asset',    bs:'application', dr:true },
  'CGST Input':         { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'SGST Input':         { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'IGST Input':         { group:'Current Assets',       type:'asset',    bs:'application', dr:true },
  'Sundry Creditors':   { group:'Current Liabilities',  type:'liability',bs:'sources',     dr:false },
  'CGST Payable':       { group:'Current Liabilities',  type:'liability',bs:'sources',     dr:false },
  'SGST Payable':       { group:'Current Liabilities',  type:'liability',bs:'sources',     dr:false },
  'IGST Payable':       { group:'Current Liabilities',  type:'liability',bs:'sources',     dr:false },
  'TCS Payable':        { group:'Current Liabilities',  type:'liability',bs:'sources',     dr:false },
  'Loans Payable':      { group:'Long-term Liabilities', type:'liability',bs:'sources',    dr:false },
  'Capital Account':    { group:'Capital',              type:'equity',   bs:'sources',     dr:false },
  'Opening Equity':     { group:'Capital',              type:'equity',   bs:'sources',     dr:false },
  "Proprietor's Drawings": { group:'Capital',           type:'equity',   bs:'sources',     dr:true },
  'Sales Account':      { group:'Direct Income',        type:'income',   bs:null,          dr:false },
  'Freight Charges Recovered': { group:'Direct Income', type:'income',   bs:null,          dr:false },
  'Discounts Received': { group:'Indirect Income',      type:'income',   bs:null,          dr:false },
  'Sales Returns':      { group:'Direct Expenses',      type:'expense',  bs:null,          dr:true  },
  'Purchases':          { group:'Direct Expenses',      type:'expense',  bs:null,          dr:true  },
  'Round Off Account':  { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Discounts Allowed':  { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Rent':               { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Electricity':        { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Staff Salary':       { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Transport':          { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
  'Miscellaneous':      { group:'Indirect Expenses',    type:'expense',  bs:null,          dr:true  },
};

export const EXP_LEDGER_MAP = {
  Rent:'Rent', Electricity:'Electricity', 'Staff Salary':'Staff Salary',
  Transport:'Transport', Packaging:'Miscellaneous', Maintenance:'Miscellaneous',
  Marketing:'Miscellaneous', Miscellaneous:'Miscellaneous',
};

export const DRAFT_KEY   = 'rf_inv_draft';
export const DARK_KEY    = 'rf_dark';
export const THEME_KEY   = 'rf_theme';
export const QUICK_KEY   = 'rf_quickmode';
export const SYNC_TS_KEY = 'rf_sync_ts';
