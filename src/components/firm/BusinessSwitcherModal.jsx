import { useState, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import { Modal, ModalHeader, ModalBody, ModalFooter, Btn, Field, Badge, toast } from '../ui/index.jsx';
import { STATES, BUSINESS_TYPES, getBusinessType } from '../../lib/constants.js';
import {
  Building2,
  Plus,
  Check,
  Edit3,
  Trash2,
  ArrowRight,
  ShieldCheck,
  Store
} from 'lucide-react';

export default function BusinessSwitcherModal({ isOpen, onClose, onOpenDetails }) {
  const { firms, activeFirmId, switchFirm, createFirm, deleteFirm } = useStore();
  const createFormRef = useRef(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [newBiz, setNewBiz] = useState({
    firm_name: '',
    business_nature: 'retail',
    gst_scheme: 'regular',
    composition_category: 'trader',
    state: '',
    gst_registered: true,
    gstin: '',
    phone: '',
    address: '',
    upi_id: '',
    inv_prefix: 'INV',
  });

  if (!isOpen) return null;

  const handleSwitch = async (id, name) => {
    if (id === activeFirmId) {
      toast(`Already working in ${name}`, 'info');
      onClose();
      return;
    }
    await switchFirm(id);
    toast(`Switched active firm to ${name} ✓`, 'success');
    onClose();
  };

  const handleDelete = async (e, id, name) => {
    e.stopPropagation();
    if ((firms || []).length <= 1) {
      toast('Cannot delete the only existing business workspace', 'error');
      return;
    }
    const confirmed = window.confirm(`Permanently delete business "${name}"? All associated invoices, khata & stock will be deleted.`);
    if (!confirmed) return;

    try {
      await deleteFirm(id);
      toast(`Deleted business "${name}"`, 'info');
    } catch (err) {
      toast(err.message || 'Failed to delete business', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newBiz.firm_name.trim()) {
      toast('Please enter a business / company name', 'error');
      return;
    }

    setBusy(true);
    try {
      await createFirm({
        name: newBiz.firm_name.trim(),
        business_nature: newBiz.business_nature,
        gst_scheme: newBiz.gst_scheme,
        composition_category: newBiz.composition_category,
        state: newBiz.state,
        gst_registered: newBiz.gst_registered,
        gstin: (newBiz.gstin || '').trim().toUpperCase(),
        phone: (newBiz.phone || '').trim(),
        address: (newBiz.address || '').trim(),
        upi_id: (newBiz.upi_id || '').trim(),
        inv_prefix: (newBiz.inv_prefix || 'INV').trim().toUpperCase(),
      });
      toast(`Business "${newBiz.firm_name.trim()}" created successfully ✓`, 'success');
      setShowAddForm(false);
      setNewBiz({
        firm_name: '',
        business_nature: 'retail',
        gst_scheme: 'regular',
        composition_category: 'trader',
        state: '',
        gst_registered: true,
        gstin: '',
        phone: '',
        address: '',
        upi_id: '',
        inv_prefix: 'INV',
      });
      onClose();
    } catch (err) {
      toast(err.message || 'Failed to create business', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} maxWidth="600px">
      <div className="modal-inner-flex">
        {!showAddForm ? (
          <>
            {/* Header */}
            <ModalHeader
              icon={<Building2 size={20} strokeWidth={2.2} />}
              title="Multi-Business Portfolio"
              subtitle="Switch between firms or register a new commercial entity"
              badge={<Badge v="pri">{(firms || []).length} Firms</Badge>}
              onClose={onClose}
            />

            {/* Business List */}
            <ModalBody style={{ gap: 10 }}>
              {(firms || []).map((f) => {
                const isActive = f.id === activeFirmId;
                const initial = f.name?.[0]?.toUpperCase() || 'B';

                return (
                  <div
                    key={f.id}
                    onClick={() => handleSwitch(f.id, f.name)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: 'var(--r-sm)',
                      background: isActive ? 'var(--surf2)' : 'var(--surf)',
                      border: `1.5px solid ${isActive ? 'var(--acc)' : 'var(--bor)'}`,
                      cursor: 'pointer',
                      transition: 'border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease',
                      position: 'relative'
                    }}
                    className="tr-click"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 'var(--r-sm)',
                          background: isActive ? 'var(--acc)' : 'var(--surf3)',
                          color: isActive ? '#ffffff' : 'var(--tx)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 15,
                          fontWeight: 800,
                          flexShrink: 0
                        }}
                      >
                        {initial}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {f.name}
                          </span>
                          {isActive && (
                            <Badge v="pri" dot>
                              Active Workspace
                            </Badge>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 600, color: 'var(--acc)' }}>
                            {getBusinessType(f.business_nature)?.shortLabel || 'Retail POS'}
                          </span>
                          <span>•</span>
                          <span>{f.state || 'Local'}</span>
                          {f.gstin && (
                            <>
                              <span>•</span>
                              <span className="num-mono" style={{ color: 'var(--tx3)' }}>{f.gstin}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {isActive ? (
                        <Btn
                          v="ghost"
                          sz="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            onOpenDetails?.();
                          }}
                          icon={<Edit3 size={13} />}
                          title="Edit business details"
                        >
                          Settings
                        </Btn>
                      ) : (
                        <>
                          <Btn
                            v="pri"
                            sz="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSwitch(f.id, f.name);
                            }}
                            icon={<ArrowRight size={13} />}
                          >
                            Switch
                          </Btn>
                          {(firms || []).length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, f.id, f.name)}
                              className="modal-close-btn"
                              style={{ width: 30, height: 30, color: 'var(--red)' }}
                              title="Delete business"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </ModalBody>

            {/* Bottom Add Trigger Footer */}
            <ModalFooter>
              <div style={{ fontSize: 11.5, color: 'var(--tx3)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} style={{ color: 'var(--grn)', flexShrink: 0 }} />
                <span>Isolated ledgers, stock &amp; billing series per business</span>
              </div>
              <Btn
                v="pri"
                sz="md"
                onClick={() => setShowAddForm(true)}
                icon={<Plus size={14} strokeWidth={2.5} />}
              >
                Add Business
              </Btn>
            </ModalFooter>
          </>
        ) : (
          /* Add New Business Form */
          <div
            ref={createFormRef}
            onKeyDown={(e) => handleLinearFormKeyDown(e, createFormRef.current, { onSubmit: () => handleCreate({ preventDefault: () => {} }) })}
            className="modal-form-flex"
          >
            <ModalHeader
              icon={<Store size={18} strokeWidth={1.75} />}
              title="Register New Business"
              subtitle="Create an isolated company workspace with custom GST & numbering"
              onClose={() => setShowAddForm(false)}
            />

            <ModalBody style={{ gap: 12 }}>
              <div style={{ padding: '10px 12px', background: 'var(--surf2)', borderRadius: 'var(--r-sm)', border: '1px solid var(--bor)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <Building2 size={16} strokeWidth={1.75} style={{ color: 'var(--acc)', flexShrink: 0 }} />
                <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                  Invoices, customers, stock, and bank accounts remain strictly isolated per business.
                </div>
              </div>

              <Field label="Business / Company Name" required>
                <input
                  className="input"
                  value={newBiz.firm_name}
                  onChange={(e) => setNewBiz((prev) => ({ ...prev, firm_name: e.target.value }))}
                  placeholder="e.g. Metro Electronics Pvt Ltd"
                  autoFocus
                />
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Business Type" hint="Configures invoice prefix, layout &amp; tax mode">
                  <select
                    className="select"
                    value={newBiz.business_nature}
                    onChange={(e) => {
                      const val = e.target.value;
                      const b = getBusinessType(val);
                      const prevB = getBusinessType(newBiz.business_nature);
                      const isOldPrefixDefault = !newBiz.inv_prefix || newBiz.inv_prefix === prevB.defaultPrefix;
                      setNewBiz((prev) => ({
                        ...prev,
                        business_nature: val,
                        inv_prefix: isOldPrefixDefault ? b.defaultPrefix : prev.inv_prefix,
                        gst_registered: b.isComposition ? true : prev.gst_registered
                      }));
                    }}
                  >
                    {BUSINESS_TYPES.map((bn) => (
                      <option key={bn.value} value={bn.value}>{bn.label}</option>
                    ))}
                  </select>
                </Field>

                <Field label="State / Jurisdiction">
                  <select
                    className="select"
                    value={newBiz.state}
                    onChange={(e) => setNewBiz((prev) => ({ ...prev, state: e.target.value }))}
                  >
                    <option value="">— Select State —</option>
                    {STATES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* Business Type Quick Capability Info */}
              {(() => {
                const b = getBusinessType(newBiz.business_nature);
                return (
                  <div style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--surf2)',
                    border: '1px solid var(--bor)',
                    fontSize: 11,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
                      <span style={{ fontWeight: 700, color: 'var(--tx)', whiteSpace: 'nowrap' }}>{b.shortLabel}:</span>
                      <span style={{ color: 'var(--tx2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.desc}</span>
                    </div>
                    <span style={{ fontWeight: 700, color: 'var(--acc)', fontFamily: 'var(--ffm)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                      {b.defaultPrefix} · {b.defaultPrint.toUpperCase()}
                    </span>
                  </div>
                );
              })()}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="Contact Phone">
                  <input
                    className="input"
                    type="tel"
                    value={newBiz.phone}
                    onChange={(e) => setNewBiz((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                  />
                </Field>

                <Field label="Invoice Prefix" hint="Series identifier (e.g. METRO, RF)">
                  <input
                    className="input num-mono"
                    value={newBiz.inv_prefix}
                    onChange={(e) => setNewBiz((prev) => ({ ...prev, inv_prefix: e.target.value.toUpperCase() }))}
                    placeholder="INV"
                    maxLength={6}
                  />
                </Field>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Field label="GST Regime">
                  <select
                    className="select"
                    value={newBiz.gst_scheme}
                    onChange={(e) => {
                      const sc = e.target.value;
                      setNewBiz(prev => ({
                        ...prev,
                        gst_scheme: sc,
                        gst_registered: sc !== 'unregistered',
                      }));
                    }}
                  >
                    <option value="regular">Regular GST Taxpayer</option>
                    <option value="composition">Composition Scheme (Sec 10)</option>
                    <option value="unregistered">Unregistered (Below Limit)</option>
                  </select>
                </Field>

                {newBiz.gst_scheme === 'composition' ? (
                  <Field label="Composition Trade">
                    <select
                      className="select"
                      value={newBiz.composition_category}
                      onChange={(e) => setNewBiz(prev => ({ ...prev, composition_category: e.target.value }))}
                    >
                      <option value="trader">Trader / Retail (1%)</option>
                      <option value="restaurant">Restaurant (5%)</option>
                      <option value="service">Services (6%)</option>
                      <option value="manufacturer">Manufacturer (1%)</option>
                    </select>
                  </Field>
                ) : (
                  <Field label="GSTIN (15 Digits)" required={newBiz.gst_scheme === 'regular'}>
                    <input
                      className="input num-mono"
                      value={newBiz.gstin}
                      onChange={(e) => setNewBiz((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))}
                      placeholder="07AAAAA0000A1Z5"
                      maxLength={15}
                      disabled={newBiz.gst_scheme === 'unregistered'}
                    />
                  </Field>
                )}
              </div>

              {newBiz.gst_scheme === 'composition' && (
                <Field label="GSTIN (15 Digits)" required>
                  <input
                    className="input num-mono"
                    value={newBiz.gstin}
                    onChange={(e) => setNewBiz((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))}
                    placeholder="07AAAAA0000A1Z5"
                    maxLength={15}
                  />
                </Field>
              )}

              <Field label="Registered Address">
                <input
                  className="input"
                  value={newBiz.address}
                  onChange={(e) => setNewBiz((prev) => ({ ...prev, address: e.target.value }))}
                  placeholder="Building, street, city and pin"
                />
              </Field>

              <Field label="UPI ID (VPA)" hint="For QR code generation on bills">
                <input
                  className="input num-mono"
                  value={newBiz.upi_id}
                  onChange={(e) => setNewBiz((prev) => ({ ...prev, upi_id: e.target.value }))}
                  placeholder="business@upi"
                />
              </Field>
            </ModalBody>

            <ModalFooter>
              <Btn v="ghost" sz="md" tabIndex={-1} onClick={() => setShowAddForm(false)} disabled={busy}>
                Cancel
              </Btn>
              <Btn v="pri" sz="md" data-submit="true" onClick={handleCreate} loading={busy} icon={<Check size={14} />}>
                Create & Switch Workspace
              </Btn>
            </ModalFooter>
          </div>
        )}
      </div>
    </Modal>
  );
}
