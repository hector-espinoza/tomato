import {
  type AppLanguage,
  type DocStatus,
  type PayFrequency,
  type PaymentMethod,
} from './types';

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City';
  } catch {
    return 'America/Mexico_City';
  }
}

export function getLocale(lang: AppLanguage): string {
  return lang === 'es' ? 'es-MX' : 'en-US';
}

const CATEGORY_EN_MAP: Record<string, string> = {
  'Ventas mostrador': 'Counter sales',
  'Ventas mayoreo': 'Wholesale sales',
  'Cobro a clientes': 'Customer payments',
  'Otros ingresos': 'Other income',
  'Mercancía / Proveedores': 'Inventory / Suppliers',
  'Renta del local': 'Store rent',
  'Servicios (luz, agua, internet)': 'Utilities (power, water, internet)',
  'Nómina': 'Payroll',
  'Mantenimiento y limpieza': 'Maintenance & cleaning',
  'Impuestos y contabilidad': 'Taxes & accounting',
  'Transporte y envíos': 'Shipping & transport',
  'Otros gastos': 'Other expenses',
};

export function translateCategory(cat: string, lang: AppLanguage): string {
  if (lang === 'es') return cat;
  return CATEGORY_EN_MAP[cat] || cat;
}

export function getPaymentMethodLabel(method: PaymentMethod, lang: AppLanguage): string {
  const es: Record<PaymentMethod, string> = {
    efectivo: 'Efectivo',
    tarjeta: 'Tarjeta',
    transferencia: 'Transferencia',
    cheque: 'Cheque',
  };
  const en: Record<PaymentMethod, string> = {
    efectivo: 'Cash',
    tarjeta: 'Card',
    transferencia: 'Bank transfer',
    cheque: 'Check',
  };
  return (lang === 'es' ? es : en)[method] || method;
}

export function getDocStatusLabel(status: DocStatus, lang: AppLanguage): string {
  const es: Record<DocStatus, string> = {
    draft: 'Borrador',
    sent: 'Enviada',
    approved: 'Aprobada',
    paid: 'Pagada',
    cancelled: 'Cancelada',
  };
  const en: Record<DocStatus, string> = {
    draft: 'Draft',
    sent: 'Sent',
    approved: 'Approved',
    paid: 'Paid',
    cancelled: 'Cancelled',
  };
  return (lang === 'es' ? es : en)[status] || status;
}

export function getPayFrequencyLabel(freq: PayFrequency, lang: AppLanguage): string {
  const es: Record<PayFrequency, string> = {
    semanal: 'Semanal',
    quincenal: 'Quincenal',
    mensual: 'Mensual',
  };
  const en: Record<PayFrequency, string> = {
    semanal: 'Weekly',
    quincenal: 'Biweekly',
    mensual: 'Monthly',
  };
  return (lang === 'es' ? es : en)[freq] || freq;
}

export function getUnitLabel(unit: string, lang: AppLanguage): string {
  if (lang === 'es') return unit;
  const map: Record<string, string> = {
    pza: 'pcs',
    kg: 'kg',
    caja: 'box',
    paq: 'pack',
    lt: 'L',
    metro: 'm',
    par: 'pair',
  };
  return map[unit] || unit;
}

export function tr(lang: AppLanguage, en: string, es: string): string {
  return lang === 'es' ? es : en;
}
