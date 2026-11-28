import { useState, useRef, useMemo } from 'react';
import { useStore } from '../../store/index.js';
import { fmt, fmtDate, r2, calcItem } from '../../engine/calc.js';
import { resolveFirmTaxProfile, classifyInvoiceSchedule, computeCMP08, getQuarter } from '../../engine/gst.js';
import { Card, Stat, Tabs, Table, TR, TD, Badge, Empty, Btn, Alert, toast } from '../../components/ui/index.jsx';
import {
  FileSpreadsheet,
  Scale,
  Receipt,
  Activity,
  ShieldCheck,
  CheckCircle2,
  Calendar
} from 'lucide-react';

const REGULAR_GST_TABS = [
  ['gstr1', 'GSTR-1', <FileSpreadsheet key="1" size={14} />],
  ['3b', 'GSTR-3B', <Scale key="3" size={14} />],
  ['itc', 'ITC Register', <CheckCircle2 key="i" size={14} />],
  ['cdnr', 'CN / DN', <Receipt key="c" size={14} />],
  ['gstr2b', 'GSTR-2B Recon', <Activity key="2" size={14} />],
  ['trail', 'Audit Trail', <ShieldCheck key="t" size={14} />],
];

const COMPOSITION_TABS = [
  ['cmp08', 'Statement CMP-08', <FileSpreadsheet key="c" size={14} />],
  ['turnover', 'Turnover Summary', <Scale key="t" size={14} />],
  ['bills', 'Bill of Supply Register', <Receipt key="b" size={14} />],
  ['trail', 'Audit Trail', <ShieldCheck key="a" size={14} />],
];

export default function GSTMode() {
  const { gstTab, patch, firm } = useStore();
  const taxProfile = resolveFirmTaxProfile(firm);

  if (taxProfile.isUnregistered) {
    return (
      <div style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center', padding: 24 }}>
        <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--acb)', color: 'var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <FileSpreadsheet size={24} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Statutory GST Compliance Center</h2>
        <p style={{ color: 'var(--tx2)', fontSize: 13, lineHeight: 1.5, marginBottom: 20 }}>
          Your active business profile is currently marked as <b>Unregistered (Below Exemption Limit)</b>. GST returns (GSTR-1, GSTR-3B, or CMP-08) require an active Regular or Composition Scheme GST registration.
        </p>
        <Alert v="info" style={{ textAlign: 'left', marginBottom: 20 }}>
          If your annual turnover exceeds ₹40 Lakhs (goods) or ₹20 Lakhs (services), or if you opt for the Section 10 Composition Scheme, configure your GST registration under Settings.
        </Alert>
      </div>
    );
  }

  const activeTabs = taxProfile.isComposition ? COMPOSITION_TABS : REGULAR_GST_TABS;
  const currentTab = activeTabs.some(([id]) => id === gstTab) ? gstTab : activeTabs[0][0];

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-header-title">
            {taxProfile.isComposition ? 'Composition Scheme Compliance (Sec 10)' : 'GST Compliance Center'}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="hero-pill" style={{ background: taxProfile.isComposition ? '#fef3c7' : 'var(--acb)', color: taxProfile.isComposition ? '#92400e' : 'var(--acc)', borderColor: taxProfile.isComposition ? '#fde68a' : 'var(--acc)' }}>
            Regime: <b>{taxProfile.isComposition ? `Composition (${taxProfile.turnoverTaxRate}%)` : 'Regular GST'}</b>
          </span>
          <span className="hero-pill">
            GSTIN: <span style={{ fontFamily: 'var(--ffm)', fontWeight: 700 }}>{firm.gstin || 'Unregistered'}</span>
          </span>
          <span className="hero-pill">
            State: {firm.state || '—'}
          </span>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <Tabs tabs={activeTabs} active={currentTab} onChange={t => patch({ gstTab: t })} />
      </div>

      {taxProfile.isComposition ? (
        <>
          {currentTab === 'cmp08' && <CMP08View taxProfile={taxProfile} />}
          {currentTab === 'turnover' && <CompositionTurnoverView taxProfile={taxProfile} />}
          {currentTab === 'bills' && <BillOfSupplyRegisterView />}
          {currentTab === 'trail' && <AuditView />}
        </>
      ) : (
        <>
          {currentTab === 'gstr1'  && <GSTR1View />}
          {currentTab === '3b'     && <GSTR3BView />}
          {currentTab === 'itc'    && <ITCView />}
          {currentTab === 'cdnr'   && <CDNRView />}
          {currentTab === 'gstr2b' && <GSTR2BView />}
          {currentTab === 'trail'  && <AuditView />}
        </>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   1. REGULAR GST: GSTR-1 VIEW (Compliant with Notification No. 12/2024-CT)
   ════════════════════════════════════════════════════════════════════════════ */
function GSTR1View() {
  const { invoices, credit_notes, fyFilter } = useStore();
  const [gstr1Tab, setGstr1Tab] = useState('b2b'); // 'b2b' | 'b2c_large' | 'b2c_small' | 'hsn' | 'docs'
  const fy = fyFilter === 'all' ? null : fyFilter;
  const invs = invoices.filter(i => (!fy || i.fy === fy) && i.status !== 'void');

  // Statutory Schedule Classification
  const b2b = invs.filter(i => classifyInvoiceSchedule(i) === 'b2b');
  const b2cLarge = invs.filter(i => classifyInvoiceSchedule(i) === 'b2c_large');
  const b2cSmall = invs.filter(i => classifyInvoiceSchedule(i) === 'b2c_small');
  const outGST = r2(invs.reduce((a, i) => a + Number(i.gst_amount || 0), 0));

  // Section 269ST Income Tax Cash Limit Check (>= ₹2 Lakhs)
  const highCashTxns = invs.filter(i => i.payment_method === 'cash' && Number(i.total || 0) >= 200000);

  // Table 12: HSN Summary of Outward Supplies
  const hsnMap = {};
  let shortHsnCount = 0;
  invs.forEach(inv => {
    const isIGST = Boolean(inv.is_igst);
    const isB2B = Boolean(inv.customer_gstin);
    (inv.items || []).forEach(it => {
      const rawHsn = (it.hsn || '').trim();
      const hsnCode = rawHsn || 'UNCLASSIFIED';
      if (isB2B && rawHsn.length < 4) shortHsnCount++;

      if (!hsnMap[hsnCode]) {
        hsnMap[hsnCode] = {
          hsn: hsnCode,
          desc: it.name || 'Goods',
          uqc: it.unit || 'PCS',
          qty: 0,
          totalVal: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          isShort: rawHsn.length > 0 && rawHsn.length < 4
        };
      }
      const itemCalc = calcItem(it, inv.inv_with_gst !== false, isIGST);
      const qty = Number(it.qty || 1);

      hsnMap[hsnCode].qty += qty;
      hsnMap[hsnCode].taxable = r2(hsnMap[hsnCode].taxable + itemCalc.taxable);
      hsnMap[hsnCode].totalVal = r2(hsnMap[hsnCode].totalVal + itemCalc.total);
      if (isIGST) {
        hsnMap[hsnCode].igst = r2(hsnMap[hsnCode].igst + itemCalc.igst);
      } else {
        hsnMap[hsnCode].cgst = r2(hsnMap[hsnCode].cgst + itemCalc.cgst);
        hsnMap[hsnCode].sgst = r2(hsnMap[hsnCode].sgst + itemCalc.sgst);
      }
    });
  });
  const hsnList = Object.values(hsnMap);

  // Table 13: Documents Issued Summary
  const allInvoices = invoices.filter(i => (!fy || i.fy === fy));
  const sortedInv = [...allInvoices].sort((a, b) => (a.invoice_no || '').localeCompare(b.invoice_no || ''));
  const firstInv = sortedInv[0]?.invoice_no || '—';
  const lastInv = sortedInv[sortedInv.length - 1]?.invoice_no || '—';
  const cancelledInv = allInvoices.filter(i => i.status === 'void').length;
  const netInv = allInvoices.length - cancelledInv;

  const allCN = (credit_notes || []).filter(c => (!fy || c.fy === fy));
  const sortedCN = [...allCN].sort((a, b) => (a.cn_no || '').localeCompare(b.cn_no || ''));

  return (
    <div>
      {/* Statutory Section 269ST Alert */}
      {highCashTxns.length > 0 && (
        <Alert v="warn" style={{ marginBottom: 16 }}>
          <b>⚠️ Section 269ST Income Tax Compliance Warning:</b> {highCashTxns.length} cash invoice(s) exceed ₹2,00,000. Under Section 269ST, accepting cash of ₹2 Lakh or more in aggregate per day is prohibited and attracts a 100% penalty under Section 271D.
        </Alert>
      )}

      {/* Top GSTR-1 Metrics */}
      <div className="stats stats-4" style={{ marginBottom: 18 }}>
        <Stat label="B2B (Table 4)" value={b2b.length} sub={fmt(r2(b2b.reduce((a, i) => a + Number(i.total || 0), 0)))} />
        <Stat label="B2C Large (Table 5)" value={b2cLarge.length} sub={fmt(r2(b2cLarge.reduce((a, i) => a + Number(i.total || 0), 0)))} color={b2cLarge.length > 0 ? 'var(--acc)' : 'var(--tx3)'} />
        <Stat label="B2C Small (Table 7)" value={b2cSmall.length} sub={fmt(r2(b2cSmall.reduce((a, i) => a + Number(i.total || 0), 0)))} />
        <Stat label="Total Output GST" value={fmt(outGST)} color="var(--red)" />
      </div>

      {/* GSTR-1 Schedule Navigation Pills */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {[
          ['b2b', `Table 4: B2B Invoices (${b2b.length})`],
          ['b2c_large', `Table 5: B2C Large > ₹1L (${b2cLarge.length})`],
          ['b2c_small', `Table 7: B2C Small (${b2cSmall.length})`],
          ['hsn', `Table 12: HSN Summary (${hsnList.length})`],
          ['docs', `Table 13: Documents Register`]
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setGstr1Tab(id)}
            style={{
              padding: '6px 14px',
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 'var(--r-sm)',
              cursor: 'pointer',
              background: gstr1Tab === id ? 'var(--acb)' : 'var(--surf2)',
              border: `1.5px solid ${gstr1Tab === id ? 'var(--acc)' : 'var(--bor)'}`,
              color: gstr1Tab === id ? 'var(--acc)' : 'var(--tx2)',
              transition: 'all 120ms ease'
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table 4: B2B */}
      {gstr1Tab === 'b2b' && (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', fontWeight: 700, fontSize: 13 }}>
            Table 4: Invoices with Registered Buyer GSTIN
          </div>
          {b2b.length === 0 ? <div style={{ padding: 20 }}><Empty title="No B2B invoices recorded" sub="Invoices with customer GSTIN will automatically list here." /></div> :
            <Table headers={['Invoice No.', 'Customer Name', 'Buyer GSTIN', 'Date', 'Taxable ₹', 'GST Amount', 'Invoice Value']} fintech>
              {b2b.slice(0, 100).map(inv => (
                <TR key={inv.id}>
                  <TD mono style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 11.5 }}>{inv.invoice_no}</TD>
                  <TD style={{ fontWeight: 600 }}>{inv.customer_name}</TD>
                  <TD mono style={{ fontSize: 11.5, color: 'var(--tx2)' }}>{inv.customer_gstin}</TD>
                  <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{fmtDate(inv.date)}</TD>
                  <TD right mono>{fmt(inv.total_taxable || 0)}</TD>
                  <TD right mono style={{ color: 'var(--red)' }}>{fmt(inv.gst_amount || 0)}</TD>
                  <TD right mono style={{ fontWeight: 700 }}>{fmt(inv.total)}</TD>
                </TR>
              ))}
            </Table>}
        </Card>
      )}

      {/* Table 5: B2C Large (Notification No. 12/2024-CT: Interstate Unregistered > ₹1,00,000) */}
      {gstr1Tab === 'b2c_large' && (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>
                Table 5: Interstate Supplies to Unregistered Persons (Invoice Value &gt; ₹1,00,000)
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 2 }}>
                As per Notification No. 12/2024-Central Tax (53rd GST Council), threshold revised from ₹2.5 Lakh to ₹1 Lakh.
              </div>
            </div>
            <span className="hero-pill" style={{ fontSize: 11 }}>
              {b2cLarge.length} Bills
            </span>
          </div>
          {b2cLarge.length === 0 ? (
            <div style={{ padding: 20 }}>
              <Empty
                title="No B2C Large Invoices"
                sub="Interstate invoices to unregistered buyers exceeding ₹1,00,000 will be reported here invoice-wise."
              />
            </div>
          ) : (
            <Table headers={['Invoice No.', 'Customer Name', 'Place of Supply', 'Date', 'Taxable ₹', 'IGST Amount', 'Total Value']} fintech>
              {b2cLarge.map(inv => (
                <TR key={inv.id}>
                  <TD mono style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 11.5 }}>{inv.invoice_no}</TD>
                  <TD style={{ fontWeight: 600 }}>{inv.customer_name || 'Consumer'}</TD>
                  <TD style={{ fontWeight: 600, color: 'var(--acc)' }}>{inv.place_of_supply || 'Interstate'}</TD>
                  <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{fmtDate(inv.date)}</TD>
                  <TD right mono>{fmt(inv.total_taxable || 0)}</TD>
                  <TD right mono style={{ color: 'var(--red)', fontWeight: 700 }}>{fmt(inv.gst_amount || 0)}</TD>
                  <TD right mono style={{ fontWeight: 800 }}>{fmt(inv.total)}</TD>
                </TR>
              ))}
            </Table>
          )}
        </Card>
      )}

      {/* Table 7: B2C Small */}
      {gstr1Tab === 'b2c_small' && (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', fontWeight: 700, fontSize: 13 }}>
            Table 7: B2C Small Supplies (Intra-state &amp; Interstate &le; ₹1,00,000)
          </div>
          {b2cSmall.length === 0 ? <div style={{ padding: 20 }}><Empty title="No B2C bills recorded" sub="Consumer bills without GSTIN will list here." /></div> :
            <Table headers={['Invoice No.', 'Customer', 'Date', 'Payment Mode', 'Taxable ₹', 'GST Amount', 'Bill Amount']} fintech>
              {b2cSmall.slice(0, 100).map(inv => (
                <TR key={inv.id}>
                  <TD mono style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 11.5 }}>{inv.invoice_no}</TD>
                  <TD style={{ fontWeight: 600 }}>{inv.customer_name || 'Walk-in'}</TD>
                  <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{fmtDate(inv.date)}</TD>
                  <TD style={{ textTransform: 'capitalize' }}>{inv.payment_method}</TD>
                  <TD right mono>{fmt(inv.total_taxable || 0)}</TD>
                  <TD right mono style={{ color: 'var(--red)' }}>{fmt(inv.gst_amount || 0)}</TD>
                  <TD right mono style={{ fontWeight: 700 }}>{fmt(inv.total)}</TD>
                </TR>
              ))}
            </Table>}
        </Card>
      )}

      {/* Table 12: HSN Summary */}
      {gstr1Tab === 'hsn' && (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>
                Table 12: HSN-wise Summary of Outward Supplies (Notification No. 78/2020)
              </div>
              <div style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 2 }}>
                Rule 46(g): Minimum 4 digits mandatory for turnover up to ₹5 Cr; 6 digits for turnover &gt; ₹5 Cr.
              </div>
            </div>
            {shortHsnCount > 0 && (
              <Badge v="ylw">⚠️ {shortHsnCount} B2B Line(s) have &lt; 4 digit HSN</Badge>
            )}
          </div>
          {hsnList.length === 0 ? <div style={{ padding: 20 }}><Empty title="No HSN data found" sub="Item line items with HSN codes will be compiled here automatically." /></div> :
            <Table headers={['HSN / SAC', 'Description', 'UQC', 'Total Qty', 'Total Value', 'Taxable Value', 'CGST ₹', 'SGST ₹', 'IGST ₹']} fintech>
              {hsnList.map(h => (
                <TR key={h.hsn}>
                  <TD mono style={{ fontWeight: 700, color: h.isShort ? 'var(--red)' : 'var(--acc)' }}>
                    {h.hsn}
                    {h.isShort && <span style={{ fontSize: 9.5, marginLeft: 4, color: 'var(--red)' }}>(Short)</span>}
                  </TD>
                  <TD style={{ fontWeight: 600 }}>{h.desc}</TD>
                  <TD mono style={{ textAlign: 'center' }}>{h.uqc}</TD>
                  <TD right mono>{h.qty}</TD>
                  <TD right mono style={{ fontWeight: 700 }}>{fmt(h.totalVal)}</TD>
                  <TD right mono>{fmt(h.taxable)}</TD>
                  <TD right mono style={{ color: 'var(--red)' }}>{h.cgst > 0 ? fmt(h.cgst) : '—'}</TD>
                  <TD right mono style={{ color: 'var(--red)' }}>{h.sgst > 0 ? fmt(h.sgst) : '—'}</TD>
                  <TD right mono style={{ color: 'var(--red)' }}>{h.igst > 0 ? fmt(h.igst) : '—'}</TD>
                </TR>
              ))}
            </Table>}
        </Card>
      )}

      {/* Table 13: Documents Issued */}
      {gstr1Tab === 'docs' && (
        <Card flat style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', fontWeight: 700, fontSize: 13 }}>
            Table 13: Documents Issued During Tax Period
          </div>
          <Table headers={['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Issued', 'Cancelled / Void', 'Net Valid']} fintech>
            <TR>
              <TD style={{ fontWeight: 700 }}>1. Invoices for Outward Supply</TD>
              <TD mono style={{ color: 'var(--acc)' }}>{firstInv}</TD>
              <TD mono style={{ color: 'var(--acc)' }}>{lastInv}</TD>
              <TD right mono style={{ fontWeight: 700 }}>{allInvoices.length}</TD>
              <TD right mono style={{ color: 'var(--red)' }}>{cancelledInv}</TD>
              <TD right mono style={{ color: 'var(--grn)', fontWeight: 800 }}>{netInv}</TD>
            </TR>
            <TR>
              <TD style={{ fontWeight: 700 }}>2. Credit Notes (Sales Returns)</TD>
              <TD mono style={{ color: 'var(--acc)' }}>{sortedCN[0]?.cn_no || '—'}</TD>
              <TD mono style={{ color: 'var(--acc)' }}>{sortedCN[sortedCN.length - 1]?.cn_no || '—'}</TD>
              <TD right mono style={{ fontWeight: 700 }}>{allCN.length}</TD>
              <TD right mono style={{ color: 'var(--red)' }}>0</TD>
              <TD right mono style={{ color: 'var(--grn)', fontWeight: 800 }}>{allCN.length}</TD>
            </TR>
          </Table>
        </Card>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   2. COMPOSITION SCHEME: STATEMENT CMP-08 QUARTERLY COCKPIT (Section 10)
   ════════════════════════════════════════════════════════════════════════════ */
function CMP08View({ taxProfile }) {
  const { invoices, purchases, fyFilter } = useStore();
  const [selectedQuarter, setSelectedQuarter] = useState('all'); // 'all' | 'Q1' | 'Q2' | 'Q3' | 'Q4'

  const cmp08 = useMemo(() => {
    return computeCMP08({
      invoices,
      purchases,
      quarter: selectedQuarter,
      fy: fyFilter === 'all' ? null : fyFilter,
      category: taxProfile.compositionCategory
    });
  }, [invoices, purchases, selectedQuarter, fyFilter, taxProfile.compositionCategory]);

  return (
    <div>
      {/* Quarter Selector Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Calendar size={15} style={{ color: 'var(--tx3)' }} />
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--tx2)', marginRight: 4 }}>Tax Period:</span>
          {[
            ['all', 'Full FY'],
            ['Q1', 'Q1 (Apr–Jun)'],
            ['Q2', 'Q2 (Jul–Sep)'],
            ['Q3', 'Q3 (Oct–Dec)'],
            ['Q4', 'Q4 (Jan–Mar)']
          ].map(([q, label]) => (
            <button
              key={q}
              type="button"
              onClick={() => setSelectedQuarter(q)}
              style={{
                padding: '6px 12px',
                borderRadius: 'var(--r-sm)',
                border: `1.5px solid ${selectedQuarter === q ? '#d97706' : 'var(--bor)'}`,
                background: selectedQuarter === q ? '#fef3c7' : 'var(--surf)',
                color: selectedQuarter === q ? '#92400e' : 'var(--tx2)',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                transition: 'all 120ms ease'
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="hero-pill" style={{ background: '#fef3c7', color: '#92400e', borderColor: '#fde68a' }}>
          Category: <b>{cmp08.categoryDef.label} ({cmp08.taxRate}%)</b>
        </span>
      </div>

      {/* Top CMP-08 Metrics */}
      <div className="stats stats-4" style={{ marginBottom: 18 }}>
        <Stat
          label="Outward Turnover"
          value={fmt(cmp08.totalTurnover)}
          sub={`${cmp08.invoiceCount} Bills of Supply`}
        />
        <Stat
          label="Assessment Turnover"
          value={fmt(cmp08.assessmentTurnover)}
          sub={`Basis: ${cmp08.categoryDef.basis} sales`}
          color="var(--acc)"
        />
        <Stat
          label="Turnover Tax"
          value={fmt(cmp08.outwardTax)}
          sub={`@ ${cmp08.taxRate}% (${cmp08.categoryDef.cgst}% + ${cmp08.categoryDef.sgst}%)`}
          color="#d97706"
        />
        <Stat
          label="Total Self-Assessed Tax"
          value={fmt(cmp08.grandTaxPayable)}
          sub="Turnover Tax + Inward RCM"
          color="var(--red)"
        />
      </div>

      {/* Table 3: Summary of Self-Assessed Liability */}
      <Card flat style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 13.5 }}>
            Statement CMP-08 · Table 3: Summary of Self-Assessed Liability (Net of Debit/Credit Notes)
          </div>
          <span style={{ fontSize: 11, color: 'var(--tx3)' }}>
            Due: 18th of month following quarter
          </span>
        </div>

        <Table headers={['Sr.', 'Nature of Supply', 'Taxable Value ₹', 'Central Tax (CGST) ₹', 'State Tax (SGST) ₹', 'Integrated Tax (IGST) ₹', 'Total Tax ₹']} fintech>
          <TR>
            <TD mono style={{ fontWeight: 700 }}>1.</TD>
            <TD style={{ fontWeight: 600 }}>
              <div>Outward supplies (including exempt supplies)</div>
              <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>
                Turnover tax under Section 10 @ {cmp08.taxRate}% ({cmp08.categoryDef.cgst}% CGST + {cmp08.categoryDef.sgst}% SGST)
              </div>
            </TD>
            <TD right mono style={{ fontWeight: 700 }}>{fmt(cmp08.assessmentTurnover)}</TD>
            <TD right mono style={{ color: '#d97706', fontWeight: 700 }}>{fmt(cmp08.outwardCgst)}</TD>
            <TD right mono style={{ color: '#d97706', fontWeight: 700 }}>{fmt(cmp08.outwardSgst)}</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>—</TD>
            <TD right mono style={{ fontWeight: 800, color: '#d97706' }}>{fmt(cmp08.outwardTax)}</TD>
          </TR>

          <TR>
            <TD mono style={{ fontWeight: 700 }}>2.</TD>
            <TD style={{ fontWeight: 600 }}>
              <div>Inward supplies attracting reverse charge (RCM)</div>
              <div style={{ fontSize: 10.5, color: 'var(--tx3)' }}>
                {cmp08.rcmPurchasesCount} purchase(s) marked under Reverse Charge (Sec 9(3)/9(4))
              </div>
            </TD>
            <TD right mono>{fmt(cmp08.rcmTaxable)}</TD>
            <TD right mono style={{ color: 'var(--red)' }}>{fmt(cmp08.rcmCgst)}</TD>
            <TD right mono style={{ color: 'var(--red)' }}>{fmt(cmp08.rcmSgst)}</TD>
            <TD right mono style={{ color: 'var(--red)' }}>{fmt(cmp08.rcmIgst)}</TD>
            <TD right mono style={{ fontWeight: 700, color: 'var(--red)' }}>{fmt(r2(cmp08.rcmCgst + cmp08.rcmSgst + cmp08.rcmIgst))}</TD>
          </TR>

          <TR style={{ background: 'var(--surf2)' }}>
            <TD mono style={{ fontWeight: 800 }}>3.</TD>
            <TD style={{ fontWeight: 800 }}>Total Tax Payable (1 + 2)</TD>
            <TD right mono style={{ fontWeight: 800 }}>{fmt(r2(cmp08.assessmentTurnover + cmp08.rcmTaxable))}</TD>
            <TD right mono style={{ fontWeight: 800, color: 'var(--red)' }}>{fmt(cmp08.totalCgst)}</TD>
            <TD right mono style={{ fontWeight: 800, color: 'var(--red)' }}>{fmt(cmp08.totalSgst)}</TD>
            <TD right mono style={{ fontWeight: 800, color: 'var(--red)' }}>{fmt(cmp08.totalIgst)}</TD>
            <TD right mono style={{ fontWeight: 900, color: 'var(--red)', fontSize: 13.5 }}>{fmt(cmp08.grandTaxPayable)}</TD>
          </TR>

          <TR>
            <TD mono style={{ fontWeight: 700 }}>4.</TD>
            <TD style={{ fontWeight: 600 }}>Interest payable, if any (Section 50)</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>—</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>0.00</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>0.00</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>0.00</TD>
            <TD right mono style={{ color: 'var(--tx3)' }}>0.00</TD>
          </TR>
        </Table>
      </Card>

      {/* Statutory Guidance Note */}
      <Alert v="info" style={{ fontSize: 12 }}>
        <b>Statutory Note for Composition Dealers:</b><br />
        1. <b>Zero Tax Collection:</b> Composition dealers are prohibited by law from collecting any GST from customers. All bills issued must be "Bill of Supply".<br />
        2. <b>No Input Tax Credit (ITC):</b> Tax paid on inward purchases cannot be claimed as credit; it becomes part of direct business expense.<br />
        3. <b>Filing Timeline:</b> File Form CMP-08 quarterly on the GST Portal by 18th of the month following each quarter. File annual return Form GSTR-4 by 30th April.
      </Alert>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   3. COMPOSITION SCHEME: TURNOVER SUMMARY VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function CompositionTurnoverView({ taxProfile }) {
  const { invoices, fyFilter } = useStore();
  const fy = fyFilter === 'all' ? null : fyFilter;
  const invs = invoices.filter(i => (!fy || i.fy === fy) && i.status !== 'void');

  const months = [...new Set(invs.map(i => i.date?.slice(0, 7)).filter(Boolean))].sort().reverse();
  const catDef = taxProfile;

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 800 }}>Monthly Breakdown of Turnover &amp; Estimated Tax</h3>
      </div>
      {months.length === 0 ? (
        <Empty title="No sales records in selected period" />
      ) : (
        <Table headers={['Month', 'Quarter', 'Bills Count', 'Gross Turnover', 'Turnover Tax @ ' + catDef.turnoverTaxRate + '%', 'CGST (' + catDef.turnoverCgstRate + '%)', 'SGST (' + catDef.turnoverSgstRate + '%)']} fintech>
          {months.map(m => {
            const mInvs = invs.filter(i => i.date?.startsWith(m));
            const gross = r2(mInvs.reduce((sum, i) => sum + Number(i.total || 0), 0));
            const tax = r2((gross * catDef.turnoverTaxRate) / 100);
            const cgst = r2(tax / 2);
            const sgst = r2(tax - cgst);
            const q = getQuarter(`${m}-01`);

            return (
              <TR key={m}>
                <TD mono style={{ fontWeight: 700 }}>{m}</TD>
                <TD><Badge v="default">{q}</Badge></TD>
                <TD right mono>{mInvs.length}</TD>
                <TD right mono style={{ fontWeight: 800 }}>{fmt(gross)}</TD>
                <TD right mono style={{ fontWeight: 700, color: '#d97706' }}>{fmt(tax)}</TD>
                <TD right mono style={{ color: '#d97706' }}>{fmt(cgst)}</TD>
                <TD right mono style={{ color: '#d97706' }}>{fmt(sgst)}</TD>
              </TR>
            );
          })}
        </Table>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   4. COMPOSITION SCHEME: BILL OF SUPPLY REGISTER VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function BillOfSupplyRegisterView() {
  const { invoices, fyFilter } = useStore();
  const fy = fyFilter === 'all' ? null : fyFilter;
  const invs = invoices.filter(i => (!fy || i.fy === fy) && i.status !== 'void');

  return (
    <Card flat style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bor)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 800, fontSize: 13.5 }}>All Issued Bills of Supply</div>
        <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{invs.length} total records</span>
      </div>
      {invs.length === 0 ? (
        <div style={{ padding: 24 }}><Empty title="No bills of supply issued yet" /></div>
      ) : (
        <Table headers={['Bill No.', 'Customer Name', 'Mobile / ID', 'Date', 'Payment Mode', 'Status', 'Bill Amount']} fintech>
          {invs.slice(0, 100).map(i => (
            <TR key={i.id}>
              <TD mono style={{ color: 'var(--acc)', fontWeight: 700 }}>{i.invoice_no}</TD>
              <TD style={{ fontWeight: 600 }}>{i.customer_name || 'Walk-in'}</TD>
              <TD mono style={{ fontSize: 11, color: 'var(--tx2)' }}>{i.customer_phone || '—'}</TD>
              <TD style={{ color: 'var(--tx2)', fontSize: 11.5 }}>{fmtDate(i.date)}</TD>
              <TD style={{ textTransform: 'capitalize' }}>{i.payment_method}</TD>
              <TD><Badge v={i.status === 'paid' ? 'grn' : 'ylw'}>{i.status === 'paid' ? 'Paid in Full' : i.status}</Badge></TD>
              <TD right mono style={{ fontWeight: 800 }}>{fmt(i.total)}</TD>
            </TR>
          ))}
        </Table>
      )}
    </Card>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   5. REGULAR GST: GSTR-3B VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function GSTR3BView() {
  const { invoices, purchases, credit_notes, fyFilter } = useStore();
  const fy = fyFilter === 'all' ? null : fyFilter;
  const invs = invoices.filter(i => (!fy || i.fy === fy) && i.status !== 'void');
  const purcs = purchases.filter(p => !fy || p.fy === fy);
  const cns = (credit_notes || []).filter(n => (!fy || n.fy === fy) && n.type !== 'debit');
  const outGST = r2(invs.reduce((a, i) => a + Number(i.gst_amount || 0), 0));
  const itc = r2(purcs.reduce((a, p) => { const amt = Number(p.amount || 0), g = Number(p.gst_rate || 0); return a + r2(amt - (amt / (1 + g / 100))); }, 0));
  const cnGST = r2(cns.reduce((a, n) => a + Number(n.gst_amount || 0), 0));
  const net = r2(outGST - itc - cnGST);

  return (
    <div>
      <div className="stats stats-4" style={{ marginBottom: 18 }}>
        <Stat label="Gross Output GST" value={fmt(outGST)} color="var(--red)" />
        <Stat label="Input Tax Credit" value={fmt(itc)} color="var(--grn)" />
        <Stat label="Credit Note Reversal" value={fmt(cnGST)} color="var(--ylw)" />
        <Stat label="Net Tax Position" value={fmt(net)} color={net > 0 ? 'var(--red)' : 'var(--grn)'} />
      </div>
      <Alert v={net > 0 ? 'warn' : 'ok'}>
        {net > 0 ? `Net GST Payable: ${fmt(net)} — file GSTR-3B and remit tax before 20th of the following month.`
                 : `Accumulated Input Tax Credit: ${fmt(Math.abs(net))} — eligible to carry forward to subsequent periods.`}
      </Alert>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   6. REGULAR GST: ITC REGISTER VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function ITCView() {
  const { purchases, invoices } = useStore();
  const months = [...new Set(purchases.map(p => p.date?.slice(0, 7)).filter(Boolean))].sort().reverse();

  return (
    <div>
      <Alert v="info" style={{ marginBottom: 12 }}>Verify against GSTR-2B before filing. Always reconcile purchase records with supplier invoices.</Alert>
      <Table headers={['Month', 'Purchases', 'Input GST', 'Output GST', 'Net']} fintech>
        {months.slice(0, 12).map(m => {
          const mP = purchases.filter(p => p.date?.startsWith(m));
          const mI = invoices.filter(i => i.date?.startsWith(m) && i.status !== 'void');
          const itc = r2(mP.reduce((a, p) => {
            if (p.gst_amount !== undefined && p.gst_amount !== null) return a + Number(p.gst_amount || 0);
            const amt = Number(p.amount || 0), g = Number(p.gst_rate || 0);
            return a + (g > 0 ? r2(amt - (amt / (1 + g / 100))) : 0);
          }, 0));
          const out = r2(mI.reduce((a, i) => a + Number(i.gst_amount || 0), 0));
          return (
            <TR key={m}>
              <TD style={{ fontWeight: 600 }}>{m}</TD>
              <TD right mono>{mP.length}</TD>
              <TD right mono style={{ color: 'var(--grn)', fontWeight: 600 }}>{fmt(itc)}</TD>
              <TD right mono style={{ color: 'var(--red)', fontWeight: 600 }}>{fmt(out)}</TD>
              <TD right mono style={{ fontWeight: 700, color: r2(out - itc) > 0 ? 'var(--red)' : 'var(--grn)' }}>{fmt(r2(out - itc))}</TD>
            </TR>
          );
        })}
      </Table>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   7. REGULAR GST: CREDIT / DEBIT NOTES VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function CDNRView() {
  const { credit_notes, cdnrSubTab, fyFilter, patch } = useStore();
  const fy = fyFilter === 'all' ? null : fyFilter;
  const all = (credit_notes || []).filter(n => !fy || n.fy === fy);
  const shown = cdnrSubTab === 'cn' ? all.filter(n => n.type !== 'debit') : cdnrSubTab === 'dn' ? all.filter(n => n.type === 'debit') : all;
  const cnAmt = r2(all.filter(n => n.type !== 'debit').reduce((a, n) => a + Number(n.total || 0), 0));
  const dnAmt = r2(all.filter(n => n.type === 'debit').reduce((a, n) => a + Number(n.total || 0), 0));

  return (
    <div>
      <div className="stats stats-2" style={{ marginBottom: 16 }}>
        <Stat label="Credit Notes" value={all.filter(n => n.type !== 'debit').length} sub={fmt(cnAmt) + ' · reduces GST liability'} color="var(--grn)" />
        <Stat label="Debit Notes"  value={all.filter(n => n.type === 'debit').length}  sub={fmt(dnAmt) + ' · increases GST liability'} color="var(--ylw)" />
      </div>
      <Tabs tabs={[['cn', 'Credit Notes'], ['dn', 'Debit Notes'], ['all', 'All']]} active={cdnrSubTab} onChange={t => patch({ cdnrSubTab: t })} />
      {shown.length === 0 ? <Empty title="No notes yet" /> :
        <Table headers={['No.', 'Type', 'Customer', 'Against', 'Date', 'Amount']} fintech>
          {shown.map(n => (
            <TR key={n.id}>
              <TD style={{ color: 'var(--acc)', fontWeight: 700, fontSize: 11 }}>{n.cn_no || '—'}</TD>
              <TD><Badge v={n.type === 'debit' ? 'yellow' : 'blue'}>{n.type === 'debit' ? 'DN' : 'CN'}</Badge></TD>
              <TD>{n.customer_name || '—'}</TD>
              <TD style={{ fontSize: 11, color: 'var(--tx2)' }}>{n.original_invoice_no || '—'}</TD>
              <TD style={{ color: 'var(--tx2)' }}>{fmtDate(n.date)}</TD>
              <TD right mono style={{ fontWeight: 700, color: n.type === 'debit' ? 'var(--ylw)' : 'var(--grn)' }}>
                {n.type === 'debit' ? '+' : '−'}{fmt(n.total)}
              </TD>
            </TR>
          ))}
        </Table>}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   8. REGULAR GST: GSTR-2B RECONCILIATION VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function GSTR2BView() {
  const { gstr2bData, gstr2bResults, gstr2bFilter, purchases, patch } = useStore();
  const fileRef = useRef();

  const handleFile = e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = ev => {
      try {
        const raw = JSON.parse(ev.target.result);
        const b2b = raw?.data?.docdata?.b2b || raw?.b2b || [];
        const entries = [];
        b2b.forEach(sup => {
          const gstin = sup.ctin || sup.gstin || '';
          (sup.inv || sup.invoices || []).forEach(inv => {
            entries.push({
              gstin,
              name: sup.trdnm || '',
              invoice_no: inv.inum || '',
              invoice_date: inv.idt || '',
              taxable: Number(inv.val || 0),
              igst: Number(inv.igst || 0),
              cgst: Number(inv.cgst || 0),
              sgst: Number(inv.sgst || 0),
              total: r2(Number(inv.val || 0) + Number(inv.igst || 0) + Number(inv.cgst || 0) + Number(inv.sgst || 0)),
              type: 'b2b',
              itcEligible: inv.elg !== 'no'
            });
          });
        });
        patch({ gstr2bData: entries, gstr2bResults: null });
        toast(`GSTR-2B loaded — ${entries.length} entries`, 'success');
      } catch (err) { toast('Parse error: ' + err.message, 'error'); }
    };
    rd.readAsText(f);
  };

  const runRecon = () => {
    if (!gstr2bData?.length) return;
    const results = gstr2bData.map(e => {
      const match = purchases.find(p => {
        const gm = e.gstin && p.supplier_gstin && p.supplier_gstin.toUpperCase() === e.gstin.toUpperCase();
        const am = e.total > 0 && Math.abs(Number(p.amount || 0) - e.total) / e.total < 0.05;
        return gm && am;
      });
      const gstAmt = r2(e.igst + e.cgst + e.sgst);
      return {
        ...e,
        gst_amount: gstAmt,
        purchase_match: match || null,
        match_status: match ? 'matched' : 'unmatched',
        itc_at_risk: !match && e.itcEligible && gstAmt > 0
      };
    });
    patch({ gstr2bResults: results });
    const risk = r2(results.filter(r => r.itc_at_risk).reduce((a, r) => a + r.gst_amount, 0));
    toast(`Done · ITC at risk: ${fmt(risk)}`, 'info', 5000);
  };

  if (!gstr2bData) return (
    <div style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center', padding: '48px 16px' }}>
      <h3 style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>GSTR-2B Reconciliation</h3>
      <p style={{ color: 'var(--tx2)', fontSize: 13, marginBottom: 20 }}>Upload your GSTR-2B JSON from the GST portal to identify ITC at risk.</p>
      <Alert v="info" style={{ textAlign: 'left', marginBottom: 20, fontSize: 12 }}>
        <b>Download from portal:</b><br />
        1. Login gst.gov.in &rarr; Services &rarr; Returns &rarr; GSTR-2B<br />
        2. Select period &rarr; Download JSON &rarr; Upload here
      </Alert>
      <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 20px', background: 'var(--acc)', color: '#fff', borderRadius: 8, fontWeight: 700 }}>
        Upload GSTR-2B JSON
        <input ref={fileRef} type="file" accept=".json" onChange={handleFile} style={{ display: 'none' }} />
      </label>
    </div>
  );

  const display = gstr2bResults || gstr2bData.map(e => ({ ...e, gst_amount: r2(e.igst + e.cgst + e.sgst), match_status: 'pending', itc_at_risk: false }));
  const filtered = display.filter(r => {
    if (gstr2bFilter === 'matched') return r.match_status === 'matched';
    if (gstr2bFilter === 'unmatched') return r.match_status === 'unmatched';
    if (gstr2bFilter === 'risk') return r.itc_at_risk;
    return true;
  });
  const itcRisk = r2(display.filter(r => r.itc_at_risk).reduce((a, r) => a + r.gst_amount, 0));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 13 }}>Loaded: {gstr2bData.length} records</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn v="pri" sz="sm" onClick={runRecon}>Auto-Reconcile</Btn>
          <label style={{ cursor: 'pointer' }}><Btn v="ghost" sz="sm" as="span">New File</Btn><input type="file" accept=".json" onChange={handleFile} style={{ display: 'none' }} /></label>
          <Btn v="ghost" sz="sm" onClick={() => patch({ gstr2bData: null, gstr2bResults: null })}>Clear</Btn>
        </div>
      </div>
      <div className="stats stats-4" style={{ marginBottom: 16 }}>
        <Stat label="Total ITC in 2B" value={fmt(display.reduce((a, r) => a + r.gst_amount, 0))} />
        <Stat label="Matched"  value={display.filter(r => r.match_status === 'matched').length} color="var(--grn)" />
        <Stat label="Unmatched" value={display.filter(r => r.match_status !== 'matched').length} color="var(--red)" />
        <Stat label="ITC at Risk" value={fmt(itcRisk)} color="var(--red)" />
      </div>
      {itcRisk > 0 && <Alert v="warn" style={{ marginBottom: 12 }}><b>{fmt(itcRisk)}</b> ITC at risk — add missing purchases to claim ITC.</Alert>}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {['all', 'matched', 'unmatched', 'risk'].map(f => (
          <button key={f} onClick={() => patch({ gstr2bFilter: f })}
            style={{
              padding: '4px 12px', fontSize: 11, fontWeight: 600, borderRadius: 99, cursor: 'pointer',
              background: gstr2bFilter === f ? 'var(--acc)' : 'transparent',
              border: `1.5px solid ${gstr2bFilter === f ? 'var(--acc)' : 'var(--bor)'}`,
              color: gstr2bFilter === f ? '#fff' : 'var(--tx2)'
            }}>
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      <Table headers={['Supplier GSTIN', 'Name', 'Inv No.', 'Taxable', 'ITC', 'Status']} fintech>
        {filtered.slice(0, 80).map((r, i) => (
          <TR key={i} style={{ background: r.itc_at_risk ? 'var(--rdb)' : r.match_status === 'matched' ? 'var(--gnb)' : '' }}>
            <TD style={{ fontFamily: 'var(--ffm)', fontSize: 11, color: 'var(--acc)' }}>{r.gstin || '—'}</TD>
            <TD style={{ fontSize: 11 }}>{(r.name || '—').slice(0, 22)}</TD>
            <TD style={{ fontWeight: 600, fontSize: 11 }}>{r.invoice_no || '—'}</TD>
            <TD right mono>{fmt(r.taxable)}</TD>
            <TD right mono style={{ fontWeight: 700, color: r.itc_at_risk ? 'var(--red)' : 'var(--grn)' }}>{fmt(r.gst_amount)}</TD>
            <TD><Badge v={r.match_status === 'matched' ? 'green' : r.itc_at_risk ? 'red' : 'default'}>
              {r.match_status === 'matched' ? 'Matched' : r.itc_at_risk ? 'At Risk' : 'Pending'}
            </Badge></TD>
          </TR>
        ))}
      </Table>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   9. AUDIT TRAIL VIEW
   ════════════════════════════════════════════════════════════════════════════ */
function AuditView() {
  const { audit_log } = useStore();
  if (!audit_log?.length) return <Empty title="No audit entries" sub="All changes are logged here" />;
  return (
    <Table headers={['Time', 'User', 'Action', 'Type', 'Reference', 'Amount']} fintech>
      {audit_log.slice(0, 200).map((e, i) => (
        <TR key={i}>
          <TD style={{ color: 'var(--tx2)', fontSize: 11 }}>{e.ts ? new Date(e.ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</TD>
          <TD style={{ fontSize: 11 }}>{e.user || 'local'}</TD>
          <TD><Badge v={e.action === 'create' ? 'green' : e.action === 'delete' ? 'red' : 'default'}>{e.action}</Badge></TD>
          <TD style={{ fontSize: 11, color: 'var(--tx2)' }}>{e.entity || '—'}</TD>
          <TD style={{ fontWeight: 600, color: 'var(--acc)', fontSize: 11 }}>{e.invoice_no || e.id?.slice(-6) || '—'}</TD>
          <TD right mono style={{ fontSize: 11 }}>{e.amount ? fmt(e.amount) : '—'}</TD>
        </TR>
      ))}
    </Table>
  );
}
