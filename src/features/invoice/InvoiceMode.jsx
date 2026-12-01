import { useState, useEffect, useCallback, useMemo } from 'react';
import { useStore, blankItem, blankInv } from '../../store/index.js';
import { fmt, fmtDate, r2, calcItem, buildTotals, normalizePhone, isValidMobile } from '../../engine/calc.js';
import { resolveFirmTaxProfile } from '../../engine/gst.js';
import { GST_SLABS } from '../../lib/constants.js';
import {
  getInvoiceTransitionMeta,
  INVOICE_TRANSITIONS,
  evaluateCreditState,
  CHECKOUT_STATES
} from '../../engine/machines/index.js';
import PrintBillContainer from '../../components/print/PrintBillContainer.jsx';
import {
  Btn,
  Card,
  Badge,
  Empty,
  Table,
  TR,
  TD,
  Modal,
  toast,
  Num
} from '../../components/ui/index.jsx';
import {
  Search,
  Plus,
  ArrowLeft,
  Zap,
  Trash2,
  Receipt,
  CreditCard,
  Building2,
  X,
  AlertTriangle,
  BookOpen,
  Tag
} from 'lucide-react';

/* ════════════════════════════════════════════════
   INVOICE VIEW & PRINT MODAL (Dual Print Engine)
   ════════════════════════════════════════════════ */
export function InvoiceDetailModal({ inv, onClose }) {
  const { firm, transitionInvoice, invoices } = useStore();
  const [isBusy, setIsBusy] = useState(false);
  if (!inv) return null;

  const liveInv = (invoices || []).find(i => i.id === inv.id) || inv;
  const meta = getInvoiceTransitionMeta(liveInv);

  const handleMarkPaid = async () => {
    setIsBusy(true);
    const res = await transitionInvoice(liveInv.id, INVOICE_TRANSITIONS.MARK_PAID);
    setIsBusy(false);
    if (res.error) toast(res.error, 'error');
    else toast(`Bill #${liveInv.invoice_no} marked as paid ✓`, 'success');
  };

  const handleVoid = async () => {
    const ok = window.confirm(
      `⚠️ Cancel / Void Bill #${liveInv.invoice_no}?\n\n` +
      `• Inventory stock will be restored automatically\n` +
      `• Customer Khata balance will be relieved\n\n` +
      `Proceed?`
    );
    if (!ok) return;

    setIsBusy(true);
    const res = await transitionInvoice(liveInv.id, INVOICE_TRANSITIONS.VOID);
    setIsBusy(false);
    if (res.error) toast(res.error, 'error');
    else toast(`Bill #${liveInv.invoice_no} cancelled & stock restored ✓`, 'success');
  };

  const handleRecordPayment = async (amount, method = 'cash') => {
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      toast('Please enter a valid amount', 'error');
      return;
    }
    setIsBusy(true);
    const res = await transitionInvoice(liveInv.id, INVOICE_TRANSITIONS.RECORD_PAYMENT, { amount: amt, payment_method: method });
    setIsBusy(false);
    if (res.error) toast(res.error, 'error');
    else toast(`Payment of ₹${amt} (${method.toUpperCase()}) recorded ✓`, 'success');
  };

  return (
    <Modal onClose={onClose} className="modal-print-dialog" maxWidth="880px">
      <PrintBillContainer
        inv={liveInv}
        firm={firm}
        onClose={onClose}
        meta={meta}
        onMarkPaid={handleMarkPaid}
        onVoid={handleVoid}
        onRecordPayment={handleRecordPayment}
        isBusy={isBusy}
      />
    </Modal>
  );
}

/* ════════════════════════════════════════════════
   INVOICE LIST (Clean Retail Grid)
   ════════════════════════════════════════════════ */
export function InvoiceList() {
  const { invoices, fyFilter, patch, viewInv } = useStore();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tenderFilter, setTenderFilter] = useState('all');

  const fy = fyFilter === 'all' ? null : fyFilter;

  const filteredInvoices = useMemo(() => {
    return invoices
      .filter(i => !fy || i.fy === fy)
      .filter(i => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'unpaid') return i.status === 'unpaid' || i.status === 'partial';
        if (statusFilter === 'paid') return i.status === 'paid';
        if (statusFilter === 'void') return i.status === 'void';
        return true;
      })
      .filter(i => {
        if (tenderFilter === 'all') return true;
        return i.payment_method === tenderFilter;
      })
      .filter(i => {
        if (!q.trim()) return true;
        const query = q.toLowerCase().trim();
        return (
          (i.invoice_no && i.invoice_no.toLowerCase().includes(query)) ||
          (i.customer_name && i.customer_name.toLowerCase().includes(query)) ||
          (i.customer_phone && i.customer_phone.includes(query)) ||
          String(i.total || '').includes(query)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [invoices, fy, statusFilter, tenderFilter, q]);

  const totalAmt = r2(filteredInvoices.reduce((a, i) => a + Number(i.total || 0), 0));
  const totalDues = r2(
    filteredInvoices
      .filter(i => i.status !== 'void' && i.status !== 'paid')
      .reduce((a, i) => a + Math.max(0, Number(i.total || 0) - Number(i.paid_amount || 0)), 0)
  );

  const STATUS_TABS = [
    { id: 'all', label: 'All Bills', count: invoices.length },
    { id: 'unpaid', label: 'Due / Unpaid', count: invoices.filter(i => i.status === 'unpaid' || i.status === 'partial').length },
    { id: 'paid', label: 'Paid in Full', count: invoices.filter(i => i.status === 'paid').length },
    { id: 'void', label: 'Cancelled', count: invoices.filter(i => i.status === 'void').length }
  ];

  return (
    <div>
      {viewInv && <InvoiceDetailModal inv={viewInv} onClose={() => patch({ viewInv: null })} />}

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-header-title">All Sales Bills (History)</h1>
          <div className="page-header-sub">
            {filteredInvoices.length} bills · Total Sales: <span style={{ fontWeight: 800, color: 'var(--acc)' }}>{fmt(totalAmt)}</span>
            {totalDues > 0 && (
              <> · Total Dues Pending: <span style={{ fontWeight: 800, color: 'var(--red)' }}>{fmt(totalDues)}</span></>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Btn
            v="ghost"
            sz="md"
            icon={<BookOpen size={15} style={{ color: 'var(--acc)' }} />}
            onClick={() => patch({ mode: 'business', bizTab: 'money' })}
            title="Open customer Khata & receivables"
          >
            Customer Khata
          </Btn>
          <Btn
            v="pri"
            sz="md"
            icon={<Plus size={15} />}
            onClick={() => patch({ tab: 'create', invForm: blankInv() })}
          >
            + New Bill
          </Btn>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <Card style={{ padding: '14px 18px', marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {/* Search Box */}
          <div style={{ position: 'relative', flex: 1, minWidth: 260 }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--tx3)' }} />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search bill number, customer name, mobile, or amount…"
              className="input"
              style={{ paddingLeft: 36, paddingRight: q ? 30 : 12 }}
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--tx3)',
                  cursor: 'pointer'
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Payment Method Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>Tender:</span>
            <select
              value={tenderFilter}
              onChange={e => setTenderFilter(e.target.value)}
              className="select"
              style={{ width: 'auto', minWidth: 140, fontSize: 12, padding: '6px 10px' }}
            >
              <option value="all">All Modes</option>
              <option value="cash">Cash Only</option>
              <option value="online">UPI / QR Only</option>
              <option value="credit">Store Credit / Khata</option>
            </select>
          </div>
        </div>

        {/* Status Segmented Tabs */}
        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--bor-subtle)', flexWrap: 'wrap' }}>
          {STATUS_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              style={{
                padding: '5px 12px',
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 'var(--r-sm)',
                cursor: 'pointer',
                background: statusFilter === tab.id ? 'var(--acb)' : 'transparent',
                border: `1px solid ${statusFilter === tab.id ? 'var(--acc)' : 'transparent'}`,
                color: statusFilter === tab.id ? 'var(--acc)' : 'var(--tx2)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease'
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: 10.5,
                  padding: '1px 6px',
                  borderRadius: 'var(--r-pill)',
                  background: statusFilter === tab.id ? 'var(--acc)' : 'var(--surf2)',
                  color: statusFilter === tab.id ? '#fff' : 'var(--tx3)',
                  fontWeight: 700
                }}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </Card>

      {/* Bill Table */}
      {filteredInvoices.length === 0 ? (
        <Card>
          <Empty
            icon={<Receipt size={40} strokeWidth={1.5} />}
            title="No bills found"
            sub={q || statusFilter !== 'all' || tenderFilter !== 'all' ? 'No sales records match the selected filter.' : 'Generate your first bill to start tracking sales.'}
            action={
              <Btn v="pri" sz="sm" icon={<Plus size={14} />} onClick={() => patch({ tab: 'create', invForm: blankInv() })}>
                + Create First Bill
              </Btn>
            }
          />
        </Card>
      ) : (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <Table headers={['Bill No.', 'Customer', 'Date', 'Payment Mode', 'Total Amount', 'Status', 'Action']} fintech>
            {filteredInvoices.map(inv => {
              const meta = getInvoiceTransitionMeta(inv);
              return (
                <TR key={inv.id} onClick={() => patch({ viewInv: inv, tab: 'list' })}>
                  <TD mono style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 13 }}>
                    {inv.invoice_no}
                  </TD>
                  <TD>
                    <div style={{ fontWeight: 600 }}>{inv.customer_name || 'Walk-in Customer'}</div>
                    {inv.customer_phone && <div style={{ fontSize: 11, color: 'var(--tx3)' }}>{inv.customer_phone}</div>}
                  </TD>
                  <TD style={{ color: 'var(--tx2)', fontSize: 12 }}>{fmtDate(inv.date)}</TD>
                  <TD>
                    <span style={{ fontSize: 11.5, textTransform: 'capitalize', color: 'var(--tx2)', fontWeight: 600 }}>
                      {inv.payment_method === 'cash' ? 'Cash' : inv.payment_method === 'credit' ? 'Store Credit' : 'UPI / Online'}
                    </span>
                  </TD>
                  <TD right mono style={{ fontWeight: 800, fontSize: 13.5 }}>
                    <div>{fmt(inv.total)}</div>
                    {inv.status !== 'paid' && inv.status !== 'void' && (
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--red)', marginTop: 2 }}>
                        Due: {fmt(Math.max(0, Number(inv.total || 0) - Number(inv.paid_amount || 0)))}
                        {Number(inv.paid_amount || 0) > 0 && (
                          <span style={{ fontSize: 10, color: 'var(--grn)', fontWeight: 600, marginLeft: 4 }}>
                            (Paid {fmt(inv.paid_amount)})
                          </span>
                        )}
                      </div>
                    )}
                  </TD>
                  <TD>
                    <Badge v={meta.badgeVariant} dot pulse={meta.pulse}>
                      {meta.label}
                    </Badge>
                  </TD>
                  <TD right>
                    <Btn
                      v="ghost"
                      sz="sm"
                      style={{ padding: '4px 10px', fontSize: 11.5, fontWeight: 700, color: 'var(--acc)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        patch({ viewInv: inv, tab: 'list' });
                      }}
                    >
                      Print / Bill
                    </Btn>
                  </TD>
                </TR>
              );
            })}
          </Table>
        </Card>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════
   INVOICE CREATE / EDIT COCKPIT (Clean Retail POS)
   ════════════════════════════════════════════════ */
export function InvoiceCreate() {
  const store = useStore();
  const { invForm, invQuickMode, firm, inventory, customers, patch } = store;
  const f = invForm || blankInv();
  const taxProfile = resolveFirmTaxProfile(firm);
  const isComposition = taxProfile.isComposition;
  const isReg = taxProfile.isRegistered;
  const withGST = taxProfile.isRegular && f.inv_with_gst !== false;

  const billPriceMode = f.price_mode || firm?.price_mode || 'incl';
  const isInclusive = billPriceMode === 'incl';

  const upd = useCallback(p => patch({ invForm: { ...f, ...p } }), [f, patch]);
  const updItem = useCallback((id, k, v) => {
    const items = (f.items || []).map(it => it.id === id ? { ...it, [k]: v } : it);
    upd({ items });
  }, [f, upd]);

  const preview = buildTotals(f.items || [], withGST, f.is_igst, {
    inv_discount: f.inv_discount,
    inv_discount_type: f.inv_discount_type,
    extra_charges: f.extra_charges,
    tcs_rate: f.tcs_rate,
    price_mode: billPriceMode
  });

  const { nextInvNo } = store;
  const previewNo = nextInvNo(f.date).no;

  const addItem = () => upd({ items: [...(f.items || []), blankItem(billPriceMode)] });
  const remItem = id => upd({ items: (f.items || []).filter(it => it.id !== id) });

  /* ── Keyboard Progression (Enter Key Navigation) ────────── */
  const goToNextRowOrCreate = useCallback((index, overrideItems = null) => {
    const items = overrideItems || f.items || [];
    if (index < items.length - 1) {
      if (overrideItems) upd({ items });
      setTimeout(() => {
        const nextEl = document.querySelector(`[data-row="${index + 1}"][data-field="name"]`);
        if (nextEl) {
          nextEl.focus();
          nextEl.select?.();
        }
      }, 30);
    } else {
      const newItem = blankItem(billPriceMode);
      upd({ items: [...items, newItem] });
      setTimeout(() => {
        const nextEl = document.querySelector(`[data-row="${index + 1}"][data-field="name"]`);
        if (nextEl) {
          nextEl.focus();
          nextEl.select?.();
        }
      }, 50);
    }
  }, [f.items, upd, billPriceMode]);

  /* ── Inventory lookup by exact barcode or SKU/product name ── */
  const findInventoryMatch = useCallback((raw) => {
    const q = (raw || '').trim().toLowerCase();
    if (!q) return null;
    return (
      inventory.find(i => (i.barcode || '').trim().toLowerCase() === q) ||
      inventory.find(i => (i.name || '').trim().toLowerCase() === q) ||
      null
    );
  }, [inventory]);

  const applySmartItemEntry = useCallback((rowId, rawValue) => {
    const raw = (rawValue || '').trim();
    if (!raw) return { matched: false, usedShorthand: false };

    // 1. Direct barcode or SKU name match
    const directInv = findInventoryMatch(raw);
    if (directInv) {
      const items = (f.items || []).map(x => x.id === rowId ? {
        ...x,
        name: directInv.name,
        rate: directInv.rate,
        gst_rate: directInv.gst_rate ?? 18,
        hsn: directInv.hsn || '',
        barcode: directInv.barcode || '',
        price_mode: billPriceMode
      } : x);
      upd({ items });
      return { matched: true, usedShorthand: false, itemName: directInv.name, nextItems: items };
    }

    // 2. Shorthand syntax: "Name Qty Rate" or "Name Rate"
    const parts = raw.split(/\s+/);
    let parsedName = null;
    let parsedQty = null;
    let parsedRate = null;
    if (parts.length >= 3) {
      const last = parseFloat(parts[parts.length - 1]);
      const prev = parseFloat(parts[parts.length - 2]);
      if (!isNaN(last) && !isNaN(prev)) {
        parsedRate = last;
        parsedQty = prev;
        parsedName = parts.slice(0, -2).join(' ');
      } else if (!isNaN(last)) {
        parsedRate = last;
        parsedName = parts.slice(0, -1).join(' ');
      }
    } else if (parts.length === 2) {
      const last = parseFloat(parts[1]);
      if (!isNaN(last)) {
        parsedRate = last;
        parsedName = parts[0];
      }
    }

    if (parsedName && parsedRate !== null) {
      const shorthandInv = findInventoryMatch(parsedName);
      const items = (f.items || []).map(x => x.id === rowId ? {
        ...x,
        name: shorthandInv?.name || parsedName,
        qty: parsedQty ?? (x.qty || 1),
        rate: parsedRate || shorthandInv?.rate || 0,
        gst_rate: shorthandInv?.gst_rate ?? x.gst_rate ?? 18,
        hsn: shorthandInv?.hsn || x.hsn || '',
        barcode: shorthandInv?.barcode || x.barcode || '',
        price_mode: billPriceMode
      } : x);
      upd({ items });
      return { matched: Boolean(shorthandInv), usedShorthand: true, itemName: shorthandInv?.name || parsedName, nextItems: items };
    }

    return { matched: false, usedShorthand: false };
  }, [findInventoryMatch, f.items, billPriceMode, upd]);

  const handleFieldKeyDown = (e, index, field) => {
    const isSelect = e.target.tagName === 'SELECT';
    const hasDatalist = Boolean(e.target.getAttribute('list'));
    const verticalTrigger = (isSelect || hasDatalist)
      ? (e.altKey || e.ctrlKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      : (e.key === 'ArrowUp' || e.key === 'ArrowDown');

    if (verticalTrigger) {
      e.preventDefault();
      e.stopPropagation();
      const targetRow = e.key === 'ArrowDown' ? index + 1 : index - 1;
      const items = f.items || [];
      if (targetRow >= 0 && targetRow < items.length) {
        if (isSelect) e.target.blur?.();
        const el = document.querySelector(`[data-row="${targetRow}"][data-field="${field}"]`);
        if (el) { el.focus(); el.select?.(); }
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (isSelect) e.target.blur?.();
      if (field === 'name') {
        const curItem = (f.items || [])[index];
        const val = (e.target.value || '').trim();
        if (curItem && val) {
          const result = applySmartItemEntry(curItem.id, val);
          if (result.usedShorthand) {
            goToNextRowOrCreate(index, result.nextItems);
            return;
          }
        }
        const nextEl = document.querySelector(`[data-row="${index}"][data-field="qty"]`);
        if (nextEl) { nextEl.focus(); nextEl.select?.(); }
      } else if (field === 'qty') {
        const nextEl = document.querySelector(`[data-row="${index}"][data-field="rate"]`);
        if (nextEl) { nextEl.focus(); nextEl.select?.(); }
      } else if (field === 'rate') {
        if (!invQuickMode) {
          const nextEl = document.querySelector(`[data-row="${index}"][data-field="discount"]`);
          if (nextEl) { nextEl.focus(); nextEl.select?.(); return; }
        }
        if (isReg && !isComposition) {
          requestAnimationFrame(() => {
            const gstEl = document.querySelector(`[data-row="${index}"][data-field="gst_rate"]`);
            if (gstEl) gstEl.focus();
          });
          return;
        }
        goToNextRowOrCreate(index);
      } else if (field === 'discount') {
        if (isReg && !isComposition) {
          requestAnimationFrame(() => {
            const gstEl = document.querySelector(`[data-row="${index}"][data-field="gst_rate"]`);
            if (gstEl) gstEl.focus();
          });
          return;
        }
        goToNextRowOrCreate(index);
      } else if (field === 'gst_rate') {
        goToNextRowOrCreate(index);
      }
    }
  };

  const save = useCallback(async (andNew = false) => {
    const res = await store.saveInvoice(andNew);
    if (res.error && res.error !== 'cancelled') toast(res.error, 'error');
    else if (res.ok) toast(`Bill ${res.inv.invoice_no} saved ✓`, 'success');
  }, [store]);

  // Keyboard shortcut Ctrl+Enter to save
  useEffect(() => {
    const handleKeyDown = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (document.querySelector('.modal-overlay, .cmd-backdrop')) return;
        e.preventDefault();
        save(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [save]);

  // Cleaned recent items: sanitized to pure ASCII/English
  const recent = useMemo(() => {
    return [...new Map(
      [...(store.invoices || [])].reverse()
        .flatMap(inv => (inv.items || []).map(it => {
          // Strip any residual non-ASCII or Devanagari characters
          const cleanName = (it.name || '').replace(/[\u0900-\u097F]/g, '').trim();
          return {
            name: cleanName || it.name,
            rate: Number(it.rate || 0),
            gst_rate: it.gst_rate || 18
          };
        }))
        .filter(it => it.name && it.name.trim().length > 1)
        .map(it => [it.name.toLowerCase(), it])
    ).values()].slice(0, 8);
  }, [store.invoices]);

  const matchedCustomer = useMemo(() => {
    const cleanPhone = normalizePhone(f.customer_phone);
    return customers.find(c => 
      (cleanPhone && isValidMobile(cleanPhone) && (c.id === `cust_${cleanPhone}` || (c.phone && normalizePhone(c.phone) === cleanPhone))) ||
      (f.customer_id && c.id === f.customer_id) || 
      (c.name && f.customer_name && c.name.toLowerCase().trim() === f.customer_name.toLowerCase().trim())
    );
  }, [customers, f.customer_id, f.customer_name, f.customer_phone]);

  const creditEval = matchedCustomer
    ? evaluateCreditState(matchedCustomer, preview.grandTotal)
    : null;

  const itemCount = (f.items || []).length;

  return (
    <div>
      {/* Cockpit Page Header */}
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Btn v="ghost" sz="sm" icon={<ArrowLeft size={14} />} onClick={() => patch({ tab: 'list' })}>
              Back to Bills
            </Btn>
            <h1 className="page-header-title" style={{ fontSize: 20 }}>Billing Counter</h1>
            <span
              style={{
                fontFamily: 'var(--ffm)',
                fontWeight: 800,
                color: 'var(--acc)',
                fontSize: 13,
                background: 'var(--acb)',
                padding: '3px 8px',
                borderRadius: 'var(--r-sm)'
              }}
            >
              {previewNo}
            </span>
            {isComposition && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#b45309',
                  background: '#fef3c7',
                  border: '1px solid #fcd34d',
                  padding: '2px 8px',
                  borderRadius: 4
                }}
              >
                Bill of Supply
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Tax Pricing Mode: Inclusive (MRP) vs Exclusive (+Tax) */}
          {isReg && !isComposition && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'var(--surf2)',
                borderRadius: 'var(--r-sm)',
                padding: '2px',
                border: '1px solid var(--bor)',
                gap: 2
              }}
              title="Tax Pricing Mode: MRP (Inclusive) or Base (+ Tax)"
            >
              <button
                type="button"
                onClick={() => {
                  const newMode = 'incl';
                  upd({
                    price_mode: newMode,
                    items: (f.items || []).map(it => ({ ...it, price_mode: newMode }))
                  });
                }}
                style={{
                  padding: '4px 9px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  borderRadius: 'calc(var(--r-sm) - 2px)',
                  border: 'none',
                  cursor: 'pointer',
                  background: isInclusive ? 'var(--acb)' : 'transparent',
                  color: isInclusive ? 'var(--acc)' : 'var(--tx2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  transition: 'background-color 140ms ease, color 140ms ease'
                }}
              >
                <Tag size={12} />
                <span>MRP (Incl. Tax)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const newMode = 'excl';
                  upd({
                    price_mode: newMode,
                    items: (f.items || []).map(it => ({ ...it, price_mode: newMode }))
                  });
                }}
                style={{
                  padding: '4px 9px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  borderRadius: 'calc(var(--r-sm) - 2px)',
                  border: 'none',
                  cursor: 'pointer',
                  background: !isInclusive ? 'var(--acb)' : 'transparent',
                  color: !isInclusive ? 'var(--acc)' : 'var(--tx2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  transition: 'background-color 140ms ease, color 140ms ease'
                }}
              >
                <Plus size={12} />
                <span>Base + GST</span>
              </button>
            </div>
          )}

          {/* Single clean POS Mode Switcher */}
          <div
            className={`qm-toggle ${invQuickMode ? 'on' : ''}`}
            onClick={store.toggleQuick}
            title="Toggle between Quick 3-field and Full GST billing mode"
          >
            <span className="qm-dot" />
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>
              {invQuickMode ? 'Quick POS' : 'Full GST'}
            </span>
          </div>

          <span className="hero-pill" style={{ fontSize: 11.5 }}>
            Save: <kbd className="kbd-shortcut" style={{ marginLeft: 4 }}>Ctrl ↵</kbd>
          </span>
        </div>
      </div>

      {/* 2-Column Split POS Cockpit Grid */}
      <div className="cockpit-grid">
        {/* Left Column (65% width): Rapid Item Cockpit */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Card: Item Entry & Table */}
          <Card>
            {/* Recent Frequent Items Chips */}
            {recent.length > 0 && (
              <div className="chip-bar" style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--tx3)', alignSelf: 'center', flexShrink: 0 }}>
                  Recent:
                </span>
                {recent.map((it, i) => (
                  <button
                    key={i}
                    type="button"
                    className="chip"
                    onClick={() => {
                      const item = {
                        ...blankItem(billPriceMode),
                        name: it.name,
                        rate: it.rate,
                        gst_rate: it.gst_rate,
                        price_mode: billPriceMode
                      };
                      const items = f.items || [];
                      upd({ items: items.length === 1 && !items[0].name ? [item] : [...items, item] });
                    }}
                  >
                    <span>{it.name.slice(0, 20)}</span>
                    <span className="chip-price">₹{it.rate}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Line Items Table */}
            <div style={{ overflowX: 'auto', width: '100%', maxWidth: '100%', WebkitOverflowScrolling: 'touch', border: '1px solid var(--bor)', borderRadius: 'var(--r-sm)', marginBottom: 12 }}>
              <table className="it" style={{ minWidth: 540 }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: 200 }}>Item Name &amp; Description</th>
                    <th style={{ width: 72, textAlign: 'center' }}>Qty</th>
                    <th style={{ width: 104, textAlign: 'right' }}>
                      {isInclusive ? 'Rate ₹ (MRP)' : 'Rate ₹ (Base)'}
                    </th>
                    {!invQuickMode && <th style={{ width: 68, textAlign: 'center' }}>Disc%</th>}
                    {isReg && !isComposition && <th style={{ width: 68, textAlign: 'center' }}>GST%</th>}
                    {isComposition && <th style={{ width: 68, textAlign: 'center' }}>Tax</th>}
                    {isReg && !isComposition && !invQuickMode && <th style={{ width: 88, textAlign: 'right' }}>Taxable</th>}
                    <th style={{ width: 105, textAlign: 'right' }}>Total ₹</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {(f.items || []).map((it, idx) => {
                    const c = calcItem(it, withGST, f.is_igst, billPriceMode);
                    return (
                      <tr key={it.id}>
                        <td>
                          <input
                            data-row={idx}
                            data-field="name"
                            value={it.name}
                            list={`ac-${it.id}`}
                            placeholder='SKU name, barcode, or "Item 2 150"'
                            onFocus={e => e.target.select?.()}
                            onChange={e => {
                              const v = e.target.value;
                              const inv = findInventoryMatch(v);
                              if (inv) {
                                const items = (f.items || []).map(x => x.id === it.id ? {
                                  ...x,
                                  name: inv.name,
                                  rate: inv.rate,
                                  gst_rate: inv.gst_rate ?? 18,
                                  hsn: inv.hsn || '',
                                  barcode: inv.barcode || '',
                                  price_mode: billPriceMode
                                } : x);
                                upd({ items });
                              } else updItem(it.id, 'name', v);
                            }}
                            onKeyDown={e => handleFieldKeyDown(e, idx, 'name')}
                            style={{
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              width: '100%',
                              fontWeight: 500,
                              fontSize: 13
                            }}
                          />
                          <datalist id={`ac-${it.id}`}>
                            {inventory.map(i => (
                              <option
                                key={i.id}
                                value={i.name}
                                label={`${i.barcode ? `${i.barcode} · ` : ''}₹${i.rate} · Stock ${i.stock ?? 0}`}
                              />
                            ))}
                            {inventory.filter(i => i.barcode).map(i => (
                              <option
                                key={`${i.id}-bc`}
                                value={i.barcode}
                                label={`${i.name} · ₹${i.rate}`}
                              />
                            ))}
                          </datalist>
                        </td>
                        <td>
                          <input
                            data-row={idx}
                            data-field="qty"
                            type="number"
                            value={it.qty === '' ? '' : it.qty}
                            placeholder="1"
                            min="0"
                            step="0.001"
                            onFocus={e => e.target.select?.()}
                            onChange={e => updItem(it.id, 'qty', e.target.value)}
                            onKeyDown={e => handleFieldKeyDown(e, idx, 'qty')}
                            style={{ width: 60, textAlign: 'center', border: 'none', outline: 'none', background: 'transparent', fontFamily: 'var(--ffm)' }}
                          />
                        </td>
                        <td>
                          <input
                            data-row={idx}
                            data-field="rate"
                            type="number"
                            value={it.rate === 0 || it.rate === '' ? '' : it.rate}
                            placeholder="0.00"
                            min="0"
                            step="0.01"
                            onFocus={e => e.target.select?.()}
                            onChange={e => updItem(it.id, 'rate', e.target.value)}
                            onKeyDown={e => handleFieldKeyDown(e, idx, 'rate')}
                            style={{ width: 88, textAlign: 'right', border: 'none', outline: 'none', background: 'transparent', fontFamily: 'var(--ffm)' }}
                          />
                        </td>
                        {!invQuickMode && (
                          <td>
                            <input
                              data-row={idx}
                              data-field="discount"
                              type="number"
                              value={it.discount === 0 || it.discount === '' ? '' : it.discount}
                              placeholder="0"
                              min="0"
                              max="100"
                              onFocus={e => e.target.select?.()}
                              onChange={e => updItem(it.id, 'discount', e.target.value)}
                              onKeyDown={e => handleFieldKeyDown(e, idx, 'discount')}
                              style={{ width: 56, textAlign: 'center', border: 'none', outline: 'none', background: 'transparent', fontFamily: 'var(--ffm)' }}
                            />
                          </td>
                        )}
                        {isReg && !isComposition && (
                          <td>
                            <select
                              data-row={idx}
                              data-field="gst_rate"
                              value={it.gst_rate}
                              onChange={e => updItem(it.id, 'gst_rate', Number(e.target.value))}
                              onKeyDown={e => handleFieldKeyDown(e, idx, 'gst_rate')}
                              style={{ border: 'none', outline: 'none', background: 'transparent', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600 }}
                            >
                              {GST_SLABS.map(s => <option key={s.rate} value={s.rate}>{s.short}</option>)}
                            </select>
                          </td>
                        )}
                        {isComposition && (
                          <td style={{ textAlign: 'center', fontSize: 11, color: 'var(--tx3)', fontWeight: 600 }}>
                            Nil (Sec 10)
                          </td>
                        )}
                        {isReg && !isComposition && !invQuickMode && (
                          <td style={{ textAlign: 'right', fontSize: 12, fontFamily: 'var(--ffm)', color: 'var(--tx2)' }}>
                            {fmt(c.taxable)}
                          </td>
                        )}
                        <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: 'var(--ffm)', fontSize: 13 }}>
                          {fmt(c.total)}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => remItem(it.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}
                            title="Remove row"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom table action row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Btn v="ghost" sz="sm" icon={<Plus size={13} />} onClick={addItem}>
                Add Line Item
              </Btn>
              <span style={{ fontSize: 12, color: 'var(--tx2)', fontWeight: 500 }}>
                {itemCount} {itemCount === 1 ? 'item' : 'items'} added
              </span>
            </div>
          </Card>
        </div>

        {/* Right Column (35% width, sticky): Checkout & Payment Cockpit */}
        <div className="cockpit-sticky">
          <Card style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Section 1: Customer Details */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
                Customer &amp; Date
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <input
                    className="input"
                    data-field="cust-name"
                    value={f.customer_name}
                    list="cust-ac"
                    onFocus={e => e.target.select?.()}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        document.querySelector('[data-field="cust-phone"]')?.focus();
                      }
                    }}
                    onChange={e => {
                      upd({ customer_name: e.target.value });
                      const c = customers.find(x => x.name.toLowerCase() === e.target.value.toLowerCase());
                      if (c) upd({ customer_name: c.name, customer_phone: c.phone || '', customer_gstin: c.gstin || '', customer_id: c.id });
                    }}
                    placeholder="Customer Name (or Walk-in)"
                  />
                  <datalist id="cust-ac">
                    {customers.map(c => <option key={c.id} value={c.name} />)}
                  </datalist>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input
                    className="input"
                    data-field="cust-phone"
                    type="tel"
                    value={f.customer_phone}
                    onFocus={e => e.target.select?.()}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const firstRowName = document.querySelector('[data-row="0"][data-field="name"]');
                        if (firstRowName) {
                          firstRowName.focus();
                          firstRowName.select?.();
                        }
                      }
                    }}
                    onChange={e => {
                      const rawPhone = e.target.value;
                      const cleanPhone = normalizePhone(rawPhone);
                      const isMobile = isValidMobile(cleanPhone);
                      
                      const existingCust = isMobile ? (customers || []).find(c => 
                        c.id === `cust_${cleanPhone}` || (c.phone && normalizePhone(c.phone) === cleanPhone)
                      ) : null;

                      if (existingCust) {
                        upd({
                          customer_phone: rawPhone,
                          customer_id: existingCust.id,
                          customer_name: existingCust.name,
                          customer_gstin: existingCust.gstin || f.customer_gstin || '',
                          customer_address: existingCust.address || f.customer_address || ''
                        });
                      } else {
                        upd({
                          customer_phone: rawPhone,
                          customer_id: isMobile ? `cust_${cleanPhone}` : f.customer_id
                        });
                      }
                    }}
                    placeholder="Mobile Number (Unique ID)"
                  />
                  <input
                    className="input"
                    type="date"
                    value={f.date}
                    onChange={e => upd({ date: e.target.value })}
                  />
                </div>

                {/* Customer Credit Radar */}
                {creditEval && (
                  <div style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--surf2)',
                    border: `1px solid ${creditEval.state === 'BREACHED' ? 'var(--red)' : 'var(--bor)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 11.5
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge v={creditEval.badgeVariant} dot pulse={creditEval.pulse}>
                        {creditEval.label}
                      </Badge>
                      <span style={{ color: 'var(--tx2)' }}>
                        Due: ₹{creditEval.currentOutstanding.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <span style={{ fontWeight: 700, color: creditEval.state === 'BREACHED' ? 'var(--red)' : 'var(--acc)' }}>
                      Total: ₹{creditEval.simulatedOutstanding.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                {/* Buyer GSTIN & Address for GST mode */}
                {!invQuickMode && isReg && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                    <input
                      className="input"
                      value={f.customer_gstin}
                      onChange={e => upd({ customer_gstin: e.target.value.toUpperCase() })}
                      placeholder="Buyer GSTIN (15 characters)"
                      maxLength={15}
                    />
                    <input
                      className="input"
                      value={f.ship_to || ''}
                      onChange={e => upd({ ship_to: e.target.value })}
                      placeholder="Delivery / Shipping Address"
                    />
                  </div>
                )}
              </div>


            </div>

              {/* Section 2: Payment Tender */}
              <div style={{ borderTop: '1px solid var(--bor-subtle)', paddingTop: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                  Payment Mode
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {[
                    ['cash', 'Cash', <CreditCard key="c" size={13} />],
                    ['online', 'UPI / QR', <Zap key="u" size={13} />],
                    ['credit', 'Credit', <Building2 key="b" size={13} />]
                  ].map(([v, l, icon]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => upd({ payment_method: v })}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        padding: '7px 4px',
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 'var(--r-sm)',
                        cursor: 'pointer',
                        background: f.payment_method === v ? 'var(--acb)' : 'var(--surf2)',
                        border: `1.5px solid ${f.payment_method === v ? 'var(--acc)' : 'var(--bor)'}`,
                        color: f.payment_method === v ? 'var(--acc)' : 'var(--tx2)',
                        transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease'
                      }}
                    >
                      {icon}
                      <span>{l}</span>
                    </button>
                  ))}
                </div>

                {f.payment_method === 'credit' && (
                  <div style={{ marginTop: 8, padding: '8px 10px', background: 'var(--surf2)', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx2)' }}>Received Advance (₹):</span>
                      <span style={{ fontSize: 10.5, color: 'var(--tx3)' }}>Optional</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        type="number"
                        className="input"
                        placeholder="0.00"
                        value={f.paid_amount || ''}
                        onChange={e => upd({ paid_amount: e.target.value })}
                        style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                      />
                      {Number(f.paid_amount || 0) > 0 && (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--red)', whiteSpace: 'nowrap' }}>
                          Due: {fmt(Math.max(0, preview.grandTotal - Number(f.paid_amount || 0)))}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

            {/* Section 3: Totals & Tax Breakdown */}
            <div style={{ borderTop: '1px solid var(--bor-subtle)', paddingTop: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
                {isReg ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--tx2)' }}>Taxable Value (Base)</span>
                      <span className="num-mono" style={{ fontWeight: 600 }}>{fmt(preview.totalTaxable)}</span>
                    </div>
                    {Object.entries(preview.gstSummary || {}).map(([pct, g]) => (
                      <div key={pct} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, alignItems: 'center' }}>
                        <span style={{ color: 'var(--tx2)' }}>
                          {f.is_igst ? `IGST ${pct}%` : `GST ${pct}% (CGST+SGST)`}
                          {isInclusive ? ' (incl.)' : ''}
                        </span>
                        <span className="num-mono" style={{ color: 'var(--red)', fontWeight: 600 }}>
                          {fmt(f.is_igst ? g.igst : (g.cgst + g.sgst))}
                        </span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                      <span style={{ color: 'var(--tx3)' }}>
                        Total GST {isInclusive ? '(Included in MRP)' : '(Added to Total)'}
                      </span>
                      <span className="num-mono" style={{ color: 'var(--tx)', fontWeight: 600 }}>
                        {fmt(preview.totalGST)}
                      </span>
                    </div>
                    {preview.extraCharges > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ color: 'var(--tx2)' }}>Freight / Delivery</span>
                        <span className="num-mono">{fmt(preview.extraCharges)}</span>
                      </div>
                    )}
                    {Math.abs(preview.roundOff || 0) > 0.001 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                        <span style={{ color: 'var(--tx2)' }}>Round Off (Sec 170)</span>
                        <span className="num-mono" style={{ color: 'var(--tx2)' }}>
                          {preview.roundOff > 0 ? `+${fmt(preview.roundOff)}` : `−${fmt(Math.abs(preview.roundOff))}`}
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--tx2)' }}>Subtotal</span>
                    <span className="num-mono" style={{ fontWeight: 600 }}>
                      {fmt((f.items || []).reduce((a, it) => a + r2(Number(it.qty || 0) * Number(it.rate || 0)), 0))}
                    </span>
                  </div>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  borderTop: '1.5px solid var(--bor)',
                  paddingTop: 12,
                  marginTop: 4
                }}>
                  <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--tx)' }}>
                    Grand Total
                  </span>
                  <Num
                    value={preview.grandTotal}
                    currency
                    style={{ color: 'var(--acc)', fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em' }}
                  />
                </div>
              </div>


            </div>

            {/* Section 4: Primary Checkout Actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
              {matchedCustomer && f.payment_method === 'credit' && creditEval?.state === 'BREACHED' && (
                <div style={{
                  padding: '6px 10px',
                  background: 'var(--rdb)',
                  border: '1px solid var(--red)',
                  borderRadius: 'var(--r-sm)',
                  fontSize: 11,
                  color: 'var(--red)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                  <AlertTriangle size={13} flexShrink={0} />
                  <span>Limit exceeded by ₹{creditEval.excessAmount.toLocaleString('en-IN')}. Override active.</span>
                </div>
              )}

              <Btn
                v="pri"
                sz="lg"
                disabled={store.checkoutState === CHECKOUT_STATES.AUTHORIZING}
                onClick={() => save(false)}
                style={{
                  justifyContent: 'center',
                  width: '100%',
                  fontWeight: 800,
                  height: 42,
                  fontSize: 14
                }}
              >
                {store.checkoutState === CHECKOUT_STATES.AUTHORIZING ? 'Saving Bill…' : 'Save & Print Bill'}
              </Btn>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Btn
                  v="ghost"
                  sz="sm"
                  disabled={store.checkoutState === CHECKOUT_STATES.AUTHORIZING}
                  onClick={() => save(true)}
                  style={{ justifyContent: 'center' }}
                  title="Save current bill and open fresh form"
                >
                  Save &amp; Next
                </Btn>
                <Btn
                  v="ghost"
                  sz="sm"
                  disabled={store.checkoutState === CHECKOUT_STATES.AUTHORIZING}
                  onClick={() => patch({ invForm: blankInv() })}
                  style={{ justifyContent: 'center' }}
                  title="Clear form inputs"
                >
                  Reset Form
                </Btn>
              </div>


            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════
   INVOICE MODE SHELL
   ════════════════════════════════════════════════ */
export default function InvoiceMode() {
  const { tab, patch, invoices = [] } = useStore();
  return (
    <div>
      {/* Clear Distinction: Billing Counter vs Bill History */}
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        marginBottom: 14,
        background: 'var(--surf2)',
        padding: 4,
        borderRadius: 'var(--r-sm)',
        border: '1px solid var(--bor)'
      }}>
        <button
          type="button"
          onClick={() => patch({ tab: 'create' })}
          className="btn btn-ghost"
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            padding: '6px 12px',
            borderRadius: 'var(--r-sm)',
            background: tab === 'create' ? 'var(--surf)' : 'transparent',
            boxShadow: tab === 'create' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            color: tab === 'create' ? 'var(--acc)' : 'var(--tx2)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <Zap size={14} strokeWidth={1.75} />
          <span>Billing Counter</span>
        </button>
        <button
          type="button"
          onClick={() => patch({ tab: 'list' })}
          className="btn btn-ghost"
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            padding: '6px 12px',
            borderRadius: 'var(--r-sm)',
            background: tab === 'list' ? 'var(--surf)' : 'transparent',
            boxShadow: tab === 'list' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            color: tab === 'list' ? 'var(--acc)' : 'var(--tx2)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <Receipt size={14} strokeWidth={1.75} />
          <span>Sales Bills History</span>
          <span style={{
            fontSize: 11,
            fontWeight: 600,
            fontFamily: 'var(--ffm)',
            padding: '1px 6px',
            borderRadius: 6,
            background: tab === 'list' ? 'var(--acb)' : 'var(--surf)',
            color: tab === 'list' ? 'var(--acc)' : 'var(--tx3)'
          }}>
            {invoices.length}
          </span>
        </button>
      </div>

      {tab === 'create' ? <InvoiceCreate /> : <InvoiceList />}
    </div>
  );
}
