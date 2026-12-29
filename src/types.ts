export type ThemeMode = 'system' | 'light' | 'dark';
export type AppLanguage = 'en' | 'es';
export type FontSizeMode = 'small' | 'normal' | 'large' | 'xlarge';

export const FONT_SIZE_ORDER: readonly FontSizeMode[] = [
  'small',
  'normal',
  'large',
  'xlarge',
] as const;

export type StoreRole = 'owner' | 'co_owner' | 'partner' | 'viewer';
export type AssignableRole = 'co_owner' | 'partner' | 'viewer';

export interface StoreMember {
  uid: string;
  email: string;
  displayName: string;
  role: StoreRole;
  addedAt: string | null;
  lastLoginAt: string | null;
}

export interface StoreInvite {
  token: string;
  email: string;
  role: AssignableRole;
  createdAt: string;
  expiresAt: string;
  invitePath: string;
}

export interface AdminStoreSummary {
  storeId: string;
  storeName: string;
  ownerEmail: string;
  ownerName: string;
  timezone: string;
  createdAt: string | null;
  lastLoginAt: string | null;
  systemUserCount: number;
  roleCounts: { owner: number; co_owner: number; partner: number; viewer: number };
  totalDocuments: number;
  docCounts: {
    transactions: number;
    accounts: number;
    contacts: number;
    documents: number;
    products: number;
    employees: number;
    payroll: number;
    logoDocs: number;
  };
  estimatedBytes: number;
  freeTierPercent: number;
  logoSizeBytes: number;
  syntheticCount: number;
  pendingInvitesCount: number;
  members: StoreMember[];
}

export interface AdminMetricsSummary {
  generatedAt: string;
  totals: {
    registeredStores: number;
    totalSystemUsers: number;
    activeUsers24h: number;
    activeUsers7d: number;
    totalDocuments: number;
    totalEstimatedBytes: number;
    freeTierLimitBytes: number;
    freeTierUsagePercent: number;
    pendingInvitesCount: number;
  };
  stores: AdminStoreSummary[];
  recentLogins: Array<{
    uid: string;
    email: string;
    displayName: string;
    storeId: string;
    storeName: string;
    role: StoreRole;
    lastLoginAt: string | null;
  }>;
}

export interface UserProfile {
  ownerId: string;
  storeName?: string;
  theme: ThemeMode;
  language: AppLanguage;
  timezone: string;
  fontSize: FontSizeMode;
  activeStoreId?: string;
  lastLoginAt?: string;
  updatedAt: string;
}

export type TransactionType = 'income' | 'expense';
export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia' | 'cheque';

export interface Transaction {
  id: string;
  ownerId: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  amount: number;
  category: string;
  paymentMethod: PaymentMethod;
  description: string;
  contactName?: string;
  reference?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export type AccountKind = 'receivable' | 'payable';
export type AccountStatus = 'pending' | 'partial' | 'paid';

export interface Account {
  id: string;
  ownerId: string;
  kind: AccountKind;
  contactName: string;
  concept: string;
  totalAmount: number;
  paidAmount: number;
  dueDate: string; // YYYY-MM-DD
  status: AccountStatus;
  notes?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export type ContactRole = 'client' | 'supplier';

export interface Contact {
  id: string;
  ownerId: string;
  role: ContactRole;
  name: string;
  businessName?: string;
  phone?: string;
  email?: string;
  rfc?: string;
  address?: string;
  notes?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export type DocType = 'quote' | 'invoice';
export type DocStatus = 'draft' | 'sent' | 'approved' | 'paid' | 'cancelled';

export interface DocumentItem {
  description: string;
  qty: number;
  unitPrice: number;
}

export interface BusinessDocument {
  id: string;
  ownerId: string;
  docType: DocType;
  folio: string;
  contactName: string;
  issueDate: string; // YYYY-MM-DD
  validUntil?: string;
  status: DocStatus;
  items: DocumentItem[];
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  notes?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export interface Product {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  costPrice: number;
  salePrice: number;
  stock: number;
  minStock: number;
  supplierName?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export type PayFrequency = 'semanal' | 'quincenal' | 'mensual';

export interface Employee {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  phone?: string;
  payFrequency: PayFrequency;
  baseSalary: number;
  startDate: string;
  active: boolean;
  isSynthetic?: boolean;
  createdAt: string;
}

export type PayrollStatus = 'pending' | 'paid';

export interface PayrollEntry {
  id: string;
  ownerId: string;
  employeeId: string;
  employeeName: string;
  payDate: string;
  periodLabel: string;
  baseAmount: number;
  bonus: number;
  deductions: number;
  netAmount: number;
  status: PayrollStatus;
  notes?: string;
  isSynthetic?: boolean;
  createdAt: string;
}

export type NavSection =
  | 'admin'
  | 'resumen'
  | 'caja'
  | 'cuentas'
  | 'directorio'
  | 'inventario'
  | 'nomina'
  | 'reportes'
  | 'perfil';

export const INCOME_CATEGORIES = [
  'Ventas mostrador',
  'Ventas mayoreo',
  'Cobro a clientes',
  'Otros ingresos',
] as const;

export const EXPENSE_CATEGORIES = [
  'Mercancía / Proveedores',
  'Renta del local',
  'Servicios (luz, agua, internet)',
  'Nómina',
  'Mantenimiento y limpieza',
  'Impuestos y contabilidad',
  'Transporte y envíos',
  'Otros gastos',
] as const;

export const PRODUCT_UNITS = ['pza', 'kg', 'caja', 'paq', 'lt', 'metro', 'par'] as const;

export const COMMON_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'America/Mexico_City', label: 'Mexico City (CST, UTC-6)' },
  { value: 'America/Monterrey', label: 'Monterrey (CST, UTC-6)' },
  { value: 'America/Cancun', label: 'Cancún (EST, UTC-5)' },
  { value: 'America/Chihuahua', label: 'Chihuahua (CST, UTC-6)' },
  { value: 'America/Mazatlan', label: 'Mazatlán (MST, UTC-7)' },
  { value: 'America/Tijuana', label: 'Tijuana (PST/PDT)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PST/PDT)' },
  { value: 'America/Denver', label: 'Denver (MST/MDT)' },
  { value: 'America/Chicago', label: 'Chicago (CST/CDT)' },
  { value: 'America/New_York', label: 'New York (EST/EDT)' },
  { value: 'America/Bogota', label: 'Bogotá (COT, UTC-5)' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (ART, UTC-3)' },
  { value: 'Europe/Madrid', label: 'Madrid (CET/CEST)' },
  { value: 'UTC', label: 'UTC' },
];
