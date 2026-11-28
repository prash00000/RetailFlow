import { useState, useMemo } from 'react';
import { useStore, blankInv } from '../../store/index.js';
import { fmt, fmtDate, r2, today, normalizePhone, isValidMobile, formatPhone, calculateCustomerLedger, calculateVendorLedger } from '../../engine/calc.js';
import { evaluateCreditState } from '../../engine/machines/index.js';
import {
  Card,
  Btn,
  Badge,
  Empty,
  Table,
  TR,
  TD,
  Field,
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  toast,
  Tabs,
  Num
} from '../../components/ui/index.jsx';
import {
  TrendingUp,
  Receipt,
  Users,
  CreditCard,
  Activity,
  Plus,
  BookOpen,
  Wallet,
  ArrowDownLeft,
  ShoppingBag,
  Warehouse,
  CheckCircle2,
  PlusCircle,
  Building2,
  Landmark,
  Home,
  Trash2
} from 'lucide-react';
import ReceivePaymentModal from './ReceivePaymentModal.jsx';
import CustomerKhataPassbookModal from './CustomerKhataPassbookModal.jsx';
import RecordPurchaseModal from './RecordPurchaseModal.jsx';
import PayVendorModal from './PayVendorModal.jsx';
import VendorKhataPassbookModal from './VendorKhataPassbookModal.jsx';
import PersonalExpensesView from './PersonalExpensesView.jsx';

const BIZ_TABS = [
  ['dash', 'Dashboard', <Activity key="a" size={14} />],
  ['money', 'Customer Khata', <BookOpen key="k" size={14} />],
  ['po', 'Purchases & Suppliers', <ShoppingBag key="p" size={14} />],
  ['reports', 'Profit & Loss', <TrendingUp key="t" size={14} />],
  ['payroll', 'Store Expenses', <CreditCard key="c" size={14} />],
  ['personal', 'Personal Expenses', <Home key="h" size={14} />],
  ['txn', 'Transactions', <Receipt key="r" size={14} />]
];

const TAB_META = {
  dash: { title: 'Dashboard' },
  money: { title: 'Customer Khata' },
  po: { title: 'Purchases & Suppliers' },
  reports: { title: 'Profit & Loss' },
  payroll: { title: 'Store Expenses' },
  personal: { title: 'Personal & Household Expenses' },
  txn: { title: 'Transactions Ledger' }
};

export default function BusinessMode() {
  const store = useStore();
  const {
    bizTab,
    patch,
    invoices,
    purchases,
    expenses,
    personal_expenses,
    payments,
    payments_out,
    customers,
    vendors,
    inventory,
    setMode,
    newInv,
    addExpenseRecord,
    deleteExpenseRecord
  } = store;

  /* Dashboard State */
  const [dateRange, setDateRange] = useState('month'); // 'today' | 'week' | 'month' | 'fy' | 'all'
  const [dashTxnFilter, setDashTxnFilter] = useState('all'); // 'all' | 'sales' | 'purchases' | 'khata'

  /* Customer Khata UI states */
  const [receivePaymentOpen, setReceivePaymentOpen] = useState(false);
  const [passbookCustomer, setPassbookCustomer] = useState(null);
  const [modalCustId, setModalCustId] = useState(null);
  const [khataSearch, setKhataSearch] = useState('');
  const [khataFilter, setKhataFilter] = useState('all'); // 'all' | 'dues' | 'cleared'

  /* Supplier / Vendor Khata & Purchase states */
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [payVendorOpen, setPayVendorOpen] = useState(false);
  const [modalVendorId, setModalVendorId] = useState(null);
  const [passbookVendor, setPassbookVendor] = useState(null);
  const [purchaseSubTab, setPurchaseSubTab] = useState('vendors'); // 'vendors' | 'bills'
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all'); // 'all' | 'dues' | 'cleared'

  /* Expense Dialog state */
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ category: 'Shop Rent', amount: '', date: today(), payment_method: 'cash', note: '' });

  /* Date Range Computation for Store Metrics */
  const { rangeInvoices, rangePurchases, rangeExpenses, rangePayments } = useMemo(() => {
    const curDate = today();
    const curYearMonth = curDate.slice(0, 7);
    const dObj = new Date();
    const sevenDaysAgo = new Date(dObj.setDate(dObj.getDate() - 7)).toISOString().split('T')[0];

    const filterByDate = (d) => {
      if (!d) return true;
      if (dateRange === 'today') return d === curDate;
      if (dateRange === 'week') return d >= sevenDaysAgo;
      if (dateRange === 'month') return d.slice(0, 7) === curYearMonth;
      if (dateRange === 'fy') return true;
      return true;
    };

    return {
      rangeInvoices: (invoices || []).filter(i => filterByDate(i.date) && i.status !== 'void'),
      rangePurchases: (purchases || []).filter(p => filterByDate(p.date)),
      rangeExpenses: (expenses || []).filter(e => filterByDate(e.date)),
      rangePayments: (payments || []).filter(p => filterByDate(p.date))
    };
  }, [invoices, purchases, expenses, payments, dateRange]);

  /* Financial Aggregations */
  const tS = r2(rangeInvoices.reduce((a, i) => a + Number(i.total || 0), 0));
  const orderCount = rangeInvoices.length;
  const avgTicket = orderCount > 0 ? r2(tS / orderCount) : 0;

  const tP = r2(rangePurchases.reduce((a, p) => a + Number(p.amount || 0), 0));
  const tE = r2(rangeExpenses.reduce((a, e) => a + Number(e.amount || 0), 0));

  const grossProfit = r2(tS - tP);
  const netProfit = r2(tS - tP - tE);
  const marginPct = tS > 0 ? ((netProfit / tS) * 100).toFixed(1) : '0.0';

  /* Customer Receivables ("To Collect") */
  const augmentedCustomers = useMemo(() => {
    const list = [...(customers || [])];
    (invoices || []).forEach(inv => {
      if (inv.customer_name?.trim() && !['walk-in', 'walk-in customer'].includes(inv.customer_name.toLowerCase().trim())) {
        const cleanInvPhone = normalizePhone(inv.customer_phone);
        const exists = list.some(c => 
          (inv.customer_id && c.id === inv.customer_id) ||
          (cleanInvPhone && c.phone && normalizePhone(c.phone) === cleanInvPhone) ||
          (c.name && c.name.toLowerCase().trim() === inv.customer_name.toLowerCase().trim())
        );
        if (!exists) {
          const canonicalId = (cleanInvPhone && isValidMobile(cleanInvPhone)) ? `cust_${cleanInvPhone}` : (inv.customer_id || ('cust_' + inv.id));
          list.push({
            id: canonicalId,
            name: inv.customer_name.trim(),
            phone: cleanInvPhone || inv.customer_phone || '',
            outstanding: 0,
            opening_outstanding: 0,
            credit_limit: 0,
          });
        }
      }
    });

    return list.map(c => {
      const ledger = calculateCustomerLedger(c, invoices, payments, store.credit_notes || store.creditNotes || []);
      return {
        ...c,
        outstanding: ledger.closingBalance,
        effectiveDue: ledger.closingBalance,
        ledger
      };
    });
  }, [customers, invoices, payments, store.credit_notes, store.creditNotes]);

  const invoiceDuesTotal = useMemo(() => {
    return r2((invoices || []).filter(i => i.status !== 'void' && i.status !== 'paid').reduce((sum, i) => sum + Math.max(0, Number(i.total || 0) - Number(i.paid_amount || 0)), 0));
  }, [invoices]);

  const outstanding = useMemo(() => {
    const custSum = r2(augmentedCustomers.reduce((a, c) => a + Number(c.outstanding || 0), 0));
    return Math.max(custSum, invoiceDuesTotal);
  }, [augmentedCustomers, invoiceDuesTotal]);

  const customersWithDues = useMemo(() => {
    return augmentedCustomers.filter(c => Number(c.outstanding || 0) > 0).sort((a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0));
  }, [augmentedCustomers]);

  /* Supplier Payables ("To Pay") - Single Source of Truth via calculateVendorLedger */
  const augmentedVendors = useMemo(() => {
    return (vendors || []).map(v => {
      const ledger = calculateVendorLedger(v, purchases, payments_out);
      return {
        ...v,
        outstanding: ledger.closingBalance,
        effectiveDue: ledger.closingBalance,
        ledger
      };
    });
  }, [vendors, purchases, payments_out]);

  const totalPayables = useMemo(() => {
    return r2(augmentedVendors.reduce((a, v) => a + Number(v.outstanding || 0), 0));
  }, [augmentedVendors]);

  const vendorsWithDues = useMemo(() => {
    return augmentedVendors.filter(v => Number(v.outstanding || 0) > 0).sort((a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0));
  }, [augmentedVendors]);

  /* Cash & Bank Working Capital (True Net Liquidity: Inflows - Outflows) */
  const openCash = Number(store.opening_balances?.cash_in_hand || 0);
  const openBank = Number(store.opening_balances?.bank_balance || 0);

  const cashSales = r2(rangeInvoices.filter(i => i.payment_method === 'cash').reduce((a, i) => a + Number(i.total || 0), 0));
  const onlineSales = r2(rangeInvoices.filter(i => i.payment_method === 'online').reduce((a, i) => a + Number(i.total || 0), 0));
  const collectedCash = r2(rangePayments.filter(p => p.method === 'cash').reduce((a, p) => a + Number(p.amount || 0), 0));
  const collectedOnline = r2(rangePayments.filter(p => p.method !== 'cash').reduce((a, p) => a + Number(p.amount || 0), 0));

  const cashPurchases = r2(rangePurchases.filter(p => p.payment_method === 'cash').reduce((a, p) => a + Number(p.paid_amount || p.amount || 0), 0));
  const bankPurchases = r2(rangePurchases.filter(p => p.payment_method === 'online' || p.payment_method === 'bank' || p.payment_method === 'upi').reduce((a, p) => a + Number(p.paid_amount || p.amount || 0), 0));

  const cashExpenses = r2(rangeExpenses.filter(e => !e.payment_method || e.payment_method === 'cash').reduce((a, e) => a + Number(e.amount || 0), 0));
  const bankExpenses = r2(rangeExpenses.filter(e => e.payment_method === 'online' || e.payment_method === 'bank' || e.payment_method === 'upi').reduce((a, e) => a + Number(e.amount || 0), 0));

  const cashVendorPayouts = r2((payments_out || []).filter(p => !p.method || p.method === 'cash').reduce((a, p) => a + Number(p.amount || 0), 0));
  const bankVendorPayouts = r2((payments_out || []).filter(p => p.method === 'online' || p.method === 'bank' || p.method === 'upi').reduce((a, p) => a + Number(p.amount || 0), 0));

  /* Personal / Household Outflow (Shop Drawings funded from Cash Drawer / UPI) */
  const personalCashDrawings = r2((personal_expenses || [])
    .filter(pe => pe.funding_source === 'shop_cash' || (!pe.funding_source && pe.payment_method === 'cash'))
    .reduce((a, pe) => a + Number(pe.amount || 0), 0));
  const personalBankDrawings = r2((personal_expenses || [])
    .filter(pe => pe.funding_source === 'shop_bank' || (!pe.funding_source && (pe.payment_method === 'online' || pe.payment_method === 'bank' || pe.payment_method === 'upi')))
    .reduce((a, pe) => a + Number(pe.amount || 0), 0));

  const liquidCash = r2(openCash + cashSales + collectedCash - cashPurchases - cashExpenses - cashVendorPayouts - personalCashDrawings);
  const bankBalance = r2(openBank + onlineSales + collectedOnline - bankPurchases - bankExpenses - bankVendorPayouts - personalBankDrawings);
  const totalBalance = r2(liquidCash + bankBalance);

  /* Stock & Inventory Valuation (AS 2 - Lower of Cost and NRV) */
  const totalStockValue = useMemo(() => {
    return r2((inventory || []).reduce((a, it) => {
      const cost = Number(it.purchase_rate || (it.rate ? Number(it.rate) * 0.70 : 0));
      return a + (cost * Number(it.stock || 0));
    }, 0));
  }, [inventory]);

  const lowStockItems = useMemo(() => {
    return (inventory || []).filter(it => Number(it.stock || 0) <= Number(it.low_stock_alert ?? 5));
  }, [inventory]);

  /* Telemetry Ratios for High-Density Fintech KPI Cards */
  const cashPct = tS > 0 ? Math.round((cashSales / tS) * 100) : 0;
  const onlinePct = tS > 0 ? Math.max(0, 100 - cashPct) : 0;

  const collectedTotal = r2(collectedCash + collectedOnline);
  const totalReceivablesUniverse = r2(outstanding + collectedTotal);
  const recoveryPct = totalReceivablesUniverse > 0 ? Math.round((collectedTotal / totalReceivablesUniverse) * 100) : 100;
  const duePct = Math.max(0, 100 - recoveryPct);

  const paidPurchases = r2(rangePurchases.reduce((a, p) => a + Number(p.paid_amount || 0), 0));
  const supplierUniverse = r2(totalPayables + paidPurchases);
  const clearedPayablesPct = supplierUniverse > 0 ? Math.round((paidPurchases / supplierUniverse) * 100) : 100;
  const openPayablesPct = Math.max(0, 100 - clearedPayablesPct);

  const cashShare = totalBalance > 0 ? Math.round((liquidCash / totalBalance) * 100) : 50;
  const bankShare = Math.max(0, 100 - cashShare);

  const healthyStockCount = Math.max(0, (inventory || []).length - (lowStockItems?.length || 0));
  const stockHealthPct = (inventory || []).length > 0 ? Math.round((healthyStockCount / (inventory || []).length) * 100) : 100;

  const clearedCustCount = augmentedCustomers.filter(c => Number(c.outstanding || 0) <= 0).length;
  const clearedCustPct = augmentedCustomers.length > 0 ? Math.round((clearedCustCount / augmentedCustomers.length) * 100) : 100;

  const clearedSuppliersCount = augmentedVendors.filter(v => Number(v.outstanding || 0) <= 0).length;
  const clearedSuppliersPct = augmentedVendors.length > 0 ? Math.round((clearedSuppliersCount / augmentedVendors.length) * 100) : 100;

  /* Combined Recent Transactions Stream */
  const recentTransactions = useMemo(() => {
    const list = [];
    (invoices || []).forEach(inv => {
      const remDue = Math.max(0, Number(inv.total || 0) - Number(inv.paid_amount || 0));
      list.push({
        id: inv.id,
        ref: inv.invoice_no,
        party: inv.customer_name || 'Walk-in Customer',
        phone: inv.customer_phone,
        date: inv.date,
        type: 'Sale',
        method: inv.payment_method,
        amount: Number(inv.total || 0),
        due_amount: (inv.status !== 'paid' && inv.status !== 'void') ? remDue : 0,
        paid_amount: Number(inv.paid_amount || 0),
        status: inv.status,
        raw: inv
      });
    });
    (purchases || []).forEach(p => {
      const remDue = Math.max(0, Number(p.amount || 0) - Number(p.paid_amount || 0));
      list.push({
        id: p.id,
        ref: p.bill_no,
        party: p.supplier_name,
        date: p.date,
        type: 'Purchase',
        method: p.payment_method,
        amount: Number(p.amount || 0),
        due_amount: (p.status !== 'paid') ? remDue : 0,
        paid_amount: Number(p.paid_amount || 0),
        status: p.status || 'paid',
        raw: p
      });
    });
    (payments || []).forEach(pmt => {
      list.push({
        id: pmt.id,
        ref: 'COL/' + pmt.id.slice(-4).toUpperCase(),
        party: pmt.customer_name,
        date: pmt.date,
        type: 'Customer Collection',
        method: pmt.method,
        amount: Number(pmt.amount || 0),
        status: 'cleared',
        raw: pmt
      });
    });
    (payments_out || []).forEach(pmt => {
      list.push({
        id: pmt.id,
        ref: 'PAY/' + pmt.id.slice(-4).toUpperCase(),
        party: pmt.vendor_name,
        date: pmt.date,
        type: 'Vendor Payment Out',
        method: pmt.method,
        amount: Number(pmt.amount || 0),
        status: 'cleared',
        raw: pmt
      });
    });

    return list
      .filter(item => {
        if (dashTxnFilter === 'all') return true;
        if (dashTxnFilter === 'sales') return item.type === 'Sale';
        if (dashTxnFilter === 'purchases') return item.type === 'Purchase';
        if (dashTxnFilter === 'khata') return item.type === 'Customer Collection' || item.type === 'Vendor Payment Out';
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 10);
  }, [invoices, purchases, payments, payments_out, dashTxnFilter]);

  /* Handle Expense Save */
  const handleSaveExpense = async (e) => {
    e.preventDefault();
    const res = await addExpenseRecord(expenseForm);
    if (res.error) toast(res.error, 'error');
    else {
      toast(`Expense of ₹${expenseForm.amount} recorded ✓`, 'success');
      setExpenseModalOpen(false);
      setExpenseForm({ category: 'Shop Rent', amount: '', date: today(), payment_method: 'cash', note: '' });
    }
  };

  const meta = TAB_META[bizTab] || TAB_META.dash;

  return (
    <div>
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="page-header-title">{meta.title}</h1>
        </div>

        {/* Dynamic Context Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* Date Range Selector for Dashboard & Reports */}
          {(bizTab === 'dash' || bizTab === 'reports') && (
            <div style={{ display: 'flex', background: 'var(--surf2)', padding: 3, borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
              {[
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', 'This Month'],
                ['fy', 'FY 24–25'],
                ['all', 'All Time']
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDateRange(k)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: 'none',
                    background: dateRange === k ? 'var(--surf)' : 'transparent',
                    color: dateRange === k ? 'var(--acc)' : 'var(--tx2)',
                    fontWeight: dateRange === k ? 700 : 600,
                    fontSize: 11.5,
                    cursor: 'pointer',
                    boxShadow: dateRange === k ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                    transition: 'background-color 120ms ease, color 120ms ease, box-shadow 120ms ease'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Dashboard Actions */}
          {bizTab === 'dash' && (
            <>
              <Btn
                v="pri"
                sz="sm"
                icon={<PlusCircle size={14} />}
                onClick={() => {
                  setMode('invoice');
                  newInv();
                }}
                style={{ fontWeight: 700 }}
              >
                Create Bill
              </Btn>
            </>
          )}

          {/* Customer Khata Actions */}
          {bizTab === 'money' && (
            <>
              <Btn
                v="pri"
                sz="sm"
                icon={<Receipt size={14} />}
                onClick={() => {
                  setMode('invoice');
                  const inv = blankInv();
                  inv.payment_method = 'credit';
                  patch({ invForm: inv, tab: 'create' });
                }}
                style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff', fontWeight: 700 }}
              >
                New Credit Bill
              </Btn>
              <Btn
                v="pri"
                sz="sm"
                icon={<Wallet size={14} />}
                onClick={() => {
                  setModalCustId(null);
                  setReceivePaymentOpen(true);
                }}
                style={{ background: 'var(--grn)', borderColor: 'var(--grn)', color: '#fff', fontWeight: 700 }}
              >
                Receive Payment
              </Btn>
            </>
          )}

          {/* Purchases Actions */}
          {bizTab === 'po' && (
            <>
              <Btn
                v="pri"
                sz="sm"
                icon={<ShoppingBag size={14} />}
                onClick={() => {
                  setModalVendorId(null);
                  setPurchaseModalOpen(true);
                }}
                style={{ background: 'var(--ylw)', borderColor: 'var(--ylw)', color: '#fff', fontWeight: 700 }}
              >
                Record Purchase Bill
              </Btn>
              <Btn
                v="pri"
                sz="sm"
                icon={<Wallet size={14} />}
                onClick={() => {
                  setModalVendorId(null);
                  setPayVendorOpen(true);
                }}
                style={{ background: 'var(--grn)', borderColor: 'var(--grn)', color: '#fff', fontWeight: 700 }}
              >
                Pay Vendor
              </Btn>
            </>
          )}

          {/* Expenses Actions */}
          {bizTab === 'payroll' && (
            <Btn
              v="pri"
              sz="sm"
              icon={<PlusCircle size={14} />}
              onClick={() => setExpenseModalOpen(true)}
              style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff', fontWeight: 700 }}
            >
              Record Expense
            </Btn>
          )}
        </div>
      </div>

      {/* Clean Horizontal Sub-Navigation */}
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={BIZ_TABS} active={bizTab} onChange={t => patch({ bizTab: t })} />
      </div>

      {/* ══════════════════════════════════════════════════════════
          1. CENTRAL DASHBOARD OVERVIEW (bizTab === 'dash')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'dash' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Row 1: The 4 Primary Store KPI Cards */}
          <div className="kpi-grid">
            {/* Card 1: TOTAL SALES */}
            <div className="kpi-card kpi-card-acc">
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    Total Sales
                  </span>
                  <div className="kpi-card-icon" style={{ background: 'var(--acb)', color: 'var(--acc)' }}>
                    <TrendingUp size={16} />
                  </div>
                </div>
                <div className="kpi-card-value" style={{ color: 'var(--tx)' }}>
                  <Num value={tS} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Cash {cashPct}%</span>
                    <span>Online {onlinePct}%</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div className="kpi-progress-segment" style={{ width: `${cashPct}%`, background: 'var(--acc)' }} title={`Cash: ${cashPct}%`} />
                    <div className="kpi-progress-segment" style={{ width: `${onlinePct}%`, background: 'var(--blu)' }} title={`Online: ${onlinePct}%`} />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>{orderCount} bills · Avg {fmt(avgTicket)}</span>
              </div>
            </div>

            {/* Card 2: TO COLLECT (CUSTOMER RECEIVABLES / DUES) */}
            <div className="kpi-card kpi-card-red">
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    To Collect (Receivables)
                  </span>
                  <div className="kpi-card-icon" style={{ background: 'var(--rdb)', color: 'var(--red)' }}>
                    <ArrowDownLeft size={16} />
                  </div>
                </div>
                <div className="kpi-card-value" style={{ color: 'var(--red)' }}>
                  <Num value={outstanding} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Recovered {recoveryPct}%</span>
                    <span>{duePct > 0 ? `Pending ${duePct}%` : 'All Cleared'}</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div className="kpi-progress-segment" style={{ width: `${recoveryPct}%`, background: 'var(--grn)' }} title={`Recovered: ${recoveryPct}%`} />
                    <div className="kpi-progress-segment" style={{ width: `${duePct}%`, background: 'var(--red)' }} title={`Pending Dues: ${duePct}%`} />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>{customersWithDues.length} pending debtors</span>
              </div>
            </div>

            {/* Card 3: TO PAY (SUPPLIER CREDIT / PAYABLES) */}
            <div className="kpi-card kpi-card-ylw">
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    To Pay (Supplier Dues)
                  </span>
                  <div className="kpi-card-icon" style={{ background: 'var(--ylb)', color: 'var(--ylw)' }}>
                    <ShoppingBag size={16} />
                  </div>
                </div>
                <div className="kpi-card-value" style={{ color: 'var(--ylw)' }}>
                  <Num value={totalPayables} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Paid {clearedPayablesPct}%</span>
                    <span>{openPayablesPct > 0 ? `Open ${openPayablesPct}%` : 'Nil Dues'}</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div className="kpi-progress-segment" style={{ width: `${clearedPayablesPct}%`, background: 'var(--grn)' }} title={`Paid: ${clearedPayablesPct}%`} />
                    <div className="kpi-progress-segment" style={{ width: `${openPayablesPct}%`, background: 'var(--ylw)' }} title={`Open Payables: ${openPayablesPct}%`} />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>{vendorsWithDues.length} suppliers owed credit</span>
              </div>
            </div>

            {/* Card 4: CASH & BANK BALANCE */}
            <div className="kpi-card kpi-card-grn">
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    Cash &amp; Bank Balance
                  </span>
                  <div className="kpi-card-icon" style={{ background: 'var(--gnb)', color: 'var(--grn)' }}>
                    <Wallet size={16} />
                  </div>
                </div>
                <div className="kpi-card-value" style={{ color: 'var(--grn)' }}>
                  <Num value={totalBalance} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Cash {cashShare}%</span>
                    <span>Bank {bankShare}%</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div className="kpi-progress-segment" style={{ width: `${cashShare}%`, background: 'var(--grn)' }} title={`Cash in Hand: ${cashShare}%`} />
                    <div className="kpi-progress-segment" style={{ width: `${bankShare}%`, background: 'var(--blu)' }} title={`In Bank: ${bankShare}%`} />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>Cash: {fmt(liquidCash)} · Bank: {fmt(bankBalance)}{(personalCashDrawings + personalBankDrawings) > 0 ? ` (Drawings: ${fmt(personalCashDrawings + personalBankDrawings)})` : ''}</span>
              </div>
            </div>
          </div>

          {/* Row 2: Secondary Vital Metrics (Stock Value & Net Margin) */}
          <div className="kpi-grid-2">
            {/* Stock Valuation Tile */}
            <div className="kpi-card kpi-card-blu">
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    <Warehouse size={14} style={{ color: 'var(--acc)' }} />
                    Total Stock Worth (Inventory)
                  </span>
                  {lowStockItems.length > 0 ? (
                    <Badge v="red" dot pulse>
                      {lowStockItems.length} Low Stock
                    </Badge>
                  ) : (
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--grn)', background: 'var(--gnb)', padding: '2px 6px', borderRadius: 4 }}>Healthy</span>
                  )}
                </div>
                <div className="kpi-card-value" style={{ color: 'var(--tx)' }}>
                  <Num value={totalStockValue} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Available Items {stockHealthPct}%</span>
                    <span>{lowStockItems.length > 0 ? `${lowStockItems.length} Low` : 'Optimal'}</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div className="kpi-progress-segment" style={{ width: `${stockHealthPct}%`, background: 'var(--blu)' }} />
                    <div className="kpi-progress-segment" style={{ width: `${100 - stockHealthPct}%`, background: 'var(--red)' }} />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>{(inventory || []).length} catalog products · Active valuation</span>
              </div>
            </div>

            {/* Operating Profitability Tile */}
            <div className={`kpi-card ${netProfit >= 0 ? 'kpi-card-grn' : 'kpi-card-red'}`}>
              <div>
                <div className="kpi-card-header">
                  <span className="kpi-card-label">
                    <Activity size={14} style={{ color: netProfit >= 0 ? 'var(--grn)' : 'var(--red)' }} />
                    Net Operating Margin
                  </span>
                  <Badge v={netProfit >= 0 ? 'grn' : 'red'} dot>
                    {netProfit >= 0 ? 'Profitable' : 'Deficit'}
                  </Badge>
                </div>
                <div className="kpi-card-value" style={{ color: netProfit >= 0 ? 'var(--grn)' : 'var(--red)' }}>
                  <Num value={netProfit} currency />
                </div>
                <div style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                    <span>Net Margin {marginPct}%</span>
                    <span>Gross {fmt(grossProfit)}</span>
                  </div>
                  <div className="kpi-progress-bar">
                    <div
                      className="kpi-progress-segment"
                      style={{
                        width: `${Math.min(100, Math.max(0, Number(marginPct) || 0))}%`,
                        background: netProfit >= 0 ? 'var(--grn)' : 'var(--red)'
                      }}
                    />
                    <div
                      className="kpi-progress-segment"
                      style={{
                        width: `${100 - Math.min(100, Math.max(0, Number(marginPct) || 0))}%`,
                        background: 'var(--surf3)'
                      }}
                    />
                  </div>
                </div>
              </div>
              <div className="kpi-card-footer">
                <span>{marginPct}% yield on sales · Gross: {fmt(grossProfit)}</span>
              </div>
            </div>
          </div>

          {/* Row 3: Two-Column Operational Hub */}
          <div className="operational-grid">
            {/* Left: Recent Transactions Live Feed */}
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bor)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>Recent Transactions</div>
                  <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 2 }}>Live activity stream of sales, purchases &amp; payments</div>
                </div>

                <div style={{ display: 'flex', gap: 4 }}>
                  {[
                    ['all', 'All'],
                    ['sales', 'Sales'],
                    ['purchases', 'Purchases'],
                    ['khata', 'Payments']
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDashTxnFilter(k)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        border: 'none',
                        background: dashTxnFilter === k ? 'var(--surf2)' : 'transparent',
                        color: dashTxnFilter === k ? 'var(--acc)' : 'var(--tx3)',
                        fontWeight: dashTxnFilter === k ? 700 : 500,
                        fontSize: 11,
                        cursor: 'pointer'
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {recentTransactions.length === 0 ? (
                <div style={{ padding: 24 }}>
                  <Empty
                    icon={<Receipt size={36} />}
                    title="No transactions yet"
                    sub="Generate sales bills or record purchases to see your live feed."
                  />
                </div>
              ) : (
                <Table headers={['Ref #', 'Party Name', 'Date', 'Tender', 'Amount', 'Status', 'Action']} fintech>
                  {recentTransactions.map(item => (
                    <TR
                      key={item.id}
                      onClick={() => {
                        if (item.type === 'Sale') {
                          patch({ viewInv: item.raw, tab: 'list' });
                          setMode('invoice');
                        }
                      }}
                    >
                      <TD mono style={{ fontWeight: 700, color: item.type === 'Sale' ? 'var(--acc)' : item.type === 'Purchase' ? 'var(--ylw)' : 'var(--grn)', fontSize: 12 }}>
                        {item.ref}
                      </TD>
                      <TD>
                        <div style={{ fontWeight: 600 }}>{item.party}</div>
                        {item.phone && <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{item.phone}</div>}
                      </TD>
                      <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{fmtDate(item.date)}</TD>
                      <TD>
                        <span style={{ fontSize: 11, textTransform: 'capitalize', color: 'var(--tx2)', fontWeight: 600 }}>
                          {item.method === 'cash' ? 'Cash' : item.method === 'online' ? 'UPI / QR' : item.method === 'credit' ? 'Store Credit' : item.method}
                        </span>
                      </TD>
                      <TD right mono style={{ fontWeight: 800, fontSize: 13 }}>
                        <div>{fmt(item.amount)}</div>
                        {item.due_amount > 0 && (
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--red)', marginTop: 2 }}>
                            Due: {fmt(item.due_amount)}
                          </div>
                        )}
                      </TD>
                      <TD>
                        <Badge v={item.status === 'paid' || item.status === 'cleared' ? 'grn' : item.status === 'unpaid' ? 'red' : 'ylw'} dot>
                          {item.status === 'paid' ? 'Paid in Full' : (item.status === 'cleared' ? 'Cleared' : item.status)}
                        </Badge>
                      </TD>
                      <TD right>
                        {item.type === 'Sale' ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: 11, padding: '3px 8px', color: 'var(--acc)' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              patch({ viewInv: item.raw, tab: 'list' });
                              setMode('invoice');
                            }}
                          >
                            Print
                          </button>
                        ) : item.type === 'Purchase' && item.raw.status === 'unpaid' ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: 11, padding: '3px 8px', color: 'var(--ylw)', fontWeight: 700 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setModalVendorId(item.raw.vendor_id);
                              setPayVendorOpen(true);
                            }}
                          >
                            Pay
                          </button>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </Table>
              )}
            </Card>

            {/* Right: Watchlists (Top Debtors & Low Stock Alerts) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Watchlist 1: Top Debtors to Collect */}
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Users size={14} style={{ color: 'var(--red)' }} />
                    Top Customer Receivables ("To Collect")
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{customersWithDues.length} total</span>
                </div>

                {customersWithDues.length === 0 ? (
                  <div style={{ padding: '14px 0', fontSize: 12, color: 'var(--grn)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={16} />
                    All customer credit is fully cleared!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {customersWithDues.slice(0, 4).map(c => (
                      <div
                        key={c.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          background: 'var(--surf2)',
                          borderRadius: 'var(--r-sm)',
                          fontSize: 12
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{c.phone || 'No phone'}</div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span className="num-mono" style={{ fontWeight: 800, color: 'var(--red)', fontSize: 12.5 }}>
                            {fmt(c.outstanding)}
                          </span>

                          {c.phone && (
                            <a
                              href={`https://wa.me/${(c.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                                `Dear ${c.name}, greeting from store. Your outstanding balance is ${fmt(c.outstanding)}. Please arrange payment.`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '3px 6px', fontSize: 10.5, color: 'var(--grn)', fontWeight: 700, textDecoration: 'none' }}
                              title="Send WhatsApp payment reminder"
                            >
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Watchlist 2: Supplier Payables ("To Pay") */}
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShoppingBag size={14} style={{ color: 'var(--ylw)' }} />
                    Suppliers You Owe ("To Pay")
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{vendorsWithDues.length} total</span>
                </div>

                {vendorsWithDues.length === 0 ? (
                  <div style={{ padding: '14px 0', fontSize: 12, color: 'var(--grn)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={16} />
                    All supplier credit bills are fully paid!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {vendorsWithDues.slice(0, 4).map(v => (
                      <div
                        key={v.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          background: 'var(--surf2)',
                          borderRadius: 'var(--r-sm)',
                          fontSize: 12
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {v.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{v.phone || 'No phone'}</div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span className="num-mono" style={{ fontWeight: 800, color: 'var(--ylw)', fontSize: 12.5 }}>
                            {fmt(v.outstanding)}
                          </span>

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '3px 8px', fontSize: 11, color: 'var(--grn)', fontWeight: 700 }}
                            onClick={() => {
                              setModalVendorId(v.id);
                              setPayVendorOpen(true);
                            }}
                          >
                            Pay
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          2. CUSTOMER KHATA & DIARY (bizTab === 'money')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'money' && (() => {
        const filteredCustomers = augmentedCustomers
          .filter(c => {
            if (khataFilter === 'dues') return Number(c.outstanding || 0) > 0;
            if (khataFilter === 'cleared' || khataFilter === 'settled') return Number(c.outstanding || 0) <= 0;
            return true;
          })
          .filter(c => {
            if (!khataSearch.trim()) return true;
            const q = khataSearch.toLowerCase().trim();
            return c.name?.toLowerCase().includes(q) || (c.phone && c.phone.includes(q));
          })
          .sort((a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0));

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Customer Khata Metrics */}
            <div className="kpi-grid-3" style={{ marginBottom: 18 }}>
              <div className="kpi-card kpi-card-red" style={{ minHeight: 148 }}>
                <div>
                  <div className="kpi-card-header">
                    <span className="kpi-card-label">Total Outstanding Credit</span>
                    <div className="kpi-card-icon" style={{ background: 'var(--rdb)', color: 'var(--red)' }}>
                      <ArrowDownLeft size={16} />
                    </div>
                  </div>
                  <div className="kpi-card-value" style={{ color: 'var(--red)' }}>
                    <Num value={outstanding} currency />
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                      <span>Recovered {recoveryPct}%</span>
                      <span>Due {duePct}%</span>
                    </div>
                    <div className="kpi-progress-bar">
                      <div className="kpi-progress-segment" style={{ width: `${recoveryPct}%`, background: 'var(--grn)' }} />
                      <div className="kpi-progress-segment" style={{ width: `${duePct}%`, background: 'var(--red)' }} />
                    </div>
                  </div>
                </div>
                <div className="kpi-card-footer">
                  <span>{customersWithDues.length} debtor accounts with balance</span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--red)' }}>Active Dues</span>
                </div>
              </div>

              <div className="kpi-card kpi-card-acc" style={{ minHeight: 148 }}>
                <div>
                  <div className="kpi-card-header">
                    <span className="kpi-card-label">Debtor Accounts</span>
                    <div className="kpi-card-icon" style={{ background: 'var(--acb)', color: 'var(--acc)' }}>
                      <Users size={16} />
                    </div>
                  </div>
                  <div className="kpi-card-value" style={{ color: 'var(--acc)' }}>
                    <Num value={customersWithDues.length} decimals={0} />
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                      <span>{customersWithDues.length} with dues</span>
                      <span>{augmentedCustomers.length} total</span>
                    </div>
                    <div className="kpi-progress-bar">
                      <div
                        className="kpi-progress-segment"
                        style={{
                          width: `${augmentedCustomers.length > 0 ? Math.round((customersWithDues.length / augmentedCustomers.length) * 100) : 0}%`,
                          background: 'var(--acc)'
                        }}
                      />
                      <div
                        className="kpi-progress-segment"
                        style={{
                          width: `${augmentedCustomers.length > 0 ? 100 - Math.round((customersWithDues.length / augmentedCustomers.length) * 100) : 100}%`,
                          background: 'var(--surf3)'
                        }}
                      />
                    </div>
                  </div>
                </div>
                <div className="kpi-card-footer">
                  <span>Out of {augmentedCustomers.length} registered parties</span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx2)' }}>Ledger</span>
                </div>
              </div>

              <div className="kpi-card kpi-card-grn" style={{ minHeight: 148 }}>
                <div>
                  <div className="kpi-card-header">
                    <span className="kpi-card-label">Cleared Accounts</span>
                    <div className="kpi-card-icon" style={{ background: 'var(--gnb)', color: 'var(--grn)' }}>
                      <CheckCircle2 size={16} />
                    </div>
                  </div>
                  <div className="kpi-card-value" style={{ color: 'var(--grn)' }}>
                    <Num value={clearedCustCount} decimals={0} />
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                      <span>Cleared Ratio {clearedCustPct}%</span>
                      <span>Zero Balance</span>
                    </div>
                    <div className="kpi-progress-bar">
                      <div className="kpi-progress-segment" style={{ width: `${clearedCustPct}%`, background: 'var(--grn)' }} />
                      <div className="kpi-progress-segment" style={{ width: `${100 - clearedCustPct}%`, background: 'var(--surf3)' }} />
                    </div>
                  </div>
                </div>
                <div className="kpi-card-footer">
                  <span>Zero pending balance · Fully recovered</span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--grn)' }}>100% Cleared</span>
                </div>
              </div>
            </div>

            {/* Customer Table */}
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 240 }}>
                  <input
                    className="input"
                    placeholder="Search customer by name or phone…"
                    value={khataSearch}
                    onChange={e => setKhataSearch(e.target.value)}
                    style={{ maxWidth: 320 }}
                  />
                  {khataSearch && (
                    <button type="button" onClick={() => setKhataSearch('')} className="btn btn-ghost btn-sm" style={{ fontSize: 11 }}>
                      Clear
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    ['all', 'All (' + augmentedCustomers.length + ')'],
                    ['dues', 'Pending Dues (' + customersWithDues.length + ')'],
                    ['cleared', 'Nil Dues (Cleared)']
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKhataFilter(k)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        border: '1px solid var(--bor)',
                        background: khataFilter === k ? 'var(--acb)' : 'var(--surf)',
                        color: khataFilter === k ? 'var(--acc)' : 'var(--tx2)',
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer'
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCustomers.length === 0 ? (
                <Empty
                  icon={<BookOpen size={36} />}
                  title={khataSearch ? 'No matching customer found' : 'No customers in Khata yet'}
                  sub="Create credit bills or register customers to start tracking receivables."
                  action={
                    <Btn
                      v="pri"
                      sz="sm"
                      icon={<Receipt size={14} />}
                      onClick={() => {
                        setMode('invoice');
                        const inv = blankInv();
                        inv.payment_method = 'credit';
                        patch({ invForm: inv, tab: 'create' });
                      }}
                      style={{ background: 'var(--red)', borderColor: 'var(--red)' }}
                    >
                      Create Credit Bill
                    </Btn>
                  }
                />
              ) : (
                <Table headers={['Customer Name', 'Phone & ID', 'Status', 'Outstanding Due', 'Actions']} fintech>
                  {filteredCustomers.map(c => {
                    const creditEval = evaluateCreditState(c);
                    const isDue = Number(c.outstanding || 0) > 0;
                    return (
                      <TR key={c.id} onClick={() => setPassbookCustomer(c)} title="Click to view complete customer Khata passbook">
                        <TD style={{ fontWeight: 700 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--surf2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: 'var(--tx)' }}>
                              {c.name?.[0]?.toUpperCase() || 'C'}
                            </div>
                            <div>
                              <div>{c.name}</div>
                              {Number(c.opening_outstanding || 0) > 0 && (
                                <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>
                                  Opening: ₹{Number(c.opening_outstanding).toLocaleString('en-IN')}
                                </div>
                              )}
                            </div>
                          </div>
                        </TD>
                        <TD style={{ color: 'var(--tx2)' }}>
                          <div>{c.phone ? formatPhone(c.phone) : '—'}</div>
                          {c.id?.startsWith('cust_') && c.id.length > 10 && (
                            <div style={{ fontSize: 10, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                              {c.id}
                            </div>
                          )}
                        </TD>
                        <TD>
                          <Badge v={creditEval.badgeVariant} dot pulse={creditEval.pulse}>
                            {creditEval.label}
                          </Badge>
                        </TD>
                        <TD right mono style={{ fontWeight: 800, fontSize: 14, color: isDue ? 'var(--red)' : 'var(--grn)' }}>
                          {fmt(c.outstanding || 0)}
                        </TD>
                        <TD right onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '4px 8px', color: 'var(--acc)', fontWeight: 700 }}
                              onClick={() => setPassbookCustomer(c)}
                            >
                              Passbook
                            </button>

                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '4px 8px', color: 'var(--red)', fontWeight: 700 }}
                              onClick={() => {
                                setMode('invoice');
                                const inv = blankInv();
                                inv.customer_name = c.name;
                                inv.customer_phone = c.phone || '';
                                inv.customer_id = c.id;
                                inv.payment_method = 'credit';
                                patch({ invForm: inv, tab: 'create' });
                              }}
                              title="Create credit bill for customer"
                            >
                              Credit Bill
                            </button>

                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '4px 8px', color: 'var(--grn)', fontWeight: 700 }}
                              onClick={() => {
                                setModalCustId(c.id);
                                setReceivePaymentOpen(true);
                              }}
                              title="Receive payment"
                            >
                              Payment
                            </button>

                            {isDue && (
                              <a
                                href={`https://wa.me/${(c.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                                  `Dear ${c.name}, greeting from store. Your outstanding balance is ${fmt(c.outstanding)}. Please arrange payment.`
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-ghost btn-sm"
                                style={{ fontSize: 11, padding: '4px 8px', textDecoration: 'none' }}
                                title="Send WhatsApp reminder"
                              >
                                WhatsApp
                              </a>
                            )}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </Table>
              )}
            </Card>
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════
          3. PURCHASES & SUPPLIER KHATA HUB (bizTab === 'po')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'po' && (() => {
        const filteredVendors = augmentedVendors
          .filter(v => {
            if (vendorFilter === 'dues') return Number(v.outstanding || 0) > 0;
            if (vendorFilter === 'cleared' || vendorFilter === 'settled') return Number(v.outstanding || 0) <= 0;
            return true;
          })
          .filter(v => {
            if (!vendorSearch.trim()) return true;
            const q = vendorSearch.toLowerCase().trim();
            return v.name?.toLowerCase().includes(q) || (v.phone && v.phone.includes(q)) || (v.gstin && v.gstin.toLowerCase().includes(q)) || (v.bank_name && v.bank_name.toLowerCase().includes(q)) || (v.account_no && v.account_no.includes(q));
          })
          .sort((a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0));

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Sub-tabs: Supplier Khata vs Purchase Bills */}
            <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--bor)', paddingBottom: 6 }}>
              <button
                type="button"
                onClick={() => setPurchaseSubTab('vendors')}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--r-sm)',
                  border: 'none',
                  background: purchaseSubTab === 'vendors' ? 'var(--acb)' : 'transparent',
                  color: purchaseSubTab === 'vendors' ? 'var(--acc)' : 'var(--tx2)',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                <Building2 size={15} />
                <span>Supplier Khata &amp; Payables ({(vendors || []).length})</span>
              </button>

              <button
                type="button"
                onClick={() => setPurchaseSubTab('bills')}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--r-sm)',
                  border: 'none',
                  background: purchaseSubTab === 'bills' ? 'var(--acb)' : 'transparent',
                  color: purchaseSubTab === 'bills' ? 'var(--acc)' : 'var(--tx2)',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                <Receipt size={15} />
                <span>All Purchase Bills ({(purchases || []).length})</span>
              </button>
            </div>

            {/* VIEW 1: SUPPLIER KHATA (VENDOR LEDGER) */}
            {purchaseSubTab === 'vendors' && (
              <div>
                {/* Supplier Khata Metrics */}
                <div className="kpi-grid-3" style={{ marginBottom: 18 }}>
                  <div className="kpi-card kpi-card-ylw" style={{ minHeight: 148 }}>
                    <div>
                      <div className="kpi-card-header">
                        <span className="kpi-card-label">Total Payables (You Owe)</span>
                        <div className="kpi-card-icon" style={{ background: 'var(--ylb)', color: 'var(--ylw)' }}>
                          <ShoppingBag size={16} />
                        </div>
                      </div>
                      <div className="kpi-card-value" style={{ color: 'var(--ylw)' }}>
                        <Num value={totalPayables} currency />
                      </div>
                      <div style={{ marginBottom: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                          <span>Paid {clearedPayablesPct}%</span>
                          <span>Open {openPayablesPct}%</span>
                        </div>
                        <div className="kpi-progress-bar">
                          <div className="kpi-progress-segment" style={{ width: `${clearedPayablesPct}%`, background: 'var(--grn)' }} />
                          <div className="kpi-progress-segment" style={{ width: `${openPayablesPct}%`, background: 'var(--ylw)' }} />
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card-footer">
                      <span>{vendorsWithDues.length} suppliers owed credit</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ylw)' }}>Payables</span>
                    </div>
                  </div>

                  <div className="kpi-card kpi-card-acc" style={{ minHeight: 148 }}>
                    <div>
                      <div className="kpi-card-header">
                        <span className="kpi-card-label">Active Suppliers</span>
                        <div className="kpi-card-icon" style={{ background: 'var(--acb)', color: 'var(--acc)' }}>
                          <Warehouse size={16} />
                        </div>
                      </div>
                      <div className="kpi-card-value" style={{ color: 'var(--acc)' }}>
                        <Num value={(vendors || []).length} decimals={0} />
                      </div>
                      <div style={{ marginBottom: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                          <span>{vendorsWithDues.length} with dues</span>
                          <span>{(vendors || []).length} suppliers</span>
                        </div>
                        <div className="kpi-progress-bar">
                          <div
                            className="kpi-progress-segment"
                            style={{
                              width: `${(vendors || []).length > 0 ? Math.round((vendorsWithDues.length / (vendors || []).length) * 100) : 0}%`,
                              background: 'var(--ylw)'
                            }}
                          />
                          <div
                            className="kpi-progress-segment"
                            style={{
                              width: `${(vendors || []).length > 0 ? 100 - Math.round((vendorsWithDues.length / (vendors || []).length) * 100) : 100}%`,
                              background: 'var(--surf3)'
                            }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card-footer">
                      <span>{vendorsWithDues.length} with pending balances</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx2)' }}>Vendor List</span>
                    </div>
                  </div>

                  <div className="kpi-card kpi-card-grn" style={{ minHeight: 148 }}>
                    <div>
                      <div className="kpi-card-header">
                        <span className="kpi-card-label">Cleared Suppliers</span>
                        <div className="kpi-card-icon" style={{ background: 'var(--gnb)', color: 'var(--grn)' }}>
                          <CheckCircle2 size={16} />
                        </div>
                      </div>
                      <div className="kpi-card-value" style={{ color: 'var(--grn)' }}>
                        <Num value={clearedSuppliersCount} decimals={0} />
                      </div>
                      <div style={{ marginBottom: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600, color: 'var(--tx3)', marginBottom: 4 }}>
                          <span>Cleared Ratio {clearedSuppliersPct}%</span>
                          <span>Zero Liability</span>
                        </div>
                        <div className="kpi-progress-bar">
                          <div className="kpi-progress-segment" style={{ width: `${clearedSuppliersPct}%`, background: 'var(--grn)' }} />
                          <div className="kpi-progress-segment" style={{ width: `${100 - clearedSuppliersPct}%`, background: 'var(--surf3)' }} />
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card-footer">
                      <span>Zero balance owed · Fully cleared</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--grn)' }}>Cleared</span>
                    </div>
                  </div>
                </div>

                {/* Vendors Table Card */}
                <Card>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 240 }}>
                      <input
                        className="input"
                        placeholder="Search supplier by name, phone or GSTIN…"
                        value={vendorSearch}
                        onChange={e => setVendorSearch(e.target.value)}
                        style={{ maxWidth: 320 }}
                      />
                      {vendorSearch && (
                        <button type="button" onClick={() => setVendorSearch('')} className="btn btn-ghost btn-sm" style={{ fontSize: 11 }}>
                          Clear
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      {[
                        ['all', 'All (' + (vendors || []).length + ')'],
                        ['dues', 'Pending Dues (' + vendorsWithDues.length + ')'],
                        ['cleared', 'Nil Dues (Cleared)']
                      ].map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setVendorFilter(k)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            border: '1px solid var(--bor)',
                            background: vendorFilter === k ? 'var(--acb)' : 'var(--surf)',
                            color: vendorFilter === k ? 'var(--acc)' : 'var(--tx2)',
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer'
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredVendors.length === 0 ? (
                    <Empty
                      icon={<Building2 size={36} />}
                      title={vendorSearch ? 'No matching supplier found' : 'No suppliers in Khata yet'}
                      sub="Record a purchase bill on credit to automatically establish a supplier ledger."
                      action={
                        <Btn v="pri" sz="sm" icon={<ShoppingBag size={14} />} onClick={() => setPurchaseModalOpen(true)} style={{ background: 'var(--ylw)', borderColor: 'var(--ylw)' }}>
                          Record Purchase Bill
                        </Btn>
                      }
                    />
                  ) : (
                    <Table headers={['Supplier Name', 'Phone & GSTIN', 'Status', 'Balance You Owe (To Pay)', 'Actions']} fintech>
                      {filteredVendors.map(v => {
                        const isOwed = Number(v.outstanding || 0) > 0;
                        return (
                          <TR key={v.id} onClick={() => setPassbookVendor(v)} title="Click to view complete supplier Khata passbook">
                            <TD style={{ fontWeight: 700 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--surf2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: 'var(--tx)' }}>
                                  {v.name?.[0]?.toUpperCase() || 'V'}
                                </div>
                                <div>
                                  <div>{v.name}</div>
                                  {v.address && <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{v.address}</div>}
                                  {v.bank_name && (
                                    <div style={{ fontSize: 10.5, color: 'var(--acc)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                      <Landmark size={11} />
                                      <span>{v.bank_name} {v.account_no ? `· A/C: •••${v.account_no.slice(-4)}` : ''}</span>
                                      {v.ifsc_code && <span style={{ opacity: 0.8, fontFamily: 'var(--ffm)' }}>({v.ifsc_code})</span>}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TD>
                            <TD style={{ color: 'var(--tx2)' }}>
                              <div>{v.phone || '—'}</div>
                              {v.gstin && <div style={{ fontSize: 10.5, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>{v.gstin}</div>}
                            </TD>
                            <TD>
                              <Badge v={isOwed ? 'ylw' : 'grn'} dot pulse={isOwed}>
                                {isOwed ? 'Pending Dues' : 'Cleared'}
                              </Badge>
                            </TD>
                            <TD right mono style={{ fontWeight: 800, fontSize: 14, color: isOwed ? 'var(--ylw)' : 'var(--grn)' }}>
                              {fmt(v.outstanding || 0)}
                            </TD>
                            <TD right onClick={e => e.stopPropagation()}>
                              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11, padding: '4px 8px', color: 'var(--acc)', fontWeight: 700 }}
                                  onClick={() => setPassbookVendor(v)}
                                >
                                  Passbook
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11, padding: '4px 8px', color: 'var(--ylw)', fontWeight: 700 }}
                                  onClick={() => {
                                    setModalVendorId(v.id);
                                    setPurchaseModalOpen(true);
                                  }}
                                  title="Record new purchase"
                                >
                                  Purchase
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11, padding: '4px 8px', color: 'var(--grn)', fontWeight: 700 }}
                                  onClick={() => {
                                    setModalVendorId(v.id);
                                    setPayVendorOpen(true);
                                  }}
                                  title="Pay supplier"
                                >
                                  Pay
                                </button>

                                {v.phone && (
                                  <a
                                    href={`https://wa.me/${(v.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                                      `Dear ${v.name}, greeting from store. Our ledger shows current balance of ${fmt(v.outstanding)}. Please confirm.`
                                    )}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn btn-ghost btn-sm"
                                    style={{ fontSize: 11, padding: '4px 8px', textDecoration: 'none' }}
                                    title="Send WhatsApp message"
                                  >
                                    WhatsApp
                                  </a>
                                )}
                              </div>
                            </TD>
                          </TR>
                        );
                      })}
                    </Table>
                  )}
                </Card>
              </div>
            )}

            {/* VIEW 2: PURCHASE BILLS TABLE */}
            {purchaseSubTab === 'bills' && (
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>All Purchase Invoices &amp; Bills</div>
                  <Btn v="pri" sz="sm" icon={<Plus size={14} />} onClick={() => setPurchaseModalOpen(true)} style={{ background: 'var(--ylw)', borderColor: 'var(--ylw)' }}>
                    Record Purchase Bill
                  </Btn>
                </div>

                {(purchases || []).length === 0 ? (
                  <Empty
                    icon={<ShoppingBag size={36} />}
                    title="No purchase bills recorded"
                    sub="Record your supplier purchases to track incoming stock and procurement costs."
                    action={<Btn v="pri" sz="sm" onClick={() => setPurchaseModalOpen(true)}>Record Purchase Bill</Btn>}
                  />
                ) : (
                  <Table headers={['Bill No.', 'Supplier Name', 'Date', 'Items / Tax', 'Payment Mode', 'Total Amount', 'Status', 'Action']} fintech>
                    {purchases.map(p => (
                      <TR key={p.id}>
                        <TD mono style={{ fontWeight: 700, color: 'var(--ylw)' }}>
                          <div>{p.bill_no}</div>
                          {p.challan_no && <div style={{ fontSize: 10, color: 'var(--tx3)' }}>Challan: {p.challan_no}</div>}
                        </TD>
                        <TD style={{ fontWeight: 600 }}>
                          <div>{p.supplier_name}</div>
                          {p.transporter && <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{p.transporter}</div>}
                        </TD>
                        <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>{fmtDate(p.date)}</TD>
                        <TD style={{ fontSize: 11, color: 'var(--tx2)' }}>
                          <div>{(p.items || []).length} items{p.total_pcs ? ` (${p.total_pcs} pcs)` : ''}</div>
                          {Number(p.gst_amount || 0) > 0 && (
                            <div className="num-mono" style={{ fontSize: 10, color: 'var(--grn)' }}>GST: {fmt(p.gst_amount)}</div>
                          )}
                        </TD>
                        <TD style={{ textTransform: 'capitalize', color: 'var(--tx2)', fontSize: 12 }}>
                          {p.payment_method === 'credit' ? 'Credit' : p.payment_method === 'online' ? 'Bank / UPI' : 'Cash'}
                        </TD>
                        <TD right mono style={{ fontWeight: 800 }}>{fmt(p.amount)}</TD>
                        <TD>
                          <Badge v={p.status === 'paid' ? 'grn' : 'ylw'} dot>
                            {p.status || 'paid'}
                          </Badge>
                        </TD>
                        <TD right>
                          {p.status === 'unpaid' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '3px 8px', color: 'var(--grn)', fontWeight: 700 }}
                              onClick={() => {
                                setModalVendorId(p.vendor_id);
                                setPayVendorOpen(true);
                              }}
                            >
                              Pay
                            </button>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </Table>
                )}
              </Card>
            )}
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════
          4. PROFIT & LOSS STATEMENT (bizTab === 'reports')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'reports' && (
        <Card refract>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Financial Performance Statement</div>
              <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>Summary of revenue, procurement, and net profit</div>
            </div>
            <span className="hero-pill">FY 2024–25</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {[
              ['Gross Operating Sales', tS, 'var(--grn)', false],
              ['Cost of Goods Procured (Purchases)', tP, 'var(--red)', false],
              ['Gross Profit', grossProfit, grossProfit >= 0 ? 'var(--grn)' : 'var(--red)', true],
              ['Operational & Store Expenses', tE, 'var(--red)', false],
              ['Store Net Operating Margin', netProfit, netProfit >= 0 ? 'var(--grn)' : 'var(--red)', true],
              ['Less: Proprietor Household Drawings (Shop Till & Bank)', personalCashDrawings + personalBankDrawings, 'var(--blu)', false],
              ['Net Retained Business Surplus', r2(netProfit - personalCashDrawings - personalBankDrawings), (netProfit - personalCashDrawings - personalBankDrawings) >= 0 ? 'var(--grn)' : 'var(--red)', true],
            ].map(([l, v, c, isHeader]) => (
              <div
                key={l}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: isHeader ? '14px 10px' : '10px 10px',
                  borderBottom: '1px solid var(--bor-subtle)',
                  background: isHeader ? 'var(--surf2)' : 'transparent',
                  borderRadius: isHeader ? 'var(--r-sm)' : 0,
                  margin: isHeader ? '4px 0' : 0,
                }}
              >
                <span style={{ color: isHeader ? 'var(--tx)' : 'var(--tx2)', fontSize: 13, fontWeight: isHeader ? 700 : 500 }}>
                  {l}
                </span>
                <span style={{ fontWeight: 800, fontFamily: 'var(--ffm)', fontSize: isHeader ? 15 : 13, color: c }}>
                  {fmt(v)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ══════════════════════════════════════════════════════════
          5. STORE OPERATING EXPENSES (bizTab === 'payroll')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'payroll' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Summary Metric Cards for Store Overheads */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <Card style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Total Store Overheads
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: 'var(--red)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CreditCard size={15} />
                </div>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--red)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                {fmt(tE)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 4 }}>
                {(rangeExpenses || []).length} expense vouchers in range
              </div>
            </Card>

            <Card style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Cash Till Outflow
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--grn)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Wallet size={15} />
                </div>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                {fmt(cashExpenses)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 4 }}>
                Physical drawer cash outflow
              </div>
            </Card>

            <Card style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Bank / UPI Outflow
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(59, 130, 246, 0.1)', color: 'var(--blu)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Landmark size={15} />
                </div>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--blu)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                {fmt(bankExpenses)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 4 }}>
                Store bank &amp; UPI outflow
              </div>
            </Card>
          </div>

          <Card>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>Store Operating Expenses</div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>Rent, utilities, staff salaries, logistics, and store overheads</div>
              </div>
              <Btn v="pri" sz="sm" icon={<Plus size={14} />} onClick={() => setExpenseModalOpen(true)}>
                Add Store Expense
              </Btn>
            </div>

            {(expenses || []).length === 0 ? (
              <Empty
                icon={<CreditCard size={36} />}
                title="No expenses recorded"
                sub="Track store overheads to compute accurate net profit margins."
                action={<Btn v="pri" sz="sm" onClick={() => setExpenseModalOpen(true)}>Add Store Expense</Btn>}
              />
            ) : (
              <Table headers={['Category', 'Date', 'Payment Mode', 'Note', 'Amount', 'Action']} fintech>
                {expenses.map(e => (
                  <TR key={e.id}>
                    <TD style={{ fontWeight: 700 }}>{e.category}</TD>
                    <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>{fmtDate(e.date)}</TD>
                    <TD>
                      <Badge v={e.payment_method === 'cash' ? 'grn' : 'blu'}>
                        {e.payment_method === 'cash' ? 'Cash Till' : 'Bank / UPI'}
                      </Badge>
                    </TD>
                    <TD style={{ color: 'var(--tx3)', fontSize: 12 }}>{e.note || '—'}</TD>
                    <TD right mono style={{ fontWeight: 800, color: 'var(--red)', fontFamily: 'var(--ffm)' }}>{fmt(e.amount)}</TD>
                    <TD right style={{ width: 44 }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ width: 26, height: 26, padding: 0, color: 'var(--red)' }}
                        onClick={async () => {
                          if (window.confirm(`Delete expense "${e.category}" of ${fmt(e.amount)}?`)) {
                            const res = await deleteExpenseRecord(e.id);
                            if (res?.ok) toast.success('Expense deleted');
                          }
                        }}
                        title="Delete expense"
                      >
                        <Trash2 size={13} />
                      </button>
                    </TD>
                  </TR>
                ))}
              </Table>
            )}
          </Card>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          5B. PERSONAL & HOUSEHOLD EXPENSES (bizTab === 'personal')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'personal' && <PersonalExpensesView />}

      {/* ══════════════════════════════════════════════════════════
          6. ALL TRANSACTIONS (bizTab === 'txn')
          ══════════════════════════════════════════════════════════ */}
      {bizTab === 'txn' && (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bor)', fontWeight: 800, fontSize: 14 }}>
            Master Transaction Journal
          </div>
          <Table headers={['Ref #', 'Party Name', 'Type', 'Date', 'Payment Tender', 'Amount', 'Status']} fintech>
            {recentTransactions.map(item => (
              <TR key={item.id}>
                <TD mono style={{ fontWeight: 700, color: 'var(--acc)' }}>{item.ref}</TD>
                <TD style={{ fontWeight: 600 }}>{item.party}</TD>
                <TD style={{ fontSize: 11.5, color: 'var(--tx2)' }}>{item.type}</TD>
                <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>{fmtDate(item.date)}</TD>
                <TD style={{ textTransform: 'capitalize', fontSize: 11.5 }}>{item.method}</TD>
                <TD right mono style={{ fontWeight: 800 }}>
                  <div>{fmt(item.amount)}</div>
                  {item.due_amount > 0 && (
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--red)', marginTop: 2 }}>
                      Due: {fmt(item.due_amount)}
                    </div>
                  )}
                </TD>
                <TD>
                  <Badge v={item.status === 'paid' || item.status === 'cleared' ? 'grn' : item.status === 'unpaid' ? 'red' : 'ylw'} dot>
                    {item.status === 'paid' ? 'Paid in Full' : (item.status === 'cleared' ? 'Cleared' : item.status)}
                  </Badge>
                </TD>
              </TR>
            ))}
          </Table>
        </Card>
      )}

      {/* ══════════════════════════════════════════════════════════
          MODALS & OVERLAYS
          ══════════════════════════════════════════════════════════ */}
      {/* Customer Khata Modals */}
      {receivePaymentOpen && (
        <ReceivePaymentModal
          isOpen={receivePaymentOpen}
          onClose={() => {
            setReceivePaymentOpen(false);
            setModalCustId(null);
          }}
          initialCustomerId={modalCustId}
          onSaved={() => {}}
        />
      )}

      {passbookCustomer && (
        <CustomerKhataPassbookModal
          isOpen={!!passbookCustomer}
          onClose={() => setPassbookCustomer(null)}
          customer={passbookCustomer}
          onOpenCreditBill={id => {
            const cust = (customers || []).find(c => c.id === id);
            setPassbookCustomer(null);
            setMode('invoice');
            const inv = blankInv();
            if (cust) {
              inv.customer_name = cust.name;
              inv.customer_phone = cust.phone || '';
              inv.customer_id = cust.id;
            }
            inv.payment_method = 'credit';
            patch({ invForm: inv, tab: 'create' });
          }}
          onOpenReceivePayment={id => {
            setModalCustId(id);
            setReceivePaymentOpen(true);
          }}
        />
      )}

      {/* Supplier / Vendor Purchase & Khata Modals */}
      {purchaseModalOpen && (
        <RecordPurchaseModal
          isOpen={purchaseModalOpen}
          onClose={() => {
            setPurchaseModalOpen(false);
            setModalVendorId(null);
          }}
          initialVendorId={modalVendorId}
          onSaved={() => {}}
        />
      )}

      {payVendorOpen && (
        <PayVendorModal
          isOpen={payVendorOpen}
          onClose={() => {
            setPayVendorOpen(false);
            setModalVendorId(null);
          }}
          initialVendorId={modalVendorId}
          onSaved={() => {}}
        />
      )}

      {passbookVendor && (
        <VendorKhataPassbookModal
          isOpen={!!passbookVendor}
          onClose={() => setPassbookVendor(null)}
          vendor={passbookVendor}
          onOpenAddPurchase={id => {
            setModalVendorId(id);
            setPurchaseModalOpen(true);
          }}
          onOpenPayVendor={id => {
            setModalVendorId(id);
            setPayVendorOpen(true);
          }}
        />
      )}

      {/* Record Store Expense Modal */}
      {expenseModalOpen && (
        <Modal onClose={() => setExpenseModalOpen(false)} maxWidth="520px">
          <form onSubmit={handleSaveExpense} className="modal-form-flex">
            <ModalHeader
              icon={<CreditCard size={20} strokeWidth={2.2} />}
              title="Record Operating Expense"
              subtitle="Log shop overheads, rent, utilities, and store outflows"
              onClose={() => setExpenseModalOpen(false)}
            />

            <ModalBody style={{ gap: 14 }}>
              <Field label="Expense Category" required>
                <select
                  className="select"
                  value={expenseForm.category}
                  onChange={e => setExpenseForm({ ...expenseForm, category: e.target.value })}
                >
                  <option value="Shop Rent">Shop Rent</option>
                  <option value="Electricity & Utilities">Electricity &amp; Utilities</option>
                  <option value="Staff Salaries">Staff Salaries</option>
                  <option value="Logistics & Delivery">Logistics &amp; Delivery</option>
                  <option value="Tea & Refreshments">Tea &amp; Refreshments</option>
                  <option value="Packaging & Printing">Packaging &amp; Printing</option>
                  <option value="Maintenance & Repair">Maintenance &amp; Repair</option>
                  <option value="Other Overhead">Other Overhead</option>
                </select>
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="Expense Amount (₹)" required>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={expenseForm.amount}
                    onChange={e => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    style={{ fontWeight: 800, fontSize: 18, fontFamily: 'var(--ffm)', color: 'var(--red)' }}
                  />
                </Field>
                <Field label="Expense Date" required>
                  <input
                    className="input"
                    type="date"
                    required
                    value={expenseForm.date}
                    onChange={e => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Payment Mode">
                <select
                  className="select"
                  value={expenseForm.payment_method}
                  onChange={e => setExpenseForm({ ...expenseForm, payment_method: e.target.value })}
                >
                  <option value="cash">Cash</option>
                  <option value="online">Bank / UPI</option>
                </select>
              </Field>

              <Field label="Note / Voucher Description">
                <input
                  className="input"
                  placeholder="Optional expense note"
                  value={expenseForm.note}
                  onChange={e => setExpenseForm({ ...expenseForm, note: e.target.value })}
                />
              </Field>
            </ModalBody>

            <ModalFooter>
              <Btn v="ghost" sz="md" onClick={() => setExpenseModalOpen(false)}>
                Cancel
              </Btn>
              <Btn v="pri" sz="md" type="submit" style={{ fontWeight: 800, background: 'var(--red)', borderColor: 'var(--red)' }}>
                Record Expense
              </Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}
    </div>
  );
}
