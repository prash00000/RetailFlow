import { useRef } from 'react';
import { useStore } from '../../store/index.js';
import {
  LayoutDashboard,
  Receipt,
  ArrowLeftRight,
  Zap,
  BookOpen,
  Boxes,
  Warehouse,
  ShoppingBag,
  CreditCard,
  FileSpreadsheet,
  TrendingUp,
  PlusCircle,
  Building2,
  LogOut,
  LogIn,
  X,
  Layers,
  CircleDot,
  ChevronsUpDown,
  Scale,
  Home
} from 'lucide-react';

export default function Sidebar({ isOpen, onClose, onOpenFirmSwitcher }) {
  const store = useStore();
  const navContainerRef = useRef(null);
  const { mode, tab, bizTab, invTab, setMode, patch, newInv, firm, auth, signOut } = store;
  const user = auth.user;
  const firmInitial = firm?.firm_name?.[0]?.toUpperCase() || 'R';

  const PRIMARY_NAV = [
    {
      group: 'General',
      items: [
        {
          id: 'dashboard',
          label: 'Executive Dashboard',
          shortcut: '3',
          icon: <LayoutDashboard size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'dash',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'dash' });
          }
        }
      ]
    },
    {
      group: 'Sales & billing',
      items: [
        {
          id: 'pos-billing',
          label: 'Billing Counter',
          shortcut: '1',
          icon: <Zap size={16} strokeWidth={1.5} />,
          isActive: mode === 'invoice' && tab === 'create',
          onClick: () => {
            setMode('invoice');
            patch({ tab: 'create' });
          }
        },
        {
          id: 'sales-invoices',
          label: 'Sales Bills History',
          shortcut: '2',
          icon: <Receipt size={16} strokeWidth={1.5} />,
          isActive: mode === 'invoice' && tab === 'list',
          onClick: () => {
            setMode('invoice');
            patch({ tab: 'list' });
          }
        },
        {
          id: 'transactions',
          label: 'Transactions',
          icon: <ArrowLeftRight size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'txn',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'txn' });
          }
        }
      ]
    },
    {
      group: 'Parties & khata',
      items: [
        {
          id: 'khata-customers',
          label: 'Customer Khata',
          shortcut: '4',
          icon: <BookOpen size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'money',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'money' });
          }
        },
        {
          id: 'khata-vendors',
          label: 'Supplier Khata',
          shortcut: '5',
          icon: <ShoppingBag size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'po',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'po' });
          }
        }
      ]
    },
    {
      group: 'Items & stock',
      items: [
        {
          id: 'inventory-items',
          label: 'Item Catalog & Stock',
          shortcut: '6',
          icon: <Boxes size={16} strokeWidth={1.5} />,
          isActive: mode === 'inventory' && invTab !== 'godowns',
          onClick: () => {
            setMode('inventory');
            patch({ invTab: 'items' });
          }
        },
        {
          id: 'godowns',
          label: 'Godowns & Warehouses',
          icon: <Warehouse size={16} strokeWidth={1.5} />,
          isActive: mode === 'inventory' && invTab === 'godowns',
          onClick: () => {
            setMode('inventory');
            patch({ invTab: 'godowns' });
          }
        }
      ]
    },
    {
      group: 'Expenses & ledgers',
      items: [
        {
          id: 'expenses',
          label: 'Store Expenses',
          icon: <CreditCard size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'payroll',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'payroll' });
          }
        },
        {
          id: 'personal-expenses',
          label: 'Personal Expenses',
          icon: <Home size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'personal',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'personal' });
          }
        },
        {
          id: 'gst-compliance',
          label: 'GST Tax Reports',
          shortcut: '7',
          icon: <FileSpreadsheet size={16} strokeWidth={1.5} />,
          isActive: mode === 'gst',
          onClick: () => {
            setMode('gst');
          }
        },
        {
          id: 'pnl-statement',
          label: 'Profit & Loss',
          icon: <TrendingUp size={16} strokeWidth={1.5} />,
          isActive: mode === 'business' && bizTab === 'reports',
          onClick: () => {
            setMode('business');
            patch({ bizTab: 'reports' });
          }
        },
        {
          id: 'general-ledger',
          label: 'Day Book & Ledger',
          shortcut: '8',
          icon: <Scale size={16} strokeWidth={1.5} />,
          isActive: mode === 'accounts',
          onClick: () => {
            setMode('accounts');
          }
        }
      ]
    },
    {
      group: 'Workspace',
      items: [
        {
          id: 'my-business-hub',
          label: 'My Business Hub',
          shortcut: '9',
          icon: <Building2 size={16} strokeWidth={1.5} />,
          isActive: mode === 'my-business',
          onClick: () => {
            setMode('my-business');
          }
        }
      ]
    }
  ];

  const handleNavKeyDown = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const buttons = Array.from(navContainerRef.current?.querySelectorAll('.sidebar-nav-item') || []);
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement);
    if (idx === -1) return;

    e.preventDefault();
    let next = idx;
    if (e.key === 'ArrowDown') next = (idx + 1) % buttons.length;
    else if (e.key === 'ArrowUp') next = (idx - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    buttons[next]?.focus();
  };

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className={`app-sidebar ${isOpen ? 'open' : ''}`}>
        {/* Brand Header (Flat Ledger Mark — No Sparkle Tile) */}
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <div className="sidebar-brand-icon">
              <Layers size={16} strokeWidth={1.75} />
            </div>
            <div className="sidebar-brand-text">Retail<span>Flow</span></div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost"
            style={{ width: 32, height: 32, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="Close navigation"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Firm Profile Card & Primary Action */}
        <div style={{ padding: '8px 12px 4px', flexShrink: 0 }}>
          <div
            className="sidebar-firm-card"
            onClick={() => {
              onOpenFirmSwitcher?.();
              onClose?.();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenFirmSwitcher?.();
                onClose?.();
              }
            }}
            title="Switch or manage store profile"
            role="button"
            tabIndex={0}
            style={{ padding: '8px 12px', background: 'var(--surf2)', borderRadius: 'var(--r-sm)' }}
          >
            <div className="sidebar-firm-avatar" style={{ width: 28, height: 28, fontSize: 12 }}>
              {firmInitial}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {firm?.firm_name || 'My Business'}
                </span>
                <ChevronsUpDown size={13} strokeWidth={1.75} style={{ color: 'var(--tx3)', flexShrink: 0, marginLeft: 4 }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--tx3)' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--ffm)' }}>
                  {firm?.gstin ? firm.gstin : 'Non-GST Retail'}
                </span>
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setMode('my-business');
                    onClose?.();
                  }}
                  style={{
                    color: 'var(--acc)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: 11
                  }}
                  title="Open Business Settings"
                >
                  Manage
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode('invoice');
              newInv();
              onClose?.();
            }}
            className="btn btn-pri"
            style={{
              width: '100%',
              marginTop: 8,
              padding: '8px 12px',
              fontSize: 12.5,
              fontWeight: 600,
              gap: 8,
              justifyContent: 'space-between'
            }}
            title="Create new sales invoice (Alt+N)"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <PlusCircle size={15} strokeWidth={1.75} />
              <span>Create Sales Bill</span>
            </span>
            <kbd className="kbd-shortcut" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.22)' }}>
              Alt N
            </kbd>
          </button>
        </div>

        {/* Primary Nav Groups */}
        <div
          ref={navContainerRef}
          onKeyDown={handleNavKeyDown}
          className="sidebar-content"
          style={{ gap: 12, paddingTop: 8, paddingBottom: 8 }}
        >
          {PRIMARY_NAV.map((group) => (
            <div key={group.group} className="sidebar-nav-group">
              <div className="sidebar-group-title" style={{ fontSize: 11, fontWeight: 500, letterSpacing: '0.01em', textTransform: 'none', color: 'var(--tx3)', padding: '4px 12px' }}>
                {group.group}
              </div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-nav-item ${item.isActive ? 'active' : ''}`}
                  style={{ padding: '6px 12px', fontSize: 13 }}
                  onClick={() => {
                    item.onClick();
                    onClose?.();
                  }}
                >
                  <span style={{ width: 18, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {item.icon}
                  </span>
                  <span style={{ fontWeight: item.isActive ? 600 : 500, flex: 1, textAlign: 'left' }}>{item.label}</span>
                  {item.shortcut && (
                    <span className="kbd-shortcut" style={{ fontSize: 10, padding: '1px 5px', opacity: 0.75 }}>
                      {item.shortcut}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>

        {/* Sidebar Footer */}
        <div className="sidebar-footer" style={{ padding: '8px 12px', flexShrink: 0, borderTop: '1px solid var(--bor-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--tx3)' }}>
              Sync status
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 500,
                color: auth.offline ? 'var(--tx2)' : auth.syncStatus === 'err' ? 'var(--red)' : auth.syncStatus === 'syncing' ? 'var(--ylw)' : 'var(--grn)'
              }}
            >
              <CircleDot size={8} />
              {auth.offline ? 'Local database' : auth.syncStatus === 'syncing' ? 'Syncing' : 'Live sync'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--bor-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: 'var(--surf3)',
                  color: 'var(--tx)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 600,
                  flexShrink: 0
                }}
              >
                {user?.name?.[0]?.toUpperCase() || 'O'}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name || 'Store Cashier'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (user) signOut();
                else setMode('auth');
                onClose?.();
              }}
              className="btn btn-ghost"
              style={{ width: 28, height: 28, padding: 0, color: user ? 'var(--red)' : 'var(--tx2)' }}
              title={user ? 'Sign out' : 'Sign in'}
            >
              {user ? <LogOut size={14} strokeWidth={1.75} /> : <LogIn size={14} strokeWidth={1.75} />}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
