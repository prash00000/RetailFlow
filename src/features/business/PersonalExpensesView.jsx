import { useState, useMemo } from 'react';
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
  Download,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Sparkles,
  UserPlus,
  Edit3
} from 'lucide-react';

/* ════════════════════════════════════════════════
   HOUSEHOLD CATEGORY DEFINITIONS & METADATA
   ════════════════════════════════════════════════ */
const PERSONAL_CATEGORIES = [
  { id: 'allowance', name: 'Member Allowance & Pocket Money', icon: <Wallet size={14} />, color: '#8b5cf6', hint: 'Personal money, monthly pocket allowance' },
  { id: 'groceries', name: 'Ration & Groceries', icon: <ShoppingBag size={14} />, color: '#10b981', hint: 'Kirana, atta, oil, dal, spices' },
  { id: 'dairy', name: 'Milk & Dairy', icon: <Sparkles size={14} />, color: '#06b6d4', hint: 'Daily milk, curd, paneer, butter' },
  { id: 'vegetables', name: 'Vegetables & Fruits', icon: <ShoppingBag size={14} />, color: '#84cc16', hint: 'Mandi sabzi, fruits, daily fresh items' },
  { id: 'education', name: 'School & Education', icon: <GraduationCap size={14} />, color: '#6366f1', hint: 'School fees, tuition, books, stationery' },
  { id: 'rent', name: 'House Rent & Society', icon: <Home size={14} />, color: '#f59e0b', hint: 'Home rental, society maintenance, repairs' },
  { id: 'utilities', name: 'Electricity, Gas & WiFi', icon: <Zap size={14} />, color: '#eab308', hint: 'Home electricity bill, LPG cylinder, broadband' },
  { id: 'medical', name: 'Family Health & Medical', icon: <HeartPulse size={14} />, color: '#ef4444', hint: 'Doctor consultation, medicines, tests' },
  { id: 'travel', name: 'Personal Fuel & Travel', icon: <Car size={14} />, color: '#3b82f6', hint: 'Personal bike/car petrol, auto, bus, train' },
  { id: 'shopping', name: 'Clothing & Shopping', icon: <Shirt size={14} />, color: '#ec4899', hint: 'Clothes, footwear, family personal items' },
  { id: 'domestic', name: 'Maid & Domestic Help', icon: <Users size={14} />, color: '#a855f7', hint: 'Kaamwali bai salary, cook, car washer' },
  { id: 'savings', name: 'Personal Savings & LIC', icon: <PiggyBank size={14} />, color: '#14b8a6', hint: 'LIC premium, RD/FD, gold, chit fund' },
  { id: 'misc', name: 'Other Household Misc', icon: <HelpCircle size={14} />, color: '#64748b', hint: 'Personal gifts, religious, pocket money' },
];

const FUNDING_SOURCES = [
  {
    id: 'shop_cash',
    label: 'Shop Cash Till (Galla)',
    desc: 'Deducts directly from physical cash drawer',
    badge: 'Shop Cash',
    badgeVariant: 'grn',
    icon: <Wallet size={14} />
  },
  {
    id: 'shop_bank',
    label: 'Shop Bank / UPI',
    desc: 'Paid via store bank account or shop UPI QR',
    badge: 'Shop UPI/Bank',
    badgeVariant: 'blu',
    icon: <Landmark size={14} />
  },
  {
    id: 'personal',
    label: 'Personal Pocket / Savings',
    desc: 'Paid from personal funds (does not touch shop till)',
    badge: 'Personal Funds',
    badgeVariant: 'gry',
    icon: <PiggyBank size={14} />
  }
];

const RELATION_OPTIONS = [
  'Self',
  'Spouse / Wife',
  'Husband',
  'Son',
  'Daughter',
  'Mother (Mummyji)',
  'Father (Papaji)',
  'Brother',
  'Sister',
  'Other'
];

const COLOR_PALETTE = [
  '#10b981', '#3b82f6', '#8b5cf6', '#ec4899',
  '#f59e0b', '#06b6d4', '#ef4444', '#14b8a6'
];

export default function PersonalExpensesView() {
  const {
    personal_expenses = [],
    personal_budget = 35000,
    family_members = [],
    addPersonalExpense,
    deletePersonalExpense,
    updatePersonalBudget,
    addFamilyMember,
    updateFamilyMember,
    deleteFamilyMember
  } = useStore();

  /* Main View Tabs: 'expenses' | 'members' */
  const [activeSubTab, setActiveSubTab] = useState('expenses');

  /* UI States */
  const [modalOpen, setModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null); // null for add, member object for edit
  const [budgetInput, setBudgetInput] = useState(personal_budget);
  const [selectedMonth, setSelectedMonth] = useState(() => today().slice(0, 7)); // 'YYYY-MM' or 'all'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fundingFilter, setFundingFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  /* Record Modal Form State */
  const [form, setForm] = useState({
    category: 'Ration & Groceries',
    amount: '',
    date: today(),
    funding_source: 'shop_cash',
    member_id: 'all',
    member_name: 'Whole Family',
    paid_to: '',
    note: ''
  });

  /* Family Member Form State */
  const [memberForm, setMemberForm] = useState({
    name: '',
    relation: 'Self',
    monthly_allowance: '5000',
    phone: '',
    notes: '',
    color: '#3b82f6'
  });

  const handleOpenAdd = (prefillCat = null, prefillMember = null) => {
    let resolvedMemberId = 'all';
    let resolvedMemberName = 'Whole Family';

    if (prefillMember) {
      resolvedMemberId = prefillMember.id;
      resolvedMemberName = `${prefillMember.name} (${prefillMember.relation})`;
    } else if (memberFilter !== 'all' && memberFilter !== 'household') {
      const matched = family_members.find(m => m.id === memberFilter);
      if (matched) {
        resolvedMemberId = matched.id;
        resolvedMemberName = `${matched.name} (${matched.relation})`;
      }
    }

    setForm({
      category: prefillCat || (prefillMember ? 'Member Allowance & Pocket Money' : 'Ration & Groceries'),
      amount: '',
      date: today(),
      funding_source: 'shop_cash',
      member_id: resolvedMemberId,
      member_name: resolvedMemberName,
      paid_to: prefillMember ? prefillMember.name : '',
      note: ''
    });
    setModalOpen(true);
  };

  const handleOpenMemberModal = (memberToEdit = null) => {
    if (memberToEdit) {
      setEditingMember(memberToEdit);
      setMemberForm({
        name: memberToEdit.name || '',
        relation: memberToEdit.relation || 'Self',
        monthly_allowance: memberToEdit.monthly_allowance?.toString() || '0',
        phone: memberToEdit.phone || '',
        notes: memberToEdit.notes || '',
        color: memberToEdit.color || '#3b82f6'
      });
    } else {
      setEditingMember(null);
      setMemberForm({
        name: '',
        relation: 'Spouse / Wife',
        monthly_allowance: '8000',
        phone: '',
        notes: '',
        color: COLOR_PALETTE[family_members.length % COLOR_PALETTE.length]
      });
    }
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e) => {
    e?.preventDefault?.();
    const name = memberForm.name.trim();
    if (!name) {
      toast.error('Please enter family member name');
      return;
    }
    const allowance = Number(memberForm.monthly_allowance || 0);

    if (editingMember) {
      const res = await updateFamilyMember(editingMember.id, {
        name,
        relation: memberForm.relation,
        monthly_allowance: allowance,
        phone: memberForm.phone,
        notes: memberForm.notes,
        color: memberForm.color
      });
      if (res?.ok) {
        toast.success(`Updated ${name}'s profile`);
        setMemberModalOpen(false);
      } else {
        toast.error(res?.error || 'Failed to update member');
      }
    } else {
      const res = await addFamilyMember({
        name,
        relation: memberForm.relation,
        monthly_allowance: allowance,
        phone: memberForm.phone,
        notes: memberForm.notes,
        color: memberForm.color
      });
      if (res?.ok) {
        toast.success(`Added ${name} to family members`);
        setMemberModalOpen(false);
      } else {
        toast.error(res?.error || 'Failed to add member');
      }
    }
  };

  const handleDeleteMember = async (id, name) => {
    if (!window.confirm(`Remove ${name} from family members? Past expenses will remain in ledger.`)) return;
    const res = await deleteFamilyMember(id);
    if (res?.ok) {
      toast.success(`${name} removed`);
    } else {
      toast.error(res?.error || 'Failed to delete');
    }
  };

  const handleSaveExpense = async (e) => {
    e?.preventDefault?.();
    const amt = Number(form.amount || 0);
    if (!amt || amt <= 0) {
      toast.error('Please enter a valid expense amount');
      return;
    }

    let memberName = form.member_name;
    if (form.member_id === 'all') {
      memberName = 'Whole Family';
    } else {
      const matched = family_members.find(m => m.id === form.member_id);
      if (matched) {
        memberName = `${matched.name} (${matched.relation})`;
      }
    }

    const res = await addPersonalExpense({
      category: form.category,
      amount: amt,
      date: form.date || today(),
      funding_source: form.funding_source,
      member_id: form.member_id,
      member_name: memberName,
      paid_to: form.paid_to,
      note: form.note
    });

    if (res?.ok) {
      toast.success(`Recorded ₹${amt.toLocaleString('en-IN')} for ${memberName}`);
      setModalOpen(false);
    } else {
      toast.error(res?.error || 'Failed to save expense');
    }
  };

  const handleDelete = async (id, amt, cat) => {
    if (!window.confirm(`Delete ₹${amt.toLocaleString('en-IN')} ${cat} record?`)) return;
    const res = await deletePersonalExpense(id);
    if (res?.ok) {
      toast.success('Expense deleted');
    } else {
      toast.error(res?.error || 'Failed to delete');
    }
  };

  const handleSaveBudget = async () => {
    const val = Number(budgetInput || 0);
    if (val < 0) return;
    await updatePersonalBudget(val);
    toast.success(`Monthly budget updated to ₹${val.toLocaleString('en-IN')}`);
    setBudgetModalOpen(false);
  };

  /* Month Navigation Helpers */
  const changeMonth = (delta) => {
    if (selectedMonth === 'all') {
      setSelectedMonth(today().slice(0, 7));
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const ny = d.getFullYear();
    const nm = String(d.getMonth() + 1).padStart(2, '0');
    setSelectedMonth(`${ny}-${nm}`);
  };

  const monthLabel = useMemo(() => {
    if (selectedMonth === 'all') return 'All Time Records';
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }, [selectedMonth]);

  /* Aggregations for Active Month */
  const monthExpenses = useMemo(() => {
    if (selectedMonth === 'all') return personal_expenses || [];
    return (personal_expenses || []).filter(e => e.date && e.date.startsWith(selectedMonth));
  }, [personal_expenses, selectedMonth]);

  /* Member-wise Month Allotment Analytics */
  const memberAllotmentStats = useMemo(() => {
    const map = {};
    // Seed members
    family_members.forEach(m => {
      map[m.id] = {
        member: m,
        totalDrawn: 0,
        count: 0
      };
    });

    let householdGeneral = 0;
    let householdGeneralCount = 0;

    monthExpenses.forEach(e => {
      const amt = Number(e.amount || 0);
      if (e.member_id && map[e.member_id]) {
        map[e.member_id].totalDrawn = r2(map[e.member_id].totalDrawn + amt);
        map[e.member_id].count += 1;
      } else {
        householdGeneral = r2(householdGeneral + amt);
        householdGeneralCount += 1;
      }
    });

    const membersList = Object.values(map).map(item => {
      const target = Number(item.member.monthly_allowance || 0);
      const ratio = target > 0 ? (item.totalDrawn / target) : 0;
      const pct = Math.min(100, Math.round(ratio * 100));
      const remaining = Math.max(0, r2(target - item.totalDrawn));
      return {
        ...item,
        target,
        ratio,
        pct,
        remaining,
        isOver: item.totalDrawn > target && target > 0
      };
    });

    return {
      membersList,
      householdGeneral,
      householdGeneralCount,
      totalAllowanceTarget: r2(family_members.reduce((sum, m) => sum + Number(m.monthly_allowance || 0), 0))
    };
  }, [family_members, monthExpenses]);

  /* Filtered Records */
  const filteredExpenses = useMemo(() => {
    return (personal_expenses || []).filter(item => {
      // Month
      if (selectedMonth !== 'all' && (!item.date || !item.date.startsWith(selectedMonth))) {
        return false;
      }
      // Member Filter
      if (memberFilter !== 'all') {
        if (memberFilter === 'household') {
          if (item.member_id && item.member_id !== 'all' && item.member_id !== 'household') return false;
        } else {
          if (item.member_id !== memberFilter) return false;
        }
      }
      // Category
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      // Funding
      if (fundingFilter !== 'all') {
        const itemFunding = item.funding_source || (item.payment_method === 'cash' ? 'shop_cash' : 'shop_bank');
        if (itemFunding !== fundingFilter) return false;
      }
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const catMatch = (item.category || '').toLowerCase().includes(q);
        const payeeMatch = (item.paid_to || '').toLowerCase().includes(q);
        const noteMatch = (item.note || '').toLowerCase().includes(q);
        const memberMatch = (item.member_name || '').toLowerCase().includes(q);
        if (!catMatch && !payeeMatch && !noteMatch && !memberMatch) return false;
      }
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  }, [personal_expenses, selectedMonth, memberFilter, categoryFilter, fundingFilter, searchQuery]);

  const totalMonthSpend = useMemo(() => {
    return r2(monthExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));
  }, [monthExpenses]);

  const shopCashOutflow = useMemo(() => {
    return r2(monthExpenses
      .filter(e => e.funding_source === 'shop_cash' || (!e.funding_source && e.payment_method === 'cash'))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0));
  }, [monthExpenses]);

  const shopBankOutflow = useMemo(() => {
    return r2(monthExpenses
      .filter(e => e.funding_source === 'shop_bank' || (!e.funding_source && (e.payment_method === 'online' || e.payment_method === 'bank')))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0));
  }, [monthExpenses]);

  const totalShopDrawings = r2(shopCashOutflow + shopBankOutflow);

  /* Budget Metrics */
  const budgetRatio = personal_budget > 0 ? (totalMonthSpend / personal_budget) : 0;
  const budgetPercent = Math.min(100, Math.round(budgetRatio * 100));
  const budgetRemaining = Math.max(0, r2(personal_budget - totalMonthSpend));

  // Current month day progress
  const { daysInMonth, dayOfMonth, isCurrentMonth } = useMemo(() => {
    const cur = today();
    const curYM = cur.slice(0, 7);
    const isCur = selectedMonth === curYM;
    const [y, m] = (selectedMonth === 'all' ? curYM : selectedMonth).split('-').map(Number);
    const dInM = new Date(y, m, 0).getDate();
    const dOfM = isCur ? Number(cur.slice(8, 10)) : dInM;
    return { daysInMonth: dInM, dayOfMonth: dOfM, isCurrentMonth: isCur };
  }, [selectedMonth]);

  const dailyRunRate = dayOfMonth > 0 ? r2(totalMonthSpend / dayOfMonth) : 0;

  /* Category Distribution Breakdown */
  const categoryBreakdown = useMemo(() => {
    const map = {};
    monthExpenses.forEach(e => {
      const cat = e.category || 'Other Household Misc';
      if (!map[cat]) map[cat] = { category: cat, total: 0, count: 0 };
      map[cat].total = r2(map[cat].total + Number(e.amount || 0));
      map[cat].count += 1;
    });
    return Object.values(map)
      .map(item => ({
        ...item,
        pct: totalMonthSpend > 0 ? Math.round((item.total / totalMonthSpend) * 100) : 0
      }))
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses, totalMonthSpend]);

  const topCategory = categoryBreakdown[0] || null;

  /* CSV Export */
  const handleExportCSV = () => {
    if (!filteredExpenses.length) {
      toast.error('No records to export');
      return;
    }
    const headers = ['Date', 'Category', 'Family Member', 'Amount', 'Funding Source', 'Paid To', 'Notes', 'Created At'];
    const rows = filteredExpenses.map(e => [
      e.date,
      `"${e.category || ''}"`,
      `"${e.member_name || 'Whole Family'}"`,
      e.amount,
      `"${e.funding_source || e.payment_method || ''}"`,
      `"${(e.paid_to || '').replace(/"/g, '""')}"`,
      `"${(e.note || '').replace(/"/g, '""')}"`,
      e.created_at || ''
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Personal_Expenses_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('CSV exported successfully');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Top Header Banner ────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '16px 20px',
        background: 'var(--surf)',
        borderRadius: 'var(--r-md)',
        border: '1px solid var(--bor)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(59, 130, 246, 0.15))',
            color: 'var(--grn)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(16, 185, 129, 0.25)'
          }}>
            <Home size={22} strokeWidth={2.2} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--tx)', letterSpacing: '-0.02em' }}>
                Personal Expenses &amp; Family Allotments
              </h1>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--tx2)', marginTop: 2 }}>
              Household expenses and family member allowances funded from shop drawings.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Btn
            v="sec"
            sz="sm"
            icon={<UserPlus size={13} />}
            onClick={() => handleOpenMemberModal()}
            title="Add a new family member to track personal allowances"
          >
            Add Family Member
          </Btn>
          <Btn
            v="sec"
            sz="sm"
            icon={<Settings2 size={13} />}
            onClick={() => { setBudgetInput(personal_budget); setBudgetModalOpen(true); }}
            title="Configure monthly household budget target"
          >
            Budget: ₹{personal_budget.toLocaleString('en-IN')}
          </Btn>
          <Btn
            v="sec"
            sz="sm"
            icon={<Download size={13} />}
            onClick={handleExportCSV}
            title="Download CSV report of household expenses"
          >
            Export CSV
          </Btn>
          <Btn
            v="pri"
            sz="sm"
            icon={<Plus size={15} strokeWidth={2.5} />}
            onClick={() => handleOpenAdd()}
            style={{ fontWeight: 700 }}
          >
            Record Expense
          </Btn>
        </div>
      </div>

      {/* ── Sub Navigation Tabs (Expenses vs Family Members) ─────────── */}
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        background: 'var(--surf2)',
        padding: 4,
        borderRadius: 'var(--r-sm)',
        border: '1px solid var(--bor)',
        width: 'fit-content'
      }}>
        <button
          type="button"
          onClick={() => setActiveSubTab('expenses')}
          className="btn btn-ghost"
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            padding: '6px 14px',
            borderRadius: 'var(--r-sm)',
            background: activeSubTab === 'expenses' ? 'var(--surf)' : 'transparent',
            boxShadow: activeSubTab === 'expenses' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            color: activeSubTab === 'expenses' ? 'var(--acc)' : 'var(--tx2)',
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <Home size={14} />
          <span>Expenses Ledger</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('members')}
          className="btn btn-ghost"
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            padding: '6px 14px',
            borderRadius: 'var(--r-sm)',
            background: activeSubTab === 'members' ? 'var(--surf)' : 'transparent',
            boxShadow: activeSubTab === 'members' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            color: activeSubTab === 'members' ? 'var(--acc)' : 'var(--tx2)',
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <Users size={14} />
          <span>Family Members ({family_members.length})</span>
        </button>
      </div>

      {/* ── Month Selector Bar ───────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        padding: '8px 14px',
        background: 'var(--surf2)',
        borderRadius: 'var(--r-sm)',
        border: '1px solid var(--bor)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: 28, height: 28, padding: 0 }}
            onClick={() => changeMonth(-1)}
            title="Previous Month"
          >
            <ChevronLeft size={16} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14, color: 'var(--tx)' }}>
            <Calendar size={15} style={{ color: 'var(--acc)' }} />
            <span>{monthLabel}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: 28, height: 28, padding: 0 }}
            onClick={() => changeMonth(1)}
            title="Next Month"
          >
            <ChevronRight size={16} />
          </button>
          {selectedMonth !== today().slice(0, 7) && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: 11, padding: '3px 8px', height: 'auto', color: 'var(--acc)', fontWeight: 700 }}
              onClick={() => setSelectedMonth(today().slice(0, 7))}
            >
              This Month
            </button>
          )}
          {selectedMonth !== 'all' && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: 11, padding: '3px 8px', height: 'auto', color: 'var(--tx3)' }}
              onClick={() => setSelectedMonth('all')}
            >
              View All
            </button>
          )}
        </div>

        <div style={{ fontSize: 12, color: 'var(--tx2)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
          {isCurrentMonth ? (
            <span>Day <strong>{dayOfMonth}</strong> of {daysInMonth} · Run rate <strong>{fmt(dailyRunRate)}/day</strong></span>
          ) : (
            <span>Month Totals · <strong>{monthExpenses.length}</strong> transactions</span>
          )}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════
          FAMILY MEMBERS STRIP / ALLOTMENT CARDS
          ════════════════════════════════════════════════════════════════ */}
      <Card style={{ padding: '16px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--tx)' }}>
              Family Member Monthly Allowances
            </div>
            <Badge v="blu">
              Target: ₹{memberAllotmentStats.totalAllowanceTarget.toLocaleString('en-IN')}/mo
            </Badge>
          </div>
          <Btn v="ghost" sz="sm" icon={<UserPlus size={13} />} onClick={() => handleOpenMemberModal()}>
            Add Member
          </Btn>
        </div>

        {family_members.length === 0 ? (
          <div style={{
            padding: '24px 16px',
            textAlign: 'center',
            background: 'var(--surf2)',
            borderRadius: 'var(--r-sm)',
            border: '1px dashed var(--bor)'
          }}>
            <Users size={28} style={{ color: 'var(--tx3)', margin: '0 auto 8px', display: 'block' }} />
            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--tx)' }}>No family members added yet</div>
            <div style={{ fontSize: 12, color: 'var(--tx2)', maxWidth: 420, margin: '4px auto 12px' }}>
              Add family members to allocate monthly allowances and track their personal shop withdrawals.
            </div>
            <Btn v="pri" sz="sm" icon={<UserPlus size={14} />} onClick={() => handleOpenMemberModal()}>
              Add Family Member
            </Btn>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 12
          }}>
            {memberAllotmentStats.membersList.map(({ member, totalDrawn, count, target, pct, remaining, isOver }) => {
              const initials = member.name.slice(0, 2).toUpperCase();
              return (
                <div
                  key={member.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--r-sm)',
                    border: `1.5px solid ${memberFilter === member.id ? 'var(--acc)' : 'var(--bor)'}`,
                    background: memberFilter === member.id ? 'var(--acb)' : 'var(--surf2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    position: 'relative',
                    transition: 'border-color 0.15s ease'
                  }}
                >
                  {/* Member Top Row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: 99,
                        background: member.color || '#3b82f6',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        {initials}
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--tx)' }}>{member.name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--tx3)', fontWeight: 600 }}>{member.relation}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => handleOpenMemberModal(member)}
                        className="btn btn-ghost"
                        style={{ width: 24, height: 24, padding: 0, color: 'var(--tx3)' }}
                        title="Edit allowance or details"
                      >
                        <Edit3 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Allotment Numbers */}
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--tx3)', textTransform: 'uppercase', fontWeight: 700 }}>
                        Drawn This Month
                      </div>
                      <div style={{ fontWeight: 900, fontSize: 15, color: isOver ? 'var(--red)' : 'var(--tx)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                        {fmt(totalDrawn)}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10.5, color: 'var(--tx3)', textTransform: 'uppercase', fontWeight: 700 }}>
                        Allowance
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--tx2)', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                        {target > 0 ? fmt(target) : 'No limit'}
                      </div>
                    </div>
                  </div>

                  {/* Progress Gauge */}
                  {target > 0 && (
                    <div>
                      <div style={{ height: 4, width: '100%', background: 'var(--bor)', borderRadius: 99, overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${pct}%`,
                            background: isOver ? 'var(--red)' : pct > 80 ? 'var(--ylw)' : (member.color || 'var(--acc)'),
                            borderRadius: 99
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginTop: 4, fontWeight: 600, color: isOver ? 'var(--red)' : 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                        <span>{pct}% used ({count} withdrawals)</span>
                        <span>{isOver ? `Over by ${fmt(totalDrawn - target)}` : `${fmt(remaining)} left`}</span>
                      </div>
                    </div>
                  )}

                  {/* Quick Allot Button */}
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(null, member)}
                      className="btn btn-pri btn-sm"
                      style={{
                        flex: 1,
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '4px 8px',
                        background: member.color || 'var(--acc)',
                        borderColor: member.color || 'var(--acc)',
                        color: '#fff'
                      }}
                    >
                      Allot Cash
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberFilter(memberFilter === member.id ? 'all' : member.id)}
                      className="btn btn-ghost btn-sm"
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '4px 8px',
                        border: '1px solid var(--bor)',
                        background: memberFilter === member.id ? 'var(--surf)' : 'transparent',
                        color: memberFilter === member.id ? 'var(--acc)' : 'var(--tx2)'
                      }}
                    >
                      {memberFilter === member.id ? 'Clear Filter' : 'View Ledger'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* ── SubTab 1: Expenses Dashboard ────────────────────────────── */}
      {activeSubTab === 'expenses' && (
        <>
          {/* ── KPI Bento Grid ───────────────────────────────────────── */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: 14
          }}>
            {/* KPI 1: Month Household Spend */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Monthly Household Spend
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: 'var(--red)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Home size={15} />
                </div>
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--tx)', letterSpacing: '-0.02em', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                {fmt(totalMonthSpend)}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{monthExpenses.length} family expenses logged</span>
              </div>
            </Card>

            {/* KPI 2: Budget Burn Gauge */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Family Budget ({budgetPercent}%)
                </span>
                <div style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: budgetRatio > 1 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                  color: budgetRatio > 1 ? 'var(--red)' : 'var(--grn)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <PiggyBank size={15} />
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 24, fontWeight: 900, color: budgetRatio > 1 ? 'var(--red)' : 'var(--tx)', letterSpacing: '-0.02em', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                  {fmt(totalMonthSpend)}
                </span>
                <span style={{ fontSize: 12, color: 'var(--tx3)', fontWeight: 600, fontFamily: 'var(--ffm)' }}>
                  / {fmt(personal_budget)}
                </span>
              </div>
              <div style={{ marginTop: 8 }}>
                <div style={{ height: 6, width: '100%', background: 'var(--surf2)', borderRadius: 99, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${budgetPercent}%`,
                      background: budgetRatio > 1 ? 'var(--red)' : budgetRatio > 0.8 ? 'var(--ylw)' : 'var(--grn)',
                      transition: 'width 0.3s ease'
                    }}
                  />
                </div>
              </div>
              <div style={{ fontSize: 11, color: budgetRatio > 1 ? 'var(--red)' : 'var(--tx2)', marginTop: 6, fontWeight: 600 }}>
                {budgetRatio > 1 ? `⚠️ Over budget by ${fmt(totalMonthSpend - personal_budget)}` : `₹${budgetRemaining.toLocaleString('en-IN')} remaining`}
              </div>
            </Card>

            {/* KPI 3: Shop Drawings Impact */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Shop Drawings Outflow
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(59, 130, 246, 0.1)', color: 'var(--blu)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Wallet size={15} />
                </div>
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--blu)', letterSpacing: '-0.02em', fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                {fmt(totalShopDrawings)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 6, display: 'flex', gap: 8 }}>
                <span>Till: <strong style={{ fontFamily: 'var(--ffm)' }}>{fmt(shopCashOutflow)}</strong></span>
                <span>·</span>
                <span>Bank: <strong style={{ fontFamily: 'var(--ffm)' }}>{fmt(shopBankOutflow)}</strong></span>
              </div>
            </Card>

            {/* KPI 4: Top Household Category */}
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Highest Spending Category
                </span>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(245, 158, 11, 0.1)', color: 'var(--ylw)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <TrendingUp size={15} />
                </div>
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {topCategory ? topCategory.category : 'No Data Yet'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 6 }}>
                {topCategory ? (
                  <span><strong style={{ fontFamily: 'var(--ffm)' }}>{fmt(topCategory.total)}</strong> ({topCategory.pct}% of household spend)</span>
                ) : (
                  <span>Record daily home expenses</span>
                )}
              </div>
            </Card>
          </div>

          {/* ── Quick Action Presets (Indian Household Essentials) ── */}
          <Card style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }}>
              Quick Expense Presets
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                { label: '👛 Member Allowance / Pocket Money', cat: 'Member Allowance & Pocket Money' },
                { label: '🥛 Milk & Dairy', cat: 'Milk & Dairy' },
                { label: '🌾 Ration & Kirana', cat: 'Ration & Groceries' },
                { label: '🥬 Sabzi & Mandi', cat: 'Vegetables & Fruits' },
                { label: '⚡ Home Bijli Bill', cat: 'Electricity, Gas & WiFi' },
                { label: '📚 School & Tuition', cat: 'School & Education' },
                { label: '⛽ Petrol / Vehicle', cat: 'Personal Fuel & Travel' },
                { label: '💊 Medicine & Doctor', cat: 'Family Health & Medical' },
                { label: '🏠 House Rent', cat: 'House Rent & Society' },
                { label: '🔥 LPG Gas Cylinder', cat: 'Electricity, Gas & WiFi' },
                { label: '🧹 Domestic Maid', cat: 'Maid & Domestic Help' },
              ].map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handleOpenAdd(p.cat)}
                  className="btn btn-ghost"
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: 'var(--r-sm)',
                    border: '1px solid var(--bor)',
                    background: 'var(--surf2)'
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </Card>

          {/* ── Category Breakdown Progress Visualization ────────────────── */}
          {categoryBreakdown.length > 0 && (
            <Card style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>Household Spending Breakdown ({monthLabel})</div>
                <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>{categoryBreakdown.length} active categories</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {categoryBreakdown.slice(0, 6).map(c => {
                  const meta = PERSONAL_CATEGORIES.find(p => p.name === c.category);
                  const color = meta?.color || 'var(--acc)';
                  return (
                    <div key={c.category}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                          <span style={{ width: 8, height: 8, borderRadius: 2, background: color }} />
                          <span>{c.category}</span>
                          <span style={{ fontSize: 10.5, color: 'var(--tx3)', fontWeight: 500 }}>({c.count} items)</span>
                        </div>
                        <div style={{ fontWeight: 800, fontFamily: 'var(--ffm)', fontVariantNumeric: 'tabular-nums' }}>
                          {fmt(c.total)} <span style={{ fontSize: 10.5, color: 'var(--tx3)', fontWeight: 600 }}>({c.pct}%)</span>
                        </div>
                      </div>
                      <div style={{ height: 5, width: '100%', background: 'var(--surf2)', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${c.pct}%`, background: color, borderRadius: 99 }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* ── Master Household Expense Ledger ──────────────────────────── */}
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {/* Ledger Header & Filter Controls */}
            <div style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--bor)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12
            }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--tx)' }}>
                  Household Expense Ledger
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--tx2)', marginTop: 2 }}>
                  Showing {filteredExpenses.length} records · Filtered spend: <strong style={{ fontFamily: 'var(--ffm)' }}>{fmt(filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0))}</strong>
                  {memberFilter !== 'all' && (
                    <span style={{ marginLeft: 6, color: 'var(--acc)', fontWeight: 700 }}>
                      [Filtered: {memberFilter === 'household' ? 'Whole Household' : family_members.find(m => m.id === memberFilter)?.name}]
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {/* Search Box */}
                <div style={{ position: 'relative' }}>
                  <Search size={13} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--tx3)' }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search note, payee, member…"
                    className="input"
                    style={{ paddingLeft: 28, fontSize: 12, height: 30, width: 170 }}
                  />
                </div>

                {/* Member Filter Dropdown */}
                <select
                  value={memberFilter}
                  onChange={e => setMemberFilter(e.target.value)}
                  className="input"
                  style={{ fontSize: 12, height: 30, padding: '2px 8px', maxWidth: 150, fontWeight: 600 }}
                >
                  <option value="all">All Family Members</option>
                  <option value="household">Whole Household (General)</option>
                  {family_members.map(m => (
                    <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>
                  ))}
                </select>

                {/* Category Dropdown */}
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="input"
                  style={{ fontSize: 12, height: 30, padding: '2px 8px', maxWidth: 140 }}
                >
                  <option value="all">All Categories</option>
                  {PERSONAL_CATEGORIES.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>

                {/* Funding Source Filter */}
                <select
                  value={fundingFilter}
                  onChange={e => setFundingFilter(e.target.value)}
                  className="input"
                  style={{ fontSize: 12, height: 30, padding: '2px 8px', maxWidth: 140 }}
                >
                  <option value="all">All Sources</option>
                  <option value="shop_cash">Shop Cash Till</option>
                  <option value="shop_bank">Shop Bank / UPI</option>
                  <option value="personal">Personal Funds</option>
                </select>
              </div>
            </div>

            {/* Ledger Table */}
            {filteredExpenses.length === 0 ? (
              <Empty
                icon={<Home size={36} />}
                title="No personal expenses found"
                sub="Record your household groceries, school fees, and daily milk to track shop fund outflows."
                action={<Btn v="pri" sz="sm" onClick={() => handleOpenAdd()}>Record Expense</Btn>}
              />
            ) : (
              <Table headers={['Category', 'Date', 'Family Member', 'Funding Source', 'Paid To', 'Notes', 'Amount', 'Action']} fintech>
                {filteredExpenses.map(item => {
                  const catMeta = PERSONAL_CATEGORIES.find(c => c.name === item.category);
                  const fundingMeta = FUNDING_SOURCES.find(f => f.id === item.funding_source) ||
                    (item.payment_method === 'cash' ? FUNDING_SOURCES[0] : FUNDING_SOURCES[1]);
                  const matchedMember = family_members.find(m => m.id === item.member_id);

                  return (
                    <TR key={item.id}>
                      {/* Category */}
                      <TD style={{ fontWeight: 700 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ color: catMeta?.color || 'var(--tx)' }}>
                            {catMeta?.icon || <Home size={14} />}
                          </span>
                          <span>{item.category}</span>
                        </div>
                      </TD>

                      {/* Date */}
                      <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>
                        {fmtDate(item.date)}
                      </TD>

                      {/* Family Member */}
                      <TD>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 18,
                            height: 18,
                            borderRadius: 99,
                            background: matchedMember?.color || '#64748b',
                            color: '#fff',
                            fontSize: 9.5,
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            {(item.member_name || 'F')[0].toUpperCase()}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx)' }}>
                            {item.member_name || 'Whole Family'}
                          </span>
                        </div>
                      </TD>

                      {/* Funding Source */}
                      <TD>
                        <Badge v={fundingMeta.badgeVariant} dot>
                          {fundingMeta.badge}
                        </Badge>
                      </TD>

                      {/* Paid To */}
                      <TD style={{ color: item.paid_to ? 'var(--tx)' : 'var(--tx3)', fontSize: 12, fontWeight: item.paid_to ? 600 : 400 }}>
                        {item.paid_to || '—'}
                      </TD>

                      {/* Notes */}
                      <TD style={{ color: 'var(--tx3)', fontSize: 12 }}>
                        {item.note || '—'}
                      </TD>

                      {/* Amount */}
                      <TD right mono style={{ fontWeight: 800, color: 'var(--red)', fontSize: 13.5, fontFamily: 'var(--ffm)' }}>
                        {fmt(item.amount)}
                      </TD>

                      {/* Actions */}
                      <TD right style={{ width: 44 }}>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ width: 26, height: 26, padding: 0, color: 'var(--red)' }}
                          onClick={() => handleDelete(item.id, item.amount, item.category)}
                          title="Delete record"
                        >
                          <Trash2 size={13} />
                        </button>
                      </TD>
                    </TR>
                  );
                })}
              </Table>
            )}
          </Card>
        </>
      )}

      {/* ── SubTab 2: Family Members Management Cockpit ─────────────── */}
      {activeSubTab === 'members' && (
        <Card style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--tx)' }}>
                Family Members &amp; Allowances
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tx2)', marginTop: 2 }}>
                Configure household members, assign monthly allowance budgets, and track individual shop drawings.
              </div>
            </div>
            <Btn v="pri" sz="sm" icon={<UserPlus size={14} />} onClick={() => handleOpenMemberModal()} style={{ fontWeight: 700 }}>
              Add Family Member
            </Btn>
          </div>

          {family_members.length === 0 ? (
            <Empty
              icon={<Users size={40} />}
              title="No family members registered"
              sub="Add family members to allot personal monthly expense limits and track who withdrew funds from the shop."
              action={<Btn v="pri" sz="sm" onClick={() => handleOpenMemberModal()}>Add Member</Btn>}
            />
          ) : (
            <Table headers={['Member Name', 'Relationship', 'Monthly Allowance', 'Phone', 'Notes', 'Actions']} fintech>
              {family_members.map(m => (
                <TR key={m.id}>
                  <TD style={{ fontWeight: 700 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        width: 28,
                        height: 28,
                        borderRadius: 99,
                        background: m.color || '#3b82f6',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: 11,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        {m.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span>{m.name}</span>
                    </div>
                  </TD>
                  <TD>
                    <Badge v="blu">{m.relation}</Badge>
                  </TD>
                  <TD mono style={{ fontWeight: 800, fontFamily: 'var(--ffm)' }}>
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
                      <Btn v="ghost" sz="sm" icon={<Edit3 size={13} />} onClick={() => handleOpenMemberModal(m)}>
                        Edit
                      </Btn>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ width: 28, height: 28, padding: 0, color: 'var(--red)' }}
                        onClick={() => handleDeleteMember(m.id, m.name)}
                        title="Delete member"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </TD>
                </TR>
              ))}
            </Table>
          )}
        </Card>
      )}

      {/* ── Accounting Note ─────────────────────────────────────────── */}
      <Alert v="info" title="Proprietor Drawings & Member Allowance Note">
        All money given to family members for personal allowances or household groceries is classified as <strong>Proprietor Drawings</strong> under Indian Income Tax Act Section 37(1). It reduces liquid shop cash in hand and shop bank balance, but does <em>not</em> distort your store net operating margins in P&amp;L reports.
      </Alert>

      {/* ════════════════════════════════════════════════════════════════
          MODAL: RECORD PERSONAL / HOUSEHOLD EXPENSE
          ════════════════════════════════════════════════════════════════ */}
      {modalOpen && (
        <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Household Expense">
          <form onSubmit={handleSaveExpense}>
            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Beneficiary / Family Member Selector */}
                <Field label="Who is this money for? (Family Member / Beneficiary) *">
                  <select
                    value={form.member_id}
                    onChange={e => {
                      const selId = e.target.value;
                      const matched = family_members.find(m => m.id === selId);
                      setForm(f => ({
                        ...f,
                        member_id: selId,
                        member_name: matched ? `${matched.name} (${matched.relation})` : 'Whole Family',
                        paid_to: matched && !f.paid_to ? matched.name : f.paid_to
                      }));
                    }}
                    className="input"
                    style={{ fontWeight: 700 }}
                  >
                    <option value="all">Whole Family / General Household</option>
                    {family_members.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.relation}) — Allowance: ₹{Number(m.monthly_allowance || 0).toLocaleString('en-IN')}/mo
                      </option>
                    ))}
                  </select>
                </Field>

                {/* Category Selection */}
                <Field label="Household Category *">
                  <select
                    value={form.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                    className="input"
                    style={{ fontWeight: 600 }}
                  >
                    {PERSONAL_CATEGORIES.map(c => (
                      <option key={c.id} value={c.name}>{c.name} — {c.hint}</option>
                    ))}
                  </select>
                </Field>

                {/* Amount with Quick Add Chips */}
                <div>
                  <Field label="Amount (₹) *">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      autoFocus
                      value={form.amount}
                      onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                      placeholder="0.00"
                      className="input"
                      style={{ fontSize: 18, fontWeight: 800, fontFamily: 'var(--ffm)' }}
                    />
                  </Field>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    {[100, 200, 500, 1000, 2000, 5000].map(add => (
                      <button
                        key={add}
                        type="button"
                        className="btn btn-ghost"
                        style={{ fontSize: 11, padding: '2px 8px', height: 'auto', background: 'var(--surf2)', border: '1px solid var(--bor)', fontFamily: 'var(--ffm)' }}
                        onClick={() => setForm(f => ({ ...f, amount: (Number(f.amount || 0) + add).toString() }))}
                      >
                        +₹{add}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Funding Source Selector (Crucial for Shopkeeper!) */}
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--tx)' }}>
                    Funding Source (Where did the money come from?) *
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {FUNDING_SOURCES.map(src => {
                      const isSelected = form.funding_source === src.id;
                      return (
                        <div
                          key={src.id}
                          onClick={() => setForm(f => ({ ...f, funding_source: src.id }))}
                          role="button"
                          tabIndex={0}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            padding: '10px 14px',
                            borderRadius: 'var(--r-sm)',
                            border: `1.5px solid ${isSelected ? 'var(--acc)' : 'var(--bor)'}`,
                            background: isSelected ? 'var(--surf2)' : 'transparent',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <div style={{
                            width: 20,
                            height: 20,
                            borderRadius: 99,
                            border: `2px solid ${isSelected ? 'var(--acc)' : 'var(--tx3)'}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}>
                            {isSelected && <div style={{ width: 10, height: 10, borderRadius: 99, background: 'var(--acc)' }} />}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--tx)', display: 'flex', alignItems: 'center', gap: 6 }}>
                              {src.icon}
                              <span>{src.label}</span>
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 2 }}>
                              {src.desc}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Date & Payee */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Date">
                    <input
                      type="date"
                      value={form.date}
                      onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                      className="input"
                    />
                  </Field>
                  <Field label="Paid To / Receiver">
                    <input
                      type="text"
                      value={form.paid_to}
                      onChange={e => setForm(f => ({ ...f, paid_to: e.target.value }))}
                      placeholder="e.g. Milkman, School, Member"
                      className="input"
                    />
                  </Field>
                </div>

                {/* Optional Note */}
                <Field label="Description / Note">
                  <input
                    type="text"
                    value={form.note}
                    onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
                    placeholder="e.g. Monthly allowance, college books, shopping"
                    className="input"
                  />
                </Field>
              </div>
            </ModalBody>
            <ModalFooter>
              <Btn type="button" v="sec" onClick={() => setModalOpen(false)}>Cancel</Btn>
              <Btn type="submit" v="pri" style={{ fontWeight: 700 }}>Record Expense</Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════════════════
          MODAL: ADD / EDIT FAMILY MEMBER
          ════════════════════════════════════════════════════════════════ */}
      {memberModalOpen && (
        <Modal isOpen={memberModalOpen} onClose={() => setMemberModalOpen(false)} title={editingMember ? `Edit ${editingMember.name}` : 'Add Family Member'}>
          <form onSubmit={handleSaveMember}>
            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="Member Name *">
                  <input
                    type="text"
                    required
                    autoFocus
                    value={memberForm.name}
                    onChange={e => setMemberForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Priya, Rahul, Papaji"
                    className="input"
                    style={{ fontWeight: 700 }}
                  />
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Relationship *">
                    <select
                      value={memberForm.relation}
                      onChange={e => setMemberForm(f => ({ ...f, relation: e.target.value }))}
                      className="input"
                      style={{ fontWeight: 600 }}
                    >
                      {RELATION_OPTIONS.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Monthly Allowance Target (₹)">
                    <input
                      type="number"
                      step="500"
                      min="0"
                      value={memberForm.monthly_allowance}
                      onChange={e => setMemberForm(f => ({ ...f, monthly_allowance: e.target.value }))}
                      placeholder="0"
                      className="input"
                      style={{ fontFamily: 'var(--ffm)', fontWeight: 700 }}
                    />
                  </Field>
                </div>

                {/* Quick Allowance Chips */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[2000, 3000, 5000, 8000, 10000, 15000, 20000].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: 11, padding: '3px 8px', height: 'auto', background: 'var(--surf2)', border: '1px solid var(--bor)', fontFamily: 'var(--ffm)' }}
                      onClick={() => setMemberForm(f => ({ ...f, monthly_allowance: amt.toString() }))}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Mobile Phone (Optional)">
                    <input
                      type="tel"
                      value={memberForm.phone}
                      onChange={e => setMemberForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="10-digit mobile"
                      className="input"
                    />
                  </Field>

                  {/* Color Picker Chips */}
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--tx)' }}>
                      Color Tag
                    </label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                      {COLOR_PALETTE.map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setMemberForm(f => ({ ...f, color: c }))}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 99,
                            background: c,
                            border: memberForm.color === c ? '2.5px solid var(--tx)' : '2px solid transparent',
                            cursor: 'pointer',
                            outline: 'none',
                            padding: 0
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <Field label="Notes / Purpose (Optional)">
                  <input
                    type="text"
                    value={memberForm.notes}
                    onChange={e => setMemberForm(f => ({ ...f, notes: e.target.value }))}
                    placeholder="e.g. College fees, personal shopping allowance"
                    className="input"
                  />
                </Field>
              </div>
            </ModalBody>
            <ModalFooter>
              <Btn type="button" v="sec" onClick={() => setMemberModalOpen(false)}>Cancel</Btn>
              <Btn type="submit" v="pri" style={{ fontWeight: 700 }}>
                {editingMember ? 'Save Changes' : 'Add Member'}
              </Btn>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════════════════
          MODAL: SET MONTHLY HOUSEHOLD BUDGET
          ════════════════════════════════════════════════════════════════ */}
      {budgetModalOpen && (
        <Modal isOpen={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title="Monthly Household Budget">
          <ModalBody>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--tx2)' }}>
                Set a monthly spending limit for family &amp; household expenses. The dashboard will track your daily burn rate and alert you when approaching the limit.
              </div>
              <Field label="Monthly Target (₹)">
                <input
                  type="number"
                  step="500"
                  min="0"
                  value={budgetInput}
                  onChange={e => setBudgetInput(e.target.value)}
                  className="input"
                  style={{ fontSize: 18, fontWeight: 800, fontFamily: 'var(--ffm)' }}
                />
              </Field>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[20000, 30000, 40000, 50000, 75000, 100000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: 11, padding: '4px 10px', height: 'auto', background: 'var(--surf2)', border: '1px solid var(--bor)' }}
                    onClick={() => setBudgetInput(amt)}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Btn type="button" v="sec" onClick={() => setBudgetModalOpen(false)}>Cancel</Btn>
            <Btn type="button" v="pri" onClick={handleSaveBudget} style={{ fontWeight: 700 }}>Save Budget</Btn>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
