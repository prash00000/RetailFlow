import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Toaster } from 'sonner';
import NumberFlow from '@number-flow/react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  TrendingUp,
  TrendingDown,
  Search,
  X,
  Layers,
  Loader2,
  ChevronDown,
  Check,
  ArrowRight
} from 'lucide-react';

/* ── Fluid Number Animation (Emil Kowalski's NumberFlow) ─── */
export function Num({
  value,
  currency = false,
  decimals = 2,
  prefix = '',
  suffix = '',
  className = '',
  style
}) {
  const num = Number(value || 0);
  if (currency) {
    return (
      <span className={clsx('num-mono', className)} style={{ display: 'inline-flex', alignItems: 'baseline', ...style }}>
        <NumberFlow
          value={num}
          format={{
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }}
          locales="en-IN"
        />
        {suffix}
      </span>
    );
  }
  return (
    <span className={clsx('num-mono', className)} style={{ display: 'inline-flex', alignItems: 'baseline', ...style }}>
      {prefix}
      <NumberFlow
        value={num}
        format={{
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }}
        locales="en-IN"
      />
      {suffix}
    </span>
  );
}

/* ── Buttons (Emil Kowalski Tactile Dynamics) ─────────────── */
export function Btn({
  children,
  v = 'ghost',
  sz = 'md',
  onClick,
  disabled = false,
  loading = false,
  className = '',
  title,
  type = 'button',
  icon,
  iconRight,
  style,
  ...rest
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      style={style}
      className={`btn btn-${v} btn-${sz} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="animate-spin" size={sz === 'sm' ? 12 : sz === 'lg' ? 18 : 14} style={{ animation: 'spin 0.6s linear infinite' }} />
      ) : (
        icon && <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>{icon}</span>
      )}
      {children}
      {iconRight && !loading && (
        <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>{iconRight}</span>
      )}
    </button>
  );
}

/* ── Bezel Card (Hardware Doppelrand Enclosure) ──────────── */
export function BezelCard({ children, className = '', innerClassName = '', style, onClick }) {
  return (
    <div
      style={style}
      className={`bezel-outer ${onClick ? 'tr-click' : ''} ${className}`}
      onClick={onClick}
    >
      <div className={`bezel-inner ${innerClassName}`}>
        {children}
      </div>
    </div>
  );
}

/* ── Standard Card ───────────────────────────────────────── */
export function Card({ children, className = '', onClick, refract = false, flat = false, style }) {
  const cls = refract ? 'card-refract' : flat ? 'card-flat' : 'card';
  return (
    <div
      style={style}
      className={`${cls}${onClick ? ' tr-click' : ''} ${className}`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

/* ── Badges ──────────────────────────────────────────────── */
export function Badge({ children, v = 'default', dot = false, pulse = false, className = '' }) {
  const dotColor = {
    default: 'var(--tx3)',
    pri: 'var(--acc)',
    grn: 'var(--grn)',
    red: 'var(--red)',
    ylw: 'var(--ylw)',
    blu: 'var(--blu)',
    pur: '#8b5cf6',
    acc: 'var(--acc)'
  }[v] || 'var(--tx3)';

  return (
    <span className={`bdg bdg-${v} ${className}`}>
      {dot && (
        <span
          className={`badge-dot ${pulse ? 'pulse' : ''}`}
          style={{ background: dotColor }}
        />
      )}
      {children}
    </span>
  );
}

/* ── Form Fields & Inputs ────────────────────────────────── */
export function Field({ label, required, children, hint, error }) {
  return (
    <div className="field">
      {label && (
        <label>
          {label}
          {required && <span style={{ color: 'var(--red)', marginLeft: 3 }}>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <span style={{ fontSize: 11, color: 'var(--red)', fontWeight: 600 }}>{error}</span>
      ) : hint ? (
        <span style={{ fontSize: 11, color: 'var(--tx2)' }}>{hint}</span>
      ) : null}
    </div>
  );
}

export function Input({ label, required, hint, error, icon, rightElement, className = '', ...props }) {
  const inputEl = (
    <div className="input-wrap">
      {icon && <span className="input-icon-left">{icon}</span>}
      <input
        className={`input ${icon ? 'has-left-icon' : ''} ${rightElement ? 'has-right-icon' : ''} ${className}`}
        {...props}
      />
      {rightElement && <span className="input-icon-right">{rightElement}</span>}
    </div>
  );

  if (label) {
    return (
      <Field label={label} required={required} hint={hint} error={error}>
        {inputEl}
      </Field>
    );
  }
  return inputEl;
}

export function Select({ label, required, children, className = '', ...props }) {
  if (label) {
    return (
      <Field label={label} required={required}>
        <select className={`select ${className}`} {...props}>
          {children}
        </select>
      </Field>
    );
  }
  return (
    <select className={`select ${className}`} {...props}>
      {children}
    </select>
  );
}

/* ── Searchable Combobox Dropdown (Active Keyboard Navigation) ─ */
export function Combobox({
  options = [],
  value,
  onChange,
  placeholder = 'Type to search or select…',
  label,
  required = false,
  disabled = false,
  className = '',
  style = {}
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Normalize options to { value, label, sublabel, badge }
  const normalizedOptions = React.useMemo(() => {
    return (options || []).map(opt => {
      if (typeof opt === 'string') return { value: opt, label: opt };
      return {
        value: opt.value,
        label: opt.label || opt.name || opt.value,
        sublabel: opt.sublabel || opt.phone || opt.desc || '',
        badge: opt.badge
      };
    });
  }, [options]);

  const selectedOption = normalizedOptions.find(o => o.value === value);

  // Filter based on search query
  const filtered = React.useMemo(() => {
    if (!search.trim()) return normalizedOptions;
    const q = search.toLowerCase().trim();
    return normalizedOptions.filter(o => 
      String(o.label || '').toLowerCase().includes(q) ||
      (o.sublabel && String(o.sublabel).toLowerCase().includes(q)) ||
      (o.value && String(o.value).toLowerCase().includes(q))
    );
  }, [normalizedOptions, search]);

  const safeHighlightIndex = highlightIndex < filtered.length ? highlightIndex : 0;

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleSelect = (val) => {
    onChange?.(val);
    setIsOpen(false);
    setSearch('');
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex(prev => (prev + 1) % (filtered.length || 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(prev => (prev - 1 + filtered.length) % (filtered.length || 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[safeHighlightIndex]) {
        handleSelect(filtered[safeHighlightIndex].value);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const content = (
    <div
      ref={containerRef}
      className={`combobox-wrapper ${className}`}
      style={{ position: 'relative', width: '100%', ...style }}
    >
      <div
        className={`combobox-control ${isOpen ? 'focused' : ''} ${disabled ? 'disabled' : ''}`}
        onClick={() => {
          if (!disabled) {
            setIsOpen(true);
            inputRef.current?.focus();
          }
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          background: 'var(--surf)',
          border: `1.5px solid ${isOpen ? 'var(--acc)' : 'var(--bor)'}`,
          borderRadius: 'var(--r-sm, 8px)',
          cursor: disabled ? 'not-allowed' : 'text',
          boxShadow: isOpen ? '0 0 0 3px var(--acc-ring)' : 'none',
          transition: 'all 150ms ease'
        }}
      >
        <Search size={14} style={{ color: 'var(--tx3)', flexShrink: 0 }} />
        <input
          ref={inputRef}
          type="text"
          value={isOpen ? search : (selectedOption ? selectedOption.label : search)}
          onChange={e => {
            setSearch(e.target.value);
            setHighlightIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            setIsOpen(true);
            setSearch('');
          }}
          onKeyDown={handleKeyDown}
          placeholder={selectedOption ? selectedOption.label : placeholder}
          disabled={disabled}
          style={{
            border: 'none',
            outline: 'none',
            background: 'transparent',
            flex: 1,
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--tx)',
            minWidth: 0
          }}
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange?.('');
              setSearch('');
              inputRef.current?.focus();
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--tx3)',
              cursor: 'pointer',
              padding: 2,
              display: 'inline-flex',
              alignItems: 'center'
            }}
            title="Clear selection"
          >
            <X size={12} />
          </button>
        )}
        <ChevronDown size={14} style={{ color: 'var(--tx3)', flexShrink: 0, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 150ms ease' }} />
      </div>

      {isOpen && (
        <div
          className="combobox-dropdown"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            maxHeight: 220,
            overflowY: 'auto',
            background: 'var(--surf)',
            border: '1px solid var(--bor)',
            borderRadius: 'var(--r-sm, 8px)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            zIndex: 1000,
            padding: 4
          }}
        >
          {filtered.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--tx3)', textAlign: 'center' }}>
              No matches found for &ldquo;{search}&rdquo;
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === safeHighlightIndex;
              return (
                <div
                  key={opt.value + '_' + idx}
                  onClick={() => handleSelect(opt.value)}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    background: isHighlighted ? 'var(--surf2)' : (isSelected ? 'var(--acb)' : 'transparent'),
                    color: isSelected ? 'var(--acc)' : 'var(--tx)',
                    transition: 'background-color 100ms ease'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: isSelected ? 800 : 600 }}>
                      {opt.label}
                    </div>
                    {opt.sublabel && (
                      <div style={{ fontSize: 10.5, color: 'var(--tx3)', marginTop: 2 }}>
                        {opt.sublabel}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {opt.badge && <span>{opt.badge}</span>}
                    {isSelected && <Check size={14} style={{ color: 'var(--acc)' }} />}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );

  if (label) {
    return (
      <Field label={label} required={required}>
        {content}
      </Field>
    );
  }

  return content;
}

/* ── Modal Dialog ────────────────────────────────────────── */
export function Modal({ onClose, children, maxWidth = '540px', className = '', style = {} }) {
  const modalRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const handleKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    window.addEventListener('keydown', handleKey);

    const timer = setTimeout(() => {
      const root = modalRef.current;
      if (!root) return;
      if (root.contains(document.activeElement) && document.activeElement !== root) return;
      const autoEl = root.querySelector('[autofocus], [data-nav], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])');
      if (autoEl) {
        autoEl.focus();
        if (autoEl.tagName === 'INPUT' && !['date', 'checkbox', 'radio', 'file'].includes(autoEl.type)) {
          autoEl.select?.();
        }
      }
    }, 35);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
      if (prevFocus && typeof prevFocus.focus === 'function' && document.body.contains(prevFocus)) {
        prevFocus.focus();
      }
    };
  }, []);

  return createPortal(
    <div className={`modal-overlay ${className ? `${className}-overlay` : ''}`} onClick={onClose}>
      <div
        ref={modalRef}
        tabIndex={-1}
        className={`modal ${className}`}
        style={{ maxWidth, outline: 'none', ...style }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/* ── Modal Structure Components (Emil Kowalski / Astryx) ─── */
export function ModalHeader({ icon, title, subtitle, badge, onClose, children }) {
  return (
    <div className="modal-header">
      <div className="modal-header-left">
        {icon && <div className="modal-header-icon">{icon}</div>}
        <div className="modal-header-text">
          <div className="modal-header-title-row">
            <h3 className="modal-header-title">{title}</h3>
            {badge && <span className="modal-header-badge">{badge}</span>}
          </div>
          {subtitle && <p className="modal-header-subtitle">{subtitle}</p>}
        </div>
      </div>
      <div className="modal-header-actions">
        {children}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            title="Close dialog (Esc)"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export function ModalBody({ children, className = '', style = {} }) {
  return (
    <div className={`modal-body ${className}`} style={style}>
      {children}
    </div>
  );
}

export function ModalFooter({ children, className = '', style = {} }) {
  return (
    <div className={`modal-footer ${className}`} style={style}>
      {children}
    </div>
  );
}

/* ── Alert Callout ───────────────────────────────────────── */
export function Alert({ children, v = 'info', className = '', icon }) {
  const IconComp = icon || {
    info: <Info size={16} strokeWidth={2.2} />,
    warn: <AlertTriangle size={16} strokeWidth={2.2} />,
    err: <AlertCircle size={16} strokeWidth={2.2} />,
    ok: <CheckCircle2 size={16} strokeWidth={2.2} />
  }[v] || <Info size={16} strokeWidth={2.2} />;

  return (
    <div className={`alert alert-${v} ${className}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flexShrink: 0, display: 'inline-flex' }}>{IconComp}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

/* ── Stat Metric Display ─────────────────────────────────── */
export function Stat({
  label,
  value,
  sub,
  color = 'var(--acc)',
  hero = false,
  trend,
  trendUp = true,
  action,
  icon,
  className = ''
}) {
  return (
    <div className={`${hero ? 'stat-hero' : 'stat'} ${className}`}>
      <div className="stat-label">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {icon && <span style={{ color: 'var(--tx3)' }}>{icon}</span>}
          {label}
        </span>
        {trend && (
          <span className={`stat-trend ${trendUp ? 'stat-trend-up' : 'stat-trend-down'}`}>
            {trendUp ? <TrendingUp size={11} strokeWidth={2.5} /> : <TrendingDown size={11} strokeWidth={2.5} />}
            {trend}
          </span>
        )}
        {action}
      </div>
      <div className="stat-value num-mono" style={{ color }}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

/* ── Segmented Control Tabs ──────────────────────────────── */
export function Tabs({ tabs, active, onChange }) {
  const handleTabKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      const nextKey = tabs[nextIdx]?.[0];
      if (nextKey !== undefined) {
        onChange(nextKey);
        const btn = e.currentTarget.parentElement?.querySelectorAll('button.tab')?.[nextIdx];
        btn?.focus();
      }
    }
  };

  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, v, icon], idx) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={active === k}
          className={`tab${active === k ? ' on' : ''}`}
          onClick={() => onChange(k)}
          onKeyDown={(e) => handleTabKeyDown(e, idx)}
        >
          {icon && <span style={{ marginRight: 6, display: 'inline-flex' }}>{icon}</span>}
          {v}
        </button>
      ))}
    </div>
  );
}

/* ── Divided Data Table (Fintech Standard) ─────────────────── */
export function Table({ headers, children, fintech = false, className = '' }) {
  if (fintech) {
    return (
      <div style={{ overflowX: 'auto', width: '100%', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
        <table className={`tbl-fintech ${className}`}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="tbl-wrap">
      <table className={`tbl ${className}`}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function TR({ children, onClick, className = '' }) {
  return (
    <tr className={`${onClick ? 'tr-click' : ''} ${className}`} onClick={onClick}>
      {children}
    </tr>
  );
}

export function TD({ children, right = false, mono = false, className = '', style }) {
  return (
    <td
      style={style}
      className={`${right ? 'td-r ' : ''}${mono ? 'td-mono num-mono ' : ''}${className}`}
    >
      {children}
    </td>
  );
}

export function TFoot({ children }) {
  return <tfoot><tr>{children}</tr></tfoot>;
}

/* ── Empty State ─────────────────────────────────────────── */
export function Empty({ icon, title, sub, action }) {
  return (
    <div className="empty">
      <div className="empty-icon-box">
        {icon || <Layers size={24} strokeWidth={1.8} />}
      </div>
      <div className="empty-title">{title}</div>
      {sub && <div className="empty-sub">{sub}</div>}
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

/* ── Skeletal Loading State ──────────────────────────────── */
export function Loading({ msg = 'Loading…' }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '50vh',
        gap: 20,
        width: '100%',
        maxWidth: 440,
        margin: '0 auto',
        padding: 24
      }}
    >
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="skeleton" style={{ height: 32, width: '45%' }} />
        <div className="skeleton" style={{ height: 90, width: '100%' }} />
        <div style={{ display: 'flex', gap: 12 }}>
          <div className="skeleton" style={{ height: 64, flex: 1 }} />
          <div className="skeleton" style={{ height: 64, flex: 1 }} />
        </div>
      </div>
      <div style={{ color: 'var(--tx2)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
        <Loader2 className="animate-spin" size={14} style={{ animation: 'spin 0.6s linear infinite' }} />
        {msg}
      </div>
    </div>
  );
}

export { toast } from '../../lib/toast.js';

export function ToastProvider({ dark }) {
  return (
    <Toaster
      richColors
      position="top-right"
      theme={dark ? 'dark' : 'light'}
      closeButton
      offset={20}
      toastOptions={{
        style: {
          fontFamily: 'var(--ff)',
          borderRadius: 'var(--r)',
          fontSize: '13px',
          fontWeight: 600,
        }
      }}
    />
  );
}

/* ── Command Palette (Spotlight Search Modal) ─────────────── */
const CMD_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'Invoices', label: 'Invoices' },
  { id: 'Parties', label: 'Parties' },
  { id: 'Items', label: 'Items' },
  { id: 'Actions', label: 'Actions' },
  { id: 'Navigation', label: 'Navigation' }
];

function CommandPaletteInner({ onClose, actions = [] }) {
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const q = query.toLowerCase().trim();

  const filteredActions = actions.filter((act) => {
    if (activeFilter !== 'all') {
      if (activeFilter === 'Parties') {
        if (act.category !== 'Customers' && act.category !== 'Suppliers') return false;
      } else if (act.category !== activeFilter) {
        return false;
      }
    }
    if (!q) {
      // Without a query, show curated top shortcuts/navigation + up to 3 recent records per live category
      return true;
    }
    return (
      act.title.toLowerCase().includes(q) ||
      (act.desc && act.desc.toLowerCase().includes(q)) ||
      (act.searchText && act.searchText.toLowerCase().includes(q)) ||
      (act.category && act.category.toLowerCase().includes(q))
    );
  });

  // Cap live records to keep list snappy while prioritizing exact matches
  const visibleActions = (() => {
    const counts = {};
    const out = [];
    for (const act of filteredActions) {
      const cat = act.category || 'Actions';
      const cap = q ? (cat === 'Navigation' || cat === 'Actions' ? 12 : 6) : (cat === 'Navigation' || cat === 'Actions' ? 20 : 3);
      counts[cat] = (counts[cat] || 0) + 1;
      if (counts[cat] <= cap) out.push(act);
    }
    return out;
  })();

  const safeSelectedIndex = visibleActions.length > 0 ? Math.min(selectedIndex, visibleActions.length - 1) : 0;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleActions.length) setSelectedIndex((prev) => (prev + 1) % visibleActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleActions.length) setSelectedIndex((prev) => (prev - 1 + visibleActions.length) % visibleActions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visibleActions[safeSelectedIndex]) {
        visibleActions[safeSelectedIndex].onSelect();
        onClose();
      }
    }
  };

  // Group contiguous sections cleanly for rendering
  const grouped = [];
  const groupMap = {};
  visibleActions.forEach((act, idx) => {
    const sec = act.category || 'General';
    if (!groupMap[sec]) {
      groupMap[sec] = { section: sec, items: [] };
      grouped.push(groupMap[sec]);
    }
    groupMap[sec].items.push({ ...act, _idx: idx });
  });

  return createPortal(
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd-modal" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="cmd-search-wrap">
          <Search size={17} strokeWidth={1.5} style={{ color: 'var(--tx3)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            className="cmd-search-input"
            placeholder="Search bills, customers, suppliers, stock, or actions…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
          />
          {query && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              style={{ width: 24, height: 24, padding: 0, color: 'var(--tx3)' }}
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          )}
          <span className="kbd-shortcut">Esc</span>
        </div>

        <div className="cmd-filter-bar" role="tablist" aria-label="Filter search results">
          {CMD_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === f.id}
              className={`cmd-filter-btn ${activeFilter === f.id ? 'active' : ''}`}
              onClick={() => {
                setActiveFilter(f.id);
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="cmd-list">
          {visibleActions.length === 0 ? (
            <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--tx3)', fontSize: 13 }}>
              No results found{query ? ` for "${query}"` : ''}
            </div>
          ) : (
            grouped.map((grp) => (
              <div key={grp.section}>
                <div className="cmd-section-title">{grp.section}</div>
                {grp.items.map((act) => {
                  const isSelected = act._idx === safeSelectedIndex;
                  return (
                    <button
                      key={act.id || act.title}
                      type="button"
                      className={`cmd-item ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        act.onSelect();
                        onClose();
                      }}
                      onMouseEnter={() => setSelectedIndex(act._idx)}
                    >
                      {act.icon || <ArrowRight size={15} strokeWidth={1.5} />}
                      <span style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {act.title}
                      </span>
                      {act.desc && (
                        <span className="cmd-item-desc" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 230 }}>
                          {act.desc}
                        </span>
                      )}
                      {act.shortcut && <span className="kbd-shortcut">{act.shortcut}</span>}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span>{visibleActions.length} {visibleActions.length === 1 ? 'result' : 'results'}</span>
          <span>Use ↑ ↓ to move · Enter to open · / to search</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function CommandPalette({ isOpen, onClose, actions = [] }) {
  if (!isOpen) return null;
  return <CommandPaletteInner onClose={onClose} actions={actions} />;
}


