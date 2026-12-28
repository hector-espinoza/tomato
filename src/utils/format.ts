import { type AppLanguage } from '../types';
import { getLocale } from '../i18n';

const mxnFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const mxnCompactFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export const MASKED_AMOUNT = '••••••';

export function formatMXN(value: number, hideAmounts = false): string {
  if (hideAmounts) return MASKED_AMOUNT;
  return mxnFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatMXNCompact(value: number, hideAmounts = false): string {
  if (hideAmounts) return MASKED_AMOUNT;
  return mxnCompactFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatDate(isoDate?: string, lang: AppLanguage = 'en'): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(getLocale(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function todayISO(timezone?: string): string {
  const now = new Date();
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fallback to local clock if timezone string is invalid
    }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthKey(timezone?: string): string {
  return todayISO(timezone).slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string, lang: AppLanguage = 'en'): string {
  if (monthKey === 'all') return lang === 'es' ? 'Todos los meses' : 'All months';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const raw = new Intl.DateTimeFormat(getLocale(lang), {
    month: 'long',
    year: 'numeric',
  }).format(d);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatShortMonth(monthKey: string, lang: AppLanguage = 'en'): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const raw = new Intl.DateTimeFormat(getLocale(lang), { month: 'short' })
    .format(d)
    .replace('.', '');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function isOverdue(dueDate: string, status: string, timezone?: string): boolean {
  if (status === 'paid') return false;
  return dueDate < todayISO(timezone);
}

export function addDaysISO(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function matchesMonth(isoDate: string, monthKey: string): boolean {
  if (monthKey === 'all') return true;
  return isoDate.startsWith(monthKey);
}
