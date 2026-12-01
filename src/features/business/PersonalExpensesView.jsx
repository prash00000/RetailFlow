import { useState, useMemo, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate, r2, today } from '../../engine/calc.js';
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
  ModalBody,
  ModalFooter,
  toast,
  Alert
} from '../../components/ui/index.jsx';
import {
  Home,
  ShoppingBag,
  GraduationCap,
  HeartPulse,
  Zap,
  Car,
  Shirt,
  Users,
  PiggyBank,
  HelpCircle,
  Wallet,
  Landmark,
  Calendar,
  Search,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Settings2,
  UserPlus,
  Edit3,
  CheckCircle2,
  Clock,
  Milk,
  Repeat
} from 'lucide-react';

const PERSONAL_CATEGORIES = [
  { id: 'allowance', name: 'Member Allowance & Pocket Money', icon: <Users size={15} strokeWidth={1.5} />, color: '#2563eb', hint: 'Monthly pocket money or fixed allowance given to family member' },
  { id: 'groceries', name: 'Ration & Groceries', icon: <ShoppingBag size={15} strokeWidth={1.5} />, color: '#059669', hint: 'Atta, rice, oil, kirana, dry fruits' },
  { id: 'dairy', name: 'Milk & Dairy', icon: <Milk size={15} strokeWidth={1.5} />, color: '#0284c7', hint: 'Daily milk, curd, paneer, butter' },
  { id: 'vegetables', name: 'Vegetables & Fruits', icon: <Home size={15} strokeWidth={1.5} />, color: '#16a34a', hint: 'Daily sabzi, fruits, mandi items' },
  { id: 'school', name: 'School & Education', icon: <GraduationCap size={15} strokeWidth={1.5} />, color: '#7c3aed', hint: 'School fees, tuition, books, stationery' },
  { id: 'medical', name: 'Family Health & Medical', icon: <HeartPulse size={15} strokeWidth={1.5} />, color: '#dc2626', hint: 'Doctor visits, pharmacy, checkups' },
  { id: 'utilities', name: 'Electricity, Gas & WiFi', icon: <Zap size={15} strokeWidth={1.5} />, color: '#d97706', hint: 'Home bijli bill, LPG cylinder, broadband' },
  { id: 'rent', name: 'House Rent & Society', icon: <Home size={15} strokeWidth={1.5} />, color: '#64748b', hint: 'Monthly residential rent, maintenance' },
  { id: 'maid', name: 'Maid & Domestic Help', icon: <Users size={15} strokeWidth={1.5} />, color: '#0284c7', hint: 'Cook, cleaner, watchman, driver salary' },
  { id: 'fuel', name: 'Personal Fuel & Travel', icon: <Car size={15} strokeWidth={1.5} />, color: '#d97706', hint: 'Bike/car petrol, family cab, tickets' },
  { id: 'shopping', name: 'Clothes & Festivals', icon: <Shirt size={15} strokeWidth={1.5} />, color: '#9333ea', hint: 'Apparel, Puja, gifts, social functions' },
  { id: 'savings', name: 'Personal SIP & Gold', icon: <PiggyBank size={15} strokeWidth={1.5} />, color: '#059669', hint: 'LIC, PPF, post office, jewellery' },
  { id: 'other', name: 'Other Personal', icon: <HelpCircle size={15} strokeWidth={1.5} />, color: '#64748b', hint: 'Miscellaneous home or personal expense' },
];

const QUICK_CHIPS = [
  'Milk & Dairy',
  'Ration & Groceries',
  'Vegetables & Fruits',
  'Member Allowance & Pocket Money',
  'Electricity, Gas & WiFi',
  'Personal Fuel & Travel',
  'Family Health & Medical',
  'School & Education',
  'House Rent & Society',
  'Maid & Domestic Help',
];

const FUNDING_SOURCES = [
  { id: 'shop_cash', label: 'Shop Cash Till', short: 'Shop Till', desc: 'Deducted from store cash till', icon: <Wallet size={14} strokeWidth={1.5} />, badgeVariant: 'ylw' },
  { id: 'shop_bank', label: 'Shop Bank / UPI', short: 'Shop Bank', desc: 'Deducted from store bank balance', icon: <Landmark size={14} strokeWidth={1.5} />, badgeVariant: 'blu' },
  { id: 'personal', label: 'Personal Funds', short: 'Personal', desc: 'Paid from personal wallet or savings', icon: <Home size={14} strokeWidth={1.5} />, badgeVariant: 'grn' },
];

const COMMON_RECURRING_BILLS = [
  { title: 'House Rent & Maintenance', category: 'House Rent & Society', amount: 12000, funding_source: 'shop_bank', paid_to: 'Landlord / Society', due_day: 5 },
  { title: 'Monthly Milk Bill', category: 'Milk & Dairy', amount: 2400, funding_source: 'shop_cash', paid_to: 'Milkman', due_day: 5 },
  { title: 'Domestic Help / Maid', category: 'Maid & Domestic Help', amount: 3500, funding_source: 'shop_cash', paid_to: 'House Help', due_day: 5 },
  { title: 'Home Electricity & WiFi', category: 'Electricity, Gas & WiFi', amount: 2200, funding_source: 'shop_bank', paid_to: 'Electricity & ISP', due_day: 10 },
  { title: 'School / Tuition Fee', category: 'School & Education', amount: 4500, funding_source: 'shop_bank', paid_to: 'School', due_day: 10 },
];

const RELATION_OPTIONS = [
  'Self',
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Joint Family',
  'Other',
];

const COLOR_PALETTE = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#0284c7',
  '#64748b',
];

function getPrevMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthMeta(ym) {
  if (ym === 'all') {
    return { label: 'All Time', daysInMonth: 30, dayOfMonth: 30, isCurrentMonth: false };
  }
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const curYM = today().slice(0, 7);
  return {
    label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    daysInMonth: new Date(y, m, 0).getDate(),
    dayOfMonth: ym === curYM ? new Date().getDate() : new Date(y, m, 0).getDate(),
    isCurrentMonth: ym === curYM,
  };
}

export default function PersonalExpensesView() {
  const {
    personal_expenses = [],
    personal_budget = 35000,
    family_members = [],
    personal_recurring = [],
    addPersonalExpense,
    updatePersonalExpense,
    deletePersonalExpense,
    updatePersonalBudget,
    addFamilyMember,
    updateFamilyMember,
    deleteFamilyMember,
    addPersonalRecurring,
    updatePersonalRecurring,
    deletePersonalRecurring,
  } = useStore();

  const quickAmountRef = useRef(null);

  const [activeSubTab, setActiveSubTab] = useState('expenses'); // 'expenses' | 'members'
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));

  /* Filter states */
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fundingFilter, setFundingFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');

  /* Inline 1-Row Quick Entry State */
  const [quickForm, setQuickForm] = useState({
    category: 'Ration & Groceries',
    amount: '',
    date: today(),
    funding_source: 'shop_cash',
    member_id: 'all',
    paid_to: '',
    note: '',
  });
  const [savingQuick, setSavingQuick] = useState(false);

  /* Edit Expense Modal */
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [editForm, setEditForm] = useState({
    category: 'Ration & Groceries',
    amount: '',
    date: today(),
    funding_source: 'shop_cash',
    member_id: 'all',
    member_name: 'Whole Family',
    paid_to: '',
    note: '',
  });

  /* Family Member Modal */
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [memberForm, setMemberForm] = useState({
    name: '',
    relation: 'Spouse',
    monthly_allowance: '',
    phone: '',
    notes: '',
    color: '#2563eb',
  });

  /* Recurring Fixed Bill Modal */
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState(null);
  const [recurringForm, setRecurringForm] = useState({
    title: '',
    category: 'House Rent & Society',
    amount: '',
    funding_source: 'shop_bank',
    member_id: 'all',
    paid_to: '',
    due_day: 5,
  });

  /* Budget Modal */
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetInput, setBudgetInput] = useState(personal_budget);

  const changeMonth = (delta) => {
    if (selectedMonth === 'all') {
      setSelectedMonth(today().slice(0, 7));
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const { label: monthLabel, daysInMonth, dayOfMonth, isCurrentMonth } = getMonthMeta(selectedMonth);

  /* Expenses scoped to selected period + previous month baseline */
  const monthExpenses = useMemo(() => {
    if (selectedMonth === 'all') return personal_expenses;
    return personal_expenses.filter(e => (e.date || '').startsWith(selectedMonth));
  }, [personal_expenses, selectedMonth]);

  const prevMonthSpend = useMemo(() => {
    if (selectedMonth === 'all') return 0;
    const prevYm = getPrevMonth(selectedMonth);
    return personal_expenses
      .filter(e => (e.date || '').startsWith(prevYm))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  }, [personal_expenses, selectedMonth]);

  /* Filtered ledger rows */
  const filteredExpenses = useMemo(() => {
    return monthExpenses
      .filter(e => {
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
        if (fundingFilter !== 'all') {
          const src = e.funding_source || (e.payment_method === 'cash' ? 'shop_cash' : 'shop_bank');
          if (src !== fundingFilter) return false;
        }
        if (memberFilter !== 'all') {
          if (memberFilter === 'household') {
            if (e.member_id && e.member_id !== 'all') return false;
          } else if (e.member_id !== memberFilter) {
            return false;
          }
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchCat = (e.category || '').toLowerCase().includes(q);
          const matchNote = (e.note || '').toLowerCase().includes(q);
          const matchPayee = (e.paid_to || '').toLowerCase().includes(q);
          const matchMember = (e.member_name || '').toLowerCase().includes(q);
          if (!matchCat && !matchNote && !matchPayee && !matchMember) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [monthExpenses, categoryFilter, fundingFilter, memberFilter, searchQuery]);

  /* Aggregations */
  const totalMonthSpend = useMemo(
    () => r2(monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0)),
    [monthExpenses]
  );

  const momDeltaText = useMemo(() => {
    if (selectedMonth === 'all') return `${monthExpenses.length} total entries`;
    if (prevMonthSpend <= 0) return `${monthExpenses.length} entries this month`;
    const pct = Math.round(((totalMonthSpend - prevMonthSpend) / prevMonthSpend) * 100);
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct}% vs last month (${fmt(prevMonthSpend)})`;
  }, [selectedMonth, prevMonthSpend, totalMonthSpend, monthExpenses.length]);

  const shopCashOutflow = useMemo(
    () => r2(monthExpenses.filter(e => (e.funding_source || (e.payment_method === 'cash' ? 'shop_cash' : 'shop_bank')) === 'shop_cash').reduce((s, e) => s + Number(e.amount || 0), 0)),
    [monthExpenses]
  );

  const shopBankOutflow = useMemo(
    () => r2(monthExpenses.filter(e => (e.funding_source || (e.payment_method === 'cash' ? 'shop_cash' : 'shop_bank')) === 'shop_bank').reduce((s, e) => s + Number(e.amount || 0), 0)),
    [monthExpenses]
  );

  const personalFundOutflow = useMemo(
    () => r2(monthExpenses.filter(e => e.funding_source === 'personal').reduce((s, e) => s + Number(e.amount || 0), 0)),
    [monthExpenses]
  );

  const totalShopDrawings = r2(shopCashOutflow + shopBankOutflow);
  const dailyRunRate = dayOfMonth > 0 ? r2(totalMonthSpend / dayOfMonth) : totalMonthSpend;

  const budgetRatio = personal_budget > 0 ? totalMonthSpend / personal_budget : 0;
  const budgetPercent = Math.min(100, Math.round(budgetRatio * 100));
  const budgetRemaining = r2(personal_budget - totalMonthSpend);

  /* Fixed Recurring Monthly Bills status for the active/selected month */
  const activeMonthForBills = selectedMonth === 'all' ? today().slice(0, 7) : selectedMonth;
  const recurringStatus = useMemo(() => {
    const billsForMonth = personal_expenses.filter(e => (e.date || '').startsWith(activeMonthForBills));
    const items = (personal_recurring || []).map(rec => {
      const matchedPayment = billsForMonth.find(e => e.recurring_id === rec.id) || null;
      return {
        ...rec,
        paidExpense: matchedPayment,
        isPaid: Boolean(matchedPayment),
      };
    });
    const paidCount = items.filter(i => i.isPaid).length;
    const totalExpected = r2(items.reduce((s, i) => s + Number(i.amount || 0), 0));
    const remainingDue = r2(items.filter(i => !i.isPaid).reduce((s, i) => s + Number(i.amount || 0), 0));
    return { items, paidCount, totalCount: items.length, totalExpected, remainingDue };
  }, [personal_recurring, personal_expenses, activeMonthForBills]);

  /* Family Members Spend Breakdown */
  const memberAllotmentStats = useMemo(() => {
    const map = {};
    family_members.forEach(m => {
      map[m.id] = { member: m, totalDrawn: 0, count: 0 };
    });
    let generalTotal = 0;
    monthExpenses.forEach(e => {
      if (e.member_id && map[e.member_id]) {
        map[e.member_id].totalDrawn = r2(map[e.member_id].totalDrawn + Number(e.amount || 0));
        map[e.member_id].count += 1;
      } else {
        generalTotal = r2(generalTotal + Number(e.amount || 0));
      }
    });
    const membersList = Object.values(map).map(item => {
      const target = Number(item.member.monthly_allowance || 0);
      const pct = target > 0 ? Math.min(100, Math.round((item.totalDrawn / target) * 100)) : 0;
      const remaining = target > 0 ? r2(target - item.totalDrawn) : 0;
      return { ...item, target, pct, remaining, isOver: target > 0 && item.totalDrawn > target };
    });
    const totalAllowanceTarget = r2(family_members.reduce((s, m) => s + Number(m.monthly_allowance || 0), 0));
    return { membersList, generalTotal, totalAllowanceTarget };
  }, [family_members, monthExpenses]);

  /* Category Breakdown */
  const categoryBreakdown = useMemo(() => {
    const map = {};
    monthExpenses.forEach(e => {
      const cat = e.category || 'Other Personal';
      if (!map[cat]) map[cat] = { category: cat, total: 0, count: 0 };
      map[cat].total = r2(map[cat].total + Number(e.amount || 0));
      map[cat].count += 1;
    });
    return Object.values(map)
      .map(c => ({ ...c, pct: totalMonthSpend > 0 ? Math.round((c.total / totalMonthSpend) * 100) : 0 }))
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses, totalMonthSpend]);

  /* Quick-entry save */
  const handleQuickSave = async (e) => {
    e.preventDefault();
    if (!quickForm.amount || Number(quickForm.amount) <= 0) {
      toast('Enter a valid amount', 'error');
      quickAmountRef.current?.focus();
      return;
    }
    const matchedMember = family_members.find(m => m.id === quickForm.member_id);
    setSavingQuick(true);
    const res = await addPersonalExpense({
      category: quickForm.category,
      amount: quickForm.amount,
      date: quickForm.date || today(),
      funding_source: quickForm.funding_source,
      payment_method: quickForm.funding_source === 'shop_bank' ? 'online' : 'cash',
      member_id: quickForm.member_id,
      member_name: matchedMember ? `${matchedMember.name} (${matchedMember.relation})` : 'Whole Family',
      paid_to: quickForm.paid_to || (matchedMember ? matchedMember.name : ''),
      note: quickForm.note,
    });
    setSavingQuick(false);
    if (res?.error) {
      toast(res.error, 'error');
      return;
    }
    toast(`Logged ${fmt(quickForm.amount)} under ${quickForm.category}`, 'success');
    setQuickForm(f => ({ ...f, amount: '', paid_to: '', note: '' }));
    quickAmountRef.current?.focus();
  };

  /* Focus inline quick entry with a preset category or member */
  const primeQuickEntry = ({ category, memberId, fundingSource, paidTo }) => {
    setActiveSubTab('expenses');
    setQuickForm(f => ({
      ...f,
      ...(category ? { category } : {}),
      ...(memberId ? { member_id: memberId } : {}),
      ...(fundingSource ? { funding_source: fundingSource } : {}),
      ...(paidTo !== undefined ? { paid_to: paidTo } : {}),
    }));
    setTimeout(() => quickAmountRef.current?.focus(), 40);
  };

  /* Pay recurring bill in 1 click */
  const handlePayRecurring = async (rec) => {
    const matchedMember = family_members.find(m => m.id === rec.member_id);
    const defaultDate = activeMonthForBills === today().slice(0, 7)
      ? today()
      : `${activeMonthForBills}-${String(Math.min(28, rec.due_day || 5)).padStart(2, '0')}`;

    const res = await addPersonalExpense({
      category: rec.category,
      amount: rec.amount,
      date: defaultDate,
      funding_source: rec.funding_source || 'shop_cash',
      payment_method: rec.funding_source === 'shop_bank' ? 'online' : 'cash',
      member_id: rec.member_id || 'all',
      member_name: matchedMember ? `${matchedMember.name} (${matchedMember.relation})` : (rec.member_name || 'Whole Family'),
      paid_to: rec.paid_to || rec.title,
      note: `${rec.title} (Fixed monthly bill)`,
      recurring_id: rec.id,
    });
    if (res?.error) toast(res.error, 'error');
    else toast(`Paid ${rec.title} (${fmt(rec.amount)})`, 'success');
  };

  /* Load starter fixed household bills */
  const handleLoadCommonBills = async () => {
    for (const tpl of COMMON_RECURRING_BILLS) {
      await addPersonalRecurring(tpl);
    }
    toast('Added common monthly household bills', 'success');
  };

  /* Edit existing expense */
  const handleOpenEditExpense = (item) => {
    setEditingExpenseId(item.id);
    setEditForm({
      category: item.category || 'Ration & Groceries',
      amount: String(item.amount || ''),
      date: item.date || today(),
      funding_source: item.funding_source || (item.payment_method === 'cash' ? 'shop_cash' : 'shop_bank'),
      member_id: item.member_id || 'all',
      member_name: item.member_name || 'Whole Family',
      paid_to: item.paid_to || '',
      note: item.note || '',
    });
    setEditModalOpen(true);
  };

  const handleSaveEditExpense = async (e) => {
    e.preventDefault();
    if (!editingExpenseId) return;
    const matchedMember = family_members.find(m => m.id === editForm.member_id);
    const res = await updatePersonalExpense(editingExpenseId, {
      category: editForm.category,
      amount: editForm.amount,
      date: editForm.date,
      funding_source: editForm.funding_source,
      member_id: editForm.member_id,
      member_name: matchedMember ? `${matchedMember.name} (${matchedMember.relation})` : 'Whole Family',
      paid_to: editForm.paid_to,
      note: editForm.note,
    });
    if (res?.error) toast(res.error, 'error');
    else {
      toast('Expense updated', 'success');
      setEditModalOpen(false);
    }
  };

  const handleDelete = async (id, amt, cat) => {
    if (!window.confirm(`Delete ${fmt(amt)} entry for "${cat}"?`)) return;
    const res = await deletePersonalExpense(id);
    if (res?.error) toast(res.error, 'error');
    else toast('Expense entry deleted', 'info');
  };

  /* Recurring Bill Modal handlers */
  const handleOpenRecurringModal = (rec = null) => {
    if (rec) {
      setEditingRecurring(rec);
      setRecurringForm({
        title: rec.title || '',
        category: rec.category || 'House Rent & Society',
        amount: String(rec.amount || ''),
        funding_source: rec.funding_source || 'shop_bank',
        member_id: rec.member_id || 'all',
        paid_to: rec.paid_to || '',
        due_day: rec.due_day || 5,
      });
    } else {
      setEditingRecurring(null);
      setRecurringForm({
        title: '',
        category: 'House Rent & Society',
        amount: '',
        funding_source: 'shop_bank',
        member_id: 'all',
        paid_to: '',
        due_day: 5,
      });
    }
    setRecurringModalOpen(true);
  };

  const handleSaveRecurring = async (e) => {
    e.preventDefault();
    const matchedMember = family_members.find(m => m.id === recurringForm.member_id);
    const payload = {
      ...recurringForm,
      member_name: matchedMember ? `${matchedMember.name} (${matchedMember.relation})` : 'Whole Family',
    };
    const res = editingRecurring
      ? await updatePersonalRecurring(editingRecurring.id, payload)
      : await addPersonalRecurring(payload);

    if (res?.error) toast(res.error, 'error');
    else {
      toast(editingRecurring ? 'Fixed bill updated' : 'Fixed bill saved', 'success');
      setRecurringModalOpen(false);
    }
  };

  /* Family Member Modal handlers */
  const handleOpenMemberModal = (member = null) => {
    if (member) {
      setEditingMember(member);
      setMemberForm({
        name: member.name || '',
        relation: member.relation || 'Spouse',
        monthly_allowance: member.monthly_allowance || '',
        phone: member.phone || '',
        notes: member.notes || '',
        color: member.color || '#2563eb',
      });
    } else {
      setEditingMember(null);
      setMemberForm({
        name: '',
        relation: 'Spouse',
        monthly_allowance: '',
        phone: '',
        notes: '',
        color: COLOR_PALETTE[family_members.length % COLOR_PALETTE.length],
      });
    }
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    const res = editingMember
      ? await updateFamilyMember(editingMember.id, memberForm)
      : await addFamilyMember(memberForm);
    if (res?.error) toast(res.error, 'error');
    else {
      toast(editingMember ? `Updated ${memberForm.name}` : `Added ${memberForm.name}`, 'success');
      setMemberModalOpen(false);
    }
  };

  const handleDeleteMember = async (id, name) => {
    if (!window.confirm(`Remove "${name}" from family allowances? Existing ledger entries stay intact.`)) return;
    const res = await deleteFamilyMember(id);
    if (res?.error) toast(res.error, 'error');
    else toast(`Removed ${name}`, 'info');
  };

  const handleSaveBudget = async () => {
    const val = Number(budgetInput || 0);
    if (val < 0) return;
    await updatePersonalBudget(val);
    toast(`Monthly budget updated to ${fmt(val)}`, 'success');
    setBudgetModalOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Action & Period Control Bar (No redundant Export or Duplicate Title) */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        padding: '10px 14px',
        background: 'var(--surf)',
        borderRadius: 'var(--r)',
        border: '1px solid var(--bor)',
      }}>
        {/* View Switcher + Period Stepper */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{
            display: 'inline-flex',
            background: 'var(--surf2)',
            padding: 3,
            borderRadius: 'var(--r-sm)',
            border: '1px solid var(--bor)',
          }}>
            <button
              type="button"
              onClick={() => setActiveSubTab('expenses')}
              className="btn btn-ghost"
              style={{
                height: 28,
                fontSize: 12.5,
                fontWeight: activeSubTab === 'expenses' ? 600 : 500,
                padding: '0 12px',
                borderRadius: 6,
                background: activeSubTab === 'expenses' ? 'var(--surf)' : 'transparent',
                color: activeSubTab === 'expenses' ? 'var(--acc)' : 'var(--tx2)',
                border: activeSubTab === 'expenses' ? '1px solid var(--bor)' : '1px solid transparent',
              }}
            >
              Expenses &amp; Bills
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('members')}
              className="btn btn-ghost"
              style={{
                height: 28,
                fontSize: 12.5,
                fontWeight: activeSubTab === 'members' ? 600 : 500,
                padding: '0 12px',
                borderRadius: 6,
                background: activeSubTab === 'members' ? 'var(--surf)' : 'transparent',
                color: activeSubTab === 'members' ? 'var(--acc)' : 'var(--tx2)',
                border: activeSubTab === 'members' ? '1px solid var(--bor)' : '1px solid transparent',
              }}
            >
              Family Members ({family_members.length})
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: 28, height: 28, padding: 0 }}
              onClick={() => changeMonth(-1)}
              title="Previous Month"
            >
              <ChevronLeft size={15} strokeWidth={1.5} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500, fontSize: 13.5, color: 'var(--tx)', minWidth: 130, justifyContent: 'center' }}>
              <Calendar size={14} strokeWidth={1.5} style={{ color: 'var(--tx2)' }} />
              <span>{monthLabel}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: 28, height: 28, padding: 0 }}
              onClick={() => changeMonth(1)}
              title="Next Month"
            >
              <ChevronRight size={15} strokeWidth={1.5} />
            </button>
            {selectedMonth !== today().slice(0, 7) && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: 12, padding: '0 8px', height: 28, color: 'var(--acc)' }}
                onClick={() => setSelectedMonth(today().slice(0, 7))}
              >
                Current month
              </button>
            )}
            {selectedMonth !== 'all' && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: 12, padding: '0 8px', height: 28, color: 'var(--tx2)' }}
                onClick={() => setSelectedMonth('all')}
              >
                All time
              </button>
            )}
          </div>
        </div>

        {/* Right Utility Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--tx2)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', marginRight: 4 }}>
            {isCurrentMonth
              ? `Day ${dayOfMonth}/${daysInMonth} · ${fmt(dailyRunRate)}/day`
              : `${monthExpenses.length} entries`}
          </span>
          <Btn
            v="ghost"
            sz="sm"
            icon={<Repeat size={13} strokeWidth={1.5} />}
            onClick={() => handleOpenRecurringModal()}
          >
            Add Fixed Bill
          </Btn>
          <Btn
            v="ghost"
            sz="sm"
            icon={<Settings2 size={13} strokeWidth={1.5} />}
            onClick={() => {
              setBudgetInput(personal_budget);
              setBudgetModalOpen(true);
            }}
          >
            Budget
          </Btn>
          <Btn
            v="pri"
            sz="sm"
            icon={<UserPlus size={13} strokeWidth={1.5} />}
            onClick={() => handleOpenMemberModal()}
          >
            Add Member
          </Btn>
        </div>
      </div>

      {activeSubTab === 'expenses' && (
        <>
          {/* 4 Aligned Summary Stat Cards */}
          <div className="kpi-grid">
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx2)' }}>Monthly Household Spend</span>
                <Home size={15} strokeWidth={1.5} style={{ color: 'var(--tx3)' }} />
              </div>
              <div style={{ fontSize: 26, fontWeight: 600, color: 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                {fmt(totalMonthSpend)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 8 }}>
                {momDeltaText}
              </div>
            </Card>

            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx2)' }}>
                  Household Budget ({budgetPercent}%)
                </span>
                <PiggyBank size={15} strokeWidth={1.5} style={{ color: 'var(--tx3)' }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 26, fontWeight: 600, color: budgetRatio > 1 ? 'var(--red)' : 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                  {fmt(totalMonthSpend)}
                </span>
                <span style={{ fontSize: 12, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                  / {fmt(personal_budget)}
                </span>
              </div>
              <div style={{ height: 4, width: '100%', background: 'var(--surf2)', borderRadius: 99, overflow: 'hidden', marginTop: 10 }}>
                <div
                  style={{
                    height: '100%',
                    width: `${budgetPercent}%`,
                    background: budgetRatio > 1 ? 'var(--red)' : budgetRatio > 0.85 ? 'var(--ylw)' : 'var(--acc)',
                    borderRadius: 99,
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: budgetRatio > 1 ? 'var(--red)' : 'var(--tx2)', marginTop: 6 }}>
                {budgetRatio > 1
                  ? `Over budget by ${fmt(totalMonthSpend - personal_budget)}`
                  : `${fmt(budgetRemaining)} remaining`}
              </div>
            </Card>

            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx2)' }}>Shop Drawings Outflow</span>
                <Wallet size={15} strokeWidth={1.5} style={{ color: 'var(--tx3)' }} />
              </div>
              <div style={{ fontSize: 26, fontWeight: 600, color: 'var(--acc)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                {fmt(totalShopDrawings)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 8, fontFamily: 'var(--ffm)' }}>
                Till {fmt(shopCashOutflow)} · Bank {fmt(shopBankOutflow)}
                {personalFundOutflow > 0 ? ` · Own ${fmt(personalFundOutflow)}` : ''}
              </div>
            </Card>

            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx2)' }}>Fixed Monthly Bills</span>
                <Repeat size={15} strokeWidth={1.5} style={{ color: 'var(--tx3)' }} />
              </div>
              <div style={{ fontSize: 26, fontWeight: 600, color: 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                {recurringStatus.paidCount} / {recurringStatus.totalCount}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 8 }}>
                {recurringStatus.totalCount === 0
                  ? 'No recurring bills set up'
                  : recurringStatus.remainingDue > 0
                    ? `${fmt(recurringStatus.remainingDue)} unpaid for ${activeMonthForBills}`
                    : `All fixed bills paid for ${activeMonthForBills}`}
              </div>
            </Card>
          </div>

          {/* 1-Row Inline Quick Entry Bar (Fast Shop Counter Workflow) */}
          <Card style={{ padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--tx)' }}>
                Quick Log Personal Expense
              </div>
              <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
                Type amount and press Enter to save directly to drawings ledger
              </span>
            </div>

            <form
              onSubmit={handleQuickSave}
              className="personal-quick-form"
            >
              <input
                ref={quickAmountRef}
                type="number"
                step="any"
                min="1"
                value={quickForm.amount}
                onChange={e => setQuickForm(f => ({ ...f, amount: e.target.value }))}
                placeholder="Amount ₹"
                aria-label="Expense amount"
                className="input"
                style={{ fontFamily: 'var(--ffm)', fontWeight: 600 }}
              />

              <select
                value={quickForm.category}
                onChange={e => setQuickForm(f => ({ ...f, category: e.target.value }))}
                aria-label="Household category"
                className="select"
              >
                {PERSONAL_CATEGORIES.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>

              <select
                value={quickForm.member_id}
                onChange={e => setQuickForm(f => ({ ...f, member_id: e.target.value }))}
                aria-label="Family member"
                className="select"
              >
                <option value="all">Whole Family</option>
                {family_members.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>
                ))}
              </select>

              <select
                value={quickForm.funding_source}
                onChange={e => setQuickForm(f => ({ ...f, funding_source: e.target.value }))}
                aria-label="Funding source"
                className="select"
              >
                {FUNDING_SOURCES.map(src => (
                  <option key={src.id} value={src.id}>{src.label}</option>
                ))}
              </select>

              <input
                type="text"
                value={quickForm.note}
                onChange={e => setQuickForm(f => ({ ...f, note: e.target.value }))}
                placeholder="Paid to / remark"
                aria-label="Paid to or note"
                className="input"
              />

              <input
                type="date"
                value={quickForm.date}
                onChange={e => setQuickForm(f => ({ ...f, date: e.target.value }))}
                aria-label="Expense date"
                className="input"
              />

              <Btn v="pri" sz="md" type="submit" loading={savingQuick} icon={<Plus size={14} strokeWidth={1.5} />}>
                Log Expense
              </Btn>
            </form>

            {/* Flat Category Quick-Select Row (No Emojis) */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {QUICK_CHIPS.map(catName => {
                const isSelected = quickForm.category === catName;
                return (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => primeQuickEntry({ category: catName })}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: `1px solid ${isSelected ? 'var(--acc)' : 'var(--bor)'}`,
                      background: isSelected ? 'var(--acb)' : 'var(--surf2)',
                      color: isSelected ? 'var(--acc)' : 'var(--tx2)',
                      fontSize: 12,
                      fontWeight: isSelected ? 600 : 400,
                      cursor: 'pointer',
                    }}
                  >
                    {catName}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 1-Click Monthly Recurring Fixed Bills Checklist */}
          <Card style={{ padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tx)' }}>
                  Monthly Fixed Bills ({activeMonthForBills})
                </div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>
                  Mark rent, milk, maid, tuition, and utilities paid in one click
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {recurringStatus.totalCount === 0 && (
                  <Btn v="ghost" sz="sm" onClick={handleLoadCommonBills}>
                    Load Common Bills
                  </Btn>
                )}
                <Btn v="ghost" sz="sm" icon={<Plus size={13} strokeWidth={1.5} />} onClick={() => handleOpenRecurringModal()}>
                  New Fixed Bill
                </Btn>
              </div>
            </div>

            {recurringStatus.totalCount === 0 ? (
              <div style={{
                padding: '16px',
                borderRadius: 'var(--r-sm)',
                border: '1px dashed var(--bor)',
                background: 'var(--surf2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}>
                <span style={{ fontSize: 12.5, color: 'var(--tx2)' }}>
                  Pin fixed monthly bills (Rent, Maid, Milk, School Fee) to track Paid vs Pending every month without re-typing.
                </span>
                <Btn v="pri" sz="sm" onClick={handleLoadCommonBills}>
                  Add Common Household Bills
                </Btn>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
                {recurringStatus.items.map(rec => {
                  const srcMeta = FUNDING_SOURCES.find(s => s.id === rec.funding_source) || FUNDING_SOURCES[0];
                  return (
                    <div
                      key={rec.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--r-sm)',
                        border: '1px solid var(--bor)',
                        background: rec.isPaid ? 'var(--surf2)' : 'var(--surf)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {rec.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--tx3)', marginTop: 2 }}>
                            {rec.category} · Due day {rec.due_day}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ width: 24, height: 24, padding: 0, color: 'var(--tx3)' }}
                            onClick={() => handleOpenRecurringModal(rec)}
                            title="Edit fixed bill"
                          >
                            <Edit3 size={12} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ width: 24, height: 24, padding: 0, color: 'var(--red)' }}
                            onClick={() => deletePersonalRecurring(rec.id)}
                            title="Remove fixed bill"
                          >
                            <Trash2 size={12} strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 600, fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', color: 'var(--tx)' }}>
                            {fmt(rec.amount)}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--tx3)' }}>{srcMeta.short}</div>
                        </div>

                        {rec.isPaid ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 12,
                            fontWeight: 500,
                            color: 'var(--grn)',
                          }}>
                            <CheckCircle2 size={14} strokeWidth={1.5} />
                            Paid {fmtDate(rec.paidExpense.date)}
                          </span>
                        ) : (
                          <Btn
                            v="acc"
                            sz="sm"
                            icon={<Clock size={12} strokeWidth={1.5} />}
                            onClick={() => handlePayRecurring(rec)}
                          >
                            Pay {fmt(rec.amount)}
                          </Btn>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* 2-Column Member Allowances & Category Summary */}
          <div className="operational-grid">
            {/* Family Member Allowances */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--tx)' }}>
                    Family Member Allowances
                  </span>
                  {memberAllotmentStats.totalAllowanceTarget > 0 && (
                    <Badge v="acc">
                      Target {fmt(memberAllotmentStats.totalAllowanceTarget)}/mo
                    </Badge>
                  )}
                </div>
                <Btn v="ghost" sz="sm" icon={<UserPlus size={13} strokeWidth={1.5} />} onClick={() => handleOpenMemberModal()}>
                  Add Member
                </Btn>
              </div>

              {family_members.length === 0 ? (
                <div style={{
                  padding: '20px 16px',
                  textAlign: 'center',
                  background: 'var(--surf2)',
                  borderRadius: 'var(--r-sm)',
                  border: '1px dashed var(--bor)',
                }}>
                  <div style={{ fontWeight: 500, fontSize: 13, color: 'var(--tx)' }}>No family members added</div>
                  <div style={{ fontSize: 12, color: 'var(--tx2)', margin: '4px auto 12px', maxWidth: 360 }}>
                    Track monthly allowances and shop cash withdrawals per family member.
                  </div>
                  <Btn v="ghost" sz="sm" icon={<UserPlus size={13} strokeWidth={1.5} />} onClick={() => handleOpenMemberModal()}>
                    Add Family Member
                  </Btn>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {memberAllotmentStats.membersList.map(({ member, totalDrawn, count, target, pct, remaining, isOver }) => {
                    const isFiltered = memberFilter === member.id;
                    return (
                      <div
                        key={member.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--r-sm)',
                          border: `1px solid ${isFiltered ? 'var(--acc)' : 'var(--bor)'}`,
                          background: isFiltered ? 'var(--acb)' : 'var(--surf2)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                            <span style={{
                              width: 28,
                              height: 28,
                              borderRadius: '50%',
                              background: member.color || 'var(--acc)',
                              color: '#fff',
                              fontWeight: 600,
                              fontSize: 11,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}>
                              {member.name.slice(0, 2).toUpperCase()}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--tx)' }}>{member.name}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>{member.relation} · {count} entries</div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600, fontSize: 14, color: isOver ? 'var(--red)' : 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                                {fmt(totalDrawn)}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                                {target > 0 ? `of ${fmt(target)}` : 'No cap'}
                              </div>
                            </div>
                            <Btn
                              v="ghost"
                              sz="sm"
                              onClick={() => primeQuickEntry({
                                category: 'Member Allowance & Pocket Money',
                                memberId: member.id,
                                paidTo: member.name,
                              })}
                            >
                              Allot
                            </Btn>
                            <Btn
                              v={isFiltered ? 'acc' : 'ghost'}
                              sz="sm"
                              onClick={() => setMemberFilter(isFiltered ? 'all' : member.id)}
                            >
                              {isFiltered ? 'Clear' : 'Filter'}
                            </Btn>
                          </div>
                        </div>

                        {target > 0 && (
                          <div>
                            <div style={{ height: 4, width: '100%', background: 'var(--bor)', borderRadius: 99, overflow: 'hidden' }}>
                              <div
                                style={{
                                  height: '100%',
                                  width: `${pct}%`,
                                  background: isOver ? 'var(--red)' : pct > 80 ? 'var(--ylw)' : 'var(--acc)',
                                  borderRadius: 99,
                                }}
                              />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 4, color: isOver ? 'var(--red)' : 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                              <span>{pct}% used</span>
                              <span>{isOver ? `Over by ${fmt(totalDrawn - target)}` : `${fmt(remaining)} left`}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Category Breakdown List */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--tx)' }}>Spending by Category</span>
                <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{categoryBreakdown.length} active</span>
              </div>

              {categoryBreakdown.length === 0 ? (
                <div style={{ padding: '20px 12px', textAlign: 'center', fontSize: 12.5, color: 'var(--tx3)' }}>
                  Log an expense above to view category shares.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {categoryBreakdown.slice(0, 6).map(c => (
                    <div key={c.category}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                        <span style={{ fontWeight: 500, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.category} <span style={{ color: 'var(--tx3)', fontSize: 11.5 }}>({c.count})</span>
                        </span>
                        <span style={{ fontWeight: 600, fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums', flexShrink: 0, marginLeft: 8 }}>
                          {fmt(c.total)} <span style={{ fontSize: 11, color: 'var(--tx3)', fontWeight: 400 }}>({c.pct}%)</span>
                        </span>
                      </div>
                      <div style={{ height: 4, width: '100%', background: 'var(--surf2)', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${c.pct}%`, background: 'var(--acc)', borderRadius: 99 }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Household Expense Ledger Table */}
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--bor)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--tx)' }}>
                  Household Expense Ledger
                </div>
                <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 2 }}>
                  {filteredExpenses.length} entries · Filtered total{' '}
                  <strong style={{ fontFamily: 'var(--ffm)', fontWeight: 600 }}>
                    {fmt(filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0))}
                  </strong>
                  {memberFilter !== 'all' && (
                    <span style={{ marginLeft: 6, color: 'var(--acc)', fontWeight: 500 }}>
                      ({memberFilter === 'household' ? 'Whole Family' : family_members.find(m => m.id === memberFilter)?.name})
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={13} strokeWidth={1.5} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--tx3)' }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search note or payee"
                    className="input"
                    style={{ paddingLeft: 28, fontSize: 12, height: 32, width: 170 }}
                  />
                </div>

                <select
                  value={memberFilter}
                  onChange={e => setMemberFilter(e.target.value)}
                  className="select"
                  style={{ fontSize: 12, height: 32, padding: '2px 8px', width: 'auto', maxWidth: 155 }}
                >
                  <option value="all">All Members</option>
                  <option value="household">Whole Family</option>
                  {family_members.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>

                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="select"
                  style={{ fontSize: 12, height: 32, padding: '2px 8px', width: 'auto', maxWidth: 155 }}
                >
                  <option value="all">All Categories</option>
                  {PERSONAL_CATEGORIES.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>

                <select
                  value={fundingFilter}
                  onChange={e => setFundingFilter(e.target.value)}
                  className="select"
                  style={{ fontSize: 12, height: 32, padding: '2px 8px', width: 'auto', maxWidth: 145 }}
                >
                  <option value="all">All Sources</option>
                  <option value="shop_cash">Shop Cash Till</option>
                  <option value="shop_bank">Shop Bank / UPI</option>
                  <option value="personal">Personal Funds</option>
                </select>
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <Empty
                icon={<Home size={32} strokeWidth={1.5} />}
                title="No personal expenses found"
                sub="Use Quick Log above to record household groceries, utility bills, or member allowances."
              />
            ) : (
              <Table headers={['Category', 'Date', 'Member', 'Funding Source', 'Paid To / Note', 'Amount', 'Actions']} fintech>
                {filteredExpenses.map(item => {
                  const catMeta = PERSONAL_CATEGORIES.find(c => c.name === item.category);
                  const fundingMeta = FUNDING_SOURCES.find(f => f.id === item.funding_source) ||
                    (item.payment_method === 'cash' ? FUNDING_SOURCES[0] : FUNDING_SOURCES[1]);
                  const matchedMember = family_members.find(m => m.id === item.member_id);

                  return (
                    <TR key={item.id}>
                      <TD style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ color: 'var(--tx2)', display: 'inline-flex' }}>
                            {catMeta?.icon || <Home size={14} strokeWidth={1.5} />}
                          </span>
                          <span>{item.category}</span>
                        </div>
                      </TD>
                      <TD style={{ color: 'var(--tx2)', fontSize: 12, whiteSpace: 'nowrap' }}>
                        {fmtDate(item.date)}
                      </TD>
                      <TD style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            background: matchedMember?.color || 'var(--surf3)',
                            color: matchedMember ? '#fff' : 'var(--tx2)',
                            fontSize: 10,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}>
                            {(item.member_name || 'F')[0].toUpperCase()}
                          </span>
                          <span style={{ fontSize: 12.5, color: 'var(--tx)' }}>
                            {item.member_name || 'Whole Family'}
                          </span>
                        </div>
                      </TD>
                      <TD style={{ whiteSpace: 'nowrap' }}>
                        <Badge v={fundingMeta.badgeVariant}>
                          {fundingMeta.label}
                        </Badge>
                      </TD>
                      <TD style={{ color: 'var(--tx2)', fontSize: 12.5 }}>
                        {[item.paid_to, item.note].filter(Boolean).join(' · ') || '—'}
                      </TD>
                      <TD right mono style={{ fontWeight: 600, color: 'var(--red)', fontSize: 13 }}>
                        {fmt(item.amount)}
                      </TD>
                      <TD right>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ width: 28, height: 28, padding: 0, color: 'var(--tx2)' }}
                            onClick={() => handleOpenEditExpense(item)}
                            title="Edit expense"
                          >
                            <Edit3 size={13} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ width: 28, height: 28, padding: 0, color: 'var(--red)' }}
                            onClick={() => handleDelete(item.id, item.amount, item.category)}
                            title="Delete record"
                          >
                            <Trash2 size={13} strokeWidth={1.5} />
                          </button>
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </Table>
            )}
          </Card>
        </>
      )}

      {/* Family Members Management View */}
      {activeSubTab === 'members' && (
        <Card style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 16, color: 'var(--tx)' }}>
                Family Members &amp; Allowances
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tx2)', marginTop: 2 }}>
                Set monthly allowance caps and track withdrawals per household member.
              </div>
            </div>
            <Btn v="pri" sz="sm" icon={<UserPlus size={14} strokeWidth={1.5} />} onClick={() => handleOpenMemberModal()}>
              Add Family Member
            </Btn>
          </div>

          {family_members.length === 0 ? (
            <Empty
              icon={<Users size={36} strokeWidth={1.5} />}
              title="No family members registered"
              sub="Add household members to allocate allowance targets and separate personal withdrawals."
              action={<Btn v="pri" sz="sm" onClick={() => handleOpenMemberModal()}>Add Member</Btn>}
            />
          ) : (
            <Table headers={['Member Name', 'Relationship', 'Monthly Allowance', 'Phone', 'Notes', 'Actions']} fintech>
              {family_members.map(m => (
                <TR key={m.id}>
                  <TD style={{ fontWeight: 500 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: m.color || 'var(--acc)',
                        color: '#fff',
                        fontWeight: 600,
                        fontSize: 11,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        {m.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span>{m.name}</span>
                    </div>
                  </TD>
                  <TD>
                    <Badge v="acc">{m.relation}</Badge>
                  </TD>
                  <TD mono style={{ fontWeight: 600 }}>
                    {m.monthly_allowance > 0 ? fmt(m.monthly_allowance) : 'No limit'}
                  </TD>
                  <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>
                    {m.phone || '—'}
                  </TD>
                  <TD style={{ color: 'var(--tx3)', fontSize: 12 }}>
                    {m.notes || '—'}
                  </TD>
                  <TD right>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <Btn v="ghost" sz="sm" icon={<Edit3 size={13} strokeWidth={1.5} />} onClick={() => handleOpenMemberModal(m)}>
                        Edit
                      </Btn>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ width: 28, height: 28, padding: 0, color: 'var(--red)' }}
                        onClick={() => handleDeleteMember(m.id, m.name)}
                        title="Delete member"
                      >
                        <Trash2 size={13} strokeWidth={1.5} />
                      </button>
                    </div>
                  </TD>
                </TR>
              ))}
            </Table>
          )}
        </Card>
      )}

      <Alert v="info" title="Proprietor Drawings Note">
        Entries paid from Shop Cash Till or Shop Bank reduce liquid business cash and bank balances, while keeping Store Profit &amp; Loss net operating margins accurate.
      </Alert>

      {/* Edit Expense Modal */}
      {editModalOpen && (
        <Modal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} title="Edit Household Expense">
          <form onSubmit={handleSaveEditExpense}>
            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="Beneficiary / Family Member">
                  <select
                    value={editForm.member_id}
                    onChange={e => setEditForm(f => ({ ...f, member_id: e.target.value }))}
                    className="select"
                  >
                    <option value="all">Whole Family / General Household</option>
                    {family_members.map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>
                    ))}
                  </select>
                </Field>

                <Field label="Household Category">
                  <select
                    value={editForm.category}
                    onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                    className="select"
                  >
                    {PERSONAL_CATEGORIES.map(c => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Amount (₹)">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      value={editForm.amount}
                      onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))}
                      className="input"
                      style={{ fontFamily: 'var(--ffm)', fontWeight: 600 }}
                    />
                  </Field>
                  <Field label="Date">
                    <input
                      type="date"
                      value={editForm.date}
                      onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))}
                      className="input"
                    />
                  </Field>
                </div>

                <Field label="Funding Source">
                  <select
                    value={editForm.funding_source}
                    onChange={e => setEditForm(f => ({ ...f, funding_source: e.target.value }))}
                    className="select"
                  >
                    {FUNDING_SOURCES.map(src => (
                      <option key={src.id} value={src.id}>{src.label}</option>
                    ))}
                  </select>
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Paid To">
                    <input
                      type="text"
                      value={editForm.paid_to}
                      onChange={e => setEditForm(f => ({ ...f, paid_to: e.target.value }))}
                      className="input"
                    />
                  </Field>
                  <Field label="Note">
                    <input
                      type="text"
                      value={editForm.note}
                      onChange={e => setEditForm(f => ({ ...f, note: e.target.value }))}
                      className="input"
                    />
                  </Field>
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <Btn type="button" v="ghost" onClick={() => setEditModalOpen(false)}>Cancel</Btn>
              <Btn type="submit" v="pri">Save Changes</Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* Add / Edit Recurring Fixed Bill Modal */}
      {recurringModalOpen && (
        <Modal isOpen={recurringModalOpen} onClose={() => setRecurringModalOpen(false)} title={editingRecurring ? 'Edit Fixed Monthly Bill' : 'Add Fixed Monthly Bill'}>
          <form onSubmit={handleSaveRecurring}>
            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="Bill Title">
                  <input
                    type="text"
                    required
                    autoFocus
                    value={recurringForm.title}
                    onChange={e => setRecurringForm(f => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. House Rent, Milkman, School Fee"
                    className="input"
                  />
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Category">
                    <select
                      value={recurringForm.category}
                      onChange={e => setRecurringForm(f => ({ ...f, category: e.target.value }))}
                      className="select"
                    >
                      {PERSONAL_CATEGORIES.map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Monthly Amount (₹)">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      value={recurringForm.amount}
                      onChange={e => setRecurringForm(f => ({ ...f, amount: e.target.value }))}
                      className="input"
                      style={{ fontFamily: 'var(--ffm)', fontWeight: 600 }}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Default Funding Source">
                    <select
                      value={recurringForm.funding_source}
                      onChange={e => setRecurringForm(f => ({ ...f, funding_source: e.target.value }))}
                      className="select"
                    >
                      {FUNDING_SOURCES.map(src => (
                        <option key={src.id} value={src.id}>{src.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Due Day (1–28)">
                    <input
                      type="number"
                      min="1"
                      max="28"
                      value={recurringForm.due_day}
                      onChange={e => setRecurringForm(f => ({ ...f, due_day: e.target.value }))}
                      className="input"
                      style={{ fontFamily: 'var(--ffm)' }}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Member">
                    <select
                      value={recurringForm.member_id}
                      onChange={e => setRecurringForm(f => ({ ...f, member_id: e.target.value }))}
                      className="select"
                    >
                      <option value="all">Whole Family</option>
                      {family_members.map(m => (
                        <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Payee (Optional)">
                    <input
                      type="text"
                      value={recurringForm.paid_to}
                      onChange={e => setRecurringForm(f => ({ ...f, paid_to: e.target.value }))}
                      placeholder="e.g. Landlord, School"
                      className="input"
                    />
                  </Field>
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <Btn type="button" v="ghost" onClick={() => setRecurringModalOpen(false)}>Cancel</Btn>
              <Btn type="submit" v="pri">{editingRecurring ? 'Save Bill' : 'Add Fixed Bill'}</Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* Family Member Modal */}
      {memberModalOpen && (
        <Modal isOpen={memberModalOpen} onClose={() => setMemberModalOpen(false)} title={editingMember ? `Edit ${editingMember.name}` : 'Add Family Member'}>
          <form onSubmit={handleSaveMember}>
            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="Member Name">
                  <input
                    type="text"
                    required
                    autoFocus
                    value={memberForm.name}
                    onChange={e => setMemberForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Priya, Rahul"
                    className="input"
                  />
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Relationship">
                    <select
                      value={memberForm.relation}
                      onChange={e => setMemberForm(f => ({ ...f, relation: e.target.value }))}
                      className="select"
                    >
                      {RELATION_OPTIONS.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Monthly Allowance Cap (₹)">
                    <input
                      type="number"
                      step="500"
                      min="0"
                      value={memberForm.monthly_allowance}
                      onChange={e => setMemberForm(f => ({ ...f, monthly_allowance: e.target.value }))}
                      placeholder="0"
                      className="input"
                      style={{ fontFamily: 'var(--ffm)' }}
                    />
                  </Field>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[2000, 3000, 5000, 8000, 10000, 15000].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: 11.5, padding: '4px 8px', height: 'auto', background: 'var(--surf2)', border: '1px solid var(--bor)', fontFamily: 'var(--ffm)' }}
                      onClick={() => setMemberForm(f => ({ ...f, monthly_allowance: amt.toString() }))}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Phone (Optional)">
                    <input
                      type="tel"
                      value={memberForm.phone}
                      onChange={e => setMemberForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="10-digit mobile"
                      className="input"
                    />
                  </Field>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 6, color: 'var(--tx2)' }}>
                      Avatar Color
                    </label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                      {COLOR_PALETTE.map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setMemberForm(f => ({ ...f, color: c }))}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            background: c,
                            border: memberForm.color === c ? '2px solid var(--tx)' : '2px solid transparent',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <Field label="Notes (Optional)">
                  <input
                    type="text"
                    value={memberForm.notes}
                    onChange={e => setMemberForm(f => ({ ...f, notes: e.target.value }))}
                    placeholder="e.g. College expenses"
                    className="input"
                  />
                </Field>
              </div>
            </ModalBody>
            <ModalFooter>
              <Btn type="button" v="ghost" onClick={() => setMemberModalOpen(false)}>Cancel</Btn>
              <Btn type="submit" v="pri">
                {editingMember ? 'Save Changes' : 'Add Member'}
              </Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* Monthly Budget Modal */}
      {budgetModalOpen && (
        <Modal isOpen={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title="Monthly Household Budget">
          <ModalBody>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--tx2)' }}>
                Set a monthly target for personal and family expenses. Progress alerts trigger when approaching the limit.
              </div>
              <Field label="Monthly Target (₹)">
                <input
                  type="number"
                  step="500"
                  min="0"
                  value={budgetInput}
                  onChange={e => setBudgetInput(e.target.value)}
                  className="input"
                  style={{ fontSize: 18, fontWeight: 600, fontFamily: 'var(--ffm)' }}
                />
              </Field>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[20000, 30000, 40000, 50000, 75000, 100000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: 12, padding: '4px 10px', height: 'auto', background: 'var(--surf2)', border: '1px solid var(--bor)', fontFamily: 'var(--ffm)' }}
                    onClick={() => setBudgetInput(amt)}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Btn type="button" v="ghost" onClick={() => setBudgetModalOpen(false)}>Cancel</Btn>
            <Btn type="button" v="pri" onClick={handleSaveBudget}>Save Budget</Btn>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
