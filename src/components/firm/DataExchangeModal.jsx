import { useState, useRef, useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Tabs, Btn, Field, Badge, toast } from '../ui/index.jsx';
import { generateAllCSVs, downloadCSV } from '../../lib/csv-exporter.js';
import {
  exportAllToXLSX,
  downloadSingleSheetXLSX,
  exportSingleEntity,
  downloadStoreBackupFile,
  parseSpreadsheetFile,
  downloadImportTemplateXLSX,
  downloadAllTemplatesWorkbookXLSX
} from '../../lib/xlsx-io.js';
import {
  ENTITY_FIELD_SPECS,
  IMPORT_ENTITY_LABELS,
  suggestColumnMapping,
  saveImportPreset,
  previewMappedImport,
  detectWorkbookSheets,
  commitMappedSheets
} from '../../lib/csv-importer.js';
import {
  UploadCloud,
  Download,
  FileSpreadsheet,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  BookmarkCheck,
  Layers,
  FileArchive
} from 'lucide-react';

/**
 * Reusable drag-and-drop file selector + quick template strip for Excel, CSV & Backups.
 */
export function SpreadsheetDropzone({ onFileParsed, defaultEntity = 'inventory', compact = false }) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.format !== 'backup' && (!parsed.primaryRows || parsed.primaryRows.length < 2)) {
        toast('Spreadsheet must contain a header row and at least one data row', 'error');
        return;
      }
      onFileParsed?.(parsed, defaultEntity);
    } catch (err) {
      toast(`Could not read file: ${err.message}`, 'error');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const templateButtons = [
    ['inventory', 'Inventory'],
    ['purchases', 'Purchase Bills'],
    ['customers', 'Customers'],
    ['suppliers', 'Suppliers'],
    ['shop_expenses', 'Expenses']
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          const f = e.dataTransfer?.files?.[0];
          if (f) handleFile(f);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className="upload-dropzone"
        style={{
          padding: compact ? '16px 14px' : '22px 18px',
          borderRadius: 'var(--r-sm)',
          border: `1.5px dashed ${isDragging ? 'var(--acc)' : 'var(--bor)'}`,
          background: isDragging ? 'var(--acb)' : 'var(--surf)',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 8,
          transition: 'border-color 150ms ease, background-color 150ms ease'
        }}
      >
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: 'var(--gnb)',
            color: 'var(--grn)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <UploadCloud size={18} strokeWidth={1.75} />
        </div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--tx)' }}>
          Drop an Excel, CSV, or Backup file here — or click to browse
        </div>
        <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
          Supports <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code>, and <code>.rfbackup</code> / <code>.json</code> snapshots
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.txt,.rfbackup,.json"
          onChange={(e) => handleFile(e.target.files?.[0])}
          style={{ display: 'none' }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--tx2)' }}>
        <span style={{ fontWeight: 500 }}>Templates:</span>
        {templateButtons.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const name = downloadImportTemplateXLSX(key);
              toast(`Downloaded ${name}`, 'success');
            }}
            style={{ fontSize: 11, padding: '2px 8px', height: 24, border: '1px solid var(--bor-subtle)', background: 'var(--surf)' }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            const name = downloadAllTemplatesWorkbookXLSX();
            toast(`Downloaded ${name}`, 'success');
          }}
          style={{ fontSize: 11, padding: '2px 8px', height: 24, border: '1px solid var(--bor)', background: 'var(--surf2)', fontWeight: 600 }}
        >
          All-in-One (.xlsx)
        </button>
      </div>
    </div>
  );
}

/**
 * Interactive Workspace handling both Backup Restores (.rfbackup/.json) and
 * Multi-Sheet / Column-Mapped Spreadsheet Imports (.xlsx/.xls/.csv).
 */
export function SmartImportWorkspace({ parsedFile, defaultEntity = 'inventory', onComplete, onCancel }) {
  const store = useStore();

  // Build initial sheet states for workbook/csv imports
  const initialSheetState = useMemo(() => {
    if (!parsedFile || parsedFile.format === 'backup') {
      return { sheetList: [], activeSheet: '', mappings: {}, entityOverrides: {} };
    }
    const detected = detectWorkbookSheets(parsedFile.sheets || {});
    const mappings = {};
    const entityOverrides = {};

    detected.forEach(item => {
      const rows = parsedFile.sheets[item.sheetName] || [];
      const fallbackType = defaultEntity && ENTITY_FIELD_SPECS[defaultEntity] ? defaultEntity : 'inventory';
      const resolvedType = ENTITY_FIELD_SPECS[item.detectedType] ? item.detectedType : fallbackType;
      entityOverrides[item.sheetName] = resolvedType;
      if (rows.length > 0) {
        mappings[item.sheetName] = suggestColumnMapping(rows[0], resolvedType);
      }
    });

    const firstImportable = detected.find(s => s.selected) || detected[0];
    return {
      sheetList: detected,
      activeSheet: firstImportable?.sheetName || '',
      mappings,
      entityOverrides
    };
  }, [parsedFile, defaultEntity]);

  const [sheetSelection, setSheetSelection] = useState(() =>
    Object.fromEntries(initialSheetState.sheetList.map(s => [s.sheetName, s.selected]))
  );
  const [activeSheetName, setActiveSheetName] = useState(() => initialSheetState.activeSheet);
  const [entityOverrides, setEntityOverrides] = useState(() => initialSheetState.entityOverrides);
  const [columnMappings, setColumnMappings] = useState(() => initialSheetState.mappings);
  const [showMapper, setShowMapper] = useState(false);
  const [restoreMode, setRestoreMode] = useState('merge');
  const [restoreFirm, setRestoreFirm] = useState(true);
  const [committing, setCommitting] = useState(false);

  // Sync local state cleanly whenever a different parsedFile arrives
  const [prevFileRef, setPrevFileRef] = useState(parsedFile);
  if (parsedFile !== prevFileRef) {
    setPrevFileRef(parsedFile);
    setSheetSelection(Object.fromEntries(initialSheetState.sheetList.map(s => [s.sheetName, s.selected])));
    setActiveSheetName(initialSheetState.activeSheet);
    setEntityOverrides(initialSheetState.entityOverrides);
    setColumnMappings(initialSheetState.mappings);
    setShowMapper(false);
  }

  if (!parsedFile) return null;

  /* ── Case A: .rfbackup / .json Full Store Snapshot ─────── */
  if (parsedFile.format === 'backup') {
    const { summary, snapshot } = parsedFile;
    const countItems = [
      ['Customers', summary.counts.customers],
      ['Suppliers', summary.counts.vendors],
      ['Inventory SKUs', summary.counts.inventory],
      ['Sales Invoices', summary.counts.invoices],
      ['Purchase Bills', summary.counts.purchases],
      ['Expenses', summary.counts.expenses + summary.counts.personal_expenses],
    ];

    const handleRestoreBackup = async () => {
      setCommitting(true);
      try {
        const res = await store.importStoreSnapshot(snapshot, { mode: restoreMode, restoreFirm });
        const totalAdded = Object.values(res.counts || {}).reduce((s, n) => s + Number(n || 0), 0);
        toast(
          restoreMode === 'replace'
            ? `Store snapshot restored (${totalAdded} records loaded)`
            : `Merged snapshot cleanly (+${totalAdded} new records)`,
          'success'
        );
        onComplete?.(res);
      } catch (err) {
        toast(`Restore failed: ${err.message}`, 'error');
      } finally {
        setCommitting(false);
      }
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ padding: 12, borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
              <FileArchive size={16} style={{ color: 'var(--acc)' }} />
              <span>{summary.firmName}</span>
            </div>
            {summary.exportedAt && (
              <span style={{ fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                {new Date(summary.exportedAt).toLocaleString('en-IN')}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
            {countItems.map(([label, cnt]) => (
              <div key={label} style={{ padding: '6px 10px', borderRadius: 6, background: 'var(--surf)', border: '1px solid var(--bor-subtle)' }}>
                <div style={{ fontSize: 11, color: 'var(--tx3)' }}>{label}</div>
                <div className="num-mono" style={{ fontSize: 15, fontWeight: 600 }}>{cnt}</div>
              </div>
            ))}
          </div>
        </div>

        <Field label="Restore Mode">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              ['merge', 'Safe Merge (Recommended)', 'Adds missing records & preserves existing bills'],
              ['replace', 'Replace Active Store', 'Replaces current store ledgers with this snapshot']
            ].map(([m, title, desc]) => (
              <button
                key={m}
                type="button"
                onClick={() => setRestoreMode(m)}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 'var(--r-sm)',
                  cursor: 'pointer',
                  background: restoreMode === m ? 'var(--acb)' : 'var(--surf)',
                  border: `1.5px solid ${restoreMode === m ? 'var(--acc)' : 'var(--bor)'}`
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 600, color: restoreMode === m ? 'var(--acc)' : 'var(--tx)' }}>{title}</div>
                <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 2 }}>{desc}</div>
              </button>
            ))}
          </div>
        </Field>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--tx2)', cursor: 'pointer' }}>
          <input type="checkbox" checked={restoreFirm} onChange={(e) => setRestoreFirm(e.target.checked)} />
          <span>Restore store profile, GSTIN, logo &amp; bank details from backup</span>
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          {onCancel && <Btn v="ghost" sz="md" onClick={onCancel} disabled={committing}>Back</Btn>}
          <Btn v="pri" sz="md" onClick={handleRestoreBackup} loading={committing} icon={<CheckCircle2 size={14} />}>
            {restoreMode === 'replace' ? 'Replace & Restore Store' : 'Merge Store Snapshot'}
          </Btn>
        </div>
      </div>
    );
  }

  /* ── Case B: Excel (.xlsx/.xls) or CSV Sheet Mapper & Multi-Sheet Sync ─── */
  const activeRows = parsedFile.sheets?.[activeSheetName] || [];
  const activeHeaders = activeRows[0] || [];
  const activeEntity = entityOverrides[activeSheetName] || 'inventory';
  const activeMapping = columnMappings[activeSheetName] || {};
  const specs = ENTITY_FIELD_SPECS[activeEntity] || [];
  const isMultiSheet = initialSheetState.sheetList.length > 1;

  const dryRun = previewMappedImport(activeRows, activeEntity, activeMapping, store);
  const selectedSheets = initialSheetState.sheetList.filter(s => sheetSelection[s.sheetName] && ENTITY_FIELD_SPECS[entityOverrides[s.sheetName]]);

  const handleEntityChange = (nextEntity) => {
    setEntityOverrides(prev => ({ ...prev, [activeSheetName]: nextEntity }));
    if (activeHeaders.length > 0) {
      setColumnMappings(prev => ({ ...prev, [activeSheetName]: suggestColumnMapping(activeHeaders, nextEntity) }));
    }
  };

  const handleColumnChange = (fieldKey, colIdx) => {
    setColumnMappings(prev => ({
      ...prev,
      [activeSheetName]: { ...(prev[activeSheetName] || {}), [fieldKey]: colIdx }
    }));
  };

  const handleSavePreset = () => {
    const ok = saveImportPreset(activeHeaders, activeEntity, activeMapping);
    toast(ok ? `Saved column preset for ${IMPORT_ENTITY_LABELS[activeEntity]}` : 'Could not save preset', ok ? 'success' : 'error');
  };

  const handleCommitSpreadsheet = async () => {
    const jobs = isMultiSheet
      ? selectedSheets.map(s => ({
          sheetName: s.sheetName,
          entityType: entityOverrides[s.sheetName],
          rows: parsedFile.sheets[s.sheetName] || [],
          mapping: columnMappings[s.sheetName]
        }))
      : [{
          sheetName: activeSheetName,
          entityType: activeEntity,
          rows: activeRows,
          mapping: activeMapping
        }];

    if (jobs.length === 0) {
      toast('Select at least one sheet to import', 'error');
      return;
    }

    setCommitting(true);
    try {
      const res = await commitMappedSheets(jobs, store, useStore.getState);
      const summary = res.summaryParts.length > 0 ? res.summaryParts.join(', ') : `${res.totalProcessed} records`;
      const skipMsg = res.totalSkipped > 0 ? ` (${res.totalSkipped} duplicate bills skipped)` : '';
      toast(`Synced ${summary}${skipMsg}`, 'success');
      onComplete?.(res);
    } catch (err) {
      toast(`Import failed: ${err.message}`, 'error');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      {/* Multi-Sheet Workbook Checklist */}
      {isMultiSheet && (
        <div style={{ padding: 10, borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={14} style={{ color: 'var(--acc)' }} />
            <span>Multi-Sheet Workbook Detected ({selectedSheets.length} selected)</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
            {initialSheetState.sheetList.map(item => {
              const eType = entityOverrides[item.sheetName] || item.detectedType;
              const isChecked = Boolean(sheetSelection[item.sheetName]);
              const isActive = activeSheetName === item.sheetName;
              const canImport = Boolean(ENTITY_FIELD_SPECS[eType]) && item.rowCount > 0;
              return (
                <div
                  key={item.sheetName}
                  onClick={() => setActiveSheetName(item.sheetName)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    background: isActive ? 'var(--acb)' : 'var(--surf)',
                    border: `1px solid ${isActive ? 'var(--acc)' : 'var(--bor-subtle)'}`
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <input
                      type="checkbox"
                      checked={isChecked && canImport}
                      disabled={!canImport}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setSheetSelection(prev => ({ ...prev, [item.sheetName]: e.target.checked }))}
                    />
                    <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--tx)' }}>{item.sheetName}</span>
                    <span style={{ fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>{item.rowCount} rows</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {item.reason && !isChecked ? (
                      <span style={{ fontSize: 10.5, color: 'var(--tx3)' }}>{item.reason}</span>
                    ) : (
                      <Badge v={canImport ? 'acc' : 'default'}>
                        {IMPORT_ENTITY_LABELS[eType] || 'View Only'}
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Sheet Controls & Column Mapper Toggle */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <Field label={isMultiSheet ? `Target Ledger for "${activeSheetName}"` : 'Import As Ledger'}>
            <select className="select" value={activeEntity} onChange={(e) => handleEntityChange(e.target.value)}>
              {Object.entries(IMPORT_ENTITY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </Field>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowMapper(prev => !prev)}
            style={{ fontSize: 12, gap: 6 }}
          >
            <SlidersHorizontal size={13} />
            <span>{showMapper ? 'Hide Column Mapper' : 'Map Columns'}</span>
          </button>
          {showMapper && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleSavePreset}
              style={{ fontSize: 12, gap: 5, color: 'var(--acc)' }}
              title="Remember this column layout for future imports"
            >
              <BookmarkCheck size={13} />
              <span>Save Preset</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Editable Column Mapper */}
      {showMapper && (
        <div style={{ padding: 10, borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor)', maxHeight: 200, overflowY: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
            {specs.map(sp => {
              const curIdx = activeMapping[sp.key] ?? -1;
              return (
                <div key={sp.key} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <label style={{ fontSize: 11, fontWeight: 500, color: 'var(--tx2)' }}>
                    {sp.label}{sp.required ? <span style={{ color: 'var(--red)', marginLeft: 2 }}>*</span> : ''}
                  </label>
                  <select
                    className="select"
                    value={curIdx}
                    onChange={(e) => handleColumnChange(sp.key, Number(e.target.value))}
                    style={{ fontSize: 11.5, padding: '4px 8px' }}
                  >
                    <option value={-1}>— Not Mapped —</option>
                    {activeHeaders.map((h, hIdx) => (
                      <option key={hIdx} value={hIdx}>
                        {h || `Column ${hIdx + 1}`} {activeRows[1]?.[hIdx] ? `(${String(activeRows[1][hIdx]).slice(0, 18)})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Dry-Run Validation Summary Pills */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '8px 12px', borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge v="grn">+{dryRun.newCount} New</Badge>
          <Badge v="acc">~{dryRun.updateCount} Update</Badge>
          {dryRun.skippedCount > 0 && <Badge v="ylw">{dryRun.skippedCount} Skipped</Badge>}
        </div>
        {dryRun.warnings.length > 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
            <AlertTriangle size={13} />
            <span>{dryRun.warnings[0]}</span>
          </div>
        )}
      </div>

      {/* Preview Table of Mapped Records */}
      {dryRun.previewItems.length > 0 && (
        <div style={{ border: '1px solid var(--bor-subtle)', borderRadius: 'var(--r-sm)', overflowX: 'auto', maxHeight: 190, background: 'var(--surf)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
            <thead>
              <tr style={{ background: 'var(--surf2)', borderBottom: '1px solid var(--bor)', textAlign: 'left', color: 'var(--tx2)' }}>
                <th style={{ padding: '6px 8px', width: 72 }}>Action</th>
                <th style={{ padding: '6px 8px' }}>Record</th>
                <th style={{ padding: '6px 8px' }}>Details</th>
                <th style={{ padding: '6px 8px', textAlign: 'right' }}>Value</th>
              </tr>
            </thead>
            <tbody>
              {dryRun.previewItems.map((it, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                  <td style={{ padding: '5px 8px' }}>
                    <Badge v={it.action === 'NEW' ? 'grn' : it.action === 'UPDATE' ? 'acc' : 'ylw'}>
                      {it.action}
                    </Badge>
                  </td>
                  <td style={{ padding: '5px 8px', fontWeight: 600, color: 'var(--tx)' }}>{it.title}</td>
                  <td style={{ padding: '5px 8px', color: 'var(--tx2)' }}>{it.sub || '—'}</td>
                  <td className="num-mono" style={{ padding: '5px 8px', textAlign: 'right', color: 'var(--tx)' }}>{it.amount || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
        <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
          Safe merge: matches update by Phone, GSTIN, SKU, or Name; duplicate Bill Nos skip cleanly.
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          {onCancel && <Btn v="ghost" sz="md" onClick={onCancel} disabled={committing}>Change File</Btn>}
          <Btn
            v="pri"
            sz="md"
            data-submit="true"
            onClick={handleCommitSpreadsheet}
            loading={committing}
            icon={<CheckCircle2 size={14} />}
          >
            {isMultiSheet
              ? `Sync ${selectedSheets.length} Selected Sheets`
              : `Import ${dryRun.newCount + dryRun.updateCount} Records`}
          </Btn>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable App-Wide Quick Import / Export Hub Modal (opened via Alt+E, Ctrl+K, or module toolbars).
 */
export default function DataExchangeModal({ isOpen, onClose, initialTab = 'export', defaultEntity = 'inventory' }) {
  const store = useStore();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [parsedFile, setParsedFile] = useState(null);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
      setParsedFile(null);
    }
  }

  if (!isOpen) return null;

  const csvSheets = generateAllCSVs(store);

  const handleFullBackupDownload = () => {
    const snap = store.exportStoreSnapshot();
    const res = downloadStoreBackupFile(snap);
    toast(`Saved complete store backup: ${res.filename}`, 'success');
  };

  return (
    <Modal onClose={onClose} maxWidth="780px" className="modal-compact">
      <div className="modal-inner-flex">
        <ModalHeader
          icon={<HardDrive size={18} strokeWidth={1.75} />}
          title="Quick Export & Import Hub"
          subtitle="1-click Excel workbooks, full store backups (.rfbackup), and smart Tally / vendor imports"
          onClose={onClose}
        />

        <div className="modal-tabs-strip">
          <Tabs
            active={activeTab}
            onChange={setActiveTab}
            tabs={[
              ['export', 'Export & Backup', <Download size={13} key="exp" />],
              ['import', 'Import Data / Restore', <UploadCloud size={13} key="imp" />]
            ]}
          />
        </div>

        <ModalBody>
          {activeTab === 'export' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                <div style={{ padding: 14, borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileSpreadsheet size={16} style={{ color: 'var(--acc)' }} />
                    <span>Full Excel Workbook (.xlsx)</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                    Exports all 11 tabs including Customers, Suppliers, Stock, Sales, Purchase Line Items &amp; Expenses.
                  </div>
                  <Btn
                    v="pri"
                    sz="sm"
                    icon={<Download size={14} />}
                    onClick={() => {
                      const res = exportAllToXLSX(store);
                      toast(`Downloaded ${res.filename} (${res.sheetCount} sheets)`, 'success');
                    }}
                  >
                    Download Full Excel (.xlsx)
                  </Btn>
                </div>

                <div style={{ padding: 14, borderRadius: 'var(--r-sm)', background: 'var(--surf2)', border: '1px solid var(--bor)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileArchive size={16} style={{ color: 'var(--grn)' }} />
                    <span>Complete Store Backup (.rfbackup)</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                    1-file lossless archive with store profile, logo, UPI QR, invoices, purchases, stock &amp; ledgers.
                  </div>
                  <Btn
                    v="ghost"
                    sz="sm"
                    icon={<Download size={14} />}
                    onClick={handleFullBackupDownload}
                    style={{ border: '1px solid var(--bor)', background: 'var(--surf)' }}
                  >
                    Download Full Backup (.rfbackup)
                  </Btn>
                </div>
              </div>

              {defaultEntity && ENTITY_FIELD_SPECS[defaultEntity] && (
                <div style={{ padding: 12, borderRadius: 'var(--r-sm)', background: 'var(--acb)', border: '1px solid var(--bor)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--tx)' }}>
                    Quick Export Current View: <strong>{IMPORT_ENTITY_LABELS[defaultEntity]}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Btn
                      v="pri"
                      sz="sm"
                      icon={<FileSpreadsheet size={13} />}
                      onClick={() => {
                        const res = exportSingleEntity(store, defaultEntity, 'xlsx');
                        toast(`Downloaded ${res.filename} (${res.count} records)`, 'success');
                      }}
                    >
                      Export .XLSX
                    </Btn>
                    <Btn
                      v="ghost"
                      sz="sm"
                      onClick={() => {
                        const res = exportSingleEntity(store, defaultEntity, 'csv');
                        toast(`Downloaded ${res.filename} (${res.count} records)`, 'success');
                      }}
                      style={{ background: 'var(--surf)', border: '1px solid var(--bor)' }}
                    >
                      Export .CSV
                    </Btn>
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 8 }}>
                  Individual Ledger Sheets
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                  {csvSheets.map(sheet => (
                    <div
                      key={sheet.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 'var(--r-sm)',
                        background: 'var(--surf2)',
                        border: '1px solid var(--bor-subtle)'
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sheet.title}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>
                          {sheet.count} rows
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ fontSize: 11, padding: '2px 6px' }}
                          onClick={() => {
                            const out = downloadSingleSheetXLSX(sheet.filename, sheet.content, sheet.title);
                            toast(`Downloaded ${out}`, 'success');
                          }}
                        >
                          XLSX
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ fontSize: 11, padding: '2px 6px' }}
                          onClick={() => {
                            downloadCSV(sheet.filename, sheet.content);
                            toast(`Downloaded ${sheet.filename}`, 'success');
                          }}
                        >
                          CSV
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : !parsedFile ? (
            <SpreadsheetDropzone
              defaultEntity={defaultEntity}
              onFileParsed={(parsed) => setParsedFile(parsed)}
            />
          ) : (
            <SmartImportWorkspace
              parsedFile={parsedFile}
              defaultEntity={defaultEntity}
              onCancel={() => setParsedFile(null)}
              onComplete={() => {
                setParsedFile(null);
                onClose?.();
              }}
            />
          )}
        </ModalBody>

        <ModalFooter>
          <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
            Tip: Press <kbd>Alt+X</kbd> anytime to open Export / Import
          </span>
          <Btn v="ghost" sz="md" onClick={onClose}>
            Close
          </Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}
