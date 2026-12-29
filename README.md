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
  - **Store Name & Logo:** Optional custom business name and server-validated store logo image (PNG, JPEG, WebP, or GIF, max 1 MB) showcased in a dedicated static Store Brand Card in Overview, a full-width sidebar logo banner, and printed quotes/invoices.
  - **Privacy Toggle:** One-click topbar toggle (`Hide $`) to quickly mask or reveal all monetary amounts across every view.
  - **Danger Zone:** Safe, confirmation-gated cleanup to permanently delete all synthetic test/sample data after testing while keeping real store records untouched.

## Security Capabilities (Project-Lab)

Tomato is built as a security-hardened cloud web application lab with defense-in-depth controls across authentication, database authorization, file uploads, HTTP transport, and supply-chain hygiene:

- **Hard Login Wall, Google Sign-In & Server-Verified ID Tokens:** All store workspace views and inputs are gated behind a hard login wall requiring Google Sign-In via Firebase Auth (no custom passwords, no hardcoded credentials, and zero store UI exposed before authentication). Privileged Express endpoints (`/api/profile/logo`, `/api/stores/*`, `/api/admin/metrics`) verify the `Authorization: Bearer <ID_TOKEN>` header with the Firebase Admin SDK **before** parsing request bodies, and `/__/auth/*` is reverse-proxied through `server.js` with strict origin validation so Google Sign-In runs under the custom `.cloud.run` `authDomain`.
- **Store-Scoped RBAC (`Owner`, `Co-Owner`, `Partner`, `Viewer`) & Email-Locked Invites (`firestore.rules`, `server/accessControl.js`):**
  - **Least-privilege roles:** Store **Owners** and **Co-Owners** have full store control (including branding, Payroll/HR, record deletion, Danger Zone, and Team & Access—while the primary store founder can never be demoted or removed); **Partners** can view and create/edit daily operations; **Viewers** have strict read-only access with CSV/PDF export. Owners and Co-Owners can switch member roles live (`co_owner` ↔ `partner` ↔ `viewer`) or revoke access immediately.
  - **Server-owned membership & one-time invites:** `/stores/{storeId}/members/{uid}` denies all client writes and `/store_invites/{token}` denies all client reads and writes. Invites use 192-bit random tokens with 7-day expiry and require `email_verified === true` matching the invited Google email on redemption.
  - **Strict schema & business invariants:** Every document enforces `hasAll` / `hasOnly` field allowlists, enum validation, max string lengths, date/timestamp regex formats, bounded numeric ranges, immutable fields (`ownerId`, `createdAt`, `employeeId`, `activeStoreId`, `lastLoginAt`), and an explicit catch-all deny rule (`/{document=**}`).
- **Server-Gated Super Admin Dashboard (`/api/admin/metrics`):**
  - Restricted strictly to the verified `SUPER_ADMIN_EMAIL` configured exclusively via server runtime environment variable (never committed to GitHub or bundled into browser JavaScript).
  - Computes live platform metrics server-side via Admin SDK without loosening cross-store client Firestore rules: registered stores & names, system user counts per store (excluding payroll employees), recent login timestamps, record counts, logo footprint, and estimated storage vs. the 1 GiB Firestore free tier.
- **Server-Side Validated Image Uploads (`server/logoValidator.js`, `server.js`):**
  - Client SDK writes to `/store_logos/{userId}` and `/chunks/{chunkId}` are completely denied in Firestore Security Rules—only the authenticated backend can persist logos via Firebase Admin SDK.
  - Uploads inspect raw binary **magic bytes** (allowing only PNG, JPEG, WebP, and GIF), explicitly reject SVG/HTML/script payloads and spoofed `Content-Type` headers (`415`), enforce a strict **1 MB** limit (`413`), and atomically split larger images into Firestore-safe base64 chunks (`<= 700,000` chars/doc).
- **HTTP Security Headers & Caching Controls (`server.js`):**
  - Enforces strict `Content-Security-Policy` (CSP), `Strict-Transport-Security` (HSTS in Cloud Run), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
  - Disables `X-Powered-By`, sets `Cache-Control: no-store` on `/api/*` and `index.html`, and returns clean JSON `404` responses for unknown `/api/*` routes.
- **API Key & Credential Hygiene:**
  - Runtime Firebase config (`firebase-applet-config.json`) is gitignored with zero secrets in git history; a clean template is provided in `firebase-applet-config.example.json`.
  - Production browser API keys are restricted by HTTP referrer and limited to the minimal Firebase API targets.
- **Data Protection & Application-Level Privacy:**
  - All data is encrypted in transit (HTTPS/TLS) and at rest (Google-managed AES-256 in Cloud Firestore).
  - Spreadsheet exports neutralize CSV formula injection (`CWE-1236`) in `src/utils/export.ts`.
  - One-click **Hide `$`** privacy mode masks all financial figures across every screen for safe storefront use.
  - Zero known dependency vulnerabilities (`npm audit --audit-level=low`), ESLint rules validation, and automated unit tests covering logo byte validation, chunking, font-size scaling, responsive sidebar behavior, and currency masking.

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
