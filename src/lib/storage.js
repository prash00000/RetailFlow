import { openDB } from 'idb';

const DB = 'RetailFlowDB';
let _db = null;
let _idbDisabled = false;

async function getDB() {
  if (_idbDisabled) return null;
  if (_db) return _db;
  try {
    if (typeof indexedDB === 'undefined') {
      _idbDisabled = true;
      return null;
    }
    _db = await openDB(DB, 1, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('kv')) {
          d.createObjectStore('kv');
        }
      }
    });
    return _db;
  } catch (err) {
    console.warn('[Storage] IndexedDB initialization failed, falling back to LocalStorage:', err);
    _idbDisabled = true;
    return null;
  }
}

export const IDB = {
  async get(k) {
    try {
      const database = await getDB();
      if (!database) return null;
      return await database.get('kv', k);
    } catch {
      return null;
    }
  },
  async set(k, v) {
    try {
      const database = await getDB();
      if (!database) return false;
      await database.put('kv', v, k);
      return true;
    } catch {
      return false;
    }
  },
  async del(k) {
    try {
      const database = await getDB();
      if (!database) return false;
      await database.delete('kv', k);
      return true;
    } catch {
      return false;
    }
  },
};

export const LS = {
  get: (k, fb = null) => {
    try {
      const v = localStorage.getItem(k);
      return v != null ? JSON.parse(v) : fb;
    } catch {
      return fb;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
  del: (k) => {
    try {
      localStorage.removeItem(k);
      return true;
    } catch {
      return false;
    }
  },
};

export const DATA_FIELDS = [
  'firm', 'customers', 'vendors', 'invoices', 'purchases', 'expenses', 'payments', 'payments_out',
  'inventory', 'inv_counters', 'inv_categories', 'credit_notes', 'audit_log',
  'opening_balances', 'purchase_orders', 'staff_roles', 'manual_journals',
  'bank_recon', 'accounts_chart', 'godowns', 'payroll', 'attendance', 'bank_accounts',
  'personal_expenses', 'personal_budget', 'family_members', 'personal_recurring',
];

/**
 * Saves current store state to both IndexedDB and LocalStorage fallback.
 * Returns serialized JSON string for cloud sync and export compatibility.
 */
export async function saveLocal(state, profileId = 'default') {
  const blob = {};
  DATA_FIELDS.forEach(f => {
    if (state[f] !== undefined) {
      blob[f] = state[f];
    }
  });

  const serialized = JSON.stringify(blob);
  const storageKey = 'rf_data_' + profileId;

  // 1. Primary persistence: IndexedDB (stores object directly or serialized)
  const savedToIdb = await IDB.set(storageKey, blob);

  // 2. Secondary fallback persistence: LocalStorage
  // In case of quota errors, catch and log safely
  try {
    localStorage.setItem(storageKey, serialized);
  } catch (lsErr) {
    if (!savedToIdb) {
      console.error('[Storage] CRITICAL: Both IndexedDB and LocalStorage failed to persist:', lsErr);
    }
  }

  return serialized;
}

/**
 * Loads store state for the specified profile from IndexedDB with LocalStorage fallback.
 */
export async function loadLocal(profileId = 'default') {
  const storageKey = 'rf_data_' + profileId;

  // 1. Try IndexedDB first
  try {
    const fromIdb = await IDB.get(storageKey);
    if (fromIdb) {
      if (typeof fromIdb === 'string') {
        try {
          return JSON.parse(fromIdb);
        } catch {
          // continue to fallback
        }
      } else if (typeof fromIdb === 'object') {
        return fromIdb;
      }
    }
  } catch (err) {
    console.warn('[Storage] Error reading from IndexedDB:', err);
  }

  // 2. Fall back to LocalStorage
  return LS.get(storageKey, null);
}

export const FIRMS_KEY = 'rf_firms';
export const ACTIVE_FIRM_KEY = 'rf_active_firm_id';

export async function saveFirmsList(firms) {
  await IDB.set(FIRMS_KEY, firms);
  LS.set(FIRMS_KEY, firms);
}

export async function loadFirmsList() {
  const fromIdb = await IDB.get(FIRMS_KEY);
  if (fromIdb) {
    if (Array.isArray(fromIdb)) return fromIdb;
    if (typeof fromIdb === 'string') {
      try {
        const parsed = JSON.parse(fromIdb);
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
  }
  return LS.get(FIRMS_KEY, []);
}

export async function deleteFirmStorage(firmId) {
  const storageKey = 'rf_data_' + firmId;
  await IDB.del(storageKey);
  LS.del(storageKey);
}
