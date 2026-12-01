import { useState, useEffect } from 'react';
import { useStore } from '../../store/index.js';
import { resolveSyncState, SYNC_STATE_META } from '../../engine/machines/index.js';
import { whatsappBridge } from '../../lib/whatsapp.js';
import {
  Menu,
  Search,
  Sun,
  Moon,
  Building2,
  ChevronRight,
  ChevronsUpDown,
  Keyboard,
  MessageSquare,
  HardDrive
} from 'lucide-react';

const MODE_LABELS = {
  invoice: 'Billing & POS',
  business: 'Daily Sales & Khata',
  gst: 'GST Tax Reports',
  inventory: 'Stock & Items',
  accounts: 'Day Book & Ledger',
  'my-business': 'My Business Hub',
  auth: 'Account Login',
  setup: 'Store Setup'
};

const BIZ_TAB_LABELS = {
  dash: 'Executive Dashboard',
  money: 'Customer Khata',
  po: 'Purchases & Suppliers',
  reports: 'Profit & Loss',
  payroll: 'Store Expenses',
  personal: 'Personal Expenses',
  txn: 'Transactions'
};

export default function Topbar({ onToggleSidebar, onOpenCommandPalette, onOpenFirmSwitcher, onOpenShortcuts, onOpenDataExchange }) {
  const { mode, bizTab, setMode, patch, dark, setDark, firm, auth } = useStore();
  const syncState = resolveSyncState(auth);
  const syncMeta = SYNC_STATE_META[syncState];
  const [waPaired, setWaPaired] = useState(false);

  const activeBreadcrumb = mode === 'business'
    ? (BIZ_TAB_LABELS[bizTab] || MODE_LABELS.business)
    : (MODE_LABELS[mode] || 'Workspace');

  useEffect(() => {
    let active = true;
    whatsappBridge.getStatus().then((st) => {
      if (active && st) setWaPaired(Boolean(st.isPaired));
    }).catch(() => {});

    const unsubStatus = whatsappBridge.onStatus((st) => {
      if (active && st) setWaPaired(Boolean(st.isPaired));
    });
    const unsubQR = whatsappBridge.onQR(() => {
      if (active) setWaPaired(false);
    });

    return () => {
      active = false;
      unsubStatus?.();
      unsubQR?.();
    };
  }, []);

  return (
    <header className="app-header no-print">
      <div className="app-header-left">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="btn btn-ghost"
          style={{ width: 32, height: 32, padding: 0 }}
        >
          <Menu size={16} strokeWidth={1.75} />
        </button>

        <div className="app-breadcrumbs">
          <button
            type="button"
            onClick={onOpenFirmSwitcher}
            className="btn btn-ghost"
            style={{
              padding: '4px 8px',
              height: 32,
              borderRadius: 'var(--r-sm)',
              fontSize: 12.5,
              fontWeight: 500,
              color: 'var(--tx)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--surf2)',
              border: '1px solid var(--bor)'
            }}
            title="Switch or manage store profile"
          >
            <Building2 size={14} strokeWidth={1.75} style={{ color: 'var(--tx2)' }} />
            <span style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {firm?.firm_name || 'RetailFlow'}
            </span>
            <ChevronsUpDown size={12} strokeWidth={1.75} style={{ color: 'var(--tx3)' }} />
          </button>
          <ChevronRight size={12} strokeWidth={1.5} className="separator" />
          <span className="current">{activeBreadcrumb}</span>
        </div>
      </div>

      <div className="app-header-center">
        <button
          type="button"
          className="app-header-search"
          onClick={onOpenCommandPalette}
          aria-label="Search invoices, parties, items, or commands"
          title="Search bills, parties, items, or jump (Ctrl+K)"
        >
          <Search size={15} strokeWidth={1.5} style={{ flexShrink: 0, color: 'var(--tx3)' }} />
          <span className="app-header-search-text">Search bills, parties, items…</span>
          <span className="kbd-shortcut">Ctrl K</span>
        </button>
      </div>

      <div className="app-header-right">
        {syncMeta?.pillText ? (
          <span
            className="hero-pill"
            style={{
              height: 32,
              fontSize: 11.5,
              padding: '0 10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              userSelect: 'none'
            }}
            title={syncMeta?.label}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: syncMeta?.badgeVariant === 'grn' ? 'var(--grn)' : syncMeta?.badgeVariant === 'red' ? 'var(--red)' : syncMeta?.badgeVariant === 'ylw' ? 'var(--ylw)' : 'var(--tx3)',
                display: 'inline-block'
              }}
            />
            <span style={{ fontWeight: 500 }}>{syncMeta.pillText}</span>
          </span>
        ) : null}

        <button
          type="button"
          onClick={onOpenDataExchange}
          aria-label="Quick Export and Import Hub"
          className="btn btn-ghost"
          style={{ width: 32, height: 32, padding: 0 }}
          title="Export / Import Data (Alt+X)"
        >
          <HardDrive size={16} strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts guide"
          className="btn btn-ghost"
          style={{ width: 32, height: 32, padding: 0 }}
          title="Keyboard shortcuts (?)"
        >
          <Keyboard size={16} strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => {
            patch({ myBizTabRequest: { tab: 'whatsapp', ts: Date.now() } });
            setMode('my-business');
          }}
          aria-label={waPaired ? 'WhatsApp connected (live)' : 'WhatsApp disconnected — open pairing'}
          data-wa-status={waPaired ? 'live' : 'disconnected'}
          className="btn btn-ghost"
          style={{ width: 32, height: 32, padding: 0, position: 'relative' }}
          title={waPaired ? 'WhatsApp: Connected (Live)' : 'WhatsApp: Disconnected — Click to open WhatsApp Pairing'}
        >
          <MessageSquare size={16} strokeWidth={1.5} />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 5,
              right: 5,
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: waPaired ? 'var(--grn)' : 'var(--red)',
              border: '1.5px solid var(--surf)'
            }}
          />
        </button>

        <button
          type="button"
          onClick={() => setDark(!dark)}
          aria-label="Toggle dark mode theme"
          className="btn btn-ghost"
          style={{ width: 32, height: 32, padding: 0 }}
          title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {dark ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
        </button>
      </div>
    </header>
  );
}
