import {
  type Account,
  type AppLanguage,
  type BusinessDocument,
  type Contact,
  type Employee,
  type PayrollEntry,
  type Product,
  type Transaction,
} from '../types';
import { addDaysISO, currentMonthKey, shiftMonthKey, todayISO } from '../utils/format';

export interface SeedBundle {
  transactions: Omit<Transaction, 'id' | 'ownerId'>[];
  accounts: Omit<Account, 'id' | 'ownerId'>[];
  contacts: Omit<Contact, 'id' | 'ownerId'>[];
  documents: Omit<BusinessDocument, 'id' | 'ownerId'>[];
  products: Omit<Product, 'id' | 'ownerId'>[];
  employees: Omit<Employee, 'id' | 'ownerId'>[];
  payroll: Omit<PayrollEntry, 'id' | 'ownerId'>[];
}

// Signatures from v1 seeded records (before isSynthetic was added) so cleanup catches both
const LEGACY_SEED_CONTACT_NAMES = new Set([
  'Laura Méndez Ríos',
  'Roberto Salazar Vega',
  'Carlos Domínguez',
  'Patricia Navarro',
]);
const LEGACY_SEED_SKUS = new Set(['TOM-101', 'TOM-102', 'TOM-103', 'TOM-104', 'TOM-105']);
const LEGACY_SEED_TX_REFS = new Set([
  'CORTE-HOY',
  'T-2091',
  'NV-001',
  'FAC-8841',
  'RENTA-MES',
  'CFE-12',
  'RES-M1',
  'RES-M2',
]);
const LEGACY_SEED_TX_DESCS = new Set([
  'Resurtido general mes pasado',
  'Compras a proveedores',
]);
const LEGACY_SEED_EMP_NAMES = new Set(['Miguel Ángel Torres', 'Sofía Herrera Cruz']);
const LEGACY_SEED_DOC_FOLIOS = new Set(['NV-001', 'COT-001']);
const LEGACY_SEED_ACC_CONCEPTS = new Set([
  'Nota NV-002 — Surtido de café y empaques',
  'Pedido de aceite y azúcar por mayoreo',
  'Factura F-3019 — Bolsas y detergente',
]);

export function isSyntheticTransaction(tx: Transaction): boolean {
  if (tx.isSynthetic === true) return true;
  if (tx.reference && LEGACY_SEED_TX_REFS.has(tx.reference)) return true;
  if (LEGACY_SEED_TX_DESCS.has(tx.description)) return true;
  return false;
}

export function isSyntheticAccount(acc: Account): boolean {
  if (acc.isSynthetic === true) return true;
  return LEGACY_SEED_ACC_CONCEPTS.has(acc.concept);
}

export function isSyntheticContact(c: Contact): boolean {
  if (c.isSynthetic === true) return true;
  return LEGACY_SEED_CONTACT_NAMES.has(c.name);
}

export function isSyntheticDocument(d: BusinessDocument): boolean {
  if (d.isSynthetic === true) return true;
  return LEGACY_SEED_DOC_FOLIOS.has(d.folio) && (d.contactName === 'Cafetería El Patio' || d.contactName === 'Fonda Doña Chuy');
}

export function isSyntheticProduct(p: Product): boolean {
  if (p.isSynthetic === true) return true;
  return LEGACY_SEED_SKUS.has(p.sku);
}

export function isSyntheticEmployee(e: Employee): boolean {
  if (e.isSynthetic === true) return true;
  return LEGACY_SEED_EMP_NAMES.has(e.name);
}

export function isSyntheticPayroll(p: PayrollEntry): boolean {
  if (p.isSynthetic === true) return true;
  return LEGACY_SEED_EMP_NAMES.has(p.employeeName) && (p.periodLabel === 'Quincena actual' || p.periodLabel === 'Semana en curso');
}

export function buildRetailSeedData(lang: AppLanguage = 'en', timezone?: string): SeedBundle {
  const nowIso = new Date().toISOString();
  const today = todayISO(timezone);
  const thisMonth = currentMonthKey(timezone);
  const prevMonth1 = shiftMonthKey(thisMonth, -1);
  const prevMonth2 = shiftMonthKey(thisMonth, -2);
  const es = lang === 'es';

  const d = (ym: string, day: number) => `${ym}-${String(day).padStart(2, '0')}`;

  return {
    contacts: [
      {
        role: 'client',
        name: 'Laura Méndez Ríos',
        businessName: 'Cafetería El Patio',
        phone: '55 4128 9034',
        email: 'compras@elpatio.mx',
        rfc: 'MERL8604124K8',
        address: 'Av. Juárez 214, Col. Centro',
        notes: es
          ? 'Compra semanal a crédito de 15 días.'
          : 'Weekly wholesale buyer, 15-day credit terms.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        role: 'client',
        name: 'Roberto Salazar Vega',
        businessName: 'Fonda Doña Chuy',
        phone: '55 3910 2271',
        email: 'roberto.salazar@gmail.com',
        rfc: 'SAVR791103H21',
        address: 'Calle Hidalgo 88, Local B',
        notes: es
          ? 'Paga puntualmente por transferencia los viernes.'
          : 'Pays promptly via bank transfer on Fridays.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        role: 'supplier',
        name: 'Carlos Domínguez',
        businessName: 'Distribuidora del Valle S.A.',
        phone: '55 5820 1100',
        email: 'pedidos@distdelvalle.com.mx',
        rfc: 'DVA0408199A2',
        address: 'Central de Abastos, Nave 4',
        notes: es
          ? 'Entrega martes y jueves por la mañana.'
          : 'Delivers Tuesday and Thursday mornings.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        role: 'supplier',
        name: 'Patricia Navarro',
        businessName: 'Empaques y Suministros Norte',
        phone: '55 6214 7809',
        email: 'ventas@empaquesnorte.mx',
        rfc: 'ESN1203057P1',
        address: 'Blvd. Industrial 430',
        notes: es
          ? 'Crédito a 20 días en pedidos arriba de $5,000.'
          : '20-day credit on orders above $5,000 MXN.',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    products: [
      {
        sku: 'TOM-101',
        name: es ? 'Aceite vegetal 1L (Caja c/12)' : 'Vegetable Oil 1L (Case of 12)',
        category: es ? 'Abarrotes' : 'Groceries',
        unit: 'caja',
        costPrice: 395,
        salePrice: 510,
        stock: 18,
        minStock: 8,
        supplierName: 'Distribuidora del Valle S.A.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        sku: 'TOM-102',
        name: es ? 'Café molido artesanal 500g' : 'Artisanal Ground Coffee 500g',
        category: es ? 'Bebidas' : 'Beverages',
        unit: 'paq',
        costPrice: 118,
        salePrice: 175,
        stock: 6,
        minStock: 10,
        supplierName: 'Distribuidora del Valle S.A.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        sku: 'TOM-103',
        name: es ? 'Azúcar estándar bulto 10kg' : 'Standard Sugar Bag 10kg',
        category: es ? 'Abarrotes' : 'Groceries',
        unit: 'pza',
        costPrice: 230,
        salePrice: 295,
        stock: 14,
        minStock: 6,
        supplierName: 'Distribuidora del Valle S.A.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        sku: 'TOM-104',
        name: es ? 'Bolsa ecológica kraft mediana (100 pzas)' : 'Medium Kraft Eco Bags (100 pcs)',
        category: es ? 'Empaques' : 'Packaging',
        unit: 'paq',
        costPrice: 145,
        salePrice: 215,
        stock: 3,
        minStock: 8,
        supplierName: 'Empaques y Suministros Norte',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        sku: 'TOM-105',
        name: es ? 'Detergente multiusos 5L' : 'Multi-purpose Detergent 5L',
        category: es ? 'Limpieza' : 'Cleaning',
        unit: 'pza',
        costPrice: 92,
        salePrice: 138,
        stock: 22,
        minStock: 10,
        supplierName: 'Empaques y Suministros Norte',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    transactions: [
      {
        type: 'income',
        date: today,
        amount: 6480,
        category: 'Ventas mostrador',
        paymentMethod: 'efectivo',
        description: es
          ? 'Corte de caja turno matutino y vespertino'
          : 'Daily register close (morning & afternoon shifts)',
        reference: 'CORTE-HOY',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'income',
        date: addDaysISO(today, -1),
        amount: 4250,
        category: 'Ventas mostrador',
        paymentMethod: 'tarjeta',
        description: es ? 'Ventas con terminal bancaria' : 'Card terminal counter sales',
        reference: 'T-2091',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'income',
        date: addDaysISO(today, -2),
        amount: 8900,
        category: 'Ventas mayoreo',
        paymentMethod: 'transferencia',
        description: es ? 'Pedido semanal Cafetería El Patio' : 'Weekly wholesale order — Cafetería El Patio',
        contactName: 'Cafetería El Patio',
        reference: 'NV-001',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'expense',
        date: addDaysISO(today, -2),
        amount: 5400,
        category: 'Mercancía / Proveedores',
        paymentMethod: 'transferencia',
        description: es ? 'Surtido de abarrotes y café' : 'Grocery and coffee restock',
        contactName: 'Distribuidora del Valle S.A.',
        reference: 'FAC-8841',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'expense',
        date: addDaysISO(today, -4),
        amount: 7500,
        category: 'Renta del local',
        paymentMethod: 'transferencia',
        description: es ? 'Renta mensual del local comercial' : 'Monthly retail storefront rent',
        reference: 'RENTA-MES',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'expense',
        date: addDaysISO(today, -5),
        amount: 1280,
        category: 'Servicios (luz, agua, internet)',
        paymentMethod: 'tarjeta',
        description: es ? 'Recibo de luz y servicio de internet' : 'Electricity bill and internet service',
        reference: 'CFE-12',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'income',
        date: d(prevMonth1, 18),
        amount: 34200,
        category: 'Ventas mostrador',
        paymentMethod: 'efectivo',
        description: es ? 'Ventas acumuladas mes anterior' : 'Previous month counter sales summary',
        reference: 'RES-M1',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'expense',
        date: d(prevMonth1, 20),
        amount: 19800,
        category: 'Mercancía / Proveedores',
        paymentMethod: 'transferencia',
        description: es ? 'Resurtido general mes pasado' : 'Previous month inventory restock',
        contactName: 'Distribuidora del Valle S.A.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'income',
        date: d(prevMonth2, 15),
        amount: 29500,
        category: 'Ventas mostrador',
        paymentMethod: 'efectivo',
        description: es ? 'Ventas acumuladas de hace dos meses' : 'Counter sales summary (2 months ago)',
        reference: 'RES-M2',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        type: 'expense',
        date: d(prevMonth2, 19),
        amount: 17400,
        category: 'Mercancía / Proveedores',
        paymentMethod: 'transferencia',
        description: es ? 'Compras a proveedores' : 'Supplier purchases',
        contactName: 'Empaques y Suministros Norte',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    accounts: [
      {
        kind: 'receivable',
        contactName: 'Cafetería El Patio',
        concept: es
          ? 'Nota NV-002 — Surtido de café y empaques'
          : 'Invoice NV-002 — Coffee & packaging restock',
        totalAmount: 4850,
        paidAmount: 2000,
        dueDate: addDaysISO(today, 6),
        status: 'partial',
        notes: es
          ? 'Anticipo recibido por transferencia; saldo el próximo viernes.'
          : 'Deposit received via transfer; remaining balance due Friday.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        kind: 'receivable',
        contactName: 'Fonda Doña Chuy',
        concept: es
          ? 'Pedido de aceite y azúcar por mayoreo'
          : 'Wholesale oil and sugar order',
        totalAmount: 3120,
        paidAmount: 0,
        dueDate: addDaysISO(today, -2),
        status: 'pending',
        notes: es
          ? 'Recordar cobro al pasar a entregar pedido.'
          : 'Collect payment on next delivery.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        kind: 'payable',
        contactName: 'Empaques y Suministros Norte',
        concept: es
          ? 'Factura F-3019 — Bolsas y detergente'
          : 'Supplier bill F-3019 — Bags & detergent',
        totalAmount: 4180,
        paidAmount: 0,
        dueDate: addDaysISO(today, 9),
        status: 'pending',
        notes: es ? 'Crédito 20 días sin intereses.' : '20-day interest-free supplier credit.',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    documents: [
      {
        docType: 'invoice',
        folio: 'NV-001',
        contactName: 'Cafetería El Patio',
        issueDate: addDaysISO(today, -2),
        status: 'paid',
        items: [
          {
            description: es ? 'Aceite vegetal 1L (Caja c/12)' : 'Vegetable Oil 1L (Case of 12)',
            qty: 10,
            unitPrice: 510,
          },
          {
            description: es ? 'Café molido artesanal 500g' : 'Artisanal Ground Coffee 500g',
            qty: 15,
            unitPrice: 175,
          },
        ],
        subtotal: 7725,
        taxRate: 16,
        taxAmount: 1236,
        total: 8961,
        notes: es ? 'Pagado por transferencia SPEI.' : 'Paid via SPEI bank transfer.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        docType: 'quote',
        folio: 'COT-001',
        contactName: 'Fonda Doña Chuy',
        issueDate: today,
        validUntil: addDaysISO(today, 10),
        status: 'sent',
        items: [
          {
            description: es ? 'Azúcar estándar bulto 10kg' : 'Standard Sugar Bag 10kg',
            qty: 6,
            unitPrice: 295,
          },
          {
            description: es ? 'Detergente multiusos 5L' : 'Multi-purpose Detergent 5L',
            qty: 8,
            unitPrice: 138,
          },
        ],
        subtotal: 2874,
        taxRate: 16,
        taxAmount: 459.84,
        total: 3333.84,
        notes: es ? 'Precios vigentes por 10 días naturales.' : 'Prices valid for 10 calendar days.',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    employees: [
      {
        name: 'Miguel Ángel Torres',
        role: es ? 'Encargado de mostrador' : 'Counter Manager',
        phone: '55 2190 4412',
        payFrequency: 'quincenal',
        baseSalary: 4800,
        startDate: '2024-03-01',
        active: true,
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        name: 'Sofía Herrera Cruz',
        role: es ? 'Cajera y atención a clientes' : 'Cashier & Customer Service',
        phone: '55 7834 1190',
        payFrequency: 'semanal',
        baseSalary: 2200,
        startDate: '2025-01-15',
        active: true,
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
    payroll: [
      {
        employeeId: 'seed-emp-1',
        employeeName: 'Miguel Ángel Torres',
        payDate: addDaysISO(today, -3),
        periodLabel: es ? 'Quincena actual' : 'Current biweekly period',
        baseAmount: 4800,
        bonus: 400,
        deductions: 0,
        netAmount: 5200,
        status: 'paid',
        notes: es ? 'Bono de puntualidad y cierre de inventario.' : 'Punctuality & inventory close bonus.',
        isSynthetic: true,
        createdAt: nowIso,
      },
      {
        employeeId: 'seed-emp-2',
        employeeName: 'Sofía Herrera Cruz',
        payDate: today,
        periodLabel: es ? 'Semana en curso' : 'Current week',
        baseAmount: 2200,
        bonus: 0,
        deductions: 0,
        netAmount: 2200,
        status: 'pending',
        notes: es ? 'Pago programado al cierre del sábado.' : 'Scheduled for Saturday close.',
        isSynthetic: true,
        createdAt: nowIso,
      },
    ],
  };
}
