import { create } from 'zustand';
import { uid, today, getFY, r2, buildTotals, normalizePhone, isValidMobile } from '../engine/calc.js';
import { resolveFirmTaxProfile } from '../engine/gst.js';
import {
  INVOICE_STATES,
  INVOICE_TRANSITIONS,
  canTransitionInvoice,
  CHECKOUT_STATES,
  evaluateCreditState,
} from '../engine/machines/index.js';
import { saveLocal, loadLocal, LS, saveFirmsList, loadFirmsList, deleteFirmStorage, ACTIVE_FIRM_KEY, DATA_FIELDS } from '../lib/storage.js';
import { supabaseInit, supabaseOnAuth, supabasePush, supabasePull,
  supabaseSignIn, supabaseSignUp, supabaseGoogleIn, supabaseSignOut } from '../lib/supabase.js';
import { DARK_KEY, QUICK_KEY, SYNC_TS_KEY, DRAFT_KEY, getBusinessType } from '../lib/constants.js';

/* ── Factories ──────────────────────────────────────────────── */
export const blankFirm = () => ({
  firm_name:'', gstin:'', address:'', state:'', phone:'', email:'', website:'',
  bank_name:'', account_no:'', ifsc:'', upi_id:'', gst_registered:false,
  gst_scheme:'regular', composition_category:'trader',
  business_nature:'retail', billing_type:'retail', inv_prefix:'POS',
  default_gst_rate:18, default_notes:'', default_tnc:'', logo:'', qr_code_image:'', digital_sign:'',
});

export const blankItem = (priceMode = 'incl') => ({
  id: uid(), name: '', make: '', qty: 1, rate: '', mrp: '', purchase_rate: '', price_mode: priceMode, item_type: 'product',
  category: '', gst_rate: 18, hsn: '', discount: '', description: '',
  stock: '', unit: 'pcs', party_prices: [], custom_fields: [], online_store: false,
  barcode: '', low_stock_alert: 5, godown: 'Main', batches: [],
});

export const blankInv = () => ({
  id: uid(), invoice_no: '', date: today(), due_date: '',
  customer_name: '', customer_phone: '', customer_id: '',
  customer_gstin: '', customer_address: '', ship_to: '', place_of_supply: '',
  doc_type: 'invoice', payment_method: 'cash', status: 'paid',
  is_igst: false, inv_with_gst: true, price_mode: 'incl',
  items: [blankItem('incl')],
  notes: '', po_number: '', order_id: '',
  inv_discount: '', inv_discount_type: 'pct',
  extra_charges: '', extra_charges_label: 'Freight',
  tcs_rate: '', round_off: false,
  total: 0, total_taxable: 0, gst_amount: 0,
  irn: '', ack_no: '', ewb_no: '',
});

/* ── Store ──────────────────────────────────────────────────── */
let _saveQueue = Promise.resolve();

export const useStore = create((set, get) => ({
  /* Navigation */
  mode:'invoice', tab:'list', bizTab:'dash',
  gstTab:'gstr1', acTab:'daybook', fyFilter:'all',

  /* Auth */
  auth:{ user:null, loading:true, offline:false, syncStatus:'idle', isGuest:false },

  /* Preferences */
  dark:        LS.get(DARK_KEY, false),
  invQuickMode:LS.get(QUICK_KEY, false),
  checkoutState: CHECKOUT_STATES.PRISTINE,

  /* Data */
  firms:[],
  activeFirmId: LS.get(ACTIVE_FIRM_KEY, 'default'),
  firm:null, customers:[], vendors:[], invoices:[], purchases:[],
  expenses:[], personal_expenses:[], personal_budget:35000, family_members:[], personal_recurring:[], payments:[], payments_out:[], inventory:[], inv_counters:{},
  inv_categories:[], credit_notes:[], audit_log:[],
  opening_balances:{}, purchase_orders:[], staff_roles:[],
  manual_journals:[], bank_recon:[], accounts_chart:[],
  godowns:['Main'], payroll:[], attendance:[], bank_accounts:[],

  /* UI ephemeral */
  invForm:null, viewInv:null, invSearch:'', invFilter:'all',
  purchaseModalOpen:false, shortcutsModalOpen:false,
  cnForm:null, batchItemId:null, batchForm:null,
  bankForm:null, mjForm:null, importPreview:null,
  gdwFilter:'', drillLedger:null, cdnrSubTab:'cn',
  payMonth:new Date().toISOString().slice(0,7), payTab:'summary',
  gstr2bData:null, gstr2bResults:null, gstr2bFilter:'all',
  _profileId:'default',

  /* ── Actions ─────────────────────────────────────────────── */
  patch: p => set(typeof p==='function'?p:()=>p),

  setDark: v => { set({dark:v}); LS.set(DARK_KEY,v); document.documentElement.classList.toggle('dark',v); },
  toggleQuick: () => set(s => { const v=!s.invQuickMode; LS.set(QUICK_KEY,v); return {invQuickMode:v}; }),
  setMode: m => set({mode:m, tab:'list'}),
  newInv: () => {
    const s = get();
    const bType = getBusinessType(s.firm?.business_nature);
    const taxProfile = resolveFirmTaxProfile(s.firm);
    const isComposition = taxProfile.isComposition || bType.isComposition;
    const isRegistered = taxProfile.isRegistered;
    const invWithGst = taxProfile.isRegular;
    const docType = isComposition || !isRegistered ? 'bill_of_supply' : 'invoice';
    const priceMode = s.firm?.price_mode || bType.priceMode || 'incl';

    const fresh = {
      ...blankInv(),
      inv_with_gst: invWithGst,
      doc_type: docType,
      price_mode: priceMode,
      items: [{ ...blankItem(priceMode), price_mode: priceMode }]
    };
    set({ invForm: fresh, tab: 'create', viewInv: null });
  },

  auditLog(action, entity, id, meta={}) {
    set(s=>({
      audit_log:[{ts:new Date().toISOString(),user:s.auth.user?.email||'local',action,entity,id,...meta},...(s.audit_log||[])].slice(0,500)
    }));
  },

  /* ── Persistence ─────────────────────────────────────────── */
  save() {
    _saveQueue = _saveQueue.then(async () => {
      const s = get();
      const activeId = s.activeFirmId || 'default';

      // Synchronize firms list if firm details have changed
      let updatedFirms = s.firms || [];
      if (s.firm) {
        let found = false;
        updatedFirms = updatedFirms.map(f => {
          if (f.id === activeId) {
            found = true;
            return {
              ...f,
              name: s.firm.firm_name || f.name,
              gstin: s.firm.gstin || f.gstin || '',
              phone: s.firm.phone || f.phone || '',
              email: s.firm.email || f.email || '',
              state: s.firm.state || f.state || '',
              business_nature: s.firm.business_nature || f.business_nature || 'retail',
              details: { ...s.firm }
            };
          }
          return f;
        });
        if (!found && s.firm.firm_name) {
          updatedFirms.push({
            id: activeId,
            name: s.firm.firm_name,
            gstin: s.firm.gstin || '',
            phone: s.firm.phone || '',
            email: s.firm.email || '',
            state: s.firm.state || '',
            business_nature: s.firm.business_nature || 'retail',
            is_default: updatedFirms.length === 0,
            created_at: new Date().toISOString(),
            details: { ...s.firm }
          });
        }
        set({ firms: updatedFirms });
        await saveFirmsList(updatedFirms);
      }

      const blob = await saveLocal(s, activeId);
      if (s.auth.user && navigator.onLine && !s.auth.offline) {
        set(st=>({auth:{...st.auth,syncStatus:'syncing'}}));
        const ok = await supabasePush(s.auth.user.id, blob, new Date().toISOString());
        set(st=>({auth:{...st.auth,syncStatus:ok?'ok':'err'}}));
        if(ok) LS.set(SYNC_TS_KEY, new Date().toISOString());
      }
    }).catch(err => {
      console.error('[Store] Atomic save failed:', err);
    });
    return _saveQueue;
  },

  async load(profileId) {
    let firmsList = await loadFirmsList();
    const targetId = profileId || LS.get(ACTIVE_FIRM_KEY, 'default');
    const data = await loadLocal(targetId);

    // Backward compatibility & initialization
    if (!firmsList || firmsList.length === 0) {
      if (data?.firm) {
        const defaultFirm = {
          id: targetId,
          name: data.firm.firm_name || 'My Business',
          gstin: data.firm.gstin || '',
          phone: data.firm.phone || '',
          email: data.firm.email || '',
          state: data.firm.state || '',
          business_nature: data.firm.business_nature || 'retail',
          is_default: true,
          created_at: new Date().toISOString(),
          details: { ...data.firm }
        };
        firmsList = [defaultFirm];
        await saveFirmsList(firmsList);
      } else {
        const blank = blankFirm();
        const defaultFirm = {
          id: targetId,
          name: 'My Business',
          gstin: '',
          phone: '',
          email: '',
          state: '',
          business_nature: 'retail',
          is_default: true,
          created_at: new Date().toISOString(),
          details: { ...blank, firm_name: 'My Business' }
        };
        firmsList = [defaultFirm];
        await saveFirmsList(firmsList);
      }
    }

    const matchedFirm = firmsList.find(f => f.id === targetId) || firmsList[0];
    const resolvedId = matchedFirm ? matchedFirm.id : targetId;
    LS.set(ACTIVE_FIRM_KEY, resolvedId);

    if (data) {
      let rawCustomers = data.customers || [];
      let loadedInvoices = (data.invoices || []).map(inv => {
        const cleanPhone = normalizePhone(inv.customer_phone);
        if (cleanPhone && isValidMobile(cleanPhone)) {
          return {
            ...inv,
            customer_phone: cleanPhone,
            customer_id: inv.customer_id === `cust_${cleanPhone}` ? inv.customer_id : `cust_${cleanPhone}`
          };
        }
        return inv;
      });

      // Map to merge duplicate customers by unique mobile number
      const customerMap = new Map();
      const oldIdToCanonicalId = new Map();

      // First pass: register or merge existing customers
      rawCustomers.forEach(c => {
        const cleanPhone = normalizePhone(c.phone);
        const isMobile = isValidMobile(cleanPhone);
        const canonicalId = isMobile ? `cust_${cleanPhone}` : (c.id || ('cust_' + uid()));
        if (c.id) oldIdToCanonicalId.set(c.id, canonicalId);

        const key = isMobile ? cleanPhone : canonicalId;
        if (!customerMap.has(key)) {
          customerMap.set(key, {
            ...c,
            id: canonicalId,
            phone: cleanPhone || c.phone || '',
            name: (c.name || '').trim(),
            address: c.address || '',
            gstin: c.gstin || '',
            notes: c.notes || '',
            opening_outstanding: Number(c.opening_outstanding || 0),
            outstanding: Number(c.outstanding || 0),
            credit_limit: Number(c.credit_limit || 0),
            created_at: c.created_at || new Date().toISOString()
          });
        } else {
          // Merge duplicate customer profile
          const existing = customerMap.get(key);
          const betterName = (!existing.name || existing.name.length < (c.name || '').trim().length) ? (c.name || '').trim() : existing.name;
          customerMap.set(key, {
            ...existing,
            name: betterName,
            address: existing.address || c.address || '',
            gstin: existing.gstin || c.gstin || '',
            notes: [existing.notes, c.notes].filter(Boolean).join('; '),
            opening_outstanding: r2(existing.opening_outstanding + Number(c.opening_outstanding || 0)),
            outstanding: r2(existing.outstanding + Number(c.outstanding || 0)),
            credit_limit: Math.max(existing.credit_limit, Number(c.credit_limit || 0))
          });
        }
      });

      // Second pass: Auto-register missing customers who exist in invoices
      loadedInvoices.forEach(inv => {
        const cName = inv.customer_name?.trim();
        if (cName && !['walk-in', 'walk-in customer'].includes(cName.toLowerCase())) {
          const cleanPhone = normalizePhone(inv.customer_phone);
          const isMobile = isValidMobile(cleanPhone);
          const key = isMobile ? cleanPhone : (inv.customer_id || null);

          let found = false;
          if (key && customerMap.has(key)) {
            found = true;
          } else {
            for (const cust of customerMap.values()) {
              if (cust.name && cust.name.toLowerCase().trim() === cName.toLowerCase()) {
                found = true;
                break;
              }
            }
          }

          if (!found) {
            const canonicalId = isMobile ? `cust_${cleanPhone}` : (inv.customer_id || ('cust_' + uid()));
            const custKey = isMobile ? cleanPhone : canonicalId;
            customerMap.set(custKey, {
              id: canonicalId,
              name: cName,
              phone: cleanPhone || inv.customer_phone || '',
              gstin: inv.customer_gstin || '',
              address: inv.customer_address || '',
              outstanding: 0,
              opening_outstanding: 0,
              credit_limit: 0,
              created_at: inv.saved_at || new Date().toISOString()
            });
          }
        }
      });

      let loadedCustomers = Array.from(customerMap.values());

      // Update invoice customer_ids to canonical IDs if they were merged
      loadedInvoices = loadedInvoices.map(inv => {
        const cleanPhone = normalizePhone(inv.customer_phone);
        if (cleanPhone && isValidMobile(cleanPhone)) {
          return { ...inv, customer_id: `cust_${cleanPhone}`, customer_phone: cleanPhone };
        }
        if (inv.customer_id && oldIdToCanonicalId.has(inv.customer_id)) {
          return { ...inv, customer_id: oldIdToCanonicalId.get(inv.customer_id) };
        }
        return inv;
      });

      // Update payment customer_ids
      let loadedPayments = (data.payments || []).map(p => {
        if (p.customer_id && oldIdToCanonicalId.has(p.customer_id)) {
          return { ...p, customer_id: oldIdToCanonicalId.get(p.customer_id) };
        }
        return p;
      });

      // Synchronize customer outstandings with active invoice dues via fast O(N+M) single-pass index
      const duesByCustId = new Map();
      const duesByPhone = new Map();
      const duesByName = new Map();

      loadedInvoices.forEach(i => {
        if (i.status === 'void' || i.status === 'paid') return;
        const due = Math.max(0, Number(i.total || 0) - Number(i.paid_amount || 0));
        if (due <= 0) return;

        if (i.customer_id) {
          duesByCustId.set(i.customer_id, (duesByCustId.get(i.customer_id) || 0) + due);
        }
        const cleanInvP = normalizePhone(i.customer_phone);
        if (cleanInvP) {
          duesByPhone.set(cleanInvP, (duesByPhone.get(cleanInvP) || 0) + due);
        }
        const cName = (i.customer_name || '').toLowerCase().trim();
        if (cName && !['walk-in', 'walk-in customer'].includes(cName)) {
          duesByName.set(cName, (duesByName.get(cName) || 0) + due);
        }
      });

      loadedCustomers = loadedCustomers.map(c => {
        const cleanPhone = normalizePhone(c.phone);
        const nameKey = (c.name || '').toLowerCase().trim();
        let invDues = 0;
        if (c.id && duesByCustId.has(c.id)) {
          invDues = duesByCustId.get(c.id);
        } else if (cleanPhone && duesByPhone.has(cleanPhone)) {
          invDues = duesByPhone.get(cleanPhone);
        } else if (nameKey && duesByName.has(nameKey)) {
          invDues = duesByName.get(nameKey);
        }

        const op = Number(c.opening_outstanding || 0);
        return {
          ...c,
          outstanding: r2(invDues + op)
        };
      });

      set({
        firms: firmsList,
        activeFirmId: resolvedId,
        firm: data.firm || matchedFirm?.details || null,
        customers: loadedCustomers,
        vendors: data.vendors || [],
        invoices: loadedInvoices,
        purchases: data.purchases || [],
        expenses: data.expenses || [],
        personal_expenses: data.personal_expenses || [],
        personal_budget: typeof data.personal_budget === 'number' ? data.personal_budget : 35000,
        family_members: data.family_members || [],
        personal_recurring: data.personal_recurring || [],
        payments: loadedPayments,
        payments_out: data.payments_out || [],
        inventory: data.inventory || [],
        inv_counters: data.inv_counters || {},
        inv_categories: data.inv_categories || [],
        credit_notes: data.credit_notes || [],
        audit_log: data.audit_log || [],
        opening_balances: data.opening_balances || {},
        purchase_orders: data.purchase_orders || [],
        staff_roles: data.staff_roles || [],
        manual_journals: data.manual_journals || [],
        bank_recon: data.bank_recon || [],
        accounts_chart: data.accounts_chart || [],
        godowns: data.godowns || ['Main'],
        payroll: data.payroll || [],
        attendance: data.attendance || [],
        bank_accounts: data.bank_accounts || [],
        _profileId: resolvedId,
      });
    } else {
      set({
        firms: firmsList,
        activeFirmId: resolvedId,
        firm: matchedFirm?.details || null,
        customers: [], vendors: [], invoices: [], purchases: [], expenses: [], personal_expenses: [], personal_budget: 35000, family_members: [], personal_recurring: [], payments: [], payments_out: [],
        inventory: [], inv_counters: {}, inv_categories: [], credit_notes: [],
        audit_log: [], opening_balances: {}, purchase_orders: [], staff_roles: [],
        manual_journals: [], bank_recon: [], accounts_chart: [],
        godowns: ['Main'], payroll: [], attendance: [], bank_accounts: [],
        _profileId: resolvedId,
      });
    }
    return !!data;
  },

  /* ── Multi-Firm / Business Profile Actions ────────────────── */
  async updateFirm(newDetails) {
    const s = get();
    const targetNature = newDetails.business_nature || s.firm?.business_nature || 'retail';
    const bType = getBusinessType(targetNature);
    const natureChanged = newDetails.business_nature && newDetails.business_nature !== s.firm?.business_nature;
    const isComp = newDetails.gst_scheme === 'composition' || bType.isComposition || targetNature === 'composition';

    const updatedFirm = {
      ...(s.firm || blankFirm()),
      ...newDetails,
      business_nature: targetNature,
      gst_scheme: isComp ? 'composition' : (newDetails.gst_scheme || (newDetails.gst_registered ? 'regular' : 'unregistered')),
      composition_category: newDetails.composition_category || s.firm?.composition_category || 'trader',
      inv_prefix: newDetails.inv_prefix || (natureChanged ? bType.defaultPrefix : (s.firm?.inv_prefix || bType.defaultPrefix)),
      gst_registered: isComp ? true : (newDetails.gst_registered !== undefined ? newDetails.gst_registered : (s.firm?.gst_registered ?? false))
    };
    const updatedFirms = (s.firms || []).map(f => {
      if (f.id === s.activeFirmId) {
        return {
          ...f,
          name: updatedFirm.firm_name || f.name,
          gstin: updatedFirm.gstin || '',
          phone: updatedFirm.phone || '',
          email: updatedFirm.email || '',
          state: updatedFirm.state || '',
          business_nature: updatedFirm.business_nature || 'retail',
          details: updatedFirm,
        };
      }
      return f;
    });
    set({ firm: updatedFirm, firms: updatedFirms });
    await saveFirmsList(updatedFirms);
    await get().save();
    get().auditLog('update', 'firm', s.activeFirmId, { name: updatedFirm.firm_name, business_nature: targetNature });
    return { ok: true };
  },

  async switchFirm(firmId) {
    const s = get();
    if (firmId === s.activeFirmId) return;
    await get().save();
    LS.set(ACTIVE_FIRM_KEY, firmId);
    await get().load(firmId);
    set({ invForm: null, viewInv: null });
    get().auditLog('switch', 'firm', firmId);
  },

  async createFirm(firmData) {
    const s = get();
    const newId = 'firm_' + uid();
    const targetNature = firmData.business_nature || 'retail';
    const bType = getBusinessType(targetNature);
    const isComp = firmData.gst_scheme === 'composition' || bType.isComposition || targetNature === 'composition';
    const newFirmObj = {
      ...blankFirm(),
      firm_name: firmData.firm_name || 'New Business',
      business_nature: targetNature,
      gst_scheme: isComp ? 'composition' : (firmData.gst_scheme || (firmData.gst_registered ? 'regular' : 'unregistered')),
      composition_category: firmData.composition_category || 'trader',
      inv_prefix: firmData.inv_prefix || bType.defaultPrefix,
      ...firmData,
      gst_registered: isComp ? true : (firmData.gst_registered || false)
    };
    const newFirmSummary = {
      id: newId,
      name: newFirmObj.firm_name,
      gstin: newFirmObj.gstin || '',
      phone: newFirmObj.phone || '',
      email: newFirmObj.email || '',
      state: newFirmObj.state || '',
      business_nature: newFirmObj.business_nature || 'retail',
      is_default: (s.firms || []).length === 0,
      created_at: new Date().toISOString(),
      details: newFirmObj,
    };
    const updatedFirms = [...(s.firms || []), newFirmSummary];
    await saveFirmsList(updatedFirms);

    const blankState = {
      firm: newFirmObj,
      customers: [], invoices: [], purchases: [], sales: [],
      expenses: [], personal_expenses: [], personal_budget: 35000, family_members: [], personal_recurring: [], payments: [], inventory: [], inv_counters: {},
      inv_categories: [], credit_notes: [],
      audit_log: [{
        ts: new Date().toISOString(),
        user: s.auth.user?.email || 'local',
        action: 'create',
        entity: 'firm',
        id: newId,
        name: newFirmObj.firm_name
      }],
      opening_balances: {}, purchase_orders: [], staff_roles: [],
      manual_journals: [], bank_recon: [], accounts_chart: [],
      godowns: ['Main'], payroll: [], attendance: [], bank_accounts: []
    };
    await saveLocal(blankState, newId);

    LS.set(ACTIVE_FIRM_KEY, newId);
    set({
      firms: updatedFirms,
      activeFirmId: newId,
      _profileId: newId,
      ...blankState,
      invForm: null,
      viewInv: null,
    });
    return { ok: true, id: newId };
  },

  async deleteFirm(firmId) {
    const s = get();
    if ((s.firms || []).length <= 1) {
      return { error: 'Cannot delete the only registered business.' };
    }
    if (firmId === s.activeFirmId) {
      return { error: 'Please switch to another business before deleting this one.' };
    }
    const updatedFirms = (s.firms || []).filter(f => f.id !== firmId);
    await saveFirmsList(updatedFirms);
    await deleteFirmStorage(firmId);
    set({ firms: updatedFirms });
    get().auditLog('delete', 'firm', firmId);
    return { ok: true };
  },

  async initCloud() {
    const ok = supabaseInit();
    if (!ok) { set(s=>({auth:{...s.auth,loading:false,offline:true}})); return; }

    let resolved = false;
    const timeout = setTimeout(() => {
      if (!resolved) set(s=>({auth:{...s.auth,loading:false,offline:true}}));
    }, 5000);

    supabaseOnAuth(async user => {
      resolved = true;
      clearTimeout(timeout);
      set(s=>({auth:{...s.auth,user,loading:false}}));
      if (user) {
        const remote = await supabasePull(user.id);
        if (remote?.blob) {
          const localTs  = LS.get(SYNC_TS_KEY);
          if (!localTs || (remote.ts && remote.ts > localTs)) {
            try {
              const data = JSON.parse(remote.blob);
              get().load._mergeRemote?.(data);
              set({ firm:data.firm, customers:data.customers||[], invoices:data.invoices||[],
                purchases:data.purchases||[], expenses:data.expenses||[], personal_expenses:data.personal_expenses||[], personal_budget:data.personal_budget||35000, family_members:data.family_members||[], personal_recurring:data.personal_recurring||[], payments:data.payments||[],
                inventory:data.inventory||[], credit_notes:data.credit_notes||[],
                opening_balances:data.opening_balances||{}, purchase_orders:data.purchase_orders||[],
                staff_roles:data.staff_roles||[], manual_journals:data.manual_journals||[],
                bank_recon:data.bank_recon||[], godowns:data.godowns||['Main'],
                payroll:data.payroll||[], attendance:data.attendance||[],
                bank_accounts:data.bank_accounts||[],
              });
              LS.set(SYNC_TS_KEY, remote.ts || new Date().toISOString());
            } catch {}
          }
        }
      }
    });
  },

  goOffline: () => set(s=>({auth:{...s.auth,loading:false,offline:true,isGuest:true}})),

  signIn:     (e,p) => supabaseSignIn(e,p),
  signUp:     (e,p) => supabaseSignUp(e,p),
  googleIn:   ()    => supabaseGoogleIn(),
  signOut:    ()    => { supabaseSignOut(); set(s=>({auth:{...s.auth,user:null,isGuest:false}})); },

  /* Draft */
  saveDraft() { const f=get().invForm; if(f) try{localStorage.setItem(DRAFT_KEY,JSON.stringify(f));}catch{} },
  loadDraft() {
    try { const r=localStorage.getItem(DRAFT_KEY); if(r){set({invForm:JSON.parse(r)});return true;} } catch {}
    return false;
  },
  clearDraft() { try{localStorage.removeItem(DRAFT_KEY);}catch{} },

  /* Invoice numbering with collision avoidance */
  nextInvNo(date) {
    const s = get();
    const bType = getBusinessType(s.firm?.business_nature);
    const prefix = s.firm?.inv_prefix || bType.defaultPrefix || 'INV';
    const d = new Date((date || today()) + 'T00:00:00');
    const yy = String(d.getFullYear()).slice(2), mm = String(d.getMonth() + 1).padStart(2, '0');
    const fy = getFY(date || today());
    let count = (s.inv_counters[fy] || 0) + 1;
    let candidate = `${prefix}/${yy}-${mm}/${String(count).padStart(3, '0')}`;

    // Strictly ensure candidate invoice number does not already exist in database
    const existingNos = new Set((s.invoices || []).map(i => i.invoice_no));
    while (existingNos.has(candidate)) {
      count++;
      candidate = `${prefix}/${yy}-${mm}/${String(count).padStart(3, '0')}`;
    }
    return { no: candidate, count, fy };
  },

  /* ── Save Invoice (Guarded State Transition) ───────────── */
  async saveInvoice(andNew=false) {
    const s = get();
    if (s.checkoutState === CHECKOUT_STATES.AUTHORIZING) {
      return { error: 'Invoice authorization is already in progress' };
    }

    const f = s.invForm;
    if (!f?.customer_name?.trim()) return {error:'Customer name required'};
    const items = (f.items||[]).filter(it=>it.name?.trim()&&Number(it.rate)>0);
    if (!items.length) return {error:'Add at least one item with rate'};

    // Credit limit check via state machine
    if (f.payment_method==='credit' && f.customer_id) {
      const cust = s.customers.find(c=>c.id===f.customer_id);
      if (cust?.credit_limit > 0) {
        const creditEval = evaluateCreditState(cust, f.total || 0);
        if (creditEval.state === 'BREACHED') {
          const go = window.confirm(
            `⚠️ Credit limit exceeded for ${cust.name}.\n` +
            `Assigned Ceiling: ₹${creditEval.creditLimit.toLocaleString('en-IN')}\n` +
            `Simulated Dues: ₹${creditEval.simulatedOutstanding.toLocaleString('en-IN')} (Over by ₹${creditEval.excessAmount.toLocaleString('en-IN')})\n\n` +
            `Authorize anyway?`
          );
          if (!go) return { error: 'cancelled' };
        }
      }
    }

    set({ checkoutState: CHECKOUT_STATES.AUTHORIZING });

    try {
      const {no,count,fy} = get().nextInvNo(f.date);
      const taxProfile = resolveFirmTaxProfile(s.firm);
      const isReg = taxProfile.isRegistered;
      const isComposition = taxProfile.isComposition;
      const effectiveWithGst = taxProfile.isRegular && f.inv_with_gst !== false;
      const billPriceMode = f.price_mode || s.firm?.price_mode || 'incl';
      const itemsWithMode = items.map(it => ({ ...it, price_mode: it.price_mode || billPriceMode }));
      const t = buildTotals(itemsWithMode, effectiveWithGst, f.is_igst, {
        inv_discount: f.inv_discount,
        inv_discount_type: f.inv_discount_type,
        extra_charges: f.extra_charges,
        tcs_rate: f.tcs_rate,
        price_mode: billPriceMode,
      });

      let initialStatus = INVOICE_STATES.PAID;
      let initialPaid = t.grandTotal;

      if (f.payment_method === 'credit') {
        const adv = Number(f.paid_amount || 0);
        if (adv > 0 && adv < t.grandTotal) {
          initialStatus = INVOICE_STATES.PARTIAL;
          initialPaid = adv;
        } else if (adv >= t.grandTotal) {
          initialStatus = INVOICE_STATES.PAID;
          initialPaid = t.grandTotal;
        } else {
          initialStatus = INVOICE_STATES.UNPAID;
          initialPaid = 0;
        }
      }

      // 1. Resolve or auto-register customer master profile
      let updatedCustomers = [...(s.customers || [])];
      const cleanPhone = normalizePhone(f.customer_phone);
      const isMobile = isValidMobile(cleanPhone);
      const canonicalCustId = isMobile ? `cust_${cleanPhone}` : (f.customer_id || null);

      let targetCust = updatedCustomers.find(c => 
        (isMobile && (c.id === canonicalCustId || (c.phone && normalizePhone(c.phone) === cleanPhone))) ||
        (f.customer_id && c.id === f.customer_id) || 
        (c.name && f.customer_name && c.name.toLowerCase().trim() === f.customer_name.toLowerCase().trim())
      );

      const isWalkIn = !f.customer_name?.trim() || 
        f.customer_name.toLowerCase().trim() === 'walk-in' || 
        f.customer_name.toLowerCase().trim() === 'walk-in customer';

      if (!targetCust && !isWalkIn) {
        targetCust = {
          id: canonicalCustId || ('cust_' + uid()),
          name: f.customer_name.trim(),
          phone: cleanPhone || f.customer_phone || '',
          gstin: f.customer_gstin || '',
          address: f.customer_address || '',
          outstanding: 0,
          opening_outstanding: 0,
          credit_limit: 0,
          created_at: new Date().toISOString()
        };
        updatedCustomers.push(targetCust);
      } else if (targetCust) {
        updatedCustomers = updatedCustomers.map(c => {
          if (c.id === targetCust.id) {
            return {
              ...c,
              id: isMobile ? canonicalCustId : c.id,
              phone: cleanPhone || c.phone || '',
              gstin: f.customer_gstin || c.gstin || '',
              address: f.customer_address || c.address || '',
            };
          }
          return c;
        });
        if (isMobile) targetCust.id = canonicalCustId;
      }

      const netCreditDue = r2(Math.max(0, t.grandTotal - initialPaid));
      if (targetCust && (f.payment_method === 'credit' || netCreditDue > 0)) {
        updatedCustomers = updatedCustomers.map(c => {
          if (c.id === targetCust.id) {
            return { ...c, outstanding: r2((Number(c.outstanding) || 0) + netCreditDue) };
          }
          return c;
        });
      }

      const inv = {
        ...f,
        customer_id: targetCust?.id || canonicalCustId || f.customer_id || '',
        customer_name: targetCust?.name || f.customer_name,
        customer_phone: cleanPhone || f.customer_phone || '',
        doc_type: isComposition || !isReg ? 'bill_of_supply' : (f.doc_type || 'invoice'),
        is_composition: isComposition,
        inv_with_gst: effectiveWithGst,
        price_mode: billPriceMode,
        invoice_no: no,
        items: itemsWithMode,
        fy,
        total: t.grandTotal,
        total_taxable: t.totalTaxable,
        gst_amount: t.totalGST,
        round_off: t.roundOff,
        status: initialStatus,
        paid_amount: initialPaid,
        saved_at: new Date().toISOString(),
      };

      // Record advance payment in payments if credit sale had partial advance
      let updatedPayments = s.payments || [];
      if (f.payment_method === 'credit' && initialPaid > 0) {
        updatedPayments = [
          {
            id: 'pay_' + uid(),
            customer_id: targetCust?.id || canonicalCustId || f.customer_id || '',
            customer_name: targetCust?.name || f.customer_name || 'Walk-in',
            customer_phone: cleanPhone || f.customer_phone || '',
            invoice_id: inv.id,
            invoice_no: no,
            amount: initialPaid,
            method: 'cash',
            note: 'Advance payment on bill creation',
            date: f.date || today(),
            created_at: new Date().toISOString(),
          },
          ...updatedPayments,
        ];
      }

      // 2. Deduct inventory stock for line items
      let updatedInventory = s.inventory || [];
      items.forEach(it => {
        const idx = updatedInventory.findIndex(x => x.name?.toLowerCase() === it.name?.toLowerCase() || x.id === it.id);
        if (idx >= 0) {
          const current = updatedInventory[idx];
          const updatedStock = Math.max(0, (Number(current.stock) || 0) - Number(it.qty || 1));
          updatedInventory = updatedInventory.map((x, i) => i === idx ? { ...x, stock: updatedStock, qty: updatedStock } : x);
        }
      });

      set(st => ({
        invoices: [inv, ...st.invoices],
        customers: updatedCustomers,
        inventory: updatedInventory,
        payments: updatedPayments,
        inv_counters: { ...st.inv_counters, [fy]: count },
        invForm: andNew ? blankInv() : inv,
        tab: andNew ? 'create' : 'list',
        viewInv: andNew ? null : inv,
        checkoutState: andNew ? CHECKOUT_STATES.PRISTINE : CHECKOUT_STATES.SUCCESS,
      }));

      get().auditLog('create', 'invoice', inv.id, { invoice_no: no, customer_name: f.customer_name, amount: t.grandTotal, status: initialStatus });
      get().clearDraft();
      await get().save();
      return { ok: true, inv };
    } catch (err) {
      set({ checkoutState: CHECKOUT_STATES.ERROR });
      return { error: err.message || 'Failed to save invoice' };
    }
  },

  /* ── Transition Invoice (Explicit State Machine Engine) ──── */
  async transitionInvoice(invoiceId, action, payload = {}) {
    const s = get();
    const inv = (s.invoices || []).find(i => i.id === invoiceId);
    if (!inv) return { error: `Invoice "${invoiceId}" not found.` };

    if (!canTransitionInvoice(inv.status, action)) {
      return { error: `Illegal transition: Cannot perform "${action}" on invoice currently in state "${inv.status}".` };
    }

    let newStatus = inv.status;
    let updatedCustomers = s.customers || [];
    let updatedInventory = s.inventory || [];
    let updatedPayments = s.payments || [];
    let auditNote = '';
    const cleanInvPhone = normalizePhone(inv.customer_phone);

    if (action === INVOICE_TRANSITIONS.MARK_PAID) {
      newStatus = INVOICE_STATES.PAID;
      const unpaidDue = r2(Math.max(0, Number(inv.total || 0) - Number(inv.paid_amount || 0)));

      // Reconcile customer ledger if this had an outstanding balance
      if (unpaidDue > 0) {
        updatedCustomers = updatedCustomers.map(c => {
          const isMatch = (inv.customer_id && c.id === inv.customer_id) ||
            (cleanInvPhone && c.phone && normalizePhone(c.phone) === cleanInvPhone) ||
            (c.name && inv.customer_name && c.name.toLowerCase().trim() === inv.customer_name.toLowerCase().trim());
          if (isMatch) {
            const currentDebt = Number(c.outstanding) || 0;
            return { ...c, outstanding: Math.max(0, r2(currentDebt - unpaidDue)) };
          }
          return c;
        });
      }

      // Record clearance entry in payments
      updatedPayments = [
        {
          id: 'pay_' + uid(),
          customer_id: inv.customer_id || '',
          customer_name: inv.customer_name || 'Walk-in',
          customer_phone: cleanInvPhone || inv.customer_phone || '',
          invoice_id: inv.id,
          invoice_no: inv.invoice_no,
          amount: unpaidDue > 0 ? unpaidDue : Number(inv.total || 0),
          method: payload.payment_method || 'cash',
          date: today(),
          created_at: new Date().toISOString(),
        },
        ...updatedPayments,
      ];
      auditNote = `Cleared invoice #${inv.invoice_no} in full via ${payload.payment_method || 'cash'}`;
    } else if (action === INVOICE_TRANSITIONS.VOID) {
      newStatus = INVOICE_STATES.VOID;

      // Replenish inventory stock
      (inv.items || []).forEach(line => {
        const idx = updatedInventory.findIndex(x => x.name?.toLowerCase() === line.name?.toLowerCase() || x.id === line.id);
        if (idx >= 0) {
          const cur = updatedInventory[idx];
          const restored = (Number(cur.stock) || 0) + Number(line.qty || 1);
          updatedInventory = updatedInventory.map((x, i) => i === idx ? { ...x, stock: restored, qty: restored } : x);
        }
      });

      // Relieve customer credit ledger if invoice was unpaid or partial
      const unpaidToRelieve = r2(Math.max(0, Number(inv.total || 0) - Number(inv.paid_amount || 0)));
      if (unpaidToRelieve > 0) {
        updatedCustomers = updatedCustomers.map(c => {
          const isMatch = (inv.customer_id && c.id === inv.customer_id) ||
            (cleanInvPhone && c.phone && normalizePhone(c.phone) === cleanInvPhone) ||
            (c.name && inv.customer_name && c.name.toLowerCase().trim() === inv.customer_name.toLowerCase().trim());
          if (isMatch) {
            const currentDebt = Number(c.outstanding) || 0;
            return { ...c, outstanding: Math.max(0, r2(currentDebt - unpaidToRelieve)) };
          }
          return c;
        });
      }
      auditNote = `Voided invoice #${inv.invoice_no}; restored stock and relieved customer credit balance`;
    } else if (action === INVOICE_TRANSITIONS.RECORD_PAYMENT) {
      const payAmount = Number(payload.amount || 0);
      if (payAmount <= 0) return { error: 'Payment amount must be greater than zero.' };

      const previouslyPaid = Number(inv.paid_amount || 0);
      const totalPaid = r2(previouslyPaid + payAmount);
      const isFullyPaid = totalPaid >= Number(inv.total || 0);

      newStatus = isFullyPaid ? INVOICE_STATES.PAID : INVOICE_STATES.PARTIAL;

      updatedCustomers = updatedCustomers.map(c => {
        const isMatch = (inv.customer_id && c.id === inv.customer_id) ||
          (cleanInvPhone && c.phone && normalizePhone(c.phone) === cleanInvPhone) ||
          (c.name && inv.customer_name && c.name.toLowerCase().trim() === inv.customer_name.toLowerCase().trim());
        if (isMatch) {
          const currentDebt = Number(c.outstanding) || 0;
          return { ...c, outstanding: Math.max(0, r2(currentDebt - payAmount)) };
        }
        return c;
      });

      updatedPayments = [
        {
          id: 'pay_' + uid(),
          customer_id: inv.customer_id || '',
          customer_name: inv.customer_name || 'Walk-in',
          customer_phone: cleanInvPhone || inv.customer_phone || '',
          invoice_id: inv.id,
          invoice_no: inv.invoice_no,
          amount: payAmount,
          method: payload.payment_method || 'upi',
          reference: payload.reference || '',
          date: today(),
          created_at: new Date().toISOString(),
        },
        ...updatedPayments,
      ];
      auditNote = `Recorded partial payment of ₹${payAmount} for invoice #${inv.invoice_no}`;
    }

    let finalPaid = Number(inv.paid_amount) || 0;
    if (action === INVOICE_TRANSITIONS.MARK_PAID) {
      finalPaid = Number(inv.total || 0);
    } else if (action === INVOICE_TRANSITIONS.RECORD_PAYMENT) {
      finalPaid = Math.min(Number(inv.total || 0), r2((Number(inv.paid_amount) || 0) + Number(payload.amount || 0)));
    }

    const updatedInv = {
      ...inv,
      status: newStatus,
      paid_amount: finalPaid,
      updated_at: new Date().toISOString(),
    };

    const updatedInvoices = (s.invoices || []).map(i => i.id === invoiceId ? updatedInv : i);

    set({
      invoices: updatedInvoices,
      customers: updatedCustomers,
      inventory: updatedInventory,
      payments: updatedPayments,
      viewInv: s.viewInv?.id === invoiceId ? updatedInv : s.viewInv,
    });

    get().auditLog('transition', 'invoice', inv.id, {
      invoice_no: inv.invoice_no,
      from: inv.status,
      to: newStatus,
      action,
      note: auditNote,
    });

    await get().save();
    return { ok: true, invoice: updatedInv, status: newStatus };
  },

  /* ── Khata / Manual Diary Credit Sales Engine ────────────── */
  async addDiaryCreditSale({ customer_name, customer_phone, amount, date, description, slip_no, is_opening = false }) {
    const s = get();
    const cleanName = (customer_name || '').trim();
    const cleanPhone = normalizePhone(customer_phone);
    const isMobile = isValidMobile(cleanPhone);
    const canonicalCustId = isMobile ? `cust_${cleanPhone}` : null;
    const numAmount = r2(Number(amount || 0));

    if (!cleanName) return { error: 'Customer name is required' };
    if (isNaN(numAmount) || numAmount <= 0) return { error: 'Valid amount greater than ₹0 is required' };

    let targetCust = (s.customers || []).find(
      c => (isMobile && (c.id === canonicalCustId || (c.phone && normalizePhone(c.phone) === cleanPhone))) ||
           (c.name && c.name.toLowerCase().trim() === cleanName.toLowerCase())
    );

    let updatedCustomers = [...(s.customers || [])];
    if (!targetCust) {
      targetCust = {
        id: canonicalCustId || ('cust_' + uid()),
        name: cleanName,
        phone: cleanPhone || customer_phone || '',
        address: '',
        gstin: '',
        outstanding: 0,
        opening_outstanding: 0,
        credit_limit: 0,
        created_at: new Date().toISOString()
      };
      updatedCustomers.push(targetCust);
    } else if (isMobile && targetCust.id !== canonicalCustId) {
      targetCust = { ...targetCust, id: canonicalCustId, phone: cleanPhone };
      updatedCustomers = updatedCustomers.map(c => c.id === targetCust.id ? targetCust : c);
    }

    const entryDate = date || today();
    let updatedInvoices = s.invoices || [];

    if (is_opening) {
      // Opening balance / Old previous balance from physical diary
      updatedCustomers = updatedCustomers.map(c => {
        if (c.id === targetCust.id) {
          const oldOp = Number(c.opening_outstanding) || 0;
          const oldDue = Number(c.outstanding) || 0;
          return {
            ...c,
            phone: cleanPhone || customer_phone || c.phone,
            opening_outstanding: r2(oldOp + numAmount),
            outstanding: r2(oldDue + numAmount),
          };
        }
        return c;
      });

      get().auditLog('create', 'khata_opening', targetCust.id, {
        customer_name: cleanName,
        amount: numAmount,
        note: description || 'Previous diary balance'
      });
    } else {
      // Credit sale from diary
      const { no, count, fy } = get().nextInvNo(entryDate);
      const invNo = slip_no?.trim() ? slip_no.trim() : no;

      const inv = {
        id: uid(),
        invoice_no: invNo,
        date: entryDate,
        customer_name: cleanName,
        customer_phone: cleanPhone || customer_phone || targetCust.phone || '',
        customer_id: targetCust.id,
        doc_type: 'invoice',
        payment_method: 'credit',
        status: INVOICE_STATES.UNPAID,
        paid_amount: 0,
        is_diary_entry: true,
        items: [{
          id: uid(),
          name: description?.trim() || 'Credit Sale (Diary)',
          qty: 1,
          rate: numAmount,
          mrp: numAmount,
          price_mode: 'excl',
          gst_rate: 0,
          hsn: '',
          discount: 0
        }],
        total: numAmount,
        total_taxable: numAmount,
        gst_amount: 0,
        notes: description || 'Manually entered from credit diary',
        fy,
        saved_at: new Date().toISOString()
      };

      updatedInvoices = [inv, ...updatedInvoices];

      updatedCustomers = updatedCustomers.map(c => {
        if (c.id === targetCust.id) {
          const oldDue = Number(c.outstanding) || 0;
          return {
            ...c,
            phone: cleanPhone || customer_phone || c.phone,
            outstanding: r2(oldDue + numAmount),
          };
        }
        return c;
      });

      set(st => ({
        inv_counters: { ...st.inv_counters, [fy]: count }
      }));

      get().auditLog('create', 'diary_credit_sale', inv.id, {
        customer_name: cleanName,
        amount: numAmount,
        invoice_no: invNo
      });
    }

    set({
      customers: updatedCustomers,
      invoices: updatedInvoices
    });

    await get().save();
    return { ok: true, customer: targetCust };
  },

  /* ── Record Khata Customer Payment ────────────────────────── */
  async recordCustomerPayment({ customer_id, customer_name, customer_phone = '', amount, date, payment_method = 'cash', note = '', reference = '' }) {
    const s = get();
    const numAmount = r2(Number(amount || 0));
    if (isNaN(numAmount) || numAmount <= 0) return { error: 'Valid payment amount is required' };

    const cleanInputPhone = normalizePhone(customer_phone);
    const isInputMobile = isValidMobile(cleanInputPhone);

    let targetCust = (s.customers || []).find(c => 
      (customer_id && c.id === customer_id) ||
      (isInputMobile && (c.id === `cust_${cleanInputPhone}` || (c.phone && normalizePhone(c.phone) === cleanInputPhone))) ||
      (customer_name && c.name?.toLowerCase().trim() === customer_name.toLowerCase().trim())
    );

    if (!targetCust && customer_name?.trim()) {
      const canonicalId = isInputMobile ? `cust_${cleanInputPhone}` : ('cust_' + uid());
      targetCust = {
        id: canonicalId,
        name: customer_name.trim(),
        phone: cleanInputPhone || customer_phone || '',
        outstanding: 0,
        opening_outstanding: 0,
        credit_limit: 0,
        created_at: new Date().toISOString()
      };
    }
    if (!targetCust) return { error: 'Customer not found' };

    const cleanCustPhone = normalizePhone(targetCust.phone || customer_phone);

    const pmt = {
      id: 'pay_' + uid(),
      customer_id: targetCust.id,
      customer_name: targetCust.name,
      customer_phone: cleanCustPhone || targetCust.phone || '',
      amount: numAmount,
      method: payment_method, // cash, upi, bank
      reference: reference || '',
      note: note || 'Khata payment received',
      date: date || today(),
      created_at: new Date().toISOString(),
    };

    // Deduct customer outstanding
    const updatedCustomers = (s.customers || []).map(c => {
      if (c.id === targetCust.id) {
        const curDue = Number(c.outstanding) || 0;
        return { ...c, outstanding: Math.max(0, r2(curDue - numAmount)) };
      }
      return c;
    });

    // Reconcile unpaid/partial invoices for this customer FIFO
    let remainingPayment = numAmount;
    const updatedInvoices = (s.invoices || []).map(inv => {
      const isCustMatch = inv.customer_id === targetCust.id ||
        (cleanCustPhone && inv.customer_phone && normalizePhone(inv.customer_phone) === cleanCustPhone) ||
        (inv.customer_name && targetCust.name && inv.customer_name.toLowerCase().trim() === targetCust.name.toLowerCase().trim());

      if (isCustMatch && (inv.status === INVOICE_STATES.UNPAID || inv.status === INVOICE_STATES.PARTIAL) && remainingPayment > 0.005) {
        const invTotal = Number(inv.total || 0);
        const previouslyPaid = Number(inv.paid_amount || 0);
        const invDue = r2(Math.max(0, invTotal - previouslyPaid));

        if (remainingPayment >= invDue) {
          remainingPayment = r2(remainingPayment - invDue);
          return {
            ...inv,
            customer_id: targetCust.id,
            customer_phone: cleanCustPhone || inv.customer_phone,
            status: INVOICE_STATES.PAID,
            paid_amount: invTotal,
            updated_at: new Date().toISOString()
          };
        } else {
          const newPaid = r2(previouslyPaid + remainingPayment);
          remainingPayment = 0;
          return {
            ...inv,
            customer_id: targetCust.id,
            customer_phone: cleanCustPhone || inv.customer_phone,
            status: INVOICE_STATES.PARTIAL,
            paid_amount: newPaid,
            updated_at: new Date().toISOString()
          };
        }
      }
      return inv;
    });

    set({
      payments: [pmt, ...(s.payments || [])],
      customers: updatedCustomers,
      invoices: updatedInvoices,
      viewInv: s.viewInv ? (updatedInvoices.find(i => i.id === s.viewInv.id) || s.viewInv) : null
    });

    get().auditLog('create', 'khata_payment', pmt.id, {
      customer_name: targetCust.name,
      amount: numAmount,
      method: payment_method
    });

    await get().save();
    return { ok: true, payment: pmt };
  },

  /* ── Add / Update Customer Master Profile ─────────────────── */
  async createOrUpdateCustomer(custData) {
    const s = get();
    if (!custData.name?.trim()) return { error: 'Customer name is required' };
    const cleanPhone = normalizePhone(custData.phone);
    const isMobile = isValidMobile(cleanPhone);
    const canonicalId = isMobile ? `cust_${cleanPhone}` : (custData.id || ('cust_' + uid()));

    // Search by canonical ID or phone first, then by provided ID or name
    const existingIdx = (s.customers || []).findIndex(c => 
      (isMobile && (c.id === canonicalId || (c.phone && normalizePhone(c.phone) === cleanPhone))) ||
      (custData.id && c.id === custData.id) ||
      (c.name && c.name.toLowerCase().trim() === custData.name.toLowerCase().trim())
    );

    let updatedCustomers = [...(s.customers || [])];
    const opBal = r2(Number(custData.opening_outstanding || custData.opening_balance || 0));

    if (existingIdx >= 0) {
      const oldOp = Number(updatedCustomers[existingIdx].opening_outstanding || 0);
      const curDue = Number(updatedCustomers[existingIdx].outstanding || 0);
      const diff = opBal - oldOp;
      updatedCustomers[existingIdx] = {
        ...updatedCustomers[existingIdx],
        ...custData,
        id: isMobile ? canonicalId : updatedCustomers[existingIdx].id,
        phone: cleanPhone || custData.phone || updatedCustomers[existingIdx].phone || '',
        name: custData.name.trim(),
        opening_outstanding: opBal,
        outstanding: Math.max(0, r2(curDue + diff))
      };
    } else {
      updatedCustomers.push({
        id: canonicalId,
        name: custData.name.trim(),
        phone: cleanPhone || custData.phone || '',
        address: custData.address || '',
        gstin: custData.gstin || '',
        credit_limit: Number(custData.credit_limit || 0),
        opening_outstanding: opBal,
        outstanding: opBal,
        notes: custData.notes || '',
        created_at: new Date().toISOString(),
      });
    }

    set({ customers: updatedCustomers });
    await get().save();
    return { ok: true, id: existingIdx >= 0 ? updatedCustomers[existingIdx].id : canonicalId };
  },

  /* ── Record Supplier Purchase Bill (Cash, Bank, or Credit) ─── */
  async addPurchaseRecord({
    supplier_name,
    supplier_phone = '',
    supplier_address = '',
    supplier_state = '',
    supplier_state_code = '',
    supplier_gstin = '',
    supplier_pan = '',
    supplier_bank_name = '',
    supplier_account_no = '',
    supplier_ifsc_code = '',
    supplier_upi_id = '',
    bill_no,
    challan_no = '',
    transporter = '',
    eway_bill_no = '',
    eway_bill_date = '',
    is_igst = false,
    subtotal = null,
    disc_scheme = 0,
    cd_amt = 0,
    packing = 0,
    packing_gst_rate = 5,
    taxable_amount = null,
    cgst_amount = 0,
    sgst_amount = 0,
    igst_amount = 0,
    gst_amount = 0,
    gst_rate = 0,
    tcs_rate = 0,
    tcs_amount = 0,
    round_off = 0,
    total_pcs = 0,
    total_mtr = 0,
    amount,
    date,
    payment_method = 'cash', // 'cash' | 'online' | 'credit'
    items = [],
    note = ''
  }) {
    const s = get();
    const num = r2(Number(amount || 0));
    if (isNaN(num) || num <= 0) return { error: 'Valid purchase amount is required' };
    const name = (supplier_name || 'General Supplier').trim();

    // 1. Resolve or create vendor in Vendors Master
    let targetVendor = (s.vendors || []).find(v => v.name.toLowerCase() === name.toLowerCase());
    let updatedVendors = [...(s.vendors || [])];
    if (!targetVendor) {
      targetVendor = {
        id: 'vend_' + uid(),
        name,
        phone: supplier_phone || '',
        address: supplier_address || '',
        state: supplier_state || '',
        state_code: supplier_state_code || '',
        gstin: (supplier_gstin || '').toUpperCase(),
        pan: (supplier_pan || '').toUpperCase(),
        bank_name: supplier_bank_name || '',
        account_no: supplier_account_no || '',
        ifsc_code: (supplier_ifsc_code || '').toUpperCase(),
        upi_id: supplier_upi_id || '',
        opening_balance: 0,
        outstanding: 0,
        created_at: new Date().toISOString()
      };
      updatedVendors.push(targetVendor);
    } else {
      updatedVendors = updatedVendors.map(v => v.id === targetVendor.id ? {
        ...v,
        phone: supplier_phone || v.phone,
        address: supplier_address || v.address || '',
        state: supplier_state || v.state || '',
        state_code: supplier_state_code || v.state_code || '',
        gstin: (supplier_gstin || v.gstin || '').toUpperCase(),
        pan: (supplier_pan || v.pan || '').toUpperCase(),
        bank_name: supplier_bank_name || v.bank_name || '',
        account_no: supplier_account_no || v.account_no || '',
        ifsc_code: (supplier_ifsc_code || v.ifsc_code || '').toUpperCase(),
        upi_id: supplier_upi_id || v.upi_id || ''
      } : v);
    }

    const isCredit = payment_method === 'credit';
    const status = isCredit ? 'unpaid' : 'paid';

    // 2. If credit purchase, increase vendor outstanding payable balance ("To Pay")
    if (isCredit) {
      updatedVendors = updatedVendors.map(v => {
        if (v.id === targetVendor.id) {
          const curDue = Number(v.outstanding || 0);
          return { ...v, outstanding: r2(curDue + num) };
        }
        return v;
      });
    }

    // 3. If items provided, increment inventory stock and sync item catalog automatically!
    let updatedInventory = [...(s.inventory || [])];
    if (Array.isArray(items) && items.length > 0) {
      items.forEach(it => {
        if (it.name?.trim()) {
          const itName = it.name.trim();
          const itMake = (it.make || '').trim();
          const itCategory = (it.category || '').trim();
          const itMtr = Number(it.mtr || 0);
          const itPcs = Number(it.pcs ?? it.qty ?? 1);
          const itQty = itMtr > 0 ? itMtr : itPcs;
          const itRate = Number(it.rate || it.purchase_rate || 0);
          const itGstRate = it.gst_rate !== undefined && it.gst_rate !== '' ? Number(it.gst_rate) : undefined;

          // Match SKU by Name + Make first, or enrich an existing SKU missing a Make
          let existingItemIdx = updatedInventory.findIndex(
            x => x.name?.toLowerCase() === itName.toLowerCase() && (x.make || '').toLowerCase() === itMake.toLowerCase()
          );
          if (existingItemIdx < 0 && itMake) {
            existingItemIdx = updatedInventory.findIndex(
              x => x.name?.toLowerCase() === itName.toLowerCase() && !(x.make || '').trim()
            );
          }
          if (existingItemIdx < 0 && !itMake) {
            existingItemIdx = updatedInventory.findIndex(
              x => x.name?.toLowerCase() === itName.toLowerCase()
            );
          }

          const shouldUpdateSelling = it.update_selling_price || (it.selling_rate && Number(it.selling_rate) > 0);

          if (existingItemIdx >= 0) {
            const ex = updatedInventory[existingItemIdx];
            updatedInventory[existingItemIdx] = {
              ...ex,
              make: itMake || ex.make || '',
              category: itCategory || ex.category || '',
              stock: r2(Number(ex.stock || 0) + itQty),
              purchase_rate: itRate > 0 ? itRate : (ex.purchase_rate || ex.rate),
              rate: shouldUpdateSelling ? Number(it.selling_rate) : ex.rate,
              mrp: it.mrp ? Number(it.mrp) : ex.mrp,
              unit: it.unit || ex.unit || 'pcs',
              hsn: it.hsn || ex.hsn || '',
              gst_rate: itGstRate ?? ex.gst_rate ?? 18,
              updated_at: new Date().toISOString()
            };
          } else {
            const sellingRate = Number(it.selling_rate || it.rate) > 0
              ? Number(it.selling_rate || it.rate)
              : (itRate > 0 ? Math.round(itRate * 1.25) : 100);
            updatedInventory.push({
              id: 'inv_' + uid(),
              name: itName,
              make: itMake,
              stock: itQty,
              rate: sellingRate,
              purchase_rate: itRate,
              mrp: it.mrp ? Number(it.mrp) : Math.round(sellingRate * 1.1),
              unit: it.unit || (itMtr > 0 ? 'metre' : 'pcs'),
              hsn: it.hsn || '',
              category: itCategory,
              low_stock_alert: 5,
              gst_rate: itGstRate ?? 18,
              created_at: new Date().toISOString()
            });
          }
        }
      });
    }

    const totalGstComputed = r2(Number(gst_amount || (Number(cgst_amount || 0) + Number(sgst_amount || 0) + Number(igst_amount || 0))));
    const taxableComputed = taxable_amount !== null && taxable_amount !== undefined
      ? r2(Number(taxable_amount))
      : r2(num - totalGstComputed - Number(tcs_amount || 0) - Number(round_off || 0));

    const p = {
      id: 'pur_' + uid(),
      vendor_id: targetVendor.id,
      supplier_name: name,
      supplier_phone: supplier_phone || targetVendor.phone || '',
      supplier_address: supplier_address || targetVendor.address || '',
      supplier_state: supplier_state || targetVendor.state || '',
      supplier_state_code: supplier_state_code || targetVendor.state_code || '',
      supplier_gstin: supplier_gstin || targetVendor.gstin || '',
      supplier_bank_name: supplier_bank_name || targetVendor.bank_name || '',
      supplier_account_no: supplier_account_no || targetVendor.account_no || '',
      supplier_ifsc_code: supplier_ifsc_code || targetVendor.ifsc_code || '',
      supplier_upi_id: supplier_upi_id || targetVendor.upi_id || '',
      bill_no: bill_no || ('PUR/' + uid().toUpperCase()),
      challan_no: challan_no || '',
      transporter: transporter || '',
      eway_bill_no: eway_bill_no || '',
      eway_bill_date: eway_bill_date || '',
      is_igst: Boolean(is_igst),
      subtotal: subtotal !== null && subtotal !== undefined ? r2(Number(subtotal)) : taxableComputed,
      disc_scheme: r2(Number(disc_scheme || 0)),
      cd_amt: r2(Number(cd_amt || 0)),
      packing: r2(Number(packing || 0)),
      packing_gst_rate: Number(packing_gst_rate || 0),
      taxable_amount: taxableComputed,
      cgst_amount: r2(Number(cgst_amount || 0)),
      sgst_amount: r2(Number(sgst_amount || 0)),
      igst_amount: r2(Number(igst_amount || 0)),
      gst_amount: totalGstComputed,
      gst_rate: Number(gst_rate || (taxableComputed > 0 ? r2((totalGstComputed / taxableComputed) * 100) : 0)),
      tcs_rate: Number(tcs_rate || 0),
      tcs_amount: r2(Number(tcs_amount || 0)),
      round_off: r2(Number(round_off || 0)),
      total_pcs: r2(Number(total_pcs || 0)),
      total_mtr: r2(Number(total_mtr || 0)),
      amount: num,
      date: date || today(),
      fy: getFY(date || today()),
      payment_method,
      status,
      paid_amount: isCredit ? 0 : num,
      items: items || [],
      note: note || '',
      created_at: new Date().toISOString()
    };

    // If paid upfront via cash or bank/online, create corresponding payment_out entry for ledger audit
    let updatedPaymentsOut = [...(s.payments_out || [])];
    if (!isCredit) {
      updatedPaymentsOut.unshift({
        id: 'payout_' + uid(),
        vendor_id: targetVendor.id,
        vendor_name: targetVendor.name,
        purchase_id: p.id,
        bill_no: p.bill_no,
        amount: num,
        method: payment_method, // cash or online
        reference: `Bill #${p.bill_no}`,
        note: `Paid on purchase creation (${payment_method.toUpperCase()})`,
        date: date || today(),
        created_at: new Date().toISOString()
      });
    }

    set({
      purchases: [p, ...(s.purchases || [])],
      payments_out: updatedPaymentsOut,
      vendors: updatedVendors,
      inventory: updatedInventory
    });

    await get().save();
    return { ok: true, purchase: p, vendor: targetVendor };
  },

  /* ── Record Vendor Payment Out (Clear Supplier Credit) ──────── */
  async recordVendorPayment({ vendor_id, vendor_name, amount, date, payment_method = 'cash', note = '', reference = '' }) {
    const s = get();
    const num = r2(Number(amount || 0));
    if (isNaN(num) || num <= 0) return { error: 'Valid payment amount is required' };

    let targetVendor = (s.vendors || []).find(v => v.id === vendor_id || v.name?.toLowerCase() === (vendor_name || '').toLowerCase());
    if (!targetVendor && vendor_name?.trim()) {
      targetVendor = {
        id: 'vend_' + uid(),
        name: vendor_name.trim(),
        phone: '',
        outstanding: 0,
        created_at: new Date().toISOString()
      };
    }
    if (!targetVendor) return { error: 'Vendor / Supplier not found' };

    const pmt = {
      id: 'payout_' + uid(),
      vendor_id: targetVendor.id,
      vendor_name: targetVendor.name,
      amount: num,
      method: payment_method, // cash, upi, bank
      reference: reference || '',
      note: note || 'Supplier payment clearance',
      date: date || today(),
      created_at: new Date().toISOString()
    };

    // Deduct vendor outstanding (amount you owe them)
    const updatedVendors = (s.vendors || []).map(v => {
      if (v.id === targetVendor.id) {
        const curDue = Number(v.outstanding || 0);
        return { ...v, outstanding: Math.max(0, r2(curDue - num)) };
      }
      return v;
    });

    // Reconcile unpaid purchases for this vendor (FIFO) with strict r2 precision
    let remainingPayment = num;
    const updatedPurchases = (s.purchases || []).map(p => {
      if (p.vendor_id === targetVendor.id && (p.status === 'unpaid' || p.status === 'partial') && remainingPayment > 0.005) {
        const pTotal = Number(p.amount || 0);
        const previouslyPaid = Number(p.paid_amount || 0);
        const pDue = r2(Math.max(0, pTotal - previouslyPaid));
        if (remainingPayment >= pDue) {
          remainingPayment = r2(remainingPayment - pDue);
          return {
            ...p,
            status: 'paid',
            paid_amount: pTotal,
            updated_at: new Date().toISOString()
          };
        } else {
          const newPaid = r2(previouslyPaid + remainingPayment);
          remainingPayment = 0;
          return {
            ...p,
            status: 'partial',
            paid_amount: newPaid,
            updated_at: new Date().toISOString()
          };
        }
      }
      return p;
    });

    set({
      payments_out: [pmt, ...(s.payments_out || [])],
      vendors: updatedVendors,
      purchases: updatedPurchases
    });

    await get().save();
    return { ok: true, payment: pmt };
  },

  /* ── Add / Update Vendor Master Profile ─────────────────────── */
  async createOrUpdateVendor(vendorData) {
    const s = get();
    if (!vendorData.name?.trim()) return { error: 'Vendor name is required' };
    const id = vendorData.id || ('vend_' + uid());
    const existingIdx = (s.vendors || []).findIndex(v => v.id === id);

    let updatedVendors = [...(s.vendors || [])];
    const opBal = r2(Number(vendorData.opening_balance || 0));

    if (existingIdx >= 0) {
      const oldOp = Number(updatedVendors[existingIdx].opening_balance || 0);
      const curDue = Number(updatedVendors[existingIdx].outstanding || 0);
      const diff = opBal - oldOp;
      updatedVendors[existingIdx] = {
        ...updatedVendors[existingIdx],
        ...vendorData,
        name: vendorData.name.trim(),
        phone: vendorData.phone || updatedVendors[existingIdx].phone || '',
        email: vendorData.email || updatedVendors[existingIdx].email || '',
        address: vendorData.address || updatedVendors[existingIdx].address || '',
        gstin: (vendorData.gstin || updatedVendors[existingIdx].gstin || '').toUpperCase(),
        pan: (vendorData.pan || updatedVendors[existingIdx].pan || '').toUpperCase(),
        bank_name: vendorData.bank_name || updatedVendors[existingIdx].bank_name || '',
        account_no: vendorData.account_no || updatedVendors[existingIdx].account_no || '',
        ifsc_code: (vendorData.ifsc_code || updatedVendors[existingIdx].ifsc_code || '').toUpperCase(),
        account_holder: vendorData.account_holder || updatedVendors[existingIdx].account_holder || '',
        upi_id: vendorData.upi_id || updatedVendors[existingIdx].upi_id || '',
        credit_period_days: Number(vendorData.credit_period_days ?? updatedVendors[existingIdx].credit_period_days ?? 0),
        category: vendorData.category || updatedVendors[existingIdx].category || 'Wholesaler / Goods',
        opening_balance: opBal,
        outstanding: Math.max(0, r2(curDue + diff)),
        updated_at: new Date().toISOString()
      };
    } else {
      updatedVendors.push({
        id,
        name: vendorData.name.trim(),
        phone: vendorData.phone || '',
        email: vendorData.email || '',
        address: vendorData.address || '',
        gstin: (vendorData.gstin || '').toUpperCase(),
        pan: (vendorData.pan || '').toUpperCase(),
        bank_name: vendorData.bank_name || '',
        account_no: vendorData.account_no || '',
        ifsc_code: (vendorData.ifsc_code || '').toUpperCase(),
        account_holder: vendorData.account_holder || '',
        upi_id: vendorData.upi_id || '',
        credit_period_days: Number(vendorData.credit_period_days || 0),
        category: vendorData.category || 'Wholesaler / Goods',
        opening_balance: opBal,
        outstanding: opBal,
        notes: vendorData.notes || '',
        created_at: new Date().toISOString()
      });
    }

    set({ vendors: updatedVendors });
    await get().save();
    return { ok: true, id };
  },

  /* ── Record Operating Store Expense ────────────────────────── */
  async addExpenseRecord({ category, amount, date, payment_method = 'cash', note = '' }) {
    const s = get();
    const num = r2(Number(amount || 0));
    if (isNaN(num) || num <= 0) return { error: 'Valid expense amount is required' };
    const exp = {
      id: 'exp_' + uid(),
      category: (category || 'Store Operating Expense').trim(),
      amount: num,
      date: date || today(),
      fy: getFY(date || today()),
      payment_method,
      note: note || '',
      created_at: new Date().toISOString()
    };
    set({ expenses: [exp, ...(s.expenses || [])] });
    await get().save();
    return { ok: true, expense: exp };
  },

  async deleteExpenseRecord(id) {
    const s = get();
    const target = (s.expenses || []).find(e => e.id === id);
    if (!target) return { error: 'Expense record not found' };
    set({ expenses: (s.expenses || []).filter(e => e.id !== id) });
    if (get().auditLog) {
      get().auditLog('delete', 'store_expense', id, { amount: target.amount, category: target.category });
    }
    await get().save();
    return { ok: true };
  },

  /* ── Record Personal / Household Expense (Proprietor Drawings) ── */
  async addPersonalExpense({ category, amount, date, funding_source = 'shop_cash', payment_method = 'cash', member_id = 'all', member_name = 'Whole Family', paid_to = '', note = '', recurring_id = null }) {
    const s = get();
    const num = r2(Number(amount || 0));
    if (isNaN(num) || num <= 0) return { error: 'Valid expense amount is required' };
    const pe = {
      id: 'pexp_' + uid(),
      category: (category || 'Home Groceries').trim(),
      amount: num,
      date: date || today(),
      funding_source: funding_source || 'shop_cash', // 'shop_cash' | 'shop_bank' | 'personal'
      payment_method: payment_method || (funding_source === 'shop_bank' ? 'online' : 'cash'),
      member_id: member_id || 'all',
      member_name: (member_name || 'Whole Family').trim(),
      paid_to: (paid_to || '').trim(),
      note: (note || '').trim(),
      recurring_id: recurring_id || null,
      created_at: new Date().toISOString()
    };
    set({ personal_expenses: [pe, ...(s.personal_expenses || [])] });
    get().auditLog('create', 'personal_expense', pe.id, { category: pe.category, amount: pe.amount, funding_source: pe.funding_source, member: pe.member_name });
    await get().save();
    return { ok: true, expense: pe };
  },

  async updatePersonalExpense(id, updates = {}) {
    const s = get();
    const existing = (s.personal_expenses || []).find(e => e.id === id);
    if (!existing) return { error: 'Expense record not found' };
    const nextAmount = updates.amount !== undefined ? r2(Number(updates.amount || 0)) : existing.amount;
    if (isNaN(nextAmount) || nextAmount <= 0) return { error: 'Valid expense amount is required' };
    const nextSource = updates.funding_source || existing.funding_source;
    const updated = (s.personal_expenses || []).map(e => {
      if (e.id !== id) return e;
      return {
        ...e,
        ...updates,
        amount: nextAmount,
        category: (updates.category ?? e.category).trim(),
        funding_source: nextSource,
        payment_method: nextSource === 'shop_bank' ? 'online' : 'cash',
        member_id: updates.member_id ?? e.member_id,
        member_name: (updates.member_name ?? e.member_name).trim(),
        paid_to: (updates.paid_to ?? e.paid_to ?? '').trim(),
        note: (updates.note ?? e.note ?? '').trim(),
        updated_at: new Date().toISOString()
      };
    });
    set({ personal_expenses: updated });
    get().auditLog('update', 'personal_expense', id, { amount: nextAmount });
    await get().save();
    return { ok: true };
  },

  async deletePersonalExpense(id) {
    const s = get();
    const target = (s.personal_expenses || []).find(e => e.id === id);
    if (!target) return { error: 'Expense record not found' };
    set({ personal_expenses: (s.personal_expenses || []).filter(e => e.id !== id) });
    get().auditLog('delete', 'personal_expense', id, { amount: target.amount, category: target.category });
    await get().save();
    return { ok: true };
  },

  async addPersonalRecurring({ title, category = 'House Rent & Society', amount, funding_source = 'shop_cash', member_id = 'all', member_name = 'Whole Family', paid_to = '', due_day = 5 }) {
    const s = get();
    const cleanTitle = (title || '').trim();
    const num = r2(Number(amount || 0));
    if (!cleanTitle) return { error: 'Bill title is required' };
    if (isNaN(num) || num <= 0) return { error: 'Valid bill amount is required' };
    const rec = {
      id: 'prec_' + uid(),
      title: cleanTitle,
      category: (category || 'Other Personal').trim(),
      amount: num,
      funding_source: funding_source || 'shop_cash',
      member_id: member_id || 'all',
      member_name: (member_name || 'Whole Family').trim(),
      paid_to: (paid_to || '').trim(),
      due_day: Math.min(28, Math.max(1, Number(due_day || 5))),
      created_at: new Date().toISOString()
    };
    set({ personal_recurring: [...(s.personal_recurring || []), rec] });
    get().auditLog('create', 'personal_recurring', rec.id, { title: rec.title, amount: rec.amount });
    await get().save();
    return { ok: true, recurring: rec };
  },

  async updatePersonalRecurring(id, updates = {}) {
    const s = get();
    const updated = (s.personal_recurring || []).map(r => {
      if (r.id !== id) return r;
      return {
        ...r,
        ...updates,
        title: updates.title ? updates.title.trim() : r.title,
        amount: updates.amount !== undefined ? r2(Number(updates.amount || 0)) : r.amount,
        due_day: updates.due_day !== undefined ? Math.min(28, Math.max(1, Number(updates.due_day || 5))) : r.due_day
      };
    });
    set({ personal_recurring: updated });
    await get().save();
    return { ok: true };
  },

  async deletePersonalRecurring(id) {
    const s = get();
    set({ personal_recurring: (s.personal_recurring || []).filter(r => r.id !== id) });
    await get().save();
    return { ok: true };
  },

  async updatePersonalBudget(amount) {
    const num = Math.max(0, r2(Number(amount || 0)));
    set({ personal_budget: num });
    await get().save();
    return { ok: true, budget: num };
  },

  /* ── Family Members & Member Allotment Engine ─────────────── */
  async addFamilyMember({ name, relation = 'Self', monthly_allowance = 0, phone = '', notes = '', color = '#10b981' }) {
    const s = get();
    const cleanName = (name || '').trim();
    if (!cleanName) return { error: 'Member name is required' };
    const member = {
      id: 'fmem_' + uid(),
      name: cleanName,
      relation: (relation || 'Self').trim(),
      monthly_allowance: Math.max(0, r2(Number(monthly_allowance || 0))),
      phone: (phone || '').trim(),
      notes: (notes || '').trim(),
      color: color || '#10b981',
      created_at: new Date().toISOString()
    };
    const updated = [...(s.family_members || []), member];
    set({ family_members: updated });
    get().auditLog('create', 'family_member', member.id, { name: member.name, relation: member.relation });
    await get().save();
    return { ok: true, member };
  },

  async updateFamilyMember(id, updates = {}) {
    const s = get();
    const updated = (s.family_members || []).map(m => {
      if (m.id === id) {
        return {
          ...m,
          ...updates,
          name: updates.name ? updates.name.trim() : m.name,
          monthly_allowance: typeof updates.monthly_allowance !== 'undefined'
            ? Math.max(0, r2(Number(updates.monthly_allowance || 0)))
            : m.monthly_allowance
        };
      }
      return m;
    });
    set({ family_members: updated });
    get().auditLog('update', 'family_member', id, updates);
    await get().save();
    return { ok: true };
  },

  async deleteFamilyMember(id) {
    const s = get();
    const target = (s.family_members || []).find(m => m.id === id);
    if (!target) return { error: 'Member record not found' };
    const updated = (s.family_members || []).filter(m => m.id !== id);
    set({ family_members: updated });
    get().auditLog('delete', 'family_member', id, { name: target.name });
    await get().save();
    return { ok: true };
  },

  /* ── Full Snapshot Backup & Restore (.rfbackup / .json) ──── */
  exportStoreSnapshot() {
    const s = get();
    const data = {};
    DATA_FIELDS.forEach(field => {
      if (s[field] !== undefined) {
        data[field] = s[field];
      }
    });
    return {
      schema: 'retailflow-backup-v2',
      app: 'RetailFlow ERP',
      version: '1.6.0',
      exported_at: new Date().toISOString(),
      firm_name: s.firm?.firm_name || 'RetailFlow Store',
      counts: {
        customers: (s.customers || []).length,
        vendors: (s.vendors || []).length,
        inventory: (s.inventory || []).length,
        invoices: (s.invoices || []).length,
        purchases: (s.purchases || []).length,
        expenses: (s.expenses || []).length,
        personal_expenses: (s.personal_expenses || []).length,
      },
      data,
    };
  },

  async importStoreSnapshot(snapshot, { mode = 'merge', restoreFirm = true } = {}) {
    const payload = snapshot?.data && typeof snapshot.data === 'object' ? snapshot.data : snapshot;
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup archive format');
    }

    const hasRecognizedKeys = DATA_FIELDS.some(k => k !== 'firm' && Array.isArray(payload[k])) || Boolean(payload.firm);
    if (!hasRecognizedKeys) {
      throw new Error('Backup file does not contain recognizable RetailFlow ledgers');
    }

    const s = get();
    const addedCounts = {};

    const mergeByKey = (existingList = [], incomingList = [], getKeyFn) => {
      const seen = new Set();
      existingList.forEach(item => {
        const k = getKeyFn(item);
        if (k) seen.add(k);
      });
      const merged = [...existingList];
      let added = 0;
      (Array.isArray(incomingList) ? incomingList : []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const k = getKeyFn(item);
        if (k && seen.has(k)) return;
        if (k) seen.add(k);
        merged.push(item);
        added++;
      });
      return { merged, added };
    };

    if (mode === 'replace') {
      const nextState = {};
      DATA_FIELDS.forEach(field => {
        if (field === 'firm') {
          if (restoreFirm && payload.firm) {
            nextState.firm = { ...blankFirm(), ...payload.firm };
          }
          return;
        }
        if (field === 'godowns') {
          nextState.godowns = Array.isArray(payload.godowns) && payload.godowns.length ? payload.godowns : ['Main'];
          return;
        }
        if (field === 'personal_budget') {
          nextState.personal_budget = Number(payload.personal_budget) || 35000;
          return;
        }
        if (field === 'opening_balances' || field === 'inv_counters') {
          nextState[field] = payload[field] && typeof payload[field] === 'object' ? payload[field] : {};
          return;
        }
        nextState[field] = Array.isArray(payload[field]) ? payload[field] : [];
      });
      set({
        ...nextState,
        viewInv: null,
        invForm: null,
        invItemForm: null,
        checkoutState: CHECKOUT_STATES.PRISTINE,
      });
      DATA_FIELDS.forEach(k => {
        if (Array.isArray(nextState[k])) addedCounts[k] = nextState[k].length;
      });
    } else {
      const keyFns = {
        customers: c => (c.phone && normalizePhone(c.phone)) || (c.name || '').toLowerCase().trim() || c.id,
        vendors: v => (v.phone && normalizePhone(v.phone)) || (v.name || '').toLowerCase().trim() || v.id,
        inventory: i => (i.barcode && i.barcode.toLowerCase().trim()) || (i.name ? `${i.name.toLowerCase().trim()}__${(i.make || '').toLowerCase().trim()}` : i.id),
        invoices: inv => (inv.invoice_no && inv.invoice_no.toLowerCase().trim()) || inv.id,
        purchases: p => (p.bill_no ? `${p.bill_no.toLowerCase().trim()}__${(p.supplier_name || '').toLowerCase().trim()}` : p.id),
      };
      const defaultKey = item => item.id || JSON.stringify(item);

      const patchObj = {};
      DATA_FIELDS.forEach(field => {
        if (field === 'firm') {
          if (restoreFirm && payload.firm && (!s.firm?.firm_name || s.firm.firm_name === 'My Business')) {
            patchObj.firm = { ...blankFirm(), ...payload.firm };
          }
          return;
        }
        if (field === 'godowns' || field === 'inv_categories') {
          const base = Array.isArray(s[field]) ? s[field] : [];
          const inc = Array.isArray(payload[field]) ? payload[field] : [];
          patchObj[field] = [...new Set([...base, ...inc].filter(Boolean))];
          return;
        }
        if (field === 'opening_balances' || field === 'inv_counters') {
          if (payload[field] && typeof payload[field] === 'object') {
            patchObj[field] = { ...payload[field], ...(s[field] || {}) };
          }
          return;
        }
        if (field === 'personal_budget') {
          if (!s.personal_budget && payload.personal_budget) {
            patchObj.personal_budget = Number(payload.personal_budget) || 35000;
          }
          return;
        }
        if (Array.isArray(payload[field])) {
          const res = mergeByKey(s[field] || [], payload[field], keyFns[field] || defaultKey);
          patchObj[field] = res.merged;
          if (res.added > 0) addedCounts[field] = res.added;
        }
      });
      set(patchObj);
    }

    get().auditLog('import', 'store_snapshot', mode, addedCounts);
    await get().save();
    return { ok: true, mode, counts: addedCounts };
  },

  /* ── Reset Store Data to Completely Blank State ──────────── */
  async resetStoreToBlank() {
    set({
      customers: [],
      vendors: [],
      invoices: [],
      purchases: [],
      expenses: [],
      personal_expenses: [],
      personal_budget: 35000,
      family_members: [],
      personal_recurring: [],
      payments: [],
      payments_out: [],
      inventory: [],
      inv_counters: {},
      credit_notes: [],
      opening_balances: {},
      purchase_orders: [],
      audit_log: [],
      manual_journals: [],
      bank_recon: [],
      payroll: [],
      attendance: [],
      viewInv: null,
      invForm: null,
      invItemForm: null,
      checkoutState: CHECKOUT_STATES.PRISTINE,
    });
    await get().save();
    return { ok: true };
  },
}));
