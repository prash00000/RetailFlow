import { useState, useEffect, useMemo } from 'react';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';
import BusinessDetailsModal from '../firm/BusinessDetailsModal.jsx';
import BusinessSwitcherModal from '../firm/BusinessSwitcherModal.jsx';
import DataExchangeModal from '../firm/DataExchangeModal.jsx';
import { CommandPalette, Modal, ModalHeader, ModalBody, ModalFooter, Btn } from '../ui/index.jsx';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate } from '../../engine/calc.js';
import { isEditableElement, GLOBAL_SHORTCUTS } from '../../lib/keyboard.js';
import {
  Receipt,
  BarChart3,
  Boxes,
  BookOpen,
  FileSpreadsheet,
  Moon,
  Sun,
  Zap,
  PlusCircle,
  ShoppingBag,
  LogOut,
  LogIn,
  Building2,
  Briefcase,
  Keyboard,
  HardDrive
} from 'lucide-react';

export default function AppShell({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [firmSwitcherOpen, setFirmSwitcherOpen] = useState(false);
  const [firmDetailsOpen, setFirmDetailsOpen] = useState(false);
  const [dataExchangeState, setDataExchangeState] = useState({ open: false, tab: 'export', entity: 'inventory' });
  const {
    setMode,
    patch,
    dark,
    setDark,
    invQuickMode,
    toggleQuick,
    newInv,
    auth,
    signOut,
    shortcutsModalOpen,
    invoices,
    customers,
    vendors,
    inventory
  } = useStore();

  const resolveDefaultEntity = () => {
    const cur = useStore.getState();
    if (cur.mode === 'inventory') return 'inventory';
    if (cur.mode === 'invoice') return 'invoices';
    if (cur.mode === 'business') {
      if (cur.bizTab === 'money') return 'customers';
      if (cur.bizTab === 'po') return 'purchases';
      if (cur.bizTab === 'payroll') return 'shop_expenses';
      if (cur.bizTab === 'personal') return 'personal_expenses';
      if (cur.bizTab === 'txn') return 'invoices';
    }
    return 'inventory';
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();

      // Ctrl+K / Cmd+K or plain '/' (when not editing text): Global Search
      if (((e.ctrlKey || e.metaKey) && key === 'k') || (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/' && !isEditableElement(e.target) && !document.querySelector('.modal-overlay, .cmd-backdrop'))) {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }

      const hasOpenModal = Boolean(document.querySelector('.modal-overlay, .cmd-backdrop'));

      // Alt+N: New Sales Bill (only when no modal is open)
      if (!hasOpenModal && e.altKey && !e.ctrlKey && !e.metaKey && key === 'n') {
        e.preventDefault();
        setMode('invoice');
        newInv();
        return;
      }

      // Alt+P: Record Supplier Purchase Bill (only when no modal is open)
      if (!hasOpenModal && e.altKey && !e.ctrlKey && !e.metaKey && key === 'p') {
        e.preventDefault();
        patch({ purchaseModalOpen: true });
        return;
      }

      // Alt+X or Ctrl+Shift+E: Quick Export & Import Hub (only when no modal is open)
      if (!hasOpenModal && ((e.altKey && !e.ctrlKey && !e.metaKey && key === 'x') || (e.ctrlKey && e.shiftKey && key === 'e'))) {
        e.preventDefault();
        setDataExchangeState({ open: true, tab: 'export', entity: resolveDefaultEntity() });
        return;
      }

      // Alt+/ or Shift+? (when not typing in an editable field): Shortcuts Guide
      if ((e.altKey && e.key === '/') || (!isEditableElement(e.target) && !hasOpenModal && e.key === '?')) {
        e.preventDefault();
        patch(s => ({ shortcutsModalOpen: !s.shortcutsModalOpen }));
        return;
      }

      // Module jumps: Alt+1..9 anywhere, or plain 1..9 when not in an input or modal
      const useDigitShortcut =
        (e.altKey && !e.ctrlKey && !e.metaKey) ||
        (!e.altKey && !e.ctrlKey && !e.metaKey && !isEditableElement(e.target) && !hasOpenModal);

      if (useDigitShortcut) {
        if (e.key === '1') { e.preventDefault(); setMode('invoice'); patch({ tab: 'create' }); }
        else if (e.key === '2') { e.preventDefault(); setMode('invoice'); patch({ tab: 'list' }); }
        else if (e.key === '3') { e.preventDefault(); setMode('business'); patch({ bizTab: 'dash' }); }
        else if (e.key === '4') { e.preventDefault(); setMode('business'); patch({ bizTab: 'money' }); }
        else if (e.key === '5') { e.preventDefault(); setMode('business'); patch({ bizTab: 'po' }); }
        else if (e.key === '6') { e.preventDefault(); setMode('inventory'); patch({ invTab: 'items' }); }
        else if (e.key === '7') { e.preventDefault(); setMode('gst'); }
        else if (e.key === '8') { e.preventDefault(); setMode('accounts'); }
        else if (e.key === '9') { e.preventDefault(); setMode('my-business'); }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setMode, patch, newInv]);

  const commandActions = [
    {
      id: 'action-new-bill',
      title: 'New Sales Bill',
      desc: 'Start a fresh customer invoice',
      icon: <PlusCircle size={16} strokeWidth={1.75} />,
      category: 'Actions',
      shortcut: 'Alt+N',
      onSelect: () => {
        setMode('invoice');
        newInv();
      }
    },
    {
      id: 'action-new-purchase',
      title: 'Record Supplier Purchase Bill',
      desc: 'Enter wholesale GST purchase & sync inventory stock',
      icon: <ShoppingBag size={16} strokeWidth={1.75} />,
      category: 'Actions',
      shortcut: 'Alt+P',
      onSelect: () => patch({ purchaseModalOpen: true })
    },
    {
      id: 'action-data-exchange',
      title: 'Export / Import Data Hub',
      desc: 'Download Excel workbook / .rfbackup or import spreadsheets',
      icon: <HardDrive size={16} strokeWidth={1.75} />,
      category: 'Actions',
      shortcut: 'Alt+X',
      onSelect: () => setDataExchangeState({ open: true, tab: 'export', entity: resolveDefaultEntity() })
    },
    {
      id: 'nav-pos',
      title: 'Billing Counter (POS)',
      desc: 'Create bills and thermal or A4 receipts',
      icon: <Receipt size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+1',
      onSelect: () => { setMode('invoice'); patch({ tab: 'create' }); }
    },
    {
      id: 'nav-sales-list',
      title: 'Sales Bills History',
      desc: 'Browse and reprint issued sales invoices',
      icon: <Receipt size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      shortcut: 'Alt+2',
      onSelect: () => { setMode('invoice'); patch({ tab: 'list' }); }
    },
    {
      id: 'nav-transactions',
      title: 'Transactions Ledger',
      desc: 'Unified stream of sales, purchases, and Khata receipts',
      icon: <Receipt size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      onSelect: () => { setMode('business'); patch({ bizTab: 'txn' }); }
    },
    {
      id: 'nav-analytics',
      title: 'Executive Dashboard',
      desc: 'View daily sales, cashflow, and margins',
      icon: <BarChart3 size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+3',
      onSelect: () => { setMode('business'); patch({ bizTab: 'dash' }); }
    },
    {
      id: 'nav-customers',
      title: 'Customer Khata (Receivables)',
      desc: 'Customer balances and credit passbooks',
      icon: <BookOpen size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+4',
      onSelect: () => { setMode('business'); patch({ bizTab: 'money' }); }
    },
    {
      id: 'nav-suppliers',
      title: 'Supplier Khata & Purchases',
      desc: 'Vendor payables, purchase bills, and payments',
      icon: <ShoppingBag size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+5',
      onSelect: () => { setMode('business'); patch({ bizTab: 'po' }); }
    },
    {
      id: 'nav-inventory',
      title: 'Item Catalog & Stock',
      desc: 'Stock levels, purchase costs, and SKUs',
      icon: <Boxes size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      shortcut: 'Alt+6',
      onSelect: () => { setMode('inventory'); patch({ invTab: 'items' }); }
    },
    {
      id: 'nav-godowns',
      title: 'Godowns & Warehouses',
      desc: 'Storage locations and warehouse stock split',
      icon: <Boxes size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      onSelect: () => { setMode('inventory'); patch({ invTab: 'godowns' }); }
    },
    {
      id: 'nav-expenses',
      title: 'Store Expenses',
      desc: 'Rent, utilities, salaries, and store overheads',
      icon: <Receipt size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      onSelect: () => { setMode('business'); patch({ bizTab: 'payroll' }); }
    },
    {
      id: 'nav-personal-expenses',
      title: 'Personal Expenses',
      desc: 'Household drawings, allowances, and recurring bills',
      icon: <BookOpen size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      onSelect: () => { setMode('business'); patch({ bizTab: 'personal' }); }
    },
    {
      id: 'nav-pnl',
      title: 'Profit & Loss Statement',
      desc: 'Sales revenue, procurement costs, and net margin',
      icon: <BarChart3 size={16} strokeWidth={1.5} />,
      category: 'Navigation',
      onSelect: () => { setMode('business'); patch({ bizTab: 'reports' }); }
    },
    {
      id: 'nav-gst',
      title: 'GST Tax Reports',
      desc: 'GSTR-1, ITC register, and GSTR-2B reconciliation',
      icon: <FileSpreadsheet size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+7',
      onSelect: () => setMode('gst')
    },
    {
      id: 'nav-accounts',
      title: 'Day Book & Ledger',
      desc: 'Trial balance, P&L, balance sheet, and journals',
      icon: <BookOpen size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+8',
      onSelect: () => setMode('accounts')
    },
    {
      id: 'nav-my-business',
      title: 'My Business Hub',
      desc: 'Store settings, Excel backup, and WhatsApp pairing',
      icon: <Building2 size={16} strokeWidth={1.75} />,
      category: 'Navigation',
      shortcut: 'Alt+9',
      onSelect: () => setMode('my-business')
    },
    {
      id: 'biz-switch',
      title: 'Switch Store',
      desc: 'Switch active store or register another business',
      icon: <Building2 size={16} strokeWidth={1.75} />,
      category: 'Store',
      onSelect: () => setFirmSwitcherOpen(true)
    },
    {
      id: 'biz-edit',
      title: 'Store Details & Excel Backup',
      desc: 'Update GSTIN, address, bank details & spreadsheets',
      icon: <Briefcase size={16} strokeWidth={1.75} />,
      category: 'Store',
      onSelect: () => setFirmDetailsOpen(true)
    },
    {
      id: 'toggle-quick-pos',
      title: invQuickMode ? 'Switch to Full GST Bill' : 'Switch to Quick Bill',
      desc: 'Toggle fast 3-field POS entry',
      icon: <Zap size={16} strokeWidth={1.75} />,
      category: 'Settings',
      onSelect: toggleQuick
    },
    {
      id: 'toggle-dark',
      title: dark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      desc: 'Toggle color appearance',
      icon: dark ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />,
      category: 'Settings',
      onSelect: () => setDark(!dark)
    },
    {
      id: 'show-shortcuts',
      title: 'Keyboard Shortcuts Guide',
      desc: 'View all navigation and data-entry hotkeys',
      icon: <Keyboard size={16} strokeWidth={1.75} />,
      category: 'Help',
      shortcut: '?',
      onSelect: () => patch({ shortcutsModalOpen: true })
    },
    {
      id: 'auth-session',
      title: auth.user ? 'Sign Out of Cloud Session' : 'Sign In to Cloud Sync',
      desc: auth.user ? `Signed in as ${auth.user.email}` : 'Enable multi-device cloud backup',
      icon: auth.user ? <LogOut size={16} strokeWidth={1.75} /> : <LogIn size={16} strokeWidth={1.75} />,
      category: 'Account',
      onSelect: () => {
        if (auth.user) signOut();
        else setMode('auth');
      }
    }
  ];

  const liveSearchActions = useMemo(() => {
    if (!cmdOpen) return commandActions;
    const invItems = (invoices || []).slice(0, 60).map((inv) => ({
      id: `inv-${inv.id}`,
      title: `${inv.invoice_no || 'Bill'} — ${inv.customer_name || 'Walk-in Customer'}`,
      desc: `${fmt(inv.total)} · ${fmtDate(inv.date)}`,
      searchText: `${inv.invoice_no || ''} ${inv.customer_name || ''} ${inv.customer_phone || ''}`,
      icon: <Receipt size={15} strokeWidth={1.5} />,
      category: 'Invoices',
      onSelect: () => {
        patch({ viewInv: inv, tab: 'list' });
        setMode('invoice');
      }
    }));
    const custItems = (customers || []).slice(0, 60).map((c) => ({
      id: `cust-${c.id}`,
      title: c.name || 'Unnamed Customer',
      desc: `${c.phone || 'Customer'}${Number(c.outstanding || 0) > 0 ? ` · Due ${fmt(c.outstanding)}` : ' · Clear'}`,
      searchText: `${c.name || ''} ${c.phone || ''} ${c.gstin || ''}`,
      icon: <BookOpen size={15} strokeWidth={1.5} />,
      category: 'Customers',
      onSelect: () => {
        setMode('business');
        patch({ bizTab: 'money' });
      }
    }));
    const vendorItems = (vendors || []).slice(0, 60).map((v) => ({
      id: `vnd-${v.id}`,
      title: v.name || 'Unnamed Supplier',
      desc: `${v.phone || 'Supplier'}${Number(v.outstanding || 0) > 0 ? ` · Payable ${fmt(v.outstanding)}` : ' · Settled'}`,
      searchText: `${v.name || ''} ${v.phone || ''} ${v.gstin || ''}`,
      icon: <ShoppingBag size={15} strokeWidth={1.5} />,
      category: 'Suppliers',
      onSelect: () => {
        setMode('business');
        patch({ bizTab: 'po' });
      }
    }));
    const stockItems = (inventory || []).slice(0, 100).map((item) => ({
      id: `sku-${item.id}`,
      title: `${item.name}${item.make ? ` (${item.make})` : ''}`,
      desc: `Stock ${item.stock || 0} ${item.unit || 'pcs'} · ${fmt(item.rate)}`,
      searchText: `${item.name || ''} ${item.make || ''} ${item.category || ''} ${item.hsn || ''} ${item.barcode || ''}`,
      icon: <Boxes size={15} strokeWidth={1.5} />,
      category: 'Items',
      onSelect: () => {
        patch({ invSearch: item.name || '', invTab: 'items' });
        setMode('inventory');
      }
    }));
    return [...commandActions, ...invItems, ...custItems, ...vendorItems, ...stockItems];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmdOpen, invoices, customers, vendors, inventory, auth.user, dark, invQuickMode]);

  const shortcutGroups = ['General', 'Quick Actions', 'Navigation', 'Forms & Tables'];

  return (
    <div className="app-shell">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onOpenFirmSwitcher={() => setFirmSwitcherOpen(true)}
      />

      <div className="app-main">
        <Topbar
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          onOpenCommandPalette={() => setCmdOpen(true)}
          onOpenFirmSwitcher={() => setFirmSwitcherOpen(true)}
          onOpenShortcuts={() => patch({ shortcutsModalOpen: true })}
          onOpenDataExchange={() => setDataExchangeState({ open: true, tab: 'export', entity: resolveDefaultEntity() })}
        />

        <main className="app-content">
          {children}
        </main>
      </div>

      <DataExchangeModal
        isOpen={dataExchangeState.open}
        onClose={() => setDataExchangeState(prev => ({ ...prev, open: false }))}
        initialTab={dataExchangeState.tab}
        defaultEntity={dataExchangeState.entity}
      />

      <CommandPalette
        isOpen={cmdOpen}
        onClose={() => setCmdOpen(false)}
        actions={liveSearchActions}
      />

      <BusinessSwitcherModal
        isOpen={firmSwitcherOpen}
        onClose={() => setFirmSwitcherOpen(false)}
        onOpenDetails={() => setFirmDetailsOpen(true)}
      />

      <BusinessDetailsModal
        isOpen={firmDetailsOpen}
        onClose={() => setFirmDetailsOpen(false)}
      />

      {shortcutsModalOpen && (
        <Modal onClose={() => patch({ shortcutsModalOpen: false })} maxWidth="640px">
          <div className="modal-inner-flex">
            <ModalHeader
              icon={<Keyboard size={18} strokeWidth={1.75} />}
              title="Keyboard Shortcuts"
              subtitle="Navigate modules, bills, and ledgers without leaving the keyboard"
              onClose={() => patch({ shortcutsModalOpen: false })}
            />
            <ModalBody style={{ gap: 16 }}>
              {shortcutGroups.map(group => {
                const list = GLOBAL_SHORTCUTS.filter(s => s.category === group);
                return (
                  <div key={group}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 8 }}>
                      {group}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                      {list.map(item => (
                        <div
                          key={item.keys + item.label}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            padding: '8px 12px',
                            borderRadius: 'var(--r-sm)',
                            background: 'var(--surf2)',
                            border: '1px solid var(--bor-subtle)'
                          }}
                        >
                          <span style={{ fontSize: 12.5, color: 'var(--tx)' }}>{item.label}</span>
                          <kbd className="kbd-shortcut" style={{ flexShrink: 0 }}>{item.keys}</kbd>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </ModalBody>
            <ModalFooter>
              <Btn v="pri" sz="sm" onClick={() => patch({ shortcutsModalOpen: false })}>
                Done
              </Btn>
            </ModalFooter>
          </div>
        </Modal>
      )}
    </div>
  );
}
