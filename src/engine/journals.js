import { r2, getFY, today, buildTotals } from './calc.js';
import { DEFAULT_LEDGERS, EXP_LEDGER_MAP } from '../lib/constants.js';

export function buildJournals(state) {
  const {invoices=[],purchases=[],expenses=[],personal_expenses=[],payments=[],payments_out=[],credit_notes=[],
    customers=[],vendors=[],opening_balances,manual_journals=[],firm} = state;
  const ob = opening_balances || {};
  const isReg = firm?.gst_registered;
  const fyStart = (getFY(today())||'').split('-')[0]+'-04-01';
  const J = [];

  // Opening balances
  const obE=[];
  if(ob.cash_in_hand>0)    obE.push({ledger:'Cash in Hand',  dr:ob.cash_in_hand,   cr:0});
  if(ob.bank_balance>0)    obE.push({ledger:'Bank Account',  dr:ob.bank_balance,   cr:0});
  if(ob.inventory_value>0) obE.push({ledger:'Opening Stock', dr:ob.inventory_value,cr:0});
  if(ob.fixed_assets>0)    obE.push({ledger:'Fixed Assets',  dr:ob.fixed_assets,   cr:0});
  if(obE.length){
    const a=r2((ob.cash_in_hand||0)+(ob.bank_balance||0)+(ob.inventory_value||0)+(ob.fixed_assets||0));
    const cap=r2(a-(ob.loans_payable||0));
    if(ob.loans_payable>0) obE.push({ledger:'Loans Payable',dr:0,cr:ob.loans_payable});
    obE.push({ledger:'Capital Account',dr:cap<0?-cap:0,cr:cap>0?cap:0});
    J.push({id:'OB',date:fyStart,ref:'OB',narration:'Opening Balances',entries:obE});
  }
  customers.forEach(c=>{
    const x=Number(c.opening_outstanding||0);
    if(x>0) J.push({id:'OB-CUST-'+c.id,date:fyStart,ref:'OB',narration:`Opening Receivable — ${c.name}`,
      entries:[{ledger:'Sundry Debtors',dr:x,cr:0},{ledger:'Opening Equity',dr:0,cr:x}]});
  });
  vendors.forEach(v=>{
    const x=Number(v.opening_balance||0);
    if(x>0) J.push({id:'OB-VEND-'+v.id,date:fyStart,ref:'OB',narration:`Opening Payable — ${v.name}`,
      entries:[{ledger:'Opening Equity',dr:x,cr:0},{ledger:'Sundry Creditors',dr:0,cr:x}]});
  });

  // Invoices
  invoices.forEach(inv=>{
    if(inv.status==='void') return;
    const t=buildTotals(inv.items||[],isReg,inv.is_igst,
      {inv_discount:inv.inv_discount,inv_discount_type:inv.inv_discount_type,
       extra_charges:inv.extra_charges,tcs_rate:inv.tcs_rate,round_off:inv.round_off!==false});
    const billTotal=r2(inv.total||t.grandTotal);
    const credit=inv.payment_method==='credit'||inv.status==='unpaid'||inv.status==='partial';
    const dL=credit?'Sundry Debtors':inv.payment_method==='online'?'Bank Account':'Cash in Hand';
    const es=[{ledger:dL,dr:billTotal,cr:0}];

    if(isReg&&t.totalTaxable>0){
      es.push({ledger:'Sales Account',dr:0,cr:r2(t.totalTaxable)});
      if(inv.is_igst){
        if(t.totalGST>0) es.push({ledger:'IGST Payable',dr:0,cr:r2(t.totalGST)});
      } else {
        if(t.totalGST>0) {
          es.push({ledger:'CGST Payable',dr:0,cr:r2(t.totalGST/2)});
          es.push({ledger:'SGST Payable',dr:0,cr:r2(t.totalGST/2)});
        }
      }
    } else {
      es.push({ledger:'Sales Account',dr:0,cr:r2(t.totalTaxable||billTotal)});
    }

    if(t.extraCharges>0){
      es.push({ledger:'Freight Charges Recovered',dr:0,cr:t.extraCharges});
    }
    if(t.tcsAmt>0){
      es.push({ledger:'TCS Payable',dr:0,cr:t.tcsAmt});
    }

    // Balancing Round Off to guarantee exact Trial Balance equilibrium (Sec 170 CGST Act)
    const currentCr = r2(es.filter(e=>e.cr>0).reduce((sum,e)=>sum+e.cr,0));
    const currentDr = r2(es.filter(e=>e.dr>0).reduce((sum,e)=>sum+e.dr,0));
    const diff = r2(currentDr - currentCr);
    if(diff>0){
      es.push({ledger:'Round Off Account',dr:0,cr:diff});
    } else if(diff<0){
      es.push({ledger:'Round Off Account',dr:Math.abs(diff),cr:0});
    }

    J.push({id:'INV-'+inv.id,date:inv.date,ref:inv.invoice_no,narration:`Sales — ${inv.customer_name||'Walk-in'}`,entries:es});
  });

  // Payments (Customer Receipts)
  payments.forEach(p=>{
    const cash=p.method==='online'||p.method==='upi'?'Bank Account':'Cash in Hand';
    J.push({id:'PMT-'+p.id,date:p.date,ref:'PMT',narration:`Payment Received — ${p.customer_name||''}`,
      entries:[{ledger:cash,dr:Number(p.amount),cr:0},{ledger:'Sundry Debtors',dr:0,cr:Number(p.amount)}]});
  });

  // Payments Out (Vendor Supplier Clearances)
  payments_out.forEach(p=>{
    const isBank=p.method==='online'||p.method==='upi'||p.method==='bank';
    const cashOrBank=isBank?'Bank Account':'Cash in Hand';
    J.push({id:'PMTOUT-'+p.id,date:p.date,ref:p.reference||'PMTOUT',narration:`Supplier Payment — ${p.vendor_name||''}`,
      entries:[{ledger:'Sundry Creditors',dr:Number(p.amount),cr:0},{ledger:cashOrBank,dr:0,cr:Number(p.amount)}]});
  });

  // Credit/Debit notes
  credit_notes.forEach(cn=>{
    const isD=cn.type==='debit';
    const es=isD
      ?[{ledger:'Sundry Debtors',dr:r2(cn.total),cr:0},{ledger:'Sales Account',dr:0,cr:r2(cn.total)}]
      :[{ledger:'Sales Returns',dr:r2(cn.total),cr:0},{ledger:'Sundry Debtors',dr:0,cr:r2(cn.total)}];
    if(isReg&&!isD&&cn.gst_amount>0){
      const cgst = r2(cn.gst_amount / 2);
      const sgst = r2(cn.gst_amount - cgst);
      es.push({ledger:'CGST Payable',dr:cgst,cr:0});
      es.push({ledger:'SGST Payable',dr:sgst,cr:0});
    }
    J.push({id:(isD?'DN-':'CN-')+cn.id,date:cn.date,ref:cn.cn_no||(isD?'DN':'CN'),
      narration:`${isD?'Debit':'Credit'} Note — ${cn.customer_name||''}`,entries:es});
  });

  // Purchases (Handles Credit, Cash, and Bank Account segregation + IGST/CGST/SGST Input)
  purchases.forEach(p=>{
    const amt=Number(p.amount||0),gp=Number(p.gst_rate||0);
    const isInterState=Boolean(p.is_igst);
    const isBank=p.payment_method==='bank'||p.payment_method==='online'||p.payment_method==='upi';
    const isCredit=p.payment_method==='credit'||p.status==='unpaid'||p.status==='partial'||p.status==='pending'||p.status==='credit';
    const crL=isCredit
      ?'Sundry Creditors'
      :isBank?'Bank Account':'Cash in Hand';

    const hasExplicitTax = p.taxable_amount !== undefined && p.taxable_amount !== null;
    const taxable = hasExplicitTax
      ? r2(Number(p.taxable_amount || 0))
      : (gp>0&&isReg?r2(amt/(1+gp/100)):amt);
    const cgstIn = hasExplicitTax ? r2(Number(p.cgst_amount || 0)) : 0;
    const sgstIn = hasExplicitTax ? r2(Number(p.sgst_amount || 0)) : 0;
    const igstIn = hasExplicitTax ? r2(Number(p.igst_amount || 0)) : 0;
    const gstAmt = hasExplicitTax
      ? r2(Number(p.gst_amount ?? (cgstIn + sgstIn + igstIn)))
      : (gp>0&&isReg?r2(amt-taxable):0);

    const es=[{ledger:crL,dr:0,cr:amt}];
    if(isReg&&gstAmt>0){
      es.push({ledger:'Purchases',dr:taxable,cr:0});
      if(isInterState || igstIn > 0){
        es.push({ledger:'IGST Input',dr:hasExplicitTax && igstIn > 0 ? igstIn : gstAmt,cr:0});
      } else {
        const cgst = hasExplicitTax ? cgstIn : r2(gstAmt / 2);
        const sgst = hasExplicitTax ? sgstIn : r2(gstAmt - cgst);
        if (cgst > 0) es.push({ledger:'CGST Input',dr:cgst,cr:0});
        if (sgst > 0) es.push({ledger:'SGST Input',dr:sgst,cr:0});
      }
      if (Number(p.tcs_amount || 0) > 0) {
        es.push({ledger:'TCS Payable',dr:r2(p.tcs_amount),cr:0});
      }
      const curDr = r2(es.filter(e=>e.dr>0).reduce((s,e)=>s+e.dr,0));
      const curCr = r2(es.filter(e=>e.cr>0).reduce((s,e)=>s+e.cr,0));
      const diff = r2(curCr - curDr);
      if (diff > 0) es.push({ledger:'Round Off Account',dr:diff,cr:0});
      else if (diff < 0) es.push({ledger:'Round Off Account',dr:0,cr:Math.abs(diff)});
    } else es.push({ledger:'Purchases',dr:amt,cr:0});
    J.push({id:'PUR-'+p.id,date:p.date,ref:p.bill_no||'PUR',narration:`Purchase — ${p.supplier||p.supplier_name||''}`,entries:es});
  });

  // Expenses
  expenses.forEach(e=>{
    const ledger=EXP_LEDGER_MAP[e.category]||e.category||'Miscellaneous';
    const isBank=e.payment_method==='bank'||e.payment_method==='online'||e.payment_method==='upi';
    const crL=isBank?'Bank Account':'Cash in Hand';
    J.push({id:'EXP-'+e.id,date:e.date,ref:'EXP',
      narration:`${e.category}${e.note?' — '+e.note:(e.description?' — '+e.description:'')}`,
      entries:[{ledger,dr:Number(e.amount),cr:0},{ledger:crL,dr:0,cr:Number(e.amount)}]});
  });

  // Proprietor Personal Drawings (Household expenses funded from shop till or shop bank)
  (personal_expenses || []).forEach(pe => {
    if (pe.funding_source === 'personal') return; // Out of pocket personal expenditure does not touch shop books
    const isBank = pe.funding_source === 'shop_bank' || pe.payment_method === 'bank' || pe.payment_method === 'online' || pe.payment_method === 'upi';
    const crL = isBank ? 'Bank Account' : 'Cash in Hand';
    J.push({
      id: 'DRAW-' + pe.id,
      date: pe.date || today(),
      ref: 'DRAWING',
      narration: `Proprietor Drawing (${pe.member_name || 'Household'}) — ${pe.category}${pe.paid_to ? ' (' + pe.paid_to + ')' : ''}${pe.note ? ' — ' + pe.note : ''}`,
      entries: [
        { ledger: "Proprietor's Drawings", dr: Number(pe.amount), cr: 0 },
        { ledger: crL, dr: 0, cr: Number(pe.amount) }
      ]
    });
  });

  // Manual journals
  (manual_journals||[]).forEach(mj=>{
    J.push({id:'MJ-'+mj.id,date:mj.date,ref:mj.ref||'JV',narration:mj.narration,entries:mj.entries||[]});
  });

  return J.sort((a,b)=>(a.date||'').localeCompare(b.date||''));
}

export function buildTrialBalance(journals, inventory=[], userChart={}) {
  const chart={...DEFAULT_LEDGERS,...userChart};
  const tb={};
  journals.forEach(j=>(j.entries||[]).forEach(e=>{
    if(!tb[e.ledger])tb[e.ledger]={dr:0,cr:0};
    tb[e.ledger].dr=r2(tb[e.ledger].dr+(e.dr||0));
    tb[e.ledger].cr=r2(tb[e.ledger].cr+(e.cr||0));
  }));
  // AS 2 (Valuation of Inventories): Value at cost price (purchase_rate) or fallback to 70% of retail rate
  const stockVal=r2(inventory.reduce((a,i)=>{
    const cost = Number(i.purchase_rate || (i.rate ? Number(i.rate) * 0.70 : 0));
    return a + cost * Number(i.stock || 0);
  },0));
  if(!tb['Closing Stock'])tb['Closing Stock']={dr:0,cr:0};
  tb['Closing Stock'].closing=stockVal;
  Object.keys(tb).forEach(k=>{
    const l=chart[k]||{group:'Miscellaneous',type:'expense',bs:null,dr:true};
    if(k!=='Closing Stock')tb[k].closing=r2(tb[k].dr-tb[k].cr);
    tb[k].group=l.group;tb[k].type=l.type;tb[k].bs=l.bs;tb[k].drNormal=l.dr;
  });
  return tb;
}

export function computePnL(tb, ob = {}) {
  // 1. Revenue from Operations
  const grossSales = Math.abs(tb['Sales Account']?.cr || 0) - Math.abs(tb['Sales Account']?.dr || 0);
  const salesReturns = Math.abs(tb['Sales Returns']?.dr || 0);
  const netSales = Math.max(0, r2(grossSales - salesReturns));

  // 2. Cost of Goods Sold (COGS)
  const openingStock = Math.abs(tb['Opening Stock']?.dr || ob?.inventory_value || 0);
  const purchases = Math.abs(tb['Purchases']?.dr || 0) - Math.abs(tb['Purchases']?.cr || 0);
  const closingStock = Math.abs(tb['Closing Stock']?.closing || 0);
  const cogs = Math.max(0, r2(openingStock + purchases - closingStock));

  // 3. Gross Profit (Trading Account)
  const grossProfit = r2(netSales - cogs);
  const gpMargin = netSales > 0 ? r2((grossProfit / netSales) * 100) : 0;

  // 4. Other Operating Income
  const freightIncome = Math.abs(tb['Freight Charges Recovered']?.cr || 0);
  const discIncome = Math.abs(tb['Discounts Received']?.cr || 0);
  const totalOtherIncome = r2(freightIncome + discIncome);

  // 5. Indirect / Operating Expenses
  const expEntries = Object.entries(tb).filter(([, v]) => v.group === 'Indirect Expenses' && v.type === 'expense');
  const indirectExpenses = r2(expEntries.reduce((sum, [, v]) => sum + (v.dr - v.cr), 0));

  // 6. Net Profit Before Tax (Trading & Profit/Loss Result)
  const netProfit = r2(grossProfit + totalOtherIncome - indirectExpenses);
  const npMargin = netSales > 0 ? r2((netProfit / netSales) * 100) : 0;

  return {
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
  };
}
