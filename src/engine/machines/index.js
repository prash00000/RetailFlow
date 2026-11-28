/**
 * RetailFlow Explicit State Machine Engine
 * 
 * Elevates:
 * - UX: Deterministic transitions, zero illegal states, clear UI badges and alerts.
 * - DX: Strongly-typed transition matrices, explicit guards, declarative side-effects.
 * - AX: Introspectable state schemas for AI agents via MCP tools & Antigravity pair-programming.
 */

/* ══════════════════════════════════════════════════════════════════
   1. INVOICE LIFECYCLE STATE MACHINE
   ══════════════════════════════════════════════════════════════════ */

export const INVOICE_STATES = {
  DRAFT: 'draft',
  UNPAID: 'unpaid',
  PARTIAL: 'partial',
  PAID: 'paid',
  VOID: 'void',
};

export const INVOICE_TRANSITIONS = {
  AUTHORIZE: 'AUTHORIZE',
  MARK_PAID: 'MARK_PAID',
  RECORD_PAYMENT: 'RECORD_PAYMENT',
  VOID: 'VOID',
};

export const INVOICE_STATE_META = {
  [INVOICE_STATES.DRAFT]: {
    label: 'Draft',
    badgeVariant: 'default',
    description: 'In-progress counter bill, not yet finalized or authorized.',
    allowedTransitions: [INVOICE_TRANSITIONS.AUTHORIZE],
  },
  [INVOICE_STATES.UNPAID]: {
    label: 'Unpaid (Due)',
    badgeVariant: 'red',
    pulse: true,
    description: 'Finalized sale issued on book credit or awaiting payment.',
    allowedTransitions: [INVOICE_TRANSITIONS.MARK_PAID, INVOICE_TRANSITIONS.RECORD_PAYMENT, INVOICE_TRANSITIONS.VOID],
  },
  [INVOICE_STATES.PARTIAL]: {
    label: 'Partially Paid',
    badgeVariant: 'ylw',
    pulse: true,
    description: 'Partially received payment with outstanding remainder.',
    allowedTransitions: [INVOICE_TRANSITIONS.MARK_PAID, INVOICE_TRANSITIONS.RECORD_PAYMENT, INVOICE_TRANSITIONS.VOID],
  },
  [INVOICE_STATES.PAID]: {
    label: 'Paid in Full',
    badgeVariant: 'grn',
    pulse: false,
    description: 'Fully paid in cash, UPI, bank, or card.',
    allowedTransitions: [INVOICE_TRANSITIONS.VOID],
  },
  [INVOICE_STATES.VOID]: {
    label: 'Void (Cancelled)',
    badgeVariant: 'default',
    pulse: false,
    description: 'Cancelled transaction. Inventory restored and credit reversed.',
    allowedTransitions: [],
  },
};

/**
 * Validates whether an invoice transition is permissible
 */
export function canTransitionInvoice(currentStatus, action) {
  const norm = (currentStatus || INVOICE_STATES.UNPAID).toLowerCase();
  const meta = INVOICE_STATE_META[norm];
  if (!meta) return false;
  return meta.allowedTransitions.includes(action);
}

/**
 * Get transition metadata and allowed actions for an invoice (AX / DX helper)
 */
export function getInvoiceTransitionMeta(invoice) {
  const status = (invoice?.status || INVOICE_STATES.UNPAID).toLowerCase();
  const meta = INVOICE_STATE_META[status] || INVOICE_STATE_META[INVOICE_STATES.UNPAID];
  return {
    currentState: status,
    label: meta.label,
    badgeVariant: meta.badgeVariant,
    pulse: meta.pulse,
    description: meta.description,
    allowedTransitions: meta.allowedTransitions,
    canVoid: meta.allowedTransitions.includes(INVOICE_TRANSITIONS.VOID),
    canMarkPaid: meta.allowedTransitions.includes(INVOICE_TRANSITIONS.MARK_PAID),
    canRecordPayment: meta.allowedTransitions.includes(INVOICE_TRANSITIONS.RECORD_PAYMENT),
  };
}

/* ══════════════════════════════════════════════════════════════════
   2. CUSTOMER CREDIT & LEDGER HEALTH STATE MACHINE
   ══════════════════════════════════════════════════════════════════ */

export const CREDIT_STATES = {
  PRISTINE: 'PRISTINE',       // 0 debt
  HEALTHY: 'HEALTHY',         // < 75% credit limit
  WARNING: 'WARNING',         // 75% - 100% credit limit
  BREACHED: 'BREACHED',       // > 100% credit limit
  NO_LIMIT: 'NO_LIMIT',       // No credit limit configured
};

export const CREDIT_STATE_META = {
  [CREDIT_STATES.PRISTINE]: {
    label: 'Zero Debt',
    badgeVariant: 'grn',
    color: 'var(--grn)',
    description: 'Clean account with zero outstanding dues.',
  },
  [CREDIT_STATES.HEALTHY]: {
    label: 'Good Standing',
    badgeVariant: 'grn',
    color: 'var(--grn)',
    description: 'Dues are safely within agreed commercial credit limit.',
  },
  [CREDIT_STATES.WARNING]: {
    label: 'Near Credit Limit',
    badgeVariant: 'ylw',
    color: 'var(--ylw)',
    description: 'Outstanding dues exceed 75% of assigned credit ceiling.',
  },
  [CREDIT_STATES.BREACHED]: {
    label: 'Limit Breached',
    badgeVariant: 'red',
    color: 'var(--red)',
    pulse: true,
    description: 'Outstanding dues exceed credit limit. Requires manual approval.',
  },
  [CREDIT_STATES.NO_LIMIT]: {
    label: 'Standard Khata',
    badgeVariant: 'default',
    color: 'var(--tx2)',
    description: 'Standard retail khata account without fixed credit limit.',
  },
};

/**
 * Pure state machine evaluator for customer credit risk
 */
export function evaluateCreditState(customer, pendingAddition = 0) {
  if (!customer) {
    return {
      state: CREDIT_STATES.NO_LIMIT,
      label: 'Nil Dues (Cleared)',
      badgeVariant: 'grn',
      color: 'var(--grn)',
      description: 'No balance pending.',
      canIssueCredit: true,
      currentOutstanding: 0,
      simulatedOutstanding: 0,
      creditLimit: 0,
      utilizationRatio: 0,
    };
  }

  const limit = Number(customer.credit_limit || 0);
  const current = Number(customer.outstanding || 0);
  const simulated = current + Number(pendingAddition || 0);

  if (limit <= 0) {
    const isDue = current > 0;
    return {
      state: CREDIT_STATES.NO_LIMIT,
      label: isDue ? 'Pending Dues' : 'Nil Dues (Cleared)',
      badgeVariant: isDue ? 'red' : 'grn',
      color: isDue ? 'var(--red)' : 'var(--grn)',
      description: isDue ? 'Outstanding balance awaiting payment.' : 'All dues cleared. Account is clear.',
      canIssueCredit: true,
      currentOutstanding: current,
      simulatedOutstanding: simulated,
      creditLimit: 0,
      utilizationRatio: 0,
    };
  }

  const ratio = simulated / limit;
  let state = CREDIT_STATES.HEALTHY;
  let canIssueCredit = true;

  if (simulated <= 0) {
    state = CREDIT_STATES.PRISTINE;
  } else if (ratio > 1.0) {
    state = CREDIT_STATES.BREACHED;
    canIssueCredit = false;
  } else if (ratio >= 0.75) {
    state = CREDIT_STATES.WARNING;
  }

  return {
    state,
    ...CREDIT_STATE_META[state],
    canIssueCredit,
    currentOutstanding: current,
    simulatedOutstanding: simulated,
    creditLimit: limit,
    remainingCredit: Math.max(0, limit - simulated),
    excessAmount: Math.max(0, simulated - limit),
    utilizationRatio: Math.min(1, ratio),
    utilizationPct: Math.round(ratio * 100),
  };
}

/* ══════════════════════════════════════════════════════════════════
   3. INVENTORY STOCK STATE MACHINE
   ══════════════════════════════════════════════════════════════════ */

export const STOCK_STATES = {
  IN_STOCK: 'IN_STOCK',
  LOW_STOCK: 'LOW_STOCK',
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  OVERDRAWN: 'OVERDRAWN',
};

export const STOCK_STATE_META = {
  [STOCK_STATES.IN_STOCK]: {
    label: 'In Stock',
    badgeVariant: 'grn',
    color: 'var(--grn)',
  },
  [STOCK_STATES.LOW_STOCK]: {
    label: 'Low Stock Alert',
    badgeVariant: 'ylw',
    color: 'var(--ylw)',
    pulse: true,
  },
  [STOCK_STATES.OUT_OF_STOCK]: {
    label: 'Depleted',
    badgeVariant: 'red',
    color: 'var(--red)',
  },
  [STOCK_STATES.OVERDRAWN]: {
    label: 'Overdrawn',
    badgeVariant: 'red',
    color: 'var(--red)',
    pulse: true,
  },
};

/**
 * Pure evaluator for inventory item stock status
 */
export function evaluateStockState(item, requestedQty = 0) {
  const stock = Number(item?.stock ?? item?.qty ?? 0);
  const threshold = Number(item?.low_stock_alert ?? 5);
  const requested = Number(requestedQty || 0);
  const remainder = stock - requested;

  let state = STOCK_STATES.IN_STOCK;
  if (stock < 0) {
    state = STOCK_STATES.OVERDRAWN;
  } else if (stock === 0) {
    state = STOCK_STATES.OUT_OF_STOCK;
  } else if (stock <= threshold) {
    state = STOCK_STATES.LOW_STOCK;
  }

  return {
    state,
    ...STOCK_STATE_META[state],
    currentStock: stock,
    threshold,
    requestedQty: requested,
    remainingAfterSale: remainder,
    canFulfill: requested <= stock,
  };
}

/* ══════════════════════════════════════════════════════════════════
   4. CLOUD SYNC & CONNECTIVITY STATE MACHINE
   ══════════════════════════════════════════════════════════════════ */

export const SYNC_STATES = {
  BOOTING: 'BOOTING',
  LOCAL_ACTIVE: 'LOCAL_ACTIVE',           // Guest / local-first without account
  ONLINE_SYNCED: 'ONLINE_SYNCED',         // Authenticated and fully in-sync
  SYNCING: 'SYNCING',                     // Actively pushing/pulling blob
  SYNC_ERROR: 'SYNC_ERROR',               // Network or credential failure
  OFFLINE_DISCONNECTED: 'OFFLINE_DISCONNECTED', // Browser offline
};

export const SYNC_STATE_META = {
  [SYNC_STATES.BOOTING]: {
    label: 'Connecting...',
    pillText: '',
    badgeVariant: 'default',
  },
  [SYNC_STATES.LOCAL_ACTIVE]: {
    label: 'Ready',
    pillText: '',
    badgeVariant: 'default',
  },
  [SYNC_STATES.ONLINE_SYNCED]: {
    label: 'Cloud Synced',
    pillText: 'Synced',
    badgeVariant: 'grn',
  },
  [SYNC_STATES.SYNCING]: {
    label: 'Syncing to Cloud...',
    pillText: 'Syncing...',
    badgeVariant: 'ylw',
    pulse: true,
  },
  [SYNC_STATES.SYNC_ERROR]: {
    label: 'Sync Conflict / Failed',
    pillText: 'Sync Failed',
    badgeVariant: 'red',
  },
  [SYNC_STATES.OFFLINE_DISCONNECTED]: {
    label: 'Offline (Local IDB Active)',
    pillText: 'Offline',
    badgeVariant: 'ylw',
  },
};

/**
 * Resolves unified sync state from auth store parameters
 */
export function resolveSyncState(auth) {
  if (auth.loading) return SYNC_STATES.BOOTING;
  if (auth.offline || !navigator.onLine) {
    return auth.user ? SYNC_STATES.OFFLINE_DISCONNECTED : SYNC_STATES.LOCAL_ACTIVE;
  }
  if (!auth.user) return SYNC_STATES.LOCAL_ACTIVE;
  if (auth.syncStatus === 'syncing') return SYNC_STATES.SYNCING;
  if (auth.syncStatus === 'err') return SYNC_STATES.SYNC_ERROR;
  return SYNC_STATES.ONLINE_SYNCED;
}

/* ══════════════════════════════════════════════════════════════════
   5. POS CHECKOUT WORKFLOW STATE MACHINE
   ══════════════════════════════════════════════════════════════════ */

export const CHECKOUT_STATES = {
  PRISTINE: 'PRISTINE',         // Empty/default form
  EDITING: 'EDITING',           // Adding items, typing customer
  CREDIT_CONFIRM: 'CREDIT_CONFIRM', // Awaiting user confirmation for limit override
  AUTHORIZING: 'AUTHORIZING',   // Processing save & number assignment (locks UI)
  SUCCESS: 'SUCCESS',           // Saved, ready for print or next invoice
  ERROR: 'ERROR',               // Validation or storage error
};

/* ══════════════════════════════════════════════════════════════════
   6. AGENT EXPERIENCE (AX) MACHINE REGISTRY
   ══════════════════════════════════════════════════════════════════ */

/**
 * Complete introspectable schema of all state machines.
 * Used by agents, MCP servers, and diagnostic tools to understand valid workflows.
 */
export function getMachineRegistry() {
  return {
    version: '1.0.0',
    machines: {
      invoice: {
        name: 'InvoiceStateMachine',
        description: 'Manages sales invoice status transitions, ledger reconciliation, and stock reversal.',
        states: INVOICE_STATES,
        stateMetadata: INVOICE_STATE_META,
        actions: INVOICE_TRANSITIONS,
      },
      customerCredit: {
        name: 'CustomerCreditStateMachine',
        description: 'Enforces customer credit limits, payment terms, and ledger outstanding states.',
        states: CREDIT_STATES,
        stateMetadata: CREDIT_STATE_META,
      },
      inventoryStock: {
        name: 'InventoryStockStateMachine',
        description: 'Tracks item SKU availability, reorder thresholds, and depletion flags.',
        states: STOCK_STATES,
        stateMetadata: STOCK_STATE_META,
      },
      syncConnection: {
        name: 'SyncConnectionStateMachine',
        description: 'Governs local-first IndexedDB persistence and Supabase real-time sync.',
        states: SYNC_STATES,
        stateMetadata: SYNC_STATE_META,
      },
      checkoutWorkflow: {
        name: 'CheckoutBillingStateMachine',
        description: 'High-speed split cockpit POS checkout states from draft to authorized receipt.',
        states: CHECKOUT_STATES,
      },
    },
  };
}
