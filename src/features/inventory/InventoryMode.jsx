import { useState, useRef } from 'react';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate, uid, today, r2 } from '../../engine/calc.js';
import { evaluateStockState } from '../../engine/machines/index.js';
import {
  Card,
  BezelCard,
  Btn,
  Badge,
  Table,
  TR,
  TD,
  Empty,
  Alert,
  Field,
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  toast
} from '../../components/ui/index.jsx';
import {
  Boxes,
  Warehouse,
  UploadCloud,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  QrCode,
  Layers,
  ShoppingBag
} from 'lucide-react';
import { UNITS, GST_SLABS } from '../../lib/constants.js';
import { handleLinearFormKeyDown } from '../../lib/keyboard.js';
import { parseSpreadsheetFile, downloadImportTemplateXLSX } from '../../lib/xlsx-io.js';
import { importInventoryFromRows } from '../../lib/csv-importer.js';
import RecordPurchaseModal from '../business/RecordPurchaseModal.jsx';

export default function InventoryMode() {
  const { inventory, invItemForm, gdwFilter, invTab, patch } = useStore();
  const [formOpen, setFormOpen] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [inwardItem, setInwardItem] = useState(null);
  const lowStock = inventory.filter(i => Number(i.stock) <= Number(i.low_stock_alert ?? 5));
  const filtered = gdwFilter ? inventory.filter(i => (i.godown || 'Main') === gdwFilter) : inventory;

  const handleOpenInward = (item = null) => {
    setInwardItem(item);
    setPurchaseModalOpen(true);
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div>
          <h1 className="page-header-title">Item Catalog &amp; Stock</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="hero-pill" style={{ fontSize: 11.5 }}>
            <Boxes size={13} style={{ color: 'var(--acc)' }} />
            {inventory.length} Items
          </span>
          {inventory.length > 0 && lowStock.length > 0 && (
            <span className="hero-pill" style={{ fontSize: 11.5, color: 'var(--red)', borderColor: 'rgba(220, 38, 38, 0.3)', background: 'var(--rdb)' }}>
              <AlertTriangle size={13} />
              {lowStock.length} Low Stock
            </span>
          )}
          <Btn
            v="pri"
            sz="sm"
            icon={<ShoppingBag size={14} />}
            onClick={() => handleOpenInward(null)}
            style={{ fontWeight: 700, background: 'var(--ylw)', borderColor: 'var(--ylw)', color: '#000' }}
            title="Single-entry: Purchase bill increments stock and updates costs"
          >
            Inward Stock
          </Btn>
          <Btn
            v="pri"
            sz="sm"
            icon={<Plus size={14} />}
            onClick={() => {
              if (invItemForm) patch({ invItemForm: null });
              setFormOpen(!formOpen);
            }}
            style={{ fontWeight: 700 }}
          >
            {formOpen || invItemForm ? 'Close Form' : 'Add Item'}
          </Btn>
          <Btn v="ghost" sz="sm" icon={<Warehouse size={13} />} onClick={() => patch({ invTab: 'godowns' })}>Godowns</Btn>
          <Btn v="ghost" sz="sm" icon={<UploadCloud size={13} />} onClick={() => patch({ invTab: 'import', importPreview: null })}>Import CSV</Btn>
          {gdwFilter && <Btn v="acc" sz="sm" onClick={() => patch({ gdwFilter: '' })}>Clear Filter</Btn>}
        </div>
      </div>

      {invTab === 'godowns' ? <GodownView /> :
       invTab === 'import'  ? <ImportView /> : (
        <>
          {(formOpen || invItemForm) && (
            <ItemForm onCancel={() => { patch({ invItemForm: null }); setFormOpen(false); }} />
          )}
          <BatchModal />
          {filtered.length === 0 ? (
            <Card>
              <Empty
                title={gdwFilter ? `No items in ${gdwFilter}` : 'No inventory registered'}
                sub="Register items to track stock, selling prices, and print barcode labels."
                action={
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Btn
                      v="pri"
                      sz="sm"
                      icon={<ShoppingBag size={14} />}
                      onClick={() => handleOpenInward(null)}
                      style={{ fontWeight: 700, background: 'var(--ylw)', borderColor: 'var(--ylw)', color: '#000' }}
                    >
                      + Inward via Purchase Bill
                    </Btn>
                    {!formOpen && (
                      <Btn
                        v="ghost"
                        sz="sm"
                        icon={<Plus size={14} />}
                        onClick={() => setFormOpen(true)}
                        style={{ fontWeight: 700 }}
                      >
                        + Add First Product
                      </Btn>
                    )}
                  </div>
                }
              />
            </Card>
          ) : (
            <ItemTable items={filtered} onEdit={() => setFormOpen(true)} onInward={handleOpenInward} />
          )}
        </>
      )}

      {/* Inward Stock / Purchase Bill Modal */}
      <RecordPurchaseModal
        isOpen={purchaseModalOpen}
        onClose={() => {
          setPurchaseModalOpen(false);
          setInwardItem(null);
        }}
        initialItem={inwardItem}
      />
    </div>
  );
}

function ItemForm({ onCancel }) {
  const { invItemForm, inv_categories, firm, save, patch, auditLog } = useStore();
  const itemFormRef = useRef(null);
  const isReg = firm?.gst_registered;
  const f = invItemForm || { id: '', name: '', make: '', unit: 'pcs', rate: '', mrp: '', purchase_rate: '', price_mode: 'excl', item_type: 'product', category: '', gst_rate: 18, hsn: '', stock: '', discount: '', barcode: '', low_stock_alert: '', godown: 'Main', batches: [] };
  const upd = p => patch({ invItemForm: { ...f, ...p } });

  const saveItem = async () => {
    if (!f.name?.trim()) { toast('Item name required', 'error'); return; }
    const item = {
      ...f,
      name: f.name.trim(),
      rate: Number(f.rate || 0),
      purchase_rate: Number(f.purchase_rate || 0),
      mrp: Number(f.mrp || 0),
      stock: Number(f.stock || 0),
      low_stock_alert: f.low_stock_alert !== '' && !isNaN(Number(f.low_stock_alert)) ? Number(f.low_stock_alert) : 5,
      id: f.id || uid()
    };
    patch(s => {
      const idx = s.inventory.findIndex(i => i.id === item.id || (i.name.toLowerCase() === item.name.toLowerCase()));
      const inventory = idx >= 0 ? s.inventory.map((x, i) => i === idx ? { ...x, ...item } : x) : [item, ...s.inventory];
      return { inventory, invItemForm: null };
    });
    auditLog('create', 'inventory', item.id, { name: item.name });
    await save();
    toast('Item saved: ' + item.name, 'success');
  };

  return (
    <BezelCard style={{ marginBottom: 18 }}>
      <div
        ref={itemFormRef}
        onKeyDown={e => handleLinearFormKeyDown(e, itemFormRef.current, { onSubmit: saveItem })}
      >
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 12 }}>
        Item SKU Registry &amp; Pricing
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {['product', 'service'].map(t => (
          <button
            key={t}
            type="button"
            onClick={() => upd({ item_type: t })}
            style={{
              flex: 1,
              padding: '8px',
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 'var(--r-sm)',
              cursor: 'pointer',
              background: f.item_type === t ? 'var(--acb)' : 'var(--surf2)',
              border: `1.5px solid ${f.item_type === t ? 'var(--acc)' : 'var(--bor)'}`,
              color: f.item_type === t ? 'var(--acc)' : 'var(--tx2)',
              transition: 'transform 120ms var(--ease-out), background-color 160ms ease'
            }}
          >
            {t === 'product' ? 'Tangible Product' : 'Service / Consulting'}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 0.8fr 0.9fr', gap: 10, marginBottom: 10 }}>
        <Field label="Item Name" required>
          <input className="input" value={f.name} onChange={e => upd({ name: e.target.value })} placeholder="e.g. BLUE STAR" />
        </Field>
        <Field label="Make / Brand">
          <input className="input" value={f.make || ''} onChange={e => upd({ make: e.target.value })} placeholder="e.g. KHANNA / MOHAN" />
        </Field>
        <Field label="Unit">
          <select className="select" value={f.unit} onChange={e => upd({ unit: e.target.value })}>
            {UNITS.map(u => <option key={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="Category">
          <input className="input" value={f.category || ''} onChange={e => upd({ category: e.target.value })} list="inv-cat-list" placeholder="e.g. LOHI / SHAWL" />
          <datalist id="inv-cat-list">
            {inv_categories.map(c => <option key={c} value={c} />)}
          </datalist>
        </Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: f.item_type !== 'service' ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
        <Field label="Selling Rate ₹" required>
          <input
            className="input"
            type="number"
            value={f.rate === 0 || f.rate === '' ? '' : f.rate}
            onChange={e => upd({ rate: e.target.value })}
            placeholder="0.00"
            min="0"
            step="0.01"
          />
        </Field>
        <Field label="Purchase Cost ₹ (AS 2)">
          <input
            className="input"
            type="number"
            value={f.purchase_rate === 0 || f.purchase_rate === '' || !f.purchase_rate ? '' : f.purchase_rate}
            onChange={e => upd({ purchase_rate: e.target.value })}
            placeholder="0.00"
            min="0"
            step="0.01"
          />
        </Field>
        <Field label="MRP ₹">
          <input
            className="input"
            type="number"
            value={f.mrp === 0 || f.mrp === '' || !f.mrp ? '' : f.mrp}
            onChange={e => upd({ mrp: e.target.value })}
            placeholder="0.00"
            min="0"
          />
        </Field>
        {f.item_type !== 'service' && (
          <Field label="Stock Qty">
            <input
              className="input"
              type="number"
              value={f.stock === 0 || f.stock === '' ? '' : f.stock}
              onChange={e => upd({ stock: e.target.value })}
              placeholder="0"
              min="0"
            />
          </Field>
        )}
      </div>
      {isReg && (
        <div className="g3" style={{ marginBottom: 10 }}>
          <Field label="GST Rate" hint="Statutory CBIC rate slab">
            <select className="select" value={f.gst_rate} onChange={e => upd({ gst_rate: Number(e.target.value) })}>
              {GST_SLABS.map(s => <option key={s.rate} value={s.rate}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="HSN / SAC Code" hint="Min 4 digits (e.g. 7113, 1701, 6109)">
            <input
              className="input num-mono"
              value={f.hsn || ''}
              onChange={e => upd({ hsn: e.target.value.replace(/\D/g, '').slice(0, 8) })}
              placeholder="e.g. 1701"
              maxLength={8}
            />
          </Field>
          <Field label="Low Stock Alert">
            <input
              className="input"
              type="number"
              value={f.low_stock_alert === 0 || f.low_stock_alert === '' ? '' : (f.low_stock_alert ?? '')}
              onChange={e => upd({ low_stock_alert: e.target.value })}
              placeholder="5"
              min="0"
            />
          </Field>
        </div>
      )}
      <div className="g2" style={{ marginBottom: 14 }}>
        <Field label="Barcode / SKU">
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="input" value={f.barcode || ''} onChange={e => upd({ barcode: e.target.value })} placeholder="Auto-gen or scan barcode" style={{ flex: 1 }} />
            <Btn v="acc" sz="sm" icon={<QrCode size={13} />} onClick={() => upd({ barcode: String(Math.floor(Math.random() * 90000000 + 10000000)) })}>Gen</Btn>
          </div>
        </Field>
        <Field label="Godown Location">
          <select className="select" value={f.godown || 'Main'} onChange={e => upd({ godown: e.target.value })}>
            {(useStore.getState().godowns || ['Main']).map(g => <option key={g}>{g}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn v="pri" data-submit="true" icon={<Plus size={14} />} onClick={saveItem} style={{ fontWeight: 600 }}>
          {f.id ? 'Update Item SKU' : 'Save Item SKU'}
        </Btn>
        <Btn v="ghost" sz="sm" onClick={() => { patch({ invItemForm: null }); onCancel?.(); }}>
          Cancel
        </Btn>
      </div>
      </div>
    </BezelCard>
  );
}


function ItemTable({ items, onEdit, onInward }) {
  const { patch, save, firm } = useStore();
  const isReg = firm?.gst_registered;
  return (
    <Card flat style={{ padding: 0, overflow: 'hidden' }}>
      <Table headers={['Item SKU & Category', 'Selling Rate', 'Available Stock', 'Barcode', 'Actions']} fintech>
        {items.map(item => {
          const stockEval = evaluateStockState(item);
          return (
            <TR key={item.id} className={stockEval.state === 'LOW_STOCK' || stockEval.state === 'OUT_OF_STOCK' ? 'stock-low' : ''}>
              <TD>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{item.name}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  {item.category && <Badge v="default">{item.category}</Badge>}
                  {item.make && <Badge v="blu">{item.make}</Badge>}
                  {item.godown && item.godown !== 'Main' && <Badge v="acc">{item.godown}</Badge>}
                  {item.batches?.length > 0 && <Badge v="blu">{item.batches.length} batches</Badge>}
                  {isReg && item.hsn && <span style={{ fontSize: 11, color: 'var(--tx3)', fontFamily: 'var(--ffm)' }}>HSN: {item.hsn}</span>}
                </div>
              </TD>
              <TD right mono>
                <div style={{ fontWeight: 700 }}>{fmt(item.rate)}</div>
                {item.purchase_rate > 0 && <div style={{ fontSize: 10.5, color: 'var(--tx2)' }}>Cost: {fmt(item.purchase_rate)}</div>}
                {isReg && <div style={{ fontSize: 10, color: 'var(--tx3)' }}>GST {item.gst_rate}%</div>}
              </TD>
              <TD>
                <div className="num-mono" style={{ fontWeight: 700, color: stockEval.color }}>
                  {item.stock} {item.unit}
                </div>
                <Badge v={stockEval.badgeVariant} dot pulse={stockEval.pulse} style={{ marginTop: 2, fontSize: 10 }}>
                  {stockEval.label}
                </Badge>
              </TD>
              <TD mono style={{ fontSize: 11.5, color: 'var(--tx2)' }}>{item.barcode || '—'}</TD>
              <TD right>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                  {item.item_type !== 'service' && (
                    <Btn
                      v="ghost"
                      sz="sm"
                      icon={<ShoppingBag size={13} />}
                      onClick={() => onInward?.(item)}
                      title="Inward new stock via purchase bill (auto-updates stock & supplier dues)"
                      style={{ color: 'var(--acc)', fontWeight: 700 }}
                    >
                      + Inward
                    </Btn>
                  )}
                  <Btn
                    v="ghost"
                    sz="sm"
                    icon={<Edit3 size={13} />}
                    onClick={() => {
                      patch({ invItemForm: { ...item } });
                      onEdit?.();
                    }}
                  >
                    Edit
                  </Btn>
                  {item.item_type !== 'service' && (
                    <Btn
                      v="ghost"
                      sz="sm"
                      icon={<Layers size={13} />}
                      onClick={() => patch({ batchItemId: item.id, batchForm: { batch_no: '', mfg_date: '', exp_date: '', qty: 0, purchase_rate: 0 } })}
                      title="Batches"
                    >
                      Batches{item.batches?.length > 0 ? ` (${item.batches.length})` : ''}
                    </Btn>
                  )}
                  <Btn
                    v="red"
                    sz="sm"
                    icon={<Trash2 size={13} />}
                    onClick={async () => {
                      if (!confirm('Delete ' + item.name + '?')) return;
                      const iid = item.id;
                      patch(s => ({ inventory: s.inventory.filter(i => i.id !== iid) }));
                      await save();
                      toast('Deleted ' + item.name, 'info');
                    }}
                  />
                </div>
              </TD>
            </TR>
          );
        })}
      </Table>
    </Card>
  );
}


function BatchModal() {
  const { batchItemId, batchForm, inventory, patch, save } = useStore();
  const batchRef = useRef(null);
  const item = batchItemId ? inventory.find(i=>i.id===batchItemId) : null;
  if(!item||!batchForm) return null;
  const bf = batchForm;
  const todayStr = today();

  const saveBatch = async () => {
    if(!bf.batch_no?.trim()){toast('Batch number required','error');return;}
    if(!bf.exp_date){toast('Expiry date required','error');return;}
    if(Number(bf.qty)<=0){toast('Qty must be > 0','error');return;}
    const batch={id:uid(),...bf,qty:Number(bf.qty),purchase_rate:Number(bf.purchase_rate||0),added_at:todayStr};
    patch(s=>({inventory:s.inventory.map(i=>{
      if(i.id!==batchItemId) return i;
      const batches=[...(i.batches||[]),batch];
      return {...i,batches,stock:r2(batches.reduce((a,b)=>a+Number(b.qty||0),0))};
    }),batchForm:{batch_no:'',mfg_date:'',exp_date:'',qty:0,purchase_rate:0}}));
    await save();
    toast('Batch saved','success');
  };

  return (
    <Modal onClose={()=>patch({batchItemId:null,batchForm:null})} maxWidth="580px">
      <div
        ref={batchRef}
        onKeyDown={e => handleLinearFormKeyDown(e, batchRef.current, { onSubmit: saveBatch })}
        className="modal-inner-flex"
      >
        <ModalHeader
          icon={<Layers size={20} strokeWidth={2.2} />}
          title="Batch Stock Manager"
          subtitle={`${item.name} · Current Stock: ${item.stock} ${item.unit}`}
          badge={<Badge v="pri">{(item.batches || []).length} Batches</Badge>}
          onClose={()=>patch({batchItemId:null,batchForm:null})}
        />

        <ModalBody style={{ gap: 14 }}>
          {item.batches?.length > 0 && (
            <Table headers={['Batch No.','Exp Date','Qty','Rate','']}>
              {item.batches.sort((a,b)=>(a.exp_date||'').localeCompare(b.exp_date||'')).map(b=>(
                <TR key={b.id} style={{background:b.exp_date<=todayStr?'var(--rdb)':''}}>
                  <TD style={{fontWeight:600}}>{b.batch_no}</TD>
                  <TD style={{color:b.exp_date<=todayStr?'var(--red)':'',fontWeight:b.exp_date<=todayStr?700:400}}>
                    {fmtDate(b.exp_date)}{b.exp_date<=todayStr?' (EXPIRED)':''}
                  </TD>
                  <TD right mono>{b.qty}</TD>
                  <TD right mono>{b.purchase_rate?fmt(b.purchase_rate):'—'}</TD>
                  <TD><Btn v="red" sz="sm" onClick={async()=>{
                    const bid=b.id;
                    patch(s=>{
                      const inv=s.inventory.map(i=>{
                        if(i.id!==batchItemId) return i;
                        const batches=(i.batches||[]).filter(x=>x.id!==bid);
                        return {...i,batches,stock:r2(batches.reduce((a,x)=>a+Number(x.qty||0),0))};
                      });
                      return {inventory:inv};
                    });
                    await save();
                  }}>Delete</Btn></TD>
                </TR>
              ))}
            </Table>
          )}

          <div style={{fontWeight:700,fontSize:13,color:'var(--tx)'}}>+ Add New Batch</div>
          <div className="g2">
            <Field label="Batch No. *"><input className="input" value={bf.batch_no} onChange={e=>patch({batchForm:{...bf,batch_no:e.target.value}})} placeholder="e.g. BT2024001" /></Field>
            <Field label="Purchase Rate ₹"><input className="input" type="number" value={bf.purchase_rate||''} onChange={e=>patch({batchForm:{...bf,purchase_rate:e.target.value}})} /></Field>
          </div>
          <div className="g3">
            <Field label="Mfg Date"><input className="input" type="date" value={bf.mfg_date||''} onChange={e=>patch({batchForm:{...bf,mfg_date:e.target.value}})} /></Field>
            <Field label="Expiry Date *"><input className="input" type="date" value={bf.exp_date||''} onChange={e=>patch({batchForm:{...bf,exp_date:e.target.value}})} /></Field>
            <Field label="Qty *"><input className="input" type="number" value={bf.qty||''} onChange={e=>patch({batchForm:{...bf,qty:e.target.value}})} min="0" /></Field>
          </div>
        </ModalBody>

        <ModalFooter>
          <Btn v="ghost" sz="md" onClick={()=>patch({batchItemId:null,batchForm:null})}>Cancel</Btn>
          <Btn v="pri" sz="md" onClick={saveBatch}>+ Add Batch</Btn>
        </ModalFooter>
      </div>
    </Modal>
  );
}

function GodownView() {
  const { godowns, inventory, patch, save } = useStore();
  const gdwMap = {};
  godowns.forEach(g=>{ gdwMap[g]={items:[],value:0}; });
  inventory.forEach(item=>{
    const g=item.godown||'Main';
    if(!gdwMap[g]) gdwMap[g]={items:[],value:0};
    gdwMap[g].items.push(item);
    gdwMap[g].value=r2(gdwMap[g].value+item.rate*item.stock);
  });
  return (
    <div>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
        <div style={{fontWeight:700}}>{godowns.length} Storage Godowns</div>
        <div style={{display:'flex',gap:8}}>
          <Btn v="pri" sz="sm" onClick={async()=>{const n=prompt('New godown name:');if(!n?.trim())return;if(godowns.includes(n.trim())){toast('Already exists','error');return;}patch(s=>({godowns:[...s.godowns,n.trim()]}));await save();toast('Added ✓','success');}}>+ Add Godown</Btn>
          <Btn v="ghost" sz="sm" onClick={()=>patch({invTab:'items'})}>← Back</Btn>
        </div>
      </div>
      <div className="g3">
        {Object.entries(gdwMap).map(([g,data])=>(
          <Card refract key={g} onClick={()=>patch({gdwFilter:g,invTab:'items'})} style={{cursor:'pointer'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',marginBottom:8}}>
              <div style={{fontWeight:700}}>{g}</div>
              {g!=='Main'&&<Btn v="red" sz="sm" onClick={async e=>{e.stopPropagation();if(data.items.length>0){toast('Move items out first','error');return;}patch(s=>({godowns:s.godowns.filter(x=>x!==g)}));await save();}}>Delete</Btn>}
            </div>
            <div style={{fontSize:28,fontWeight:800,fontFamily:'var(--ffm)',color:'var(--acc)'}}>{data.items.length}</div>
            <div style={{fontSize:11.5,color:'var(--tx2)',marginTop:4}}>items · {fmt(data.value)} valuation</div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function ImportView() {
  const { importPreview, inventory, patch, save } = useStore();
  const fileRef = useRef();

  const handleFile = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (!parsed.primaryRows || parsed.primaryRows.length < 2) {
        toast('Spreadsheet needs a header row and at least one data row', 'error');
        return;
      }
      const res = importInventoryFromRows(parsed.primaryRows, []);
      patch({ importPreview: res.items });
      toast(`${res.items.length} items parsed from ${file.name}`, 'info');
    } catch (err) {
      toast(err.message || 'Failed to read file', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    const merged = importInventoryFromRows(
      [
        ['Item Name', 'Make', 'Category', 'Barcode / SKU', 'HSN / SAC Code', 'Measurement Unit', 'Purchase Cost', 'Selling Rate', 'MRP', 'Tax Rate', 'Current Stock Balance', 'Min Stock Alert Level', 'Godown'],
        ...(importPreview || []).map(r => [
          r.name, r.make || '', r.category || '', r.barcode || '', r.hsn || '', r.unit || 'pcs',
          r.purchase_rate || 0, r.rate || 0, r.mrp || 0, r.gst_rate ?? 5, r.stock || 0, r.low_stock_alert ?? 5, r.godown || 'Main'
        ])
      ],
      inventory
    );
    patch({ inventory: merged.items, importPreview: null, invTab: 'items' });
    await save();
    toast(`Imported ${importPreview.length} items`, 'success');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 16 }}>Bulk Import Inventory (Excel / CSV)</div>
        <Btn v="ghost" sz="sm" onClick={() => patch({ invTab: 'items', importPreview: null })}>Back</Btn>
      </div>
      {!importPreview ? (
        <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Alert v="info" style={{ fontSize: 12.5 }}>
            <div>
              <strong>Supported formats:</strong> <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code><br />
              <strong>Columns:</strong> <code>Item Name</code>, <code>Make</code>, <code>Category</code>, <code>HSN</code>, <code>Unit</code>, <code>Purchase Cost</code>, <code>Selling Rate</code>, <code>MRP</code>, <code>Tax Rate</code>, <code>Stock</code>, <code>Godown</code>
            </div>
          </Alert>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 16px', background: 'var(--acc)', color: '#fff', borderRadius: 8, fontWeight: 600, fontSize: 13 }}>
              Select Excel / CSV File
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleFile} style={{ display: 'none' }} />
            </label>
            <Btn
              v="ghost"
              sz="md"
              onClick={() => {
                const name = downloadImportTemplateXLSX('inventory');
                toast(`Downloaded ${name}`, 'success');
              }}
            >
              Download Excel Template (.xlsx)
            </Btn>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ fontWeight: 500 }}>{importPreview.length} rows ready for catalog sync</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <label style={{ cursor: 'pointer' }}><Btn v="ghost" sz="sm" as="span">New File</Btn><input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleFile} style={{ display: 'none' }} /></label>
              <Btn v="pri" sz="sm" onClick={confirmImport}>Commit Import ({importPreview.length})</Btn>
            </div>
          </div>
          <Table headers={['Name', 'Make', 'Category', 'Cost', 'Rate', 'Stock', 'Unit', 'GST%', 'HSN']} fintech>
            {importPreview.slice(0, 50).map((r, i) => (
              <TR key={i}>
                <TD style={{ fontWeight: 600 }}>{r.name}</TD>
                <TD style={{ color: 'var(--tx2)' }}>{r.make || '—'}</TD>
                <TD style={{ color: 'var(--tx2)' }}>{r.category || '—'}</TD>
                <TD right mono>{r.purchase_rate ? fmt(r.purchase_rate) : '—'}</TD>
                <TD right mono>{r.rate ? fmt(r.rate) : '—'}</TD>
                <TD right mono>{r.stock || 0}</TD>
                <TD style={{ color: 'var(--tx2)' }}>{r.unit}</TD>
                <TD mono>{r.gst_rate}%</TD>
                <TD style={{ color: 'var(--tx2)', fontFamily: 'var(--ffm)', fontSize: 11 }}>{r.hsn || '—'}</TD>
              </TR>
            ))}
          </Table>
          {importPreview.length > 50 && <div style={{ fontSize: 12, color: 'var(--tx2)', textAlign: 'center', marginTop: 8 }}>And {importPreview.length - 50} more rows</div>}
        </div>
      )}
    </div>
  );
}
