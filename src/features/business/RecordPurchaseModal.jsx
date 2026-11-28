import { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { today, fmt, calcPurchaseItem, buildPurchaseTotals } from '../../engine/calc.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Field, toast } from '../../components/ui/index.jsx';
import {
  ShoppingBag,
  Plus,
  Trash2,
  CreditCard,
  Building2,
  Zap,
  Check,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Boxes,
  Sparkles,
  Truck,
  Keyboard
} from 'lucide-react';
import { UNITS, GST_SLABS, STATES, getStateCodeFromName, resolveStateFromGSTIN } from '../../lib/constants.js';

function generatePurchaseBillNo() {
  return 'PUR/' + Date.now().toString(36).toUpperCase();
}

function generatePurchaseItemId() {
  return 'item_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function createBlankPurchaseRow(defaultGst = 5, initialPcs = '') {
  return {
    id: generatePurchaseItemId(),
    category: '',
    make: '',
    name: '',
    pcs: initialPcs,
    mtr: '',
    unit: 'pcs',
    rate: '',
    hsn: '',
    gst_rate: defaultGst,
    selling_rate: '',
    mrp: '',
    current_stock: null,
    update_selling_price: true
  };
}

const ITEM_COL_ORDER = [
  'category',
  'make',
  'name',
  'pcs',
  'mtr',
  'unit',
  'rate',
  'hsn',
  'gst_rate',
  'selling_rate',
  'mrp'
];

const PAYMENT_MODES = ['credit', 'cash', 'online'];

export default function RecordPurchaseModal({
  isOpen,
  onClose,
  initialVendorId = null,
  initialItem = null,
  onSaved
}) {
  const { vendors, inventory, inv_categories, firm, addPurchaseRecord } = useStore();
  const modalFormRef = useRef(null);
  const pendingFocusRef = useRef(null);

  const initialVendor = (vendors || []).find(v => v.id === initialVendorId);
  const firmStateCode = useMemo(() => {
    const fromGstin = resolveStateFromGSTIN(firm?.gstin).code;
    return fromGstin || getStateCodeFromName(firm?.state) || '';
  }, [firm]);

  // Supplier Information State
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierState, setSupplierState] = useState('');
  const [supplierStateCode, setSupplierStateCode] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [supplierPan, setSupplierPan] = useState('');
  const [supplierBankName, setSupplierBankName] = useState('');
  const [supplierAccountNo, setSupplierAccountNo] = useState('');
  const [supplierIfscCode, setSupplierIfscCode] = useState('');
  const [supplierUpiId, setSupplierUpiId] = useState('');
  const [showExtraDetails, setShowExtraDetails] = useState(false);

  // Purchase Bill & Transport Metadata
  const [billNo, setBillNo] = useState('');
  const [date, setDate] = useState(today());
  const [challanNo, setChallanNo] = useState('');
  const [transporter, setTransporter] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [ewayBillDate, setEwayBillDate] = useState('');
  const [isIgst, setIsIgst] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('credit');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Summary Adjustments & Tax Overrides
  const [discScheme, setDiscScheme] = useState('');
  const [cdAmt, setCdAmt] = useState('');
  const [packing, setPacking] = useState('');
  const [packingGstRate, setPackingGstRate] = useState(5);
  const [tcsRate, setTcsRate] = useState('');
  const [roundOffManual, setRoundOffManual] = useState(false);
  const [roundOffValue, setRoundOffValue] = useState('');
  const [editTaxOverride, setEditTaxOverride] = useState(false);
  const [cgstOverride, setCgstOverride] = useState('');
  const [sgstOverride, setSgstOverride] = useState('');
  const [igstOverride, setIgstOverride] = useState('');

  // Line items for the purchase
  const [items, setItems] = useState([createBlankPurchaseRow(5)]);

  const [prevOpenState, setPrevOpenState] = useState(false);
  const [prevVendorId, setPrevVendorId] = useState(initialVendorId);

  // Sync state whenever modal opens or props change
  if (isOpen !== prevOpenState || initialVendorId !== prevVendorId) {
    setPrevOpenState(isOpen);
    setPrevVendorId(initialVendorId);

    if (isOpen) {
      if (initialVendor) {
        const vGstin = initialVendor.gstin || '';
        const gstState = resolveStateFromGSTIN(vGstin);
        const vState = initialVendor.state || gstState.state || '';
        const vCode = initialVendor.state_code || gstState.code || getStateCodeFromName(vState) || '';
        setSupplierName(initialVendor.name || '');
        setSupplierPhone(initialVendor.phone || '');
        setSupplierAddress(initialVendor.address || '');
        setSupplierState(vState);
        setSupplierStateCode(vCode);
        setSupplierGstin(vGstin);
        setSupplierPan(initialVendor.pan || '');
        setSupplierBankName(initialVendor.bank_name || '');
        setSupplierAccountNo(initialVendor.account_no || '');
        setSupplierIfscCode(initialVendor.ifsc_code || '');
        setSupplierUpiId(initialVendor.upi_id || '');
        setIsIgst(Boolean(firmStateCode && vCode && firmStateCode !== vCode));
        setShowExtraDetails(!!(initialVendor.bank_name || initialVendor.account_no || initialVendor.upi_id || initialVendor.address));
      } else {
        setSupplierName('');
        setSupplierPhone('');
        setSupplierAddress('');
        setSupplierState(firm?.state || '');
        setSupplierStateCode(firmStateCode || '');
        setSupplierGstin('');
        setSupplierPan('');
        setSupplierBankName('');
        setSupplierAccountNo('');
        setSupplierIfscCode('');
        setSupplierUpiId('');
        setIsIgst(false);
        setShowExtraDetails(false);
      }

      if (initialItem) {
        setItems([{
          id: '1',
          category: initialItem.category || '',
          make: initialItem.make || '',
          name: initialItem.name || '',
          pcs: 1,
          mtr: '',
          unit: initialItem.unit || 'pcs',
          rate: initialItem.purchase_rate || initialItem.rate || '',
          hsn: initialItem.hsn || '',
          gst_rate: initialItem.gst_rate ?? 5,
          selling_rate: initialItem.rate || '',
          mrp: initialItem.mrp || '',
          current_stock: initialItem.stock ?? 0,
          update_selling_price: true
        }]);
      } else {
        setItems([createBlankPurchaseRow(5)]);
      }

      setBillNo('');
      setDate(today());
      setChallanNo('');
      setTransporter('');
      setEwayBillNo('');
      setEwayBillDate('');
      setPaymentMethod('credit');
      setNote('');
      setDiscScheme('');
      setCdAmt('');
      setPacking('');
      setPackingGstRate(5);
      setTcsRate('');
      setRoundOffManual(false);
      setRoundOffValue('');
      setEditTaxOverride(false);
      setCgstOverride('');
      setSgstOverride('');
      setIgstOverride('');
    }
  }

  // Focus first field when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      const first = modalFormRef.current?.querySelector('[data-nav="supplier_name"]');
      first?.focus();
      first?.select?.();
    }, 40);
    return () => clearTimeout(t);
  }, [isOpen]);

  // Focus newly appended row immediately after React commits it
  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const { row, field } = pendingFocusRef.current;
    const el = modalFormRef.current?.querySelector(`[data-row="${row}"][data-field="${field}"]`);
    if (el) {
      pendingFocusRef.current = null;
      el.focus();
      el.select?.();
    }
  }, [items.length]);

  // Unique autocomplete lists from inventory & store categories
  const categoryOptions = useMemo(() => {
    const set = new Set(inv_categories || []);
    (inventory || []).forEach(i => { if (i.category) set.add(i.category); });
    return [...set].sort();
  }, [inv_categories, inventory]);

  const makeOptions = useMemo(() => {
    const set = new Set();
    (inventory || []).forEach(i => { if (i.make) set.add(i.make); });
    return [...set].sort();
  }, [inventory]);

  const totals = useMemo(() => buildPurchaseTotals(items, {
    is_igst: isIgst,
    disc_scheme: discScheme,
    cd_amt: cdAmt,
    packing,
    packing_gst_rate: packingGstRate,
    tcs_rate: tcsRate,
    round_off: roundOffValue,
    round_off_manual: roundOffManual,
    cgst_override: editTaxOverride ? cgstOverride : null,
    sgst_override: editTaxOverride ? sgstOverride : null,
    igst_override: editTaxOverride ? igstOverride : null,
  }), [
    items, isIgst, discScheme, cdAmt, packing, packingGstRate, tcsRate,
    roundOffValue, roundOffManual, editTaxOverride, cgstOverride, sgstOverride, igstOverride
  ]);

  const isDirty = useMemo(() => {
    if (supplierName.trim() || billNo.trim() || challanNo.trim() || transporter.trim() || note.trim()) return true;
    if (discScheme || cdAmt || packing || tcsRate) return true;
    if (items.length > 1) return true;
    const first = items[0];
    return Boolean(first && (first.name.trim() || first.category.trim() || first.make.trim() || first.rate));
  }, [supplierName, billNo, challanNo, transporter, note, discScheme, cdAmt, packing, tcsRate, items]);

  const handleSafeClose = () => {
    if (isDirty && !window.confirm('Discard unsaved purchase bill entries?')) {
      return;
    }
    onClose?.();
  };

  // Helper to focus a header/summary field on next animation frame so Enter keypress never leaks into a newly focused <select>
  const focusNav = (navKey) => {
    if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur?.();
    requestAnimationFrame(() => {
      const el = modalFormRef.current?.querySelector(`[data-nav="${navKey}"]`);
      if (el) {
        el.focus();
        el.select?.();
      }
    });
  };

  // Helper to focus a specific grid cell on next animation frame
  const focusCell = (rowIdx, field) => {
    if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur?.();
    requestAnimationFrame(() => {
      const el = modalFormRef.current?.querySelector(`[data-row="${rowIdx}"][data-field="${field}"]`);
      if (el) {
        el.focus();
        el.select?.();
      }
    });
  };

  const handleAddItem = (focusNewRow = false) => {
    const newIndex = items.length;
    if (focusNewRow) {
      pendingFocusRef.current = { row: newIndex, field: 'category' };
    }
    setItems(prev => [...prev, createBlankPurchaseRow(5, '')]);
  };

  const handleRemoveItem = (id) => {
    setItems(prev => (prev.length <= 1 ? prev : prev.filter(it => it.id !== id)));
  };

  const handleItemChange = (id, field, value) => {
    setItems(prev => prev.map(it => {
      if (it.id !== id) return it;
      const updated = { ...it, [field]: value };
      if (field === 'name' || field === 'make') {
        const targetName = (field === 'name' ? value : updated.name || '').toLowerCase().trim();
        const targetMake = (field === 'make' ? value : updated.make || '').toLowerCase().trim();
        if (targetName) {
          const matched = (inventory || []).find(x =>
            x.name.toLowerCase().trim() === targetName &&
            (!targetMake || (x.make || '').toLowerCase().trim() === targetMake)
          ) || (inventory || []).find(x => x.name.toLowerCase().trim() === targetName);

          if (matched) {
            if (!updated.category && matched.category) updated.category = matched.category;
            if (!updated.make && matched.make) updated.make = matched.make;
            if (field === 'name') {
              updated.rate = matched.purchase_rate || matched.rate || '';
              updated.selling_rate = matched.rate || '';
              updated.mrp = matched.mrp || '';
              updated.unit = matched.unit || 'pcs';
              updated.hsn = matched.hsn || '';
              updated.gst_rate = matched.gst_rate ?? 5;
              updated.current_stock = matched.stock ?? 0;
            }
          } else if (field === 'name') {
            updated.current_stock = null;
          }
        } else if (field === 'name') {
          updated.current_stock = null;
        }
      }
      return updated;
    }));
  };

  const handleSupplierSelect = (val) => {
    setSupplierName(val);
    const v = (vendors || []).find(x => x.name.toLowerCase().trim() === (val || '').toLowerCase().trim());
    if (v) {
      if (v.phone) setSupplierPhone(v.phone);
      if (v.address) setSupplierAddress(v.address);
      if (v.gstin) setSupplierGstin(v.gstin);
      if (v.pan) setSupplierPan(v.pan);
      if (v.bank_name) setSupplierBankName(v.bank_name);
      if (v.account_no) setSupplierAccountNo(v.account_no);
      if (v.ifsc_code) setSupplierIfscCode(v.ifsc_code);
      if (v.upi_id) setSupplierUpiId(v.upi_id);
      const gstState = resolveStateFromGSTIN(v.gstin);
      const nextState = v.state || gstState.state || supplierState;
      const nextCode = v.state_code || gstState.code || getStateCodeFromName(nextState) || '';
      if (nextState) setSupplierState(nextState);
      if (nextCode) {
        setSupplierStateCode(nextCode);
        if (firmStateCode) setIsIgst(firmStateCode !== nextCode);
      }
      if (v.bank_name || v.account_no || v.upi_id || v.address) {
        setShowExtraDetails(true);
      }
    }
  };

  const handleGstinChange = (raw) => {
    const val = raw.toUpperCase();
    setSupplierGstin(val);
    if (val.length >= 2) {
      const resolved = resolveStateFromGSTIN(val);
      if (resolved.code) {
        setSupplierState(resolved.state);
        setSupplierStateCode(resolved.code);
        if (firmStateCode) setIsIgst(firmStateCode !== resolved.code);
      }
    }
    if (val.length >= 12 && !supplierPan) {
      setSupplierPan(val.slice(2, 12));
    }
  };

  const handleStateChange = (stateName) => {
    setSupplierState(stateName);
    const code = getStateCodeFromName(stateName);
    setSupplierStateCode(code);
    if (firmStateCode && code) {
      setIsIgst(firmStateCode !== code);
    }
  };

  // Ordered navigation list for linear header & summary fields
  const getHeaderOrder = () => {
    const base = ['supplier_name', 'supplier_phone', 'supplier_gstin', 'supplier_state', 'bill_no', 'date', 'challan_no'];
    if (showExtraDetails) {
      base.push(
        'supplier_address', 'supplier_pan', 'supplier_bank_name',
        'supplier_account_no', 'supplier_ifsc_code', 'supplier_upi_id',
        'transporter', 'eway_bill_no', 'eway_bill_date'
      );
    }
    base.push('payment_mode');
    return base;
  };

  const getSummaryOrder = () => {
    const order = ['disc_scheme', 'cd_amt', 'packing', 'packing_gst_rate'];
    if (editTaxOverride) {
      if (isIgst) order.push('igst_override');
      else order.push('cgst_override', 'sgst_override');
    }
    order.push('tcs_rate', 'round_off', 'note', 'save_btn');
    return order;
  };

  const handleHeaderKeyDown = (e, navKey) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const order = getHeaderOrder();
    const idx = order.indexOf(navKey);
    if (idx >= 0 && idx < order.length - 1) {
      focusNav(order[idx + 1]);
    } else {
      focusCell(0, 'category');
    }
  };

  const handlePaymentModeKeyDown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      const idx = PAYMENT_MODES.indexOf(paymentMethod);
      setPaymentMethod(PAYMENT_MODES[(idx + 1) % PAYMENT_MODES.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const idx = PAYMENT_MODES.indexOf(paymentMethod);
      setPaymentMethod(PAYMENT_MODES[(idx - 1 + PAYMENT_MODES.length) % PAYMENT_MODES.length]);
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      focusCell(0, 'category');
    }
  };

  const handleGridKeyDown = (e, rowIdx, field) => {
    const colIdx = ITEM_COL_ORDER.indexOf(field);
    const isSelect = e.target.tagName === 'SELECT';
    const hasDatalist = Boolean(e.target.getAttribute('list'));

    // Vertical row movement: ArrowUp/Down (use Alt+Arrow for select/datalist to preserve native menu)
    const verticalTrigger = (isSelect || hasDatalist)
      ? (e.altKey || e.ctrlKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      : (e.key === 'ArrowUp' || e.key === 'ArrowDown');

    if (verticalTrigger) {
      e.preventDefault();
      e.stopPropagation();
      const targetRow = e.key === 'ArrowDown' ? rowIdx + 1 : rowIdx - 1;
      if (targetRow >= 0 && targetRow < items.length) {
        focusCell(targetRow, field);
      } else if (e.key === 'ArrowDown' && rowIdx === items.length - 1) {
        focusNav('disc_scheme');
      }
      return;
    }

    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const curRow = items[rowIdx];

      // Tally-style fast exit: pressing Enter on an empty trailing row exits table to summary
      if (
        rowIdx > 0 &&
        rowIdx === items.length - 1 &&
        field === 'category' &&
        !curRow.category.trim() &&
        !curRow.make.trim() &&
        !curRow.name.trim()
      ) {
        focusNav('disc_scheme');
        return;
      }

      if (colIdx < ITEM_COL_ORDER.length - 1) {
        focusCell(rowIdx, ITEM_COL_ORDER[colIdx + 1]);
      } else {
        // Last column (mrp): move to next row or auto-append a new row
        if (rowIdx < items.length - 1) {
          focusCell(rowIdx + 1, ITEM_COL_ORDER[0]);
        } else {
          handleAddItem(true);
        }
      }
    }
  };

  const handleSummaryKeyDown = (e, navKey) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const order = getSummaryOrder();
    const idx = order.indexOf(navKey);
    if (idx >= 0 && idx < order.length - 1) {
      focusNav(order[idx + 1]);
    }
  };

  const submitPurchase = async () => {
    if (isSubmitting) return;
    if (!supplierName.trim()) {
      toast('Supplier / Vendor name is required', 'error');
      focusNav('supplier_name');
      return;
    }

    const validItems = items
      .filter(it => it.name.trim() && Number(it.rate || 0) >= 0)
      .map(it => {
        const calc = calcPurchaseItem(it, isIgst);
        return {
          category: it.category.trim(),
          make: it.make.trim(),
          name: it.name.trim(),
          pcs: calc.pcs,
          mtr: calc.mtr,
          qty: calc.effectiveQty || 1,
          unit: it.unit || (calc.mtr > 0 ? 'metre' : 'pcs'),
          rate: Number(it.rate) || 0,
          purchase_rate: Number(it.rate) || 0,
          hsn: (it.hsn || '').trim(),
          gst_rate: Number(it.gst_rate ?? 0),
          taxable: calc.taxable,
          gst_amount: calc.gstAmt,
          selling_rate: Number(it.selling_rate) > 0 ? Number(it.selling_rate) : undefined,
          mrp: Number(it.mrp) > 0 ? Number(it.mrp) : undefined,
          update_selling_price: !!it.update_selling_price
        };
      });

    if (validItems.length === 0) {
      toast('Please enter at least one item with valid name and rate', 'error');
      focusCell(0, 'name');
      return;
    }

    if (totals.grandTotal <= 0) {
      toast('Purchase bill total must be greater than zero', 'error');
      return;
    }

    setIsSubmitting(true);
    const res = await addPurchaseRecord({
      supplier_name: supplierName.trim(),
      supplier_phone: supplierPhone.trim(),
      supplier_address: supplierAddress.trim(),
      supplier_state: supplierState.trim(),
      supplier_state_code: supplierStateCode.trim(),
      supplier_gstin: supplierGstin.trim(),
      supplier_pan: supplierPan.trim(),
      supplier_bank_name: supplierBankName.trim(),
      supplier_account_no: supplierAccountNo.trim(),
      supplier_ifsc_code: supplierIfscCode.trim(),
      supplier_upi_id: supplierUpiId.trim(),
      bill_no: billNo.trim() || generatePurchaseBillNo(),
      challan_no: challanNo.trim(),
      transporter: transporter.trim(),
      eway_bill_no: ewayBillNo.trim(),
      eway_bill_date: ewayBillDate,
      is_igst: isIgst,
      subtotal: totals.itemsSubtotal,
      disc_scheme: totals.discScheme,
      cd_amt: totals.cdAmt,
      packing: totals.packingAmt,
      packing_gst_rate: totals.packingGstRate,
      taxable_amount: totals.totalTaxable,
      cgst_amount: totals.cgstAmt,
      sgst_amount: totals.sgstAmt,
      igst_amount: totals.igstAmt,
      gst_amount: totals.totalGST,
      gst_rate: totals.effectiveGstRate,
      tcs_rate: Number(tcsRate || 0),
      tcs_amount: totals.tcsAmt,
      round_off: totals.roundOff,
      total_pcs: totals.totalPcs,
      total_mtr: totals.totalMtr,
      amount: totals.grandTotal,
      date,
      payment_method: paymentMethod,
      items: validItems,
      note: note.trim()
    });
    setIsSubmitting(false);

    if (res.error) {
      toast(res.error, 'error');
    } else {
      const modeLabel = paymentMethod === 'credit' ? 'Credit (To Pay)' : paymentMethod === 'cash' ? 'Cash' : 'Bank / UPI';
      toast(`Purchase bill recorded & inventory stock updated (${modeLabel})`, 'success');
      onSaved?.(res.purchase);
      onClose();
    }
  };

  // Global modal hotkeys: Ctrl+Enter (Save), Alt+N (Add Row), Alt+D (Delete active row), Alt+B (Toggle extra details)
  const handleFormKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      submitPurchase();
      return;
    }
    if (e.altKey && (e.key === 'n' || e.key === 'N')) {
      e.preventDefault();
      e.stopPropagation();
      handleAddItem(true);
      return;
    }
    if (e.altKey && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      e.stopPropagation();
      setShowExtraDetails(prev => !prev);
      return;
    }
    if (e.altKey && (e.key === 'd' || e.key === 'D' || e.key === 'Backspace')) {
      const rowAttr = document.activeElement?.getAttribute?.('data-row');
      if (rowAttr !== null && rowAttr !== undefined && items.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        const rIdx = Number(rowAttr);
        const target = items[rIdx];
        if (target) {
          handleRemoveItem(target.id);
          focusCell(Math.max(0, rIdx - 1), 'category');
        }
      }
    }
  };

  if (!isOpen) return null;

  const gstSlabEntries = Object.entries(totals.gstSummary || {}).sort((a, b) => Number(a[0]) - Number(b[0]));

  return (
    <Modal onClose={handleSafeClose} maxWidth="1120px" className="modal-compact">
      <div
        ref={modalFormRef}
        onKeyDownCapture={e => {
          if (e.key === 'Enter' && e.target?.tagName === 'SELECT') {
            e.preventDefault();
          }
        }}
        onKeyDown={handleFormKeyDown}
        className="modal-form-flex"
      >
        {/* Header */}
        <ModalHeader
          icon={<ShoppingBag size={18} strokeWidth={1.75} />}
          title="Record Supplier Purchase &amp; GST Tax Invoice"
          subtitle="Enter / Tab to advance · Alt+N new row · Ctrl+Enter to save"
          onClose={handleSafeClose}
        />

        {/* Modal Body */}
        <ModalBody style={{ gap: 12 }}>
          {/* Supplier & Invoice Info Card */}
          <div style={{ background: 'var(--surf2)', padding: '12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>
                Supplier, GST &amp; Invoice Metadata
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setIsIgst(prev => !prev)}
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 99,
                    border: `1px solid ${isIgst ? 'var(--ylw)' : 'var(--acc)'}`,
                    background: isIgst ? 'rgba(245, 158, 11, 0.12)' : 'var(--acb)',
                    color: isIgst ? 'var(--ylw)' : 'var(--acc)',
                    cursor: 'pointer'
                  }}
                  title="Toggle Intra-State (CGST+SGST) vs Inter-State (IGST)"
                >
                  {isIgst ? 'Supply: Inter-State (IGST)' : 'Supply: Intra-State (CGST + SGST)'}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowExtraDetails(!showExtraDetails)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--acc)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  <Truck size={13} />
                  <span>{showExtraDetails ? 'Hide Transport / Bank / Address' : '+ Transport, E-Way, Bank & Address (Alt+B)'}</span>
                  {showExtraDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>
            </div>

            {/* Row 1: Supplier Identity & Tax Location */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 0.9fr) minmax(0, 1.1fr) minmax(0, 1fr)', gap: 8, marginBottom: 8 }}>
              <Field label="Supplier / Vendor Name" required>
                <input
                  data-nav="supplier_name"
                  className="input"
                  placeholder="e.g. Goverdhan Saree Centre"
                  value={supplierName}
                  onFocus={e => e.target.select?.()}
                  onChange={e => handleSupplierSelect(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'supplier_name')}
                  list="vendor-datalist-global"
                />
              </Field>

              <Field label="Mobile Number">
                <input
                  data-nav="supplier_phone"
                  className="input"
                  placeholder="10-digit mobile"
                  value={supplierPhone}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setSupplierPhone(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'supplier_phone')}
                />
              </Field>

              <Field label="Supplier GSTIN">
                <input
                  data-nav="supplier_gstin"
                  className="input num-mono"
                  placeholder="15-digit GSTIN"
                  value={supplierGstin}
                  maxLength={15}
                  onFocus={e => e.target.select?.()}
                  onChange={e => handleGstinChange(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'supplier_gstin')}
                />
              </Field>

              <Field label={`Supplier State${supplierStateCode ? ` (${supplierStateCode})` : ''}`}>
                <select
                  data-nav="supplier_state"
                  className="select"
                  value={supplierState}
                  onChange={e => handleStateChange(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'supplier_state')}
                >
                  <option value="">— Select State —</option>
                  {STATES.map(st => <option key={st} value={st}>{st}</option>)}
                </select>
              </Field>
            </div>

            {/* Row 2: Invoice No, Date, Challan No */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}>
              <Field label="Supplier Bill / Invoice No.">
                <input
                  data-nav="bill_no"
                  className="input num-mono"
                  placeholder="e.g. GS-GSTI-60692"
                  value={billNo}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setBillNo(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'bill_no')}
                />
              </Field>

              <Field label="Invoice Date" required>
                <input
                  data-nav="date"
                  className="input"
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'date')}
                />
              </Field>

              <Field label="Challan No.">
                <input
                  data-nav="challan_no"
                  className="input"
                  placeholder="e.g. 9384 PP"
                  value={challanNo}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setChallanNo(e.target.value)}
                  onKeyDown={e => handleHeaderKeyDown(e, 'challan_no')}
                />
              </Field>
            </div>

            {/* Collapsible Supplier Address, Bank, TDS, Transporter & E-Way Bill */}
            {showExtraDetails && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--bor)', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                  <ShieldCheck size={12} style={{ color: 'var(--acc)' }} />
                  <span>Supplier Address, Remittance (194Q) &amp; Dispatch / E-Way Details</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 8 }}>
                  <Field label="Supplier Address">
                    <input
                      data-nav="supplier_address"
                      className="input"
                      placeholder="Shop / Street / City - PIN"
                      value={supplierAddress}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierAddress(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_address')}
                    />
                  </Field>
                  <Field label="Supplier PAN (194Q TDS)">
                    <input
                      data-nav="supplier_pan"
                      className="input num-mono"
                      placeholder="10-digit PAN"
                      value={supplierPan}
                      maxLength={10}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierPan(e.target.value.toUpperCase())}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_pan')}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.1fr)', gap: 8 }}>
                  <Field label="Bank Name">
                    <input
                      data-nav="supplier_bank_name"
                      className="input"
                      placeholder="e.g. ICICI Bank"
                      value={supplierBankName}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierBankName(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_bank_name')}
                    />
                  </Field>
                  <Field label="Account Number">
                    <input
                      data-nav="supplier_account_no"
                      className="input num-mono"
                      placeholder="A/C Number"
                      value={supplierAccountNo}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierAccountNo(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_account_no')}
                    />
                  </Field>
                  <Field label="IFSC Code">
                    <input
                      data-nav="supplier_ifsc_code"
                      className="input num-mono"
                      placeholder="e.g. ICIC0000998"
                      value={supplierIfscCode}
                      maxLength={11}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierIfscCode(e.target.value.toUpperCase())}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_ifsc_code')}
                    />
                  </Field>
                  <Field label="Supplier UPI ID (VPA)">
                    <input
                      data-nav="supplier_upi_id"
                      className="input"
                      placeholder="supplier@bank"
                      value={supplierUpiId}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setSupplierUpiId(e.target.value.toLowerCase())}
                      onKeyDown={e => handleHeaderKeyDown(e, 'supplier_upi_id')}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 0.9fr)', gap: 8 }}>
                  <Field label="Transporter Name">
                    <input
                      data-nav="transporter"
                      className="input"
                      placeholder="e.g. JAUNPUR SHAHGANJ TRANSPORT"
                      value={transporter}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setTransporter(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'transporter')}
                    />
                  </Field>
                  <Field label="E-Way Bill No.">
                    <input
                      data-nav="eway_bill_no"
                      className="input num-mono"
                      placeholder="12-digit EWB No"
                      value={ewayBillNo}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setEwayBillNo(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'eway_bill_no')}
                    />
                  </Field>
                  <Field label="E-Way Bill Date">
                    <input
                      data-nav="eway_bill_date"
                      className="input"
                      type="date"
                      value={ewayBillDate}
                      onChange={e => setEwayBillDate(e.target.value)}
                      onKeyDown={e => handleHeaderKeyDown(e, 'eway_bill_date')}
                    />
                  </Field>
                </div>
              </div>
            )}
          </div>

          {/* Payment Mode Selector (Single focusable control with ArrowLeft/Right + Enter) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.06em', flexShrink: 0 }}>
              Bill Type / Settlement:
            </span>
            <div
              data-nav="payment_mode"
              tabIndex={0}
              role="radiogroup"
              aria-label="Settlement Mode"
              onKeyDown={handlePaymentModeKeyDown}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: 8,
                flex: '1 1 520px',
                minWidth: 0,
                outline: 'none',
                borderRadius: 'var(--r-sm)'
              }}
            >
              {[
                ['credit', 'Credit (Pay Later)', <Building2 key="cr" size={13} />, 'var(--red)', 'Supplier Khata ("To Pay")'],
                ['cash', 'Cash Outflow', <CreditCard key="ca" size={13} />, 'var(--grn)', 'Paid in Cash'],
                ['online', 'Bank / UPI Outflow', <Zap key="on" size={13} />, 'var(--acc)', 'NEFT / RTGS / UPI']
              ].map(([mode, label, icon, col, desc]) => (
                <button
                  key={mode}
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setPaymentMethod(mode);
                    focusNav('payment_mode');
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 1,
                    minWidth: 0,
                    padding: '6px 10px',
                    borderRadius: 'var(--r-sm)',
                    cursor: 'pointer',
                    background: paymentMethod === mode ? 'var(--surf)' : 'var(--surf2)',
                    border: `1.5px solid ${paymentMethod === mode ? col : 'var(--bor)'}`,
                    boxShadow: paymentMethod === mode ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
                    transition: 'border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12, color: paymentMethod === mode ? col : 'var(--tx)' }}>
                    {icon}
                    <span>{label}</span>
                  </div>
                  <span style={{ fontSize: 10, color: 'var(--tx3)' }}>{desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Items Purchased Grid */}
          <div style={{ minWidth: 0, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Boxes size={14} style={{ color: 'var(--acc)' }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Line Items ({items.length} {items.length === 1 ? 'row' : 'rows'} · {totals.totalPcs} Pcs{totals.totalMtr > 0 ? ` · ${totals.totalMtr} Mtr` : ''})
                </span>
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => handleAddItem(true)}
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 11, color: 'var(--acc)', fontWeight: 700, padding: '3px 8px' }}
              >
                <Plus size={12} />
                <span>Add Item Row (Alt+N)</span>
              </button>
            </div>

            <div style={{ border: '1px solid var(--bor)', borderRadius: 'var(--r-sm)', overflowX: 'auto', overflowY: 'auto', background: 'var(--surf)', maxHeight: 200, width: '100%', maxWidth: '100%' }}>
              <table className="purchase-grid-table" style={{ width: '100%', minWidth: 830, tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                  <tr style={{ background: 'var(--surf2)', textAlign: 'left', fontSize: 9.5, color: 'var(--tx2)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                    <th style={{ padding: '6px 3px', width: 24, textAlign: 'center' }}>#</th>
                    <th style={{ padding: '6px 3px', width: 74 }}>Category</th>
                    <th style={{ padding: '6px 3px', width: 74 }}>Make</th>
                    <th style={{ padding: '6px 4px' }}>Product Name / SKU</th>
                    <th style={{ padding: '6px 2px', width: 44, textAlign: 'center' }}>Pcs</th>
                    <th style={{ padding: '6px 2px', width: 46, textAlign: 'center' }}>Mtr</th>
                    <th style={{ padding: '6px 2px', width: 52, textAlign: 'center' }}>Unit</th>
                    <th style={{ padding: '6px 3px', width: 64, textAlign: 'right' }}>Rate ₹</th>
                    <th style={{ padding: '6px 3px', width: 68, textAlign: 'center' }}>HSN</th>
                    <th style={{ padding: '6px 2px', width: 46, textAlign: 'center' }}>GST%</th>
                    <th style={{ padding: '6px 3px', width: 64, textAlign: 'right' }}>Retail SP</th>
                    <th style={{ padding: '6px 3px', width: 58, textAlign: 'right' }}>MRP</th>
                    <th style={{ padding: '6px 5px', width: 74, textAlign: 'right' }}>Amt ₹</th>
                    <th style={{ width: 24 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, idx) => {
                    const rowCalc = calcPurchaseItem(it, isIgst);
                    return (
                      <tr key={it.id} style={{ borderTop: '1px solid var(--bor-subtle)' }}>
                        <td style={{ padding: '5px 4px', textAlign: 'center', fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                          {idx + 1}
                        </td>

                        {/* Category */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="category"
                            className="input"
                            placeholder="LOHI / SHAWL"
                            value={it.category}
                            list="purchase-category-datalist"
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'category', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'category')}
                            style={{ padding: '4px 6px', fontSize: 11.5 }}
                          />
                        </td>

                        {/* Make / Brand */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="make"
                            className="input"
                            placeholder="KHANNA / MOHAN"
                            value={it.make}
                            list="purchase-make-datalist"
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'make', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'make')}
                            style={{ padding: '4px 6px', fontSize: 11.5 }}
                          />
                        </td>

                        {/* Product Name */}
                        <td style={{ padding: '4px 5px' }}>
                          <input
                            data-row={idx}
                            data-field="name"
                            className="input"
                            placeholder="Product name / design…"
                            value={it.name}
                            list="inv-items-global-datalist"
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'name', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'name')}
                            style={{ padding: '4px 6px', fontSize: 11.5, fontWeight: 600 }}
                          />
                          {it.current_stock !== null ? (
                            <div style={{ fontSize: 9.5, color: 'var(--acc)', fontWeight: 600, marginTop: 1 }}>
                              Stock: {it.current_stock} {it.unit}
                            </div>
                          ) : it.name.trim() ? (
                            <div style={{ fontSize: 9.5, color: 'var(--grn)', display: 'inline-flex', alignItems: 'center', gap: 2, fontWeight: 600, marginTop: 1 }}>
                              <Sparkles size={9} /> New SKU
                            </div>
                          ) : null}
                        </td>

                        {/* Pcs */}
                        <td style={{ padding: '4px 3px' }}>
                          <input
                            data-row={idx}
                            data-field="pcs"
                            className="input"
                            type="number"
                            step="1"
                            min="0"
                            placeholder="1"
                            value={it.pcs === '' ? '' : it.pcs}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'pcs', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'pcs')}
                            style={{ padding: '4px 4px', textAlign: 'center', fontSize: 11.5, fontFamily: 'var(--ffm)' }}
                          />
                        </td>

                        {/* Mtr */}
                        <td style={{ padding: '4px 3px' }}>
                          <input
                            data-row={idx}
                            data-field="mtr"
                            className="input"
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={it.mtr === '' || it.mtr === 0 ? '' : it.mtr}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'mtr', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'mtr')}
                            style={{ padding: '4px 4px', textAlign: 'center', fontSize: 11.5, fontFamily: 'var(--ffm)' }}
                          />
                        </td>

                        {/* Unit */}
                        <td style={{ padding: '4px 3px' }}>
                          <select
                            data-row={idx}
                            data-field="unit"
                            className="select"
                            value={it.unit || 'pcs'}
                            onChange={e => handleItemChange(it.id, 'unit', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'unit')}
                            style={{ padding: '4px 2px', fontSize: 11, textAlign: 'center' }}
                          >
                            {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </td>

                        {/* Purchase Rate */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="rate"
                            className="input"
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={it.rate === 0 || it.rate === '' ? '' : it.rate}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'rate', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'rate')}
                            style={{ padding: '4px 5px', textAlign: 'right', fontSize: 11.5, fontFamily: 'var(--ffm)' }}
                          />
                        </td>

                        {/* HSN Code */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="hsn"
                            className="input num-mono"
                            placeholder="62141010"
                            maxLength={8}
                            value={it.hsn}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'hsn', e.target.value.replace(/\D/g, '').slice(0, 8))}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'hsn')}
                            style={{ padding: '4px 5px', textAlign: 'center', fontSize: 11 }}
                          />
                        </td>

                        {/* GST % */}
                        <td style={{ padding: '4px 3px' }}>
                          <select
                            data-row={idx}
                            data-field="gst_rate"
                            className="select"
                            value={it.gst_rate ?? 5}
                            onChange={e => handleItemChange(it.id, 'gst_rate', Number(e.target.value))}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'gst_rate')}
                            style={{ padding: '4px 2px', fontSize: 11, textAlign: 'center', fontFamily: 'var(--ffm)' }}
                          >
                            {GST_SLABS.map(s => <option key={s.rate} value={s.rate}>{s.short}</option>)}
                          </select>
                        </td>

                        {/* Retail Selling Rate */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="selling_rate"
                            className="input"
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Retail SP"
                            value={it.selling_rate === 0 || it.selling_rate === '' ? '' : it.selling_rate}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'selling_rate', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'selling_rate')}
                            style={{ padding: '4px 5px', textAlign: 'right', fontSize: 11.5, fontFamily: 'var(--ffm)', color: 'var(--acc)' }}
                          />
                        </td>

                        {/* MRP */}
                        <td style={{ padding: '4px 4px' }}>
                          <input
                            data-row={idx}
                            data-field="mrp"
                            className="input"
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="MRP"
                            value={it.mrp === 0 || it.mrp === '' ? '' : it.mrp}
                            onFocus={e => e.target.select?.()}
                            onChange={e => handleItemChange(it.id, 'mrp', e.target.value)}
                            onKeyDown={e => handleGridKeyDown(e, idx, 'mrp')}
                            style={{ padding: '4px 5px', textAlign: 'right', fontSize: 11.5, fontFamily: 'var(--ffm)' }}
                          />
                        </td>

                        {/* Line Amount (Taxable) */}
                        <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--ffm)', fontSize: 11.5 }}>
                          {fmt(rowCalc.taxable)}
                        </td>

                        {/* Remove Button */}
                        <td style={{ padding: '4px 3px', textAlign: 'center' }}>
                          {items.length > 1 && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => handleRemoveItem(it.id)}
                              style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', padding: 3 }}
                              title="Remove row (Alt+D)"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Split: Left (Tax Summary + Notes + Shortcut Hint) | Right (Charges, GST, Round Off & Payable) */}
          <div className="purchase-bottom-split">
            {/* Left Panel */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              {/* GST Tax Slab Breakdown */}
              <div style={{ border: '1px solid var(--bor)', borderRadius: 'var(--r-sm)', overflow: 'hidden', background: 'var(--surf)', minWidth: 0 }}>
                <div style={{ padding: '6px 10px', background: 'var(--surf2)', fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>GST Tax Summary ({isIgst ? 'IGST' : 'CGST + SGST'})</span>
                  <span className="num-mono">Taxable: {fmt(totals.totalTaxable)}</span>
                </div>
                <div style={{ overflowX: 'auto', width: '100%' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                    <thead>
                      <tr style={{ borderTop: '1px solid var(--bor-subtle)', color: 'var(--tx2)', fontSize: 10 }}>
                        <th style={{ padding: '5px 8px', textAlign: 'left' }}>Tax %</th>
                        <th style={{ padding: '5px 8px', textAlign: 'right' }}>Taxable Amt</th>
                        {!isIgst ? (
                          <>
                            <th style={{ padding: '5px 8px', textAlign: 'right' }}>CGST</th>
                            <th style={{ padding: '5px 8px', textAlign: 'right' }}>SGST</th>
                          </>
                        ) : (
                          <th style={{ padding: '5px 8px', textAlign: 'right' }}>IGST</th>
                        )}
                        <th style={{ padding: '5px 8px', textAlign: 'right' }}>Tax Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gstSlabEntries.length === 0 ? (
                        <tr>
                          <td colSpan={isIgst ? 4 : 5} style={{ padding: '8px', textAlign: 'center', color: 'var(--tx3)', fontSize: 11 }}>
                            Enter item rates to view slab-wise GST summary
                          </td>
                        </tr>
                      ) : (
                        gstSlabEntries.map(([slab, vals]) => (
                          <tr key={slab} style={{ borderTop: '1px solid var(--bor-subtle)', fontFamily: 'var(--ffm)' }}>
                            <td style={{ padding: '5px 8px', fontWeight: 700 }}>{slab}%</td>
                            <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fmt(vals.taxable)}</td>
                            {!isIgst ? (
                              <>
                                <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fmt(vals.cgst)}</td>
                                <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fmt(vals.sgst)}</td>
                              </>
                            ) : (
                              <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fmt(vals.igst)}</td>
                            )}
                            <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>{fmt(vals.taxValue)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <Field label="Notes / Party Remark">
                <input
                  data-nav="note"
                  className="input"
                  placeholder="Optional remarks, checked by, or LR details"
                  value={note}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setNote(e.target.value)}
                  onKeyDown={e => handleSummaryKeyDown(e, 'note')}
                />
              </Field>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--tx3)', flexWrap: 'wrap' }}>
                <Keyboard size={12} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                <span><kbd>Enter</kbd> / <kbd>Tab</kbd> Next field · <kbd>↑</kbd><kbd>↓</kbd> Row jump · <kbd>Alt+N</kbd> Add row · <kbd>Alt+D</kbd> Del row · <kbd>Ctrl+↵</kbd> Save</span>
              </div>
            </div>

            {/* Right Panel: Bill Charges & Payable Summary */}
            <div style={{ background: 'var(--surf2)', padding: '10px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
                <span style={{ color: 'var(--tx2)', fontWeight: 600 }}>Items Total ({totals.totalPcs} Pcs)</span>
                <span className="num-mono" style={{ fontWeight: 700 }}>{fmt(totals.itemsSubtotal)}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>Disc / Scheme (₹)</span>
                <input
                  data-nav="disc_scheme"
                  className="input num-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={discScheme}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setDiscScheme(e.target.value)}
                  onKeyDown={e => handleSummaryKeyDown(e, 'disc_scheme')}
                  style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>CD Amt (Cash Disc ₹)</span>
                <input
                  data-nav="cd_amt"
                  className="input num-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={cdAmt}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setCdAmt(e.target.value)}
                  onKeyDown={e => handleSummaryKeyDown(e, 'cd_amt')}
                  style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 62px 104px', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>Packing / Freight (₹)</span>
                <select
                  data-nav="packing_gst_rate"
                  className="select"
                  value={packingGstRate}
                  onChange={e => setPackingGstRate(Number(e.target.value))}
                  onKeyDown={e => handleSummaryKeyDown(e, 'packing_gst_rate')}
                  style={{ padding: '3px 4px', fontSize: 10.5 }}
                  title="GST % on Packing"
                >
                  {[0, 5, 12, 18].map(r => <option key={r} value={r}>{r}%</option>)}
                </select>
                <input
                  data-nav="packing"
                  className="input num-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={packing}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setPacking(e.target.value)}
                  onKeyDown={e => handleSummaryKeyDown(e, 'packing')}
                  style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, borderTop: '1px dashed var(--bor)' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                  GST Breakdown
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    if (!editTaxOverride) {
                      setCgstOverride(String(totals.cgstAmt));
                      setSgstOverride(String(totals.sgstAmt));
                      setIgstOverride(String(totals.igstAmt));
                    } else {
                      setCgstOverride('');
                      setSgstOverride('');
                      setIgstOverride('');
                    }
                    setEditTaxOverride(prev => !prev);
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--acc)', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                >
                  {editTaxOverride ? 'Use Auto Tax' : 'Match Bill Paisa'}
                </button>
              </div>

              {!isIgst ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>CGST Amt</span>
                    {editTaxOverride ? (
                      <input
                        data-nav="cgst_override"
                        className="input num-mono"
                        type="number"
                        step="0.01"
                        value={cgstOverride}
                        onFocus={e => e.target.select?.()}
                        onChange={e => setCgstOverride(e.target.value)}
                        onKeyDown={e => handleSummaryKeyDown(e, 'cgst_override')}
                        style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                      />
                    ) : (
                      <span className="num-mono" style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>{fmt(totals.cgstAmt)}</span>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>SGST Amt</span>
                    {editTaxOverride ? (
                      <input
                        data-nav="sgst_override"
                        className="input num-mono"
                        type="number"
                        step="0.01"
                        value={sgstOverride}
                        onFocus={e => e.target.select?.()}
                        onChange={e => setSgstOverride(e.target.value)}
                        onKeyDown={e => handleSummaryKeyDown(e, 'sgst_override')}
                        style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                      />
                    ) : (
                      <span className="num-mono" style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>{fmt(totals.sgstAmt)}</span>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>IGST Amt</span>
                  {editTaxOverride ? (
                    <input
                      data-nav="igst_override"
                      className="input num-mono"
                      type="number"
                      step="0.01"
                      value={igstOverride}
                      onFocus={e => e.target.select?.()}
                      onChange={e => setIgstOverride(e.target.value)}
                      onKeyDown={e => handleSummaryKeyDown(e, 'igst_override')}
                      style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                    />
                  ) : (
                    <span className="num-mono" style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>{fmt(totals.igstAmt)}</span>
                  )}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 68px 84px', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>TCS (%)</span>
                <input
                  data-nav="tcs_rate"
                  className="input num-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={tcsRate}
                  onFocus={e => e.target.select?.()}
                  onChange={e => setTcsRate(e.target.value)}
                  onKeyDown={e => handleSummaryKeyDown(e, 'tcs_rate')}
                  style={{ padding: '4px 5px', textAlign: 'right', fontSize: 11.5 }}
                />
                <span className="num-mono" style={{ textAlign: 'right', fontSize: 12 }}>{fmt(totals.tcsAmt)}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--tx2)' }}>
                  Round Off {roundOffManual ? '(Manual)' : '(Auto)'}
                </span>
                <input
                  data-nav="round_off"
                  className="input num-mono"
                  type="number"
                  step="0.01"
                  value={roundOffManual ? roundOffValue : totals.roundOff}
                  onFocus={e => e.target.select?.()}
                  onChange={e => {
                    const v = e.target.value;
                    if (v === '') {
                      setRoundOffManual(false);
                      setRoundOffValue('');
                    } else {
                      setRoundOffManual(true);
                      setRoundOffValue(v);
                    }
                  }}
                  onKeyDown={e => handleSummaryKeyDown(e, 'round_off')}
                  style={{ padding: '4px 6px', textAlign: 'right', fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, marginTop: 4, borderTop: '1.5px solid var(--bor)', gap: 8 }}>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)' }}>
                    Grand Total (Payable)
                  </span>
                  <div style={{ fontSize: 11, color: 'var(--tx3)' }}>
                    {paymentMethod === 'credit' ? 'Posted to Supplier Khata' : `Settled via ${paymentMethod.toUpperCase()}`}
                  </div>
                </div>
                <div className="num-mono" style={{ fontSize: 22, fontWeight: 600, color: paymentMethod === 'credit' ? 'var(--red)' : 'var(--acc)' }}>
                  {fmt(totals.grandTotal)}
                </div>
              </div>
            </div>
          </div>
        </ModalBody>

        {/* Global Datalists */}
        <datalist id="vendor-datalist-global">
          {(vendors || []).map(v => <option key={v.id} value={v.name} />)}
        </datalist>

        <datalist id="inv-items-global-datalist">
          {(inventory || []).map(i => (
            <option key={i.id} value={i.name}>
              {i.make ? `${i.name} (${i.make})` : i.name}
            </option>
          ))}
        </datalist>

        <datalist id="purchase-category-datalist">
          {categoryOptions.map(c => <option key={c} value={c} />)}
        </datalist>

        <datalist id="purchase-make-datalist">
          {makeOptions.map(m => <option key={m} value={m} />)}
        </datalist>

        {/* Modal Footer */}
        <ModalFooter>
          <Btn v="ghost" sz="md" tabIndex={-1} onClick={handleSafeClose}>
            Cancel
          </Btn>
          <Btn
            data-nav="save_btn"
            v="pri"
            sz="md"
            type="button"
            onClick={submitPurchase}
            disabled={isSubmitting}
            icon={<Check size={14} />}
            style={{
              fontWeight: 800,
              background: paymentMethod === 'credit' ? 'var(--red)' : 'var(--acc)',
              borderColor: paymentMethod === 'credit' ? 'var(--red)' : 'var(--acc)'
            }}
          >
            {isSubmitting ? 'Recording Bill & Updating Stock…' : paymentMethod === 'credit' ? 'Save Purchase Bill (Credit)' : 'Save Purchase Bill (Settled)'}
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
