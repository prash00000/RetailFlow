import { useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate, r2 } from '../../engine/calc.js';
import { buildJournals, buildTrialBalance, computePnL } from '../../engine/journals.js';
import {
  Card,
  Tabs,
  Table,
  TR,
  TD,
  Empty,
  Btn,
  Alert,
  Stat
} from '../../components/ui/index.jsx';
import {
  BookOpen,
  Scale,
  Building2,
  Receipt,
  Layers,
  Activity,
  Wallet,
  Plus,
  TrendingUp
} from 'lucide-react';

const AC_TABS = [
  ['daybook', 'Day Book', <BookOpen key="d" size={14} />],
  ['cashbook', 'Cash Book', <Wallet key="c" size={14} />],
  ['trialbal', 'Trial Balance', <Scale key="t" size={14} />],
  ['pnl', 'Profit & Loss (P&L)', <TrendingUp key="p" size={14} />],
  ['balsheet', 'Balance Sheet', <Layers key="b" size={14} />],
  ['bankrecon', 'Bank Recon', <Building2 key="r" size={14} />],
  ['cashflow', 'Cash Flow', <Activity key="f" size={14} />],
  ['jvlist', 'Journal Vouchers', <Receipt key="j" size={14} />],
];

export default function AccountsMode() {
  const {
    acTab,
    drillLedger,
    fyFilter,
    patch,
    inventory,
    invoices,
    purchases,
    expenses,
    personal_expenses,
    payments,
    payments_out,
    credit_notes,
    opening_balances,
    manual_journals,
    customers,
    vendors,
    firm
  } = useStore();

  const journals = useMemo(
    () => buildJournals({ invoices, purchases, expenses, personal_expenses, payments, payments_out, credit_notes, opening_balances, manual_journals, customers, vendors, firm }),
    [invoices, purchases, expenses, personal_expenses, payments, payments_out, credit_notes, opening_balances, manual_journals, customers, vendors, firm]
  );

  const fy = fyFilter === 'all' ? null : fyFilter;
  const fyJ = fy ? journals.filter(j => !j.date || j.id === 'OB' || j.date.startsWith(fy.split('-')[0])) : journals;
  const tb = useMemo(() => buildTrialBalance(fyJ, inventory, {}), [fyJ, inventory]);

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-header-title">General Ledger &amp; Financials</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="hero-pill">
            {fyJ.length} Journal Entries
          </span>
          <Btn v="pri" sz="sm" icon={<Plus size={14} />} onClick={() => patch({ acTab: 'jvlist' })}>
            Journal Voucher
          </Btn>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <Tabs tabs={AC_TABS} active={drillLedger ? 'trialbal' : acTab} onChange={t => patch({ acTab: t, drillLedger: null })} />
      </div>

      {drillLedger
        ? <LedgerDrill name={drillLedger} journals={fyJ} />
        : <>
            {acTab === 'daybook'   && <DayBook journals={fyJ} />}
            {acTab === 'cashbook'  && <DayBook journals={fyJ} cashOnly />}
            {acTab === 'trialbal'  && <TrialBal tb={tb} onDrill={l => patch({ drillLedger: l })} />}
            {acTab === 'pnl'       && <ProfitAndLossView tb={tb} opening_balances={opening_balances} inventory={inventory} />}
            {acTab === 'balsheet'  && <BalSheet tb={tb} />}
            {acTab === 'bankrecon' && <BankRecon journals={fyJ} />}
            {acTab === 'cashflow'  && <CashFlow tb={tb} />}
            {acTab === 'jvlist'    && <JVList />}
          </>}
    </div>
  );
}

function DayBook({ journals, cashOnly }) {
  const F = cashOnly ? journals.filter(j => (j.entries || []).some(e => e.ledger === 'Cash in Hand' || e.ledger === 'Bank Account')) : journals;
  if (!F.length) return <Card><Empty title="No entries recorded" sub="Add invoices, purchases and expenses to generate double-entry records" /></Card>;
  return (
    <div>
      <Alert v="info" style={{ marginBottom: 14, fontSize: 12.5 }}>
        {cashOnly ? 'Cash & Bank Ledger — liquid fund movements chronologically' : 'General Day Book — chronological audit trail of all transactions'}
      </Alert>
      <Card flat style={{ padding: 0, overflow: 'hidden' }}>
        <Table headers={['Date', 'Ref', 'Narration', 'Ledger', 'Debit ₹', 'Credit ₹']} fintech>
          {F.slice(0, 200).flatMap(j => (j.entries || []).map((e, ei) => (
            <TR key={`${j.id}-${ei}`}>
              <TD style={{ color: 'var(--tx2)', fontSize: 11.5, whiteSpace: 'nowrap' }}>{ei === 0 ? fmtDate(j.date) : ''}</TD>
              <TD mono style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 11.5, whiteSpace: 'nowrap' }}>{ei === 0 ? j.ref : ''}</TD>
              <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{ei === 0 ? j.narration : ''}</TD>
              <TD style={{ paddingLeft: ei > 0 ? 28 : 14, fontWeight: 600 }}>{e.ledger}</TD>
              <TD right mono style={{ color: e.dr > 0 ? 'var(--red)' : 'var(--tx2)', fontWeight: e.dr > 0 ? 700 : 400 }}>{e.dr > 0 ? fmt(e.dr) : '—'}</TD>
              <TD right mono style={{ color: e.cr > 0 ? 'var(--grn)' : 'var(--tx2)', fontWeight: e.cr > 0 ? 700 : 400 }}>{e.cr > 0 ? fmt(e.cr) : '—'}</TD>
            </TR>
          )))}
        </Table>
      </Card>
    </div>
  );
}

function TrialBal({ tb, onDrill }) {
  const totDr = r2(Object.values(tb).reduce((a, v) => a + v.dr, 0));
  const totCr = r2(Object.values(tb).reduce((a, v) => a + v.cr, 0));
  const balanced = Math.abs(totDr - totCr) < 1;
  const groups = {};
  Object.entries(tb).forEach(([k, v]) => { const g = v.group || 'Misc'; if (!groups[g]) groups[g] = []; groups[g].push([k, v]); });

  return (
    <div>
      {balanced
        ? <Alert v="ok" style={{ marginBottom: 14 }}>Trial Balance in equilibrium — Total Debits = Total Credits = {fmt(totDr)}</Alert>
        : <Alert v="warn" style={{ marginBottom: 14 }}>Variance detected — Debits {fmt(totDr)} ≠ Credits {fmt(totCr)}</Alert>}
      <Card flat style={{ padding: 0, overflow: 'hidden' }}>
        <Table headers={['Account Ledger', 'Group Category', 'Debit ₹', 'Credit ₹', 'Net Position']} fintech>
          {Object.entries(groups).sort().flatMap(([g, items]) => [
            <tr key={`g-${g}`} style={{ background: 'var(--surf2)' }}>
              <td colSpan={5} style={{ padding: '7px 14px', fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--tx2)' }}>{g}</td>
            </tr>,
            ...items.map(([k, v]) => (
              <TR key={k}>
                <TD><button onClick={() => onDrill(k)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--acc)', fontWeight: 700, fontSize: 12.5 }}>{k}</button></TD>
                <TD style={{ fontSize: 11.5, color: 'var(--tx2)' }}>{v.group}</TD>
                <TD right mono>{v.dr > 0 ? fmt(v.dr) : '—'}</TD>
                <TD right mono>{v.cr > 0 ? fmt(v.cr) : '—'}</TD>
                <TD right mono style={{ fontWeight: 700, color: v.closing >= 0 ? 'var(--grn)' : 'var(--red)' }}>{fmt(Math.abs(v.closing))} {v.closing >= 0 ? 'Dr' : 'Cr'}</TD>
              </TR>
            )),
          ])}
          <tr style={{ background: 'var(--surf2)', borderTop: '2px solid var(--bor)' }}>
            <td colSpan={2} style={{ padding: '10px 14px', fontWeight: 800 }}>TOTAL RECONCILIATION</td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, fontFamily: 'var(--ffm)', color: 'var(--red)' }}>{fmt(totDr)}</td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, fontFamily: 'var(--ffm)', color: 'var(--grn)' }}>{fmt(totCr)}</td>
            <td style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 800, fontFamily: 'var(--ffm)', color: balanced ? 'var(--grn)' : 'var(--red)' }}>{balanced ? 'Reconciled' : 'Diff: ' + fmt(Math.abs(totDr - totCr))}</td>
          </tr>
        </Table>
      </Card>
      <div style={{fontSize:11.5,color:'var(--tx2)',marginTop:10}}>Click any ledger title to inspect granular transaction journal history.</div>
    </div>
  );
}

const SideTable = ({ obj, color }) => (
  <Table headers={['Particulars','₹']}>
    {Object.entries(obj).sort().flatMap(([grp,items])=>[
      <tr key={grp} style={{background:'var(--surf2)'}}><td colSpan={2} style={{padding:'6px 12px',fontSize:10,fontWeight:800,textTransform:'uppercase',color}}>{grp}</td></tr>,
      ...items.map(i=><TR key={i.name}><TD style={{paddingLeft:24}}>{i.name}</TD><TD right style={{fontWeight:600}}>{fmt(i.amount)}</TD></TR>),
    ])}
    <tr style={{background:'var(--surf2)'}}><td style={{padding:'8px 12px',fontWeight:700}}>TOTAL</td><td style={{textAlign:'right',padding:'8px 12px',fontWeight:700}}>{fmt(Object.values(obj).flat().reduce((a,i)=>a+i.amount,0))}</td></tr>
  </Table>
);

function BalSheet({ tb }) {
  const { opening_balances } = useStore();
  const { netProfit } = computePnL(tb, opening_balances);
  const sources={}, application={};
  Object.entries(tb).forEach(([k,v])=>{
    if(v.type==='income'||v.type==='expense') return;
    const isDr = v.closing > 0;
    const isCr = v.closing < 0;
    const absBal = Math.abs(v.closing);
    if(!absBal) return;

    let side;
    if (v.drNormal) {
      side = isDr ? 'application' : 'sources';
    } else {
      side = isCr ? 'sources' : 'application';
    }

    const grp = v.group || 'Misc';
    const bucket = side === 'sources' ? sources : application;
    if(!bucket[grp]) bucket[grp] = [];
    bucket[grp].push({ name: k, amount: absBal });
  });
  if(!sources['Capital']) sources['Capital']=[];
  sources['Capital'].push({name:'Net Profit / (Loss)',amount:netProfit});
  const totS=r2(Object.values(sources).flat().reduce((a,i)=>a+i.amount,0));
  const totA=r2(Object.values(application).flat().reduce((a,i)=>a+i.amount,0));
  const diff=r2(Math.abs(totS-totA));

  return (
    <div>
      <div className="stats stats-2" style={{marginBottom:16}}>
        <Stat label="Sources of Funds" value={fmt(totS)} sub="Capital + Liabilities" color="var(--grn)" />
        <Stat label="Application of Funds" value={fmt(totA)} sub="Assets" color="var(--acc)" />
      </div>
      {diff>1
        ? <Alert v="warn" style={{marginBottom:12}}>Out of balance by {fmt(diff)} — check opening balances</Alert>
        : <Alert v="ok" style={{marginBottom:12}}>Balance Sheet in equilibrium — Sources = Application = {fmt(totS)}</Alert>}
      <div className="g2">
        <div><div style={{fontWeight:600,fontSize:13,color:'var(--grn)',marginBottom:8}}>Sources of Funds</div><SideTable obj={sources} color="var(--grn)" /></div>
        <div><div style={{fontWeight:600,fontSize:13,color:'var(--acc)',marginBottom:8}}>Application of Funds</div><SideTable obj={application} color="var(--acc)" /></div>
      </div>
    </div>
  );
}

function BankRecon({ journals }) {
  const { bank_recon, opening_balances, patch, save } = useStore();
  const bankJ = journals.filter(j=>(j.entries||[]).some(e=>e.ledger==='Bank Account'||e.ledger==='Cash in Hand'));
  const recon  = bank_recon||[];
  const unrecon= bankJ.filter(j=>!recon.find(r=>r.journal_id===j.id));
  const reconciled=bankJ.filter(j=> recon.find(r=>r.journal_id===j.id));
  const bookBal=r2(bankJ.reduce((a,j)=>a+(j.entries||[]).filter(e=>e.ledger==='Bank Account'||e.ledger==='Cash in Hand').reduce((b,e)=>b+e.dr-e.cr,0),(opening_balances?.cash_in_hand||0)+(opening_balances?.bank_balance||0)));

  const toggle=async(jid,matched)=>{
    const updated=matched?[...recon,{journal_id:jid,matched_at:new Date().toISOString()}]:recon.filter(r=>r.journal_id!==jid);
    patch({bank_recon:updated}); await save();
  };

  return (
    <div>
      <div className="stats stats-3" style={{marginBottom:16}}>
        <Stat label="Book Balance" value={fmt(bookBal)} />
        <Stat label="Unreconciled" value={unrecon.length} color="var(--red)" />
        <Stat label="Reconciled" value={reconciled.length} color="var(--grn)" />
      </div>
      <Alert v="info" style={{marginBottom:12}}>Mark transactions as matched after verifying against your bank statement.</Alert>
      <div style={{fontWeight:600,fontSize:13,marginBottom:8}}>Unreconciled ({unrecon.length})</div>
      {unrecon.length===0 ? <div style={{fontSize:13,color:'var(--tx2)'}}>All transactions reconciled</div> :
        <Table headers={['Date','Ref','Narration','Amount','']}>
          {unrecon.slice(0,40).map(j=>{
            const e=(j.entries||[]).find(e=>e.ledger==='Bank Account'||e.ledger==='Cash in Hand');
            if(!e) return null;
            const amt=e.dr>e.cr?e.dr:-e.cr;
            return (<TR key={j.id}>
              <TD style={{color:'var(--tx2)',fontSize:11.5}}>{fmtDate(j.date)}</TD>
              <TD style={{color:'var(--acc)',fontWeight:600,fontSize:11.5}}>{j.ref}</TD>
              <TD style={{fontSize:12}}>{j.narration}</TD>
              <TD right style={{fontWeight:600,color:amt>0?'var(--grn)':'var(--red)'}}>{fmt(Math.abs(amt))}</TD>
              <TD><Btn v="grn" sz="sm" onClick={()=>toggle(j.id,true)}>Match</Btn></TD>
            </TR>);
          })}
        </Table>}
      {reconciled.length>0&&<>
        <div style={{fontWeight:700,fontSize:13,margin:'16px 0 8px'}}>Reconciled ({reconciled.length})</div>
        <Table headers={['Date','Ref','Narration','Amount','']}>
          {reconciled.slice(0,20).map(j=>{
            const e=(j.entries||[]).find(e=>e.ledger==='Bank Account'||e.ledger==='Cash in Hand');
            if(!e) return null;
            return (<TR key={j.id} style={{opacity:.65}}>
              <TD style={{fontSize:11}}>{fmtDate(j.date)}</TD>
              <TD style={{fontSize:11,color:'var(--acc)'}}>{j.ref}</TD>
              <TD style={{fontSize:11}}>{j.narration}</TD>
              <TD right style={{fontSize:11}}>{fmt(Math.abs(e.dr>e.cr?e.dr:-e.cr))}</TD>
              <TD><Btn v="ghost" sz="sm" onClick={()=>toggle(j.id,false)}>Unmatch</Btn></TD>
            </TR>);
          })}
        </Table>
      </>}
    </div>
  );
}

const CFRow = ({ label, val, sub }) => (
  <div style={{display:'flex',justifyContent:'space-between',padding:'8px 0',borderBottom:'1px solid var(--bor)'}}>
    <span style={{fontSize:13,color:sub?'var(--tx2)':'var(--tx)',paddingLeft:sub?16:0,fontWeight:sub?400:600}}>{label}</span>
    <span style={{fontWeight:sub?400:700,color:val>0?'var(--grn)':val<0?'var(--red)':'var(--tx)'}}>{val>0?'+':''}{fmt(val)}</span>
  </div>
);

function CashFlow({ tb }) {
  const { opening_balances:ob } = useStore();
  const { netProfit } = computePnL(tb, ob);
  const dCh     = -(tb['Sundry Debtors']?.closing||0);
  const crCh    =  (tb['Sundry Creditors']?.closing||0);
  const stCh    = -((tb['Closing Stock']?.closing||0)-(tb['Opening Stock']?.dr||ob?.inventory_value||0));
  const gstP    = r2((tb['CGST Payable']?.closing||0)+(tb['SGST Payable']?.closing||0)+(tb['IGST Payable']?.closing||0));
  const opCF    = r2(netProfit+dCh+crCh+stCh+gstP);
  const invCF   = r2(-((tb['Fixed Assets']?.closing||0)-(ob?.fixed_assets||0)));
  const finCF   = r2((ob?.loans_payable||0)+(ob?.capital||0));
  const netCF   = r2(opCF+invCF+finCF);
  const openC   = r2((ob?.cash_in_hand||0)+(ob?.bank_balance||0));

  return (
    <div>
      <div className="stats stats-3" style={{marginBottom:16}}>
        <Stat label="Operating CF" value={fmt(opCF)} color={opCF>=0?'var(--grn)':'var(--red)'} />
        <Stat label="Investing CF" value={fmt(invCF)} color={invCF>=0?'var(--grn)':'var(--red)'} />
        <Stat label="Net Cash Flow" value={fmt(netCF)} color={netCF>=0?'var(--grn)':'var(--red)'} />
      </div>
      <Card>
        <div style={{fontWeight:700,fontSize:14,marginBottom:16}}>Cash Flow Statement (Indirect Method)</div>
        <div style={{fontSize:10,fontWeight:800,color:'var(--grn)',textTransform:'uppercase',letterSpacing:.5,marginBottom:4}}>A. Operating Activities</div>
        <CFRow label="Net Profit / (Loss)" val={netProfit} sub />
        <CFRow label="Change in Debtors" val={dCh} sub />
        <CFRow label="Change in Creditors" val={crCh} sub />
        <CFRow label="Change in Stock" val={stCh} sub />
        <CFRow label="GST Payable" val={gstP} sub />
        <CFRow label="Net from Operating" val={opCF} />
        <div style={{fontSize:10,fontWeight:800,color:'var(--acc)',textTransform:'uppercase',letterSpacing:.5,margin:'12px 0 4px'}}>B. Investing Activities</div>
        <CFRow label="Fixed Asset Changes" val={invCF} sub />
        <CFRow label="Net from Investing" val={invCF} />
        <div style={{fontSize:10,fontWeight:800,color:'var(--blu)',textTransform:'uppercase',letterSpacing:.5,margin:'12px 0 4px'}}>C. Financing Activities</div>
        <CFRow label="Loans & Capital" val={finCF} sub />
        <CFRow label="Net from Financing" val={finCF} />
        <div style={{borderTop:'2px solid var(--bor)',marginTop:12,paddingTop:12}}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}>
            <span style={{fontWeight:700}}>Net Change in Cash</span>
            <span style={{fontWeight:800,fontSize:18,color:netCF>=0?'var(--grn)':'var(--red)'}}>{fmt(netCF)}</span>
          </div>
          <div style={{display:'flex',justifyContent:'space-between',fontSize:12,color:'var(--tx2)'}}>
            <span>Opening Cash</span><span>{fmt(openC)}</span>
          </div>
          <div style={{display:'flex',justifyContent:'space-between',fontWeight:700,marginTop:4}}>
            <span>Closing Cash</span>
            <span style={{color:'var(--acc)',fontSize:15}}>{fmt(r2(openC+netCF))}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}

function LedgerDrill({ name, journals }) {
  const { patch } = useStore();
  const txns=journals.flatMap(j=>(j.entries||[]).filter(e=>e.ledger===name).map(e=>({...j,dr:e.dr,cr:e.cr}))).sort((a,b)=>a.date?.localeCompare(b.date||''));
  const txnsWithBal = txns.reduce((acc, t) => {
    const prev = acc.length > 0 ? acc[acc.length - 1].bal : 0;
    acc.push({ ...t, bal: r2(prev + t.dr - t.cr) });
    return acc;
  }, []);
  return (
    <div>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
        <div><div style={{fontWeight:800,fontSize:16}}>{name}</div><div style={{fontSize:12,color:'var(--tx2)'}}>{txns.length} transactions</div></div>
        <Btn v="ghost" sz="sm" onClick={()=>patch({acTab:'trialbal',drillLedger:null})}>← Trial Balance</Btn>
      </div>
      {txns.length===0 ? <Empty title="No transactions" /> :
        <Table headers={['Date','Ref','Narration','Dr ₹','Cr ₹','Balance']}>
          {txnsWithBal.map((t,i)=>(
            <TR key={i}>
              <TD style={{color:'var(--tx2)',fontSize:11}}>{fmtDate(t.date)}</TD>
              <TD style={{color:'var(--acc)',fontWeight:700,fontSize:11}}>{t.ref}</TD>
              <TD style={{fontSize:11}}>{t.narration}</TD>
              <TD right style={{color:t.dr>0?'var(--red)':'var(--tx2)'}}>{t.dr>0?fmt(t.dr):'—'}</TD>
              <TD right style={{color:t.cr>0?'var(--grn)':'var(--tx2)'}}>{t.cr>0?fmt(t.cr):'—'}</TD>
              <TD right style={{fontWeight:700,color:t.bal>=0?'var(--grn)':'var(--red)'}}>{fmt(Math.abs(t.bal))} {t.bal>=0?'Dr':'Cr'}</TD>
            </TR>
          ))}
        </Table>}
    </div>
  );
}

function JVList() {
  const { manual_journals, patch, save } = useStore();
  return (
    <div>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
        <div style={{fontWeight:700}}>Manual Journal Vouchers ({manual_journals?.length||0})</div>
        <Alert v="info" style={{fontSize:11,padding:'4px 10px'}}>JV entry form — coming soon</Alert>
      </div>
      {!manual_journals?.length
        ? <Empty title="No manual journals" sub="Add depreciation, provisions, bank charges or CA-requested adjustments" />
        : <Table headers={['Date','Ref','Narration','Lines','Dr Total','']}>
            {manual_journals.map(j=>(
              <TR key={j.id}>
                <TD style={{color:'var(--tx2)',fontSize:11}}>{fmtDate(j.date)}</TD>
                <TD style={{color:'var(--acc)',fontWeight:700,fontSize:11}}>{j.ref}</TD>
                <TD>{j.narration}</TD>
                <TD right>{j.entries?.length||0}</TD>
                <TD right style={{fontWeight:600}}>{fmt(r2(j.entries?.reduce((a,e)=>a+Number(e.dr||0),0)||0))}</TD>
                <TD><Btn v="red" sz="sm" onClick={async()=>{if(!confirm('Delete?'))return;patch(s=>({manual_journals:(s.manual_journals||[]).filter(x=>x.id!==j.id)}));await save();}}>Delete</Btn></TD>
              </TR>
            ))}
          </Table>}
    </div>
  );
}

function ProfitAndLossView({ tb, opening_balances }) {
  const ob = opening_balances || {};
  const {
    grossSales,
    salesReturns,
    netSales,
    openingStock,
    purchases,
    closingStock,
    cogs,
    grossProfit,
    gpMargin,
    freightIncome,
    discIncome,
    totalOtherIncome,
    expEntries,
    indirectExpenses,
    netProfit,
    npMargin
  } = computePnL(tb, ob);

  return (
    <div>
      <div className="stats stats-4" style={{ marginBottom: 16 }}>
        <Stat label="Net Sales Revenue" value={fmt(netSales)} sub={grossSales > netSales ? `Gross: ${fmt(grossSales)}` : 'Revenue from goods'} color="var(--acc)" />
        <Stat label="Cost of Goods Sold" value={fmt(cogs)} sub="Op Stock + Purchases − Cl Stock" color="var(--tx2)" />
        <Stat label="Gross Profit" value={fmt(grossProfit)} sub={`GP Margin: ${gpMargin}%`} color={grossProfit >= 0 ? 'var(--grn)' : 'var(--red)'} />
        <Stat label="Net Profit (Loss)" value={fmt(netProfit)} sub={`NP Margin: ${npMargin}%`} color={netProfit >= 0 ? 'var(--grn)' : 'var(--red)'} />
      </div>

      <div className="g2">
        {/* Part I: Trading Account */}
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', background: 'var(--surf2)', borderBottom: '1px solid var(--bor)', fontWeight: 800, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--tx2)' }}>
            Part I: Trading Account (Gross Margin)
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                <td style={{ padding: '10px 16px', fontWeight: 600 }}>Gross Sales Turnover</td>
                <td style={{ textAlign: 'right', padding: '10px 16px', fontFamily: 'var(--ffm)' }}>{fmt(grossSales)}</td>
              </tr>
              {salesReturns > 0 && (
                <tr style={{ color: 'var(--red)', borderBottom: '1px solid var(--bor-subtle)' }}>
                  <td style={{ padding: '8px 16px', paddingLeft: 28, fontSize: 12 }}>Less: Sales Returns</td>
                  <td style={{ textAlign: 'right', padding: '8px 16px', fontFamily: 'var(--ffm)' }}>− {fmt(salesReturns)}</td>
                </tr>
              )}
              <tr style={{ background: 'var(--surf2)', fontWeight: 700, borderBottom: '1px solid var(--bor)' }}>
                <td style={{ padding: '10px 16px' }}>Net Revenue from Operations</td>
                <td style={{ textAlign: 'right', padding: '10px 16px', fontFamily: 'var(--ffm)', color: 'var(--acc)' }}>{fmt(netSales)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                <td style={{ padding: '9px 16px', color: 'var(--tx2)' }}>Opening Inventory (01-Apr)</td>
                <td style={{ textAlign: 'right', padding: '9px 16px', fontFamily: 'var(--ffm)' }}>{fmt(openingStock)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                <td style={{ padding: '9px 16px', color: 'var(--tx2)' }}>Add: Gross Purchases</td>
                <td style={{ textAlign: 'right', padding: '9px 16px', fontFamily: 'var(--ffm)' }}>+ {fmt(purchases)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                <td style={{ padding: '9px 16px', color: 'var(--tx2)' }}>Less: Closing Stock (AS 2 Cost)</td>
                <td style={{ textAlign: 'right', padding: '9px 16px', fontFamily: 'var(--ffm)' }}>− {fmt(closingStock)}</td>
              </tr>
              <tr style={{ borderTop: '1px solid var(--bor)', fontWeight: 600 }}>
                <td style={{ padding: '10px 16px' }}>Cost of Goods Sold (COGS)</td>
                <td style={{ textAlign: 'right', padding: '10px 16px', fontFamily: 'var(--ffm)' }}>{fmt(cogs)}</td>
              </tr>
              <tr style={{ background: grossProfit >= 0 ? 'var(--gnb, rgba(34, 197, 94, 0.1))' : 'var(--rdb, rgba(239, 68, 68, 0.1))', borderTop: '2px solid var(--bor)' }}>
                <td style={{ padding: '12px 16px', fontWeight: 800, fontSize: 13 }}>GROSS PROFIT / (LOSS)</td>
                <td style={{ textAlign: 'right', padding: '12px 16px', fontFamily: 'var(--ffm)', fontWeight: 800, fontSize: 14, color: grossProfit >= 0 ? 'var(--grn)' : 'var(--red)' }}>
                  {fmt(grossProfit)}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>

        {/* Part II: Profit & Loss Account */}
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', background: 'var(--surf2)', borderBottom: '1px solid var(--bor)', fontWeight: 800, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--tx2)' }}>
            Part II: Profit &amp; Loss Statement (Net Earnings)
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                <td style={{ padding: '10px 16px', fontWeight: 600 }}>Gross Profit b/d</td>
                <td style={{ textAlign: 'right', padding: '10px 16px', fontFamily: 'var(--ffm)', fontWeight: 700 }}>{fmt(grossProfit)}</td>
              </tr>
              {totalOtherIncome > 0 && (
                <>
                  {freightIncome > 0 && (
                    <tr style={{ color: 'var(--grn)', borderBottom: '1px solid var(--bor-subtle)' }}>
                      <td style={{ padding: '8px 16px', paddingLeft: 24, fontSize: 12 }}>Add: Freight / Shipping Recovered</td>
                      <td style={{ textAlign: 'right', padding: '8px 16px', fontFamily: 'var(--ffm)' }}>+ {fmt(freightIncome)}</td>
                    </tr>
                  )}
                  {discIncome > 0 && (
                    <tr style={{ color: 'var(--grn)', borderBottom: '1px solid var(--bor-subtle)' }}>
                      <td style={{ padding: '8px 16px', paddingLeft: 24, fontSize: 12 }}>Add: Discounts Received</td>
                      <td style={{ textAlign: 'right', padding: '8px 16px', fontFamily: 'var(--ffm)' }}>+ {fmt(discIncome)}</td>
                    </tr>
                  )}
                </>
              )}
              <tr style={{ background: 'var(--surf2)' }}>
                <td colSpan={2} style={{ padding: '6px 16px', fontSize: 10.5, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase' }}>
                  Operating &amp; Indirect Expenses:
                </td>
              </tr>
              {expEntries.length === 0 ? (
                <tr>
                  <td colSpan={2} style={{ padding: '10px 16px', color: 'var(--tx3)', fontStyle: 'italic', fontSize: 12 }}>No indirect expenses recorded</td>
                </tr>
              ) : (
                expEntries.map(([k, v]) => (
                  <tr key={k} style={{ borderBottom: '1px solid var(--bor-subtle)' }}>
                    <td style={{ padding: '8px 16px', paddingLeft: 24, color: 'var(--tx2)', fontSize: 12 }}>{k}</td>
                    <td style={{ textAlign: 'right', padding: '8px 16px', fontFamily: 'var(--ffm)', fontSize: 12 }}>{fmt(v.dr - v.cr)}</td>
                  </tr>
                ))
              )}
              <tr style={{ borderTop: '1px solid var(--bor)', fontWeight: 600 }}>
                <td style={{ padding: '10px 16px' }}>Total Indirect Expenses</td>
                <td style={{ textAlign: 'right', padding: '10px 16px', fontFamily: 'var(--ffm)' }}>{fmt(indirectExpenses)}</td>
              </tr>
              <tr style={{ background: netProfit >= 0 ? 'var(--gnb, rgba(34, 197, 94, 0.12))' : 'var(--rdb, rgba(239, 68, 68, 0.12))', borderTop: '2px solid var(--bor)' }}>
                <td style={{ padding: '12px 16px', fontWeight: 800, fontSize: 13 }}>NET PROFIT / (LOSS) FOR THE PERIOD</td>
                <td style={{ textAlign: 'right', padding: '12px 16px', fontFamily: 'var(--ffm)', fontWeight: 800, fontSize: 15, color: netProfit >= 0 ? 'var(--grn)' : 'var(--red)' }}>
                  {fmt(netProfit)}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
