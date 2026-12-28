# Tomato — Retail Store Finance & Administration (MXN)

A web application built to track daily finances and operations for an independent retail store in Mexican Pesos (MXN), with English as the default language and full Spanish (`es-MX`) support.

## Features

- **Store Overview:** Monthly KPIs (income, expenses, net profit, operating margin), 6-month cash flow comparison chart, low-stock and overdue alerts, and recent activity.
- **Cash Flow (Income & Expenses):** Daily ledger with accounting categories, payment methods (`Cash`, `Card`, `Bank transfer`, `Check`), search/filters, and Excel-compatible CSV export.
- **Accounts Receivable & Payable:** Track customer credits and supplier bills with due dates, overdue alerts, partial payments, and optional automatic cash flow sync.
- **Clients, Suppliers & Quotes/Invoices:** Contact directory (including tax ID / RFC) plus an itemized quote and sales invoice builder with product autocomplete, IVA (0% / 8% / 16%), and print/PDF layout.
- **Inventory & Product Catalog:** SKU catalog, cost vs. retail valuation, profit margin %, quick `+1` / `-1` stock controls, low-stock alerts, and CSV export.
- **Employees & Payroll:** Staff directory (`Weekly`, `Biweekly`, `Monthly`), payroll runs with bonuses and deductions, and optional automatic payroll expense logging.
- **Monthly Summary & Exportable Reports:** Category breakdowns, payment method totals, quick balance snapshot, UTF-8 CSV exports, and print/PDF summary.
- **Profile & Settings:**
  - **Color Theme:** `System`, `Light`, or `Dark` mode.
  - **Font Size:** Adjustable `Small`, `Normal`, `Large`, and `Extra Large` text scaling (`A−` / `A+` controls and live preview).
  - **Language:** `English` (default) and `Español (México)`.
  - **Timezone:** Configurable IANA timezone (with browser auto-detect) for daily dates and overdue calculations.
  - **Store Name & Logo:** Optional custom business name and server-validated store logo image (PNG, JPEG, WebP, or GIF, max 200 KB) displayed in the sidebar and on printed quotes/invoices.
  - **Privacy Toggle:** One-click topbar toggle (`Hide $`) to quickly mask or reveal all monetary amounts across every view.
  - **Danger Zone:** Safe, confirmation-gated cleanup to permanently delete all synthetic test/sample data after testing while keeping real store records untouched.

## Local Development

Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` (gitignored) or configure `VITE_FIREBASE_*` environment variables, then run:

```bash
bun install
bun run dev
```

## Automated Tests

```bash
bun run test
```

## Production Build & Server

```bash
bun run build
npm start
```

## Security Rules Linting

```bash
npm run lint:rules
```
