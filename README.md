<div align="center">

# RetailFlow ERP

### Offline-First Desktop ERP, GST Billing & POS for Indian Retailers

[![Release](https://img.shields.io/github/v/release/prash00000/RetailFlow?style=for-the-badge&color=2563eb)](https://github.com/prash00000/RetailFlow/releases/tag/v1.4.0)
[![Platform](https://img.shields.io/badge/Platform-Windows%20Desktop-0f172a?style=for-the-badge&logo=windows)](https://github.com/prash00000/RetailFlow/releases/latest)
[![Stack](https://img.shields.io/badge/Built%20With-Electron%20%E2%80%A2%20React%2019-1e293b?style=for-the-badge)](https://github.com/prash00000/RetailFlow)
[![Mode](https://img.shields.io/badge/Architecture-Offline--First-16a34a?style=for-the-badge)](#offline-first-reliability--data-safety)

[**Download v1.4.0 for Windows**](https://github.com/prash00000/RetailFlow/releases/tag/v1.4.0) · [**All Releases**](https://github.com/prash00000/RetailFlow/releases)

</div>

---

## Why RetailFlow ERP?

Indian retail businesses often end up stitching together separate tools for counter billing, stock registers, customer credit (*khata*), supplier passbooks, GST return prep, and WhatsApp follow-ups.

**RetailFlow ERP** unifies all of those daily operations into a single, fast Windows desktop application that works **100% offline**—keeping your store data on your machine with crash-safe local persistence, portable single-file backups, and automated WhatsApp bill delivery when you're online.

---

## Core Modules

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>POS &amp; Billing</h3>
      <ul>
        <li><strong>Fast Sales Counter:</strong> Create GST Tax Invoices or Composition <strong>Bills of Supply</strong> with custom store logos, invoice numbering, and terms.</li>
        <li><strong>Instant UPI Payments:</strong> Print your store's Bank Details, UPI ID, or Merchant Bharat QR standee directly on bills.</li>
        <li><strong>Purchase Recording:</strong> Log supplier bills with past-supplier auto-fill, settlement tracking, single-entry stock sync, and Section 194Q compliance checks.</li>
        <li><strong>Quick Command Bar:</strong> Jump anywhere across billing, stock, and ledgers with <code>Ctrl + K</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Statutory GST Compliance</h3>
      <ul>
        <li><strong>Flexible Tax Profiles:</strong> Supports <strong>Regular GST Taxpayers</strong>, <strong>Section 10 Composition Scheme</strong> (Trader/Retail, Restaurant, Services, Manufacturer), and <strong>Unregistered</strong> dealers.</li>
        <li><strong>Output vs. ITC Tracking:</strong> Live breakdown of CGST, SGST, and IGST liability against eligible Input Tax Credit.</li>
        <li><strong>GSTR-2B Reconciliation:</strong> Built-in <code>Auto-Reconcile</code> workflow alongside Table 4 &amp; Table 13 summaries and monthly turnover views.</li>
        <li><strong>Compliance Guardrails:</strong> Section 269ST cash-limit warnings and 1-click <strong>GST Register CSV</strong> export.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Inventory &amp; Godowns</h3>
      <ul>
        <li><strong>SKU Registry:</strong> Manage item rates, retail selling prices, stock counts, units, GST slabs, HSN codes, categories, and barcodes.</li>
        <li><strong>Batches &amp; Multi-Godown:</strong> Track stock batches, inward receipts from purchase bills, and multiple storage locations.</li>
        <li><strong>Bulk CSV Import:</strong> Onboard catalogs quickly from spreadsheets.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Business &amp; Khata Ledgers</h3>
      <ul>
        <li><strong>Customer Credit Ledger:</strong> Monitor total credit given, payments received, and net balance due with printable statements and due reminders.</li>
        <li><strong>Vendor Passbooks:</strong> Track total purchases billed, payments made, net payable balances, and bank/UPI details per supplier.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Accounting &amp; Financials</h3>
      <ul>
        <li><strong>General Ledger &amp; Trial Balance:</strong> Full transaction reconciliation across sources and applications of funds.</li>
        <li><strong>Trading &amp; P&amp;L Statements:</strong> Automated gross margin (opening/closing stock, purchases, COGS) and net profit/loss tracking.</li>
        <li><strong>Cash Flow Statement:</strong> Indirect-method breakdown across Operating, Investing, and Financing activities.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Built-in WhatsApp Bridge</h3>
      <ul>
        <li><strong>Embedded OpenWA Engine:</strong> Pair your store's WhatsApp via QR code directly inside the app (<code>whatsapp-web.js</code>).</li>
        <li><strong>Auto-Send Bills:</strong> Automatically dispatch invoices to customers on sale completion, plus send vendor/customer statements and due reminders.</li>
        <li><strong>Daily Closing &amp; Chat QR:</strong> Automated daily summary delivery to your shop WhatsApp number and printable counter chat QR stickers.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Multi-Business Workspaces

Run multiple shops or GST entities from one installation. Each workspace maintains **isolated ledgers, inventory, and invoice numbering series**, letting you switch businesses in seconds.

---

## Offline-First Reliability & Data Safety

RetailFlow ERP is engineered so billing never stops if your internet drops—and your books stay protected against abrupt shutdowns:

```text
Renderer (React 19 + Zustand + IndexedDB)
   │
   ├──► Atomic Local Master DB ──► retailflow_master_db.json (.tmp write + .bak rotation)
   │
   ├──► 1-Click Portable Backup ──► Single-file .rfbackup / .json full ERP export & restore
   │
   └──► Automated CSV Exports   ──► Documents\RetailFlow_Exports\ (master + dated history/)
```

- **Crash-Safe Writes:** Local database updates write atomically via temporary files and rotate a `.bak` copy automatically.
- **Zero-Clutter Restore:** Migrate to a new PC or recover in seconds using a single `.rfbackup` archive containing your firm profile, items, parties, invoices, and accounts.

---

## Getting Started (Windows)

1. Download **`RetailFlow.ERP-1.4.0-win.zip`** from the [**v1.4.0 Release**](https://github.com/prash00000/RetailFlow/releases/tag/v1.4.0).
2. Extract the `.zip` archive to a folder on your Windows PC.
3. Run **`RetailFlow ERP.exe`**.
4. In **My Business**, configure your store profile, GST registration type, invoice prefix, and optional WhatsApp QR pairing.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Shell** | Electron (context-isolated IPC bridge) |
| **UI & State** | React 19, Zustand, Base UI, Lucide Icons |
| **Local Storage** | IndexedDB (`idb`) + Atomic JSON Master DB |
| **Messaging & QR** | `whatsapp-web.js`, `qrcode` |
| **Cloud Client** | `@supabase/supabase-js` |
