import { useState, useEffect, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { Btn, Field, Modal, ModalHeader, ModalBody, ModalFooter, toast } from '../ui/index.jsx';
import {
  generateAllCSVs,
  downloadCSV,
  downloadAllCSVsSequentially
} from '../../lib/csv-exporter.js';
import {
  exportAllToXLSX,
  downloadSingleSheetXLSX,
  parseSpreadsheetFile,
  downloadImportTemplateXLSX
} from '../../lib/xlsx-io.js';
import {
  getSchedulerConfig,
  setSchedulerConfig,
  executeAutoExport
} from '../../engine/autoExportScheduler.js';
import {
  detectCSVType,
  importCustomersFromRows,
  importSuppliersFromRows,
  importInventoryFromRows,
  importShopExpensesFromRows,
  importPersonalExpensesFromRows,
  importPurchasesFromRows
} from '../../lib/csv-importer.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import {
  Clock,
  FolderOpen,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Folder,
  Layers,
  FileSpreadsheet,
  Users,
  ShoppingBag,
  Home,
  CreditCard,
  Receipt,
  Boxes,
  ShieldAlert,
  Upload,
  UploadCloud,
  Info
} from 'lucide-react';

export default function DataManagementTab({ onClose }) {
  const store = useStore();
  const { resetStoreToBlank, patch, save, addPurchaseRecord, firm } = store;

  const [config, setConfig] = useState(() => getSchedulerConfig());
  const [defaultPath, setDefaultPath] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  // Spreadsheet Import states (.xlsx, .xls, .csv)
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importSheets, setImportSheets] = useState({});
  const [importSheetNames, setImportSheetNames] = useState([]);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [importRows, setImportRows] = useState([]);
  const [selectedImportType, setSelectedImportType] = useState('customers');
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef(null);
  const importModalBodyRef = useRef(null);
  const resetModalBodyRef = useRef(null);

  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);

  useEffect(() => {
    if (isElectron && window.electronAPI?.getDefaultExportPath) {
      window.electronAPI.getDefaultExportPath().then((p) => {
        setDefaultPath(p);
      });
    }
  }, [isElectron]);

  const activeFolder = config.customFolder || defaultPath || 'Documents/RetailFlow_Exports';

  const handleToggleAutoExport = (enabled) => {
    const updated = { ...config, enabled };
    setConfig(updated);
    setSchedulerConfig({ enabled });
    toast(
      enabled
        ? 'Daily 10:00 PM Auto-Export activated'
        : 'Daily 10:00 PM Auto-Export paused',
      'success'
    );
  };

  const handleChangeFolder = async () => {
    if (!isElectron || !window.electronAPI?.selectExportDirectory) {
      toast('Folder selection is available in the desktop app', 'info');
      return;
    }
    const selected = await window.electronAPI.selectExportDirectory(config.customFolder || defaultPath);
    if (selected) {
      const updated = { ...config, customFolder: selected };
      setConfig(updated);
      setSchedulerConfig({ customFolder: selected });
      toast(`Export folder updated to: ${selected}`, 'success');
    }
  };

  const handleOpenFolder = async () => {
    if (isElectron && window.electronAPI?.openExportFolder) {
      await window.electronAPI.openExportFolder(config.customFolder || defaultPath);
    } else {
      toast('Folder access is available in the desktop application', 'info');
    }
  };

  const handleRunExportNow = async () => {
    setIsExporting(true);
    try {
      const res = await executeAutoExport(store, { reason: 'manual', silent: false });
      if (res?.ok) {
        setConfig(getSchedulerConfig());
      }
    } finally {
      setIsExporting(false);
    }
  };

  const csvFiles = generateAllCSVs(store);

  const handleDownloadWorkbookXLSX = () => {
    const res = exportAllToXLSX(store);
    toast(`Downloaded ${res.filename} (${res.sheetCount} Excel sheets)`, 'success');
  };

  const handleDownloadAllCSVs = () => {
    downloadAllCSVsSequentially(csvFiles);
    toast(`Downloading all ${csvFiles.length} dated CSV ledger sheets`, 'success');
  };

  const applySheetSelection = (sheetName, sheetsMap) => {
    const rows = sheetsMap[sheetName] || [];
    setSelectedSheetName(sheetName);
    setImportRows(rows);
    if (rows.length >= 1) {
      const detected = detectCSVType(rows[0]);
      setSelectedImportType(detected === 'generic' ? 'inventory' : detected);
    }
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const parsed = await parseSpreadsheetFile(file);
      if (!parsed.primaryRows || parsed.primaryRows.length < 2) {
        toast('Spreadsheet must contain a header row and at least one data row', 'error');
        return;
      }

      const initialSheet = parsed.sheetNames.find(n => (parsed.sheets[n] || []).length >= 2) || parsed.sheetNames[0];
      setImportFileName(file.name);
      setImportSheets(parsed.sheets);
      setImportSheetNames(parsed.sheetNames);
      applySheetSelection(initialSheet, parsed.sheets);
      setImportModalOpen(true);
      toast(`Parsed ${parsed.primaryRows.length - 1} rows from ${file.name}`, 'info');
    } catch (err) {
      toast(`Failed to parse spreadsheet: ${err.message}`, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCommitImport = async () => {
    if (!importRows || importRows.length < 2) return;
    setIsImporting(true);

    try {
      let resultCount = 0;
      const current = useStore.getState();

      if (selectedImportType === 'customers') {
        const res = importCustomersFromRows(importRows, current.customers || []);
        patch({ customers: res.items });
        resultCount = res.count;
      } else if (selectedImportType === 'suppliers') {
        const res = importSuppliersFromRows(importRows, current.vendors || []);
        patch({ vendors: res.items });
        resultCount = res.count;
      } else if (selectedImportType === 'inventory') {
        const res = importInventoryFromRows(importRows, current.inventory || []);
        patch({ inventory: res.items });
        resultCount = res.count;
      } else if (selectedImportType === 'purchases') {
        const res = await importPurchasesFromRows(importRows, addPurchaseRecord, firm);
        resultCount = res.count;
      } else if (selectedImportType === 'shop_expenses') {
        const res = importShopExpensesFromRows(importRows, current.expenses || []);
        patch({ expenses: res.items });
        resultCount = res.count;
      } else if (selectedImportType === 'personal_expenses') {
        const res = importPersonalExpensesFromRows(importRows, current.personal_expenses || [], current.family_members || []);
        patch({ personal_expenses: res.items });
        resultCount = res.count;
      } else {
        throw new Error('Unsupported import entity type');
      }

      await save();
      toast(`Imported ${resultCount} ${selectedImportType === 'purchases' ? 'purchase bills' : 'records'}`, 'success');
      setImportModalOpen(false);
      setImportRows([]);
    } catch (err) {
      toast(`Import failed: ${err.message}`, 'error');
    } finally {
      setIsImporting(false);
    }
  };

  const handleConfirmReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET DATA') {
      toast('Type RESET DATA exactly to confirm', 'error');
      return;
    }

    setIsResetting(true);
    try {
      await resetStoreToBlank();
      toast('All store transaction data has been reset', 'success');
      setResetModalOpen(false);
      setResetConfirmText('');
      onClose?.();
    } catch (err) {
      toast(err.message || 'Failed to reset store data', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  const getSheetIcon = (id) => {
    const props = { size: 16, strokeWidth: 1.75, style: { color: 'var(--tx2)' } };
    switch (id) {
      case 'customers': return <Users {...props} />;
      case 'suppliers': return <ShoppingBag {...props} />;
      case 'personal_expenses': return <Home {...props} />;
      case 'shop_expenses': return <CreditCard {...props} />;
      case 'sales_invoices': return <Receipt {...props} />;
      case 'purchases': return <FileSpreadsheet {...props} />;
      case 'customer_payments': return <Layers {...props} />;
      case 'supplier_payments': return <Layers {...props} />;
      case 'inventory_stock': return <Boxes {...props} />;
      case 'family_members': return <Users {...props} />;
      default: return <FileSpreadsheet {...props} />;
    }
  };

  const templateTypes = [
    ['inventory', 'Inventory Stock'],
    ['purchases', 'Purchase Bills'],
    ['customers', 'Customers Khata'],
    ['suppliers', 'Suppliers Khata'],
    ['shop_expenses', 'Store Expenses'],
    ['personal_expenses', 'Personal Expenses']
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Card 1: Automated Daily 10:00 PM Export */}
      <div
        style={{
          padding: 16,
          background: 'var(--surf2)',
          border: '1px solid var(--bor)',
          borderRadius: 'var(--r-sm)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--acb)',
                color: 'var(--acc)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Clock size={16} strokeWidth={1.75} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tx)' }}>
                Automated Daily Export (10:00 PM)
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                Saves dated ledger sheets every night or on next startup
              </div>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => handleToggleAutoExport(e.target.checked)}
              style={{ width: 16, height: 16, cursor: 'pointer' }}
            />
            <span style={{ fontSize: 12.5, fontWeight: 500, color: config.enabled ? 'var(--grn)' : 'var(--tx3)' }}>
              {config.enabled ? 'Active' : 'Paused'}
            </span>
          </label>
        </div>

        <div
          style={{
            padding: '12px',
            background: 'var(--surf)',
            borderRadius: 'var(--r-sm)',
            border: '1px solid var(--bor-subtle)',
            marginBottom: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--tx3)' }}>
                {isElectron ? 'Target export directory on disk' : 'Export destination'}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  fontFamily: 'var(--ffm)',
                  color: 'var(--tx)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  marginTop: 4
                }}
                title={activeFolder}
              >
                {activeFolder}
              </div>
            </div>

            {isElectron && (
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleChangeFolder}
                  style={{ fontSize: 12, padding: '4px 10px', gap: 6 }}
                >
                  <Folder size={14} strokeWidth={1.75} />
                  <span>Change</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleOpenFolder}
                  style={{ fontSize: 12, padding: '4px 10px', gap: 6 }}
                >
                  <FolderOpen size={14} strokeWidth={1.75} />
                  <span>Open Folder</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: 12,
            paddingTop: 8,
            borderTop: '1px solid var(--bor-subtle)',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: config.lastStatus === 'success' ? 'var(--grn)' : (config.lastTimestamp ? 'var(--ylw)' : 'var(--tx3)')
                }}
              />
              <span style={{ color: 'var(--tx2)' }}>Last export:</span>
              <span style={{ color: 'var(--tx)', fontWeight: 500 }}>
                {config.lastTimestamp
                  ? new Date(config.lastTimestamp).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit'
                    })
                  : 'Never run yet'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--tx3)' }}>Schedule:</span>
              <span style={{ color: 'var(--acc)', fontWeight: 500 }}>Daily at 10:00 PM</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRunExportNow}
            disabled={isExporting}
            style={{ fontSize: 12, padding: '6px 12px', gap: 6 }}
          >
            <RefreshCw size={14} strokeWidth={1.75} className={isExporting ? 'spin' : ''} />
            <span>{isExporting ? 'Exporting' : 'Export Now'}</span>
          </button>
        </div>
      </div>

      {/* Card 2: Excel (.xlsx) & CSV Downloads */}
      <div
        style={{
          padding: 16,
          background: 'var(--surf2)',
          border: '1px solid var(--bor)',
          borderRadius: 'var(--r-sm)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tx)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileSpreadsheet size={16} strokeWidth={1.75} style={{ color: 'var(--acc)' }} />
              <span>Export Excel Workbook &amp; Ledger Sheets</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 4 }}>
              Multi-sheet <code>.xlsx</code> workbook (including Purchase Line Items) or individual CSV files
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-pri btn-sm"
              onClick={handleDownloadWorkbookXLSX}
              style={{ fontSize: 12, padding: '6px 12px', gap: 6, fontWeight: 600 }}
            >
              <Download size={14} strokeWidth={1.75} />
              <span>Download Full Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDownloadAllCSVs}
              style={{ fontSize: 12, padding: '6px 12px', gap: 6 }}
            >
              <Download size={14} strokeWidth={1.75} />
              <span>All 10 CSVs</span>
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))',
            gap: 8,
            maxHeight: 260,
            overflowY: 'auto',
            paddingRight: 4
          }}
        >
          {csvFiles.map((file) => (
            <div
              key={file.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: 'var(--surf)',
                border: '1px solid var(--bor-subtle)',
                borderRadius: 'var(--r-sm)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <div style={{ flexShrink: 0, display: 'inline-flex' }}>
                  {getSheetIcon(file.id)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {file.title}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                    {file.count} records
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const out = downloadSingleSheetXLSX(file.filename, file.content, file.title);
                    toast(`Downloaded ${out}`, 'success');
                  }}
                  style={{ fontSize: 11, padding: '4px 8px' }}
                  title={`Download ${file.title} as Excel (.xlsx)`}
                >
                  XLSX
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    downloadCSV(file.filename, file.content);
                    toast(`Downloaded ${file.filename}`, 'success');
                  }}
                  style={{ fontSize: 11, padding: '4px 8px' }}
                  title={`Download ${file.filename}`}
                >
                  CSV
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Card 3: Import Excel / CSV */}
      <div
        style={{
          padding: 16,
          background: 'var(--surf2)',
          border: '1px solid var(--bor)',
          borderRadius: 'var(--r-sm)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--gnb)',
                color: 'var(--grn)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <UploadCloud size={16} strokeWidth={1.75} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tx)' }}>
                Import Data from Excel or CSV
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                Upload .xlsx, .xls, or .csv to bulk import Customers, Suppliers, Inventory, Purchase Bills, or Expenses
              </div>
            </div>
          </div>

          <label
            className="btn btn-secondary btn-sm"
            style={{
              fontSize: 12,
              padding: '6px 12px',
              gap: 6,
              fontWeight: 500,
              cursor: 'pointer',
              color: 'var(--tx)'
            }}
          >
            <Upload size={14} strokeWidth={1.75} style={{ color: 'var(--grn)' }} />
            <span>Select Excel / CSV File</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              onChange={handleFileSelect}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--tx2)', marginTop: 4 }}>
          <span style={{ fontWeight: 500 }}>Download template:</span>
          {templateTypes.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const name = downloadImportTemplateXLSX(key);
                toast(`Downloaded ${name}`, 'success');
              }}
              style={{ fontSize: 11, padding: '3px 8px', height: 24, border: '1px solid var(--bor-subtle)', background: 'var(--surf)' }}
            >
              {label} (.xlsx)
            </button>
          ))}
        </div>
      </div>

      {/* Card 4: Danger Zone */}
      <div
        style={{
          padding: 16,
          background: 'var(--rdb)',
          border: '1px solid rgba(220, 38, 38, 0.25)',
          borderRadius: 'var(--r-sm)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={16} strokeWidth={1.75} />
              <span>Reset Store Data</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx2)', marginTop: 4, maxWidth: 460 }}>
              Clears all sales bills, invoices, purchases, expenses, customers, suppliers, and stock while keeping your store profile intact.
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setResetModalOpen(true)}
            style={{
              borderColor: 'rgba(220, 38, 38, 0.35)',
              color: 'var(--red)',
              fontSize: 12,
              padding: '6px 12px',
              fontWeight: 500,
              gap: 6
            }}
          >
            <Trash2 size={14} strokeWidth={1.75} />
            <span>Reset Data</span>
          </button>
        </div>
      </div>

      {/* Import Preview Modal */}
      {importModalOpen && (
        <Modal onClose={() => setImportModalOpen(false)} maxWidth="640px">
          <div
            ref={importModalBodyRef}
            onKeyDown={(e) => handleLinearFormKeyDown(e, importModalBodyRef.current, { onSubmit: handleCommitImport })}
            className="modal-inner-flex"
          >
            <ModalHeader
              icon={<UploadCloud size={18} strokeWidth={1.75} style={{ color: 'var(--grn)' }} />}
              title="Import Spreadsheet Preview"
              subtitle={`${importFileName} · ${Math.max(0, importRows.length - 1)} rows`}
              onClose={() => setImportModalOpen(false)}
            />

            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {importSheetNames.length > 1 && (
                  <Field label="Workbook Sheet Tab">
                    <select
                      className="select"
                      value={selectedSheetName}
                      onChange={(e) => applySheetSelection(e.target.value, importSheets)}
                    >
                      {importSheetNames.map(sName => (
                        <option key={sName} value={sName}>
                          {sName} ({Math.max(0, (importSheets[sName]?.length || 1) - 1)} rows)
                        </option>
                      ))}
                    </select>
                  </Field>
                )}

                <Field label="Import As Entity Type" hint="Auto-detected from column headers">
                  <select
                    className="select"
                    value={selectedImportType}
                    onChange={(e) => setSelectedImportType(e.target.value)}
                  >
                    <option value="inventory">Inventory Stock (Item Name, Make, Category, HSN, Rates, Stock)</option>
                    <option value="purchases">Purchase Bills (Grouped by Bill No + Supplier, syncs Stock & Khata)</option>
                    <option value="customers">Customers Khata (Names, Phones, Dues, GSTIN)</option>
                    <option value="suppliers">Suppliers Khata (Names, GSTIN, Bank, IFSC, Dues)</option>
                    <option value="shop_expenses">Store Expenses (Vouchers, Categories, Amounts)</option>
                    <option value="personal_expenses">Personal Expenses (Drawings, Amounts)</option>
                  </select>
                </Field>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    background: 'var(--surf2)',
                    borderRadius: 'var(--r-sm)',
                    fontSize: 12,
                    color: 'var(--tx2)'
                  }}
                >
                  <Info size={16} strokeWidth={1.75} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                  <span>
                    Safe merge active: matching phones, barcodes, or names update existing records without erasing data.
                  </span>
                </div>

                <div>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx2)', marginBottom: 6 }}>
                    Preview of first {Math.min(4, Math.max(0, importRows.length - 1))} rows
                  </div>
                  <div
                    style={{
                      maxHeight: 180,
                      overflowX: 'auto',
                      overflowY: 'auto',
                      border: '1px solid var(--bor-subtle)',
                      borderRadius: 'var(--r-sm)',
                      background: 'var(--surf)'
                    }}
                  >
                    <table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--surf2)', borderBottom: '1px solid var(--bor)' }}>
                          {(importRows[0] || []).slice(0, 7).map((h, i) => (
                            <th key={i} style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 600, color: 'var(--tx2)', whiteSpace: 'nowrap' }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {importRows.slice(1, 5).map((row, rIdx) => (
                          <tr key={rIdx} style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                            {row.slice(0, 7).map((cell, cIdx) => (
                              <td key={cIdx} style={{ padding: '6px 8px', color: 'var(--tx)', whiteSpace: 'nowrap' }}>
                                {cell || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </ModalBody>

            <ModalFooter>
              <div style={{ fontSize: 12, color: 'var(--tx3)' }}>
                {Math.max(0, importRows.length - 1)} rows ready
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn v="ghost" sz="md" onClick={() => setImportModalOpen(false)} disabled={isImporting}>
                  Cancel
                </Btn>
                <Btn
                  v="pri"
                  sz="md"
                  data-submit="true"
                  onClick={handleCommitImport}
                  loading={isImporting}
                  icon={<CheckCircle2 size={14} />}
                >
                  Commit Import ({Math.max(0, importRows.length - 1)} Rows)
                </Btn>
              </div>
            </ModalFooter>
          </div>
        </Modal>
      )}

      {/* 2-Step Reset Confirmation Modal */}
      {resetModalOpen && (
        <Modal onClose={() => setResetModalOpen(false)} maxWidth="480px">
          <div
            ref={resetModalBodyRef}
            onKeyDown={(e) => handleLinearFormKeyDown(e, resetModalBodyRef.current, { onSubmit: handleConfirmReset })}
            className="modal-inner-flex"
          >
            <ModalHeader
              icon={<ShieldAlert size={18} strokeWidth={1.75} style={{ color: 'var(--red)' }} />}
              title="Reset Store Data"
              subtitle="Irreversible clearance of all operational records"
              onClose={() => setResetModalOpen(false)}
            />

            <ModalBody>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  style={{
                    padding: 12,
                    background: 'var(--rdb)',
                    border: '1px solid rgba(220, 38, 38, 0.25)',
                    borderRadius: 'var(--r-sm)',
                    fontSize: 12.5,
                    color: 'var(--red)',
                    lineHeight: 1.5
                  }}
                >
                  This erases all sales history, customer dues, supplier balances, expenses, and item stock from this device.
                </div>

                <Field label="Type RESET DATA to confirm">
                  <input
                    className="input"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET DATA"
                    style={{ fontWeight: 600, color: 'var(--red)' }}
                    autoFocus
                  />
                </Field>
              </div>
            </ModalBody>

            <ModalFooter>
              <div style={{ fontSize: 12, color: 'var(--tx3)' }}>
                Store profile &amp; GSTIN preserved
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn v="ghost" sz="md" onClick={() => setResetModalOpen(false)} disabled={isResetting}>
                  Cancel
                </Btn>
                <button
                  type="button"
                  data-submit="true"
                  className="btn btn-pri"
                  onClick={handleConfirmReset}
                  disabled={resetConfirmText.trim().toUpperCase() !== 'RESET DATA' || isResetting}
                  style={{
                    background: 'var(--red)',
                    borderColor: 'var(--red)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    opacity: resetConfirmText.trim().toUpperCase() === 'RESET DATA' ? 1 : 0.4
                  }}
                >
                  {isResetting ? 'Resetting' : 'Reset All Data'}
                </button>
              </div>
            </ModalFooter>
          </div>
        </Modal>
      )}
    </div>
  );
}
