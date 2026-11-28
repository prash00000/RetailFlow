/**
 * RetailFlow ERP — Automated Daily CSV Export & Catch-up Scheduler
 * 
 * Guarantees automated daily exports at 10:00 PM:
 * 1. Active Timer: Fires automatically when the app is open at 22:00.
 * 2. Startup Catch-Up: If the system was turned off at 22:00, detects the missed
 *    export immediately upon the next app startup and updates all sheets.
 * 3. Native Electron Integration: Silently writes updated master sheets to disk.
 */

import { generateAllCSVs, downloadAllCSVsSequentially } from '../lib/csv-exporter.js';
import { toast } from '../components/ui/index.jsx';

export const STORAGE_KEYS = {
  ENABLED: 'rf_csv_auto_export_enabled',
  TIME: 'rf_csv_auto_export_time',
  FOLDER: 'rf_csv_auto_export_folder',
  LAST_TS: 'rf_csv_last_export_timestamp',
  LAST_STATUS: 'rf_csv_last_export_status',
  LAST_MSG: 'rf_csv_last_export_msg'
};

/**
 * Returns current scheduler configuration
 */
export function getSchedulerConfig() {
  const enabled = localStorage.getItem(STORAGE_KEYS.ENABLED) !== 'false'; // default true
  const scheduledTime = localStorage.getItem(STORAGE_KEYS.TIME) || '22:00'; // default 10 PM
  const customFolder = localStorage.getItem(STORAGE_KEYS.FOLDER) || '';
  const lastTimestamp = localStorage.getItem(STORAGE_KEYS.LAST_TS) || null;
  const lastStatus = localStorage.getItem(STORAGE_KEYS.LAST_STATUS) || null;
  const lastMsg = localStorage.getItem(STORAGE_KEYS.LAST_MSG) || null;

  return {
    enabled,
    scheduledTime,
    customFolder,
    lastTimestamp,
    lastStatus,
    lastMsg
  };
}

/**
 * Saves scheduler configuration updates
 */
export function setSchedulerConfig(updates = {}) {
  if (updates.enabled !== undefined) {
    localStorage.setItem(STORAGE_KEYS.ENABLED, updates.enabled ? 'true' : 'false');
  }
  if (updates.scheduledTime !== undefined) {
    localStorage.setItem(STORAGE_KEYS.TIME, updates.scheduledTime);
  }
  if (updates.customFolder !== undefined) {
    localStorage.setItem(STORAGE_KEYS.FOLDER, updates.customFolder);
  }
  if (updates.lastTimestamp !== undefined) {
    localStorage.setItem(STORAGE_KEYS.LAST_TS, updates.lastTimestamp);
  }
  if (updates.lastStatus !== undefined) {
    localStorage.setItem(STORAGE_KEYS.LAST_STATUS, updates.lastStatus);
  }
  if (updates.lastMsg !== undefined) {
    localStorage.setItem(STORAGE_KEYS.LAST_MSG, updates.lastMsg);
  }
}

/**
 * Evaluates whether an automated export was missed and should run catch-up
 */
export function shouldRunCatchUp(lastTimestamp, scheduledTimeStr = '22:00') {
  try {
    const [schedHour, schedMin] = scheduledTimeStr.split(':').map(Number);
    const now = new Date();

    // Determine the most recent cutoff that should have triggered
    const mostRecentCutoff = new Date(now);
    mostRecentCutoff.setHours(schedHour || 22, schedMin || 0, 0, 0);

    // If current time is earlier than today's cutoff, the target cutoff was yesterday
    if (now < mostRecentCutoff) {
      mostRecentCutoff.setDate(mostRecentCutoff.getDate() - 1);
    }

    // If never exported, or last export happened before the most recent scheduled cutoff
    if (!lastTimestamp) return true;
    const lastDate = new Date(lastTimestamp);
    return lastDate < mostRecentCutoff;
  } catch (err) {
    console.error('Error evaluating catch-up condition:', err);
    return false;
  }
}

/**
 * Core export runner: generates all CSVs and saves via Electron IPC or browser download
 */
export async function executeAutoExport(storeState, options = {}) {
  const { reason = 'manual', silent = false } = options;
  const config = getSchedulerConfig();

  try {
    const files = generateAllCSVs(storeState);
    const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);

    if (isElectron && window.electronAPI?.saveCSVExports) {
      // In Desktop Electron App: Direct disk write to folder
      let targetFolder = config.customFolder;
      if (!targetFolder && window.electronAPI.getDefaultExportPath) {
        targetFolder = await window.electronAPI.getDefaultExportPath();
      }

      const res = await window.electronAPI.saveCSVExports({
        folderPath: targetFolder,
        files: files.map(f => ({ filename: f.filename, content: f.content })),
        storeName: storeState.firm?.firm_name || 'RetailFlow'
      });

      if (!res?.success) {
        throw new Error(res?.error || 'Failed to save CSV files to disk');
      }

      const nowIso = new Date().toISOString();
      setSchedulerConfig({
        lastTimestamp: nowIso,
        lastStatus: 'success',
        lastMsg: `Successfully exported ${files.length} sheets to ${targetFolder}`
      });

      if (!silent) {
        if (reason === 'catch_up') {
          toast(`⚡ Daily Catch-Up: Updated all CSV sheets in ${targetFolder} ✓`, 'success');
        } else if (reason === 'daily_scheduled') {
          toast(`✓ Daily 10:00 PM CSV Auto-Export completed (${files.length} sheets updated)`, 'success');
        } else {
          toast(`✓ Exported ${files.length} CSV sheets to ${targetFolder}`, 'success');
        }
      }

      return { ok: true, folder: targetFolder, count: files.length, timestamp: nowIso };
    } else {
      // In Web Browser environment
      const nowIso = new Date().toISOString();
      setSchedulerConfig({
        lastTimestamp: nowIso,
        lastStatus: 'success',
        lastMsg: `Browser export prepared for ${files.length} sheets`
      });

      if (reason === 'manual') {
        downloadAllCSVsSequentially(files);
        if (!silent) toast(`Downloading ${files.length} CSV files...`, 'success');
      } else {
        if (!silent) {
          toast(`✓ Daily CSV Auto-Export ready (${files.length} sheets). Download available in Settings.`, 'success');
        }
      }

      return { ok: true, count: files.length, timestamp: nowIso };
    }
  } catch (err) {
    console.error('Auto-export error:', err);
    setSchedulerConfig({
      lastStatus: 'error',
      lastMsg: err.message || 'Export failed'
    });
    if (!silent) {
      toast(`Export failed: ${err.message}`, 'error');
    }
    return { ok: false, error: err.message };
  }
}

/**
 * Initializes the background scheduler (interval and startup catch-up)
 */
let schedulerIntervalId = null;

export function initAutoExportScheduler(useStore) {
  if (typeof window === 'undefined') return;

  // Clear existing timer if any
  if (schedulerIntervalId) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }

  // 1. Startup Catch-Up Check
  setTimeout(async () => {
    const config = getSchedulerConfig();
    if (!config.enabled) return;

    if (shouldRunCatchUp(config.lastTimestamp, config.scheduledTime)) {
      const state = useStore.getState();
      // Ensure state is loaded
      if (state.firm || state.invoices?.length || state.customers?.length) {
        await executeAutoExport(state, { reason: 'catch_up', silent: false });
      }
    }
  }, 2500);

  // 2. Continuous 30-second interval monitor for active 10:00 PM trigger
  schedulerIntervalId = setInterval(async () => {
    const config = getSchedulerConfig();
    if (!config.enabled) return;

    const now = new Date();
    const [schedHour, schedMin] = (config.scheduledTime || '22:00').split(':').map(Number);

    // Current minute matches target minute
    if (now.getHours() === schedHour && now.getMinutes() === schedMin) {
      // Check if already exported in this same calendar date
      const todayStr = now.toISOString().slice(0, 10);
      const lastTs = config.lastTimestamp ? config.lastTimestamp.slice(0, 10) : '';

      // If hasn't run today since the scheduled hour
      if (todayStr !== lastTs) {
        const state = useStore.getState();
        await executeAutoExport(state, { reason: 'daily_scheduled', silent: false });
      }
    }
  }, 30000);

  return () => {
    if (schedulerIntervalId) {
      clearInterval(schedulerIntervalId);
      schedulerIntervalId = null;
    }
  };
}
