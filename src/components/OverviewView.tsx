import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Package,
  Plus,
  Settings,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { getUnitLabel, tr, translateCategory } from '../i18n';
import {
  type Account,
  type AppLanguage,
  type NavSection,
  type PayrollEntry,
  type Product,
  type Transaction,
} from '../types';
import {
  currentMonthKey,
  formatDate,
  formatMonthLabel,
  formatMXN as rawFormatMXN,
  formatMXNCompact as rawFormatMXNCompact,
  formatShortMonth,
  isOverdue,
  matchesMonth,
  shiftMonthKey,
} from '../utils/format';

interface OverviewViewProps {
  lang: AppLanguage;
  timezone: string;
  hideAmounts: boolean;
  monthKey: string;
  storeName?: string;
  storeLogoUrl?: string | null;
  transactions: Transaction[];
  accounts: Account[];
  products: Product[];
  payroll: PayrollEntry[];
  isDemoMode: boolean;
  hasAnyRealData: boolean;
  seeding: boolean;
  onSeedStore: () => void;
  onNavigate: (section: NavSection) => void;
  onQuickTransaction: (defaultType: 'income' | 'expense') => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  lang,
  timezone,
  hideAmounts,
  monthKey,
  storeName,
  storeLogoUrl,
  transactions,
  accounts,
  products,
  payroll,
  isDemoMode,
  hasAnyRealData,
  seeding,
  onSeedStore,
  onNavigate,
  onQuickTransaction,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const formatMXNCompact = (v: number) => rawFormatMXNCompact(v, hideAmounts);
  const displayStoreName = storeName?.trim() || 'Tomato';
  const monthTransactions = useMemo(
    () => transactions.filter((t) => matchesMonth(t.date, monthKey)),
    [transactions, monthKey]
  );

  const metrics = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of monthTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    const net = income - expense;
    const margin = income > 0 ? (net / income) * 100 : 0;

    let receivablePending = 0;
    let payablePending = 0;
    let overdueCount = 0;
    for (const acc of accounts) {
      const rem = Math.max(0, acc.totalAmount - acc.paidAmount);
      if (rem > 0) {
        if (acc.kind === 'receivable') receivablePending += rem;
        else payablePending += rem;
        if (isOverdue(acc.dueDate, acc.status, timezone)) overdueCount += 1;
      }
    }

    const lowStockProducts = products.filter((p) => p.stock <= p.minStock);
    const inventoryCostValue = products.reduce((s, p) => s + p.costPrice * p.stock, 0);
    const pendingPayroll = payroll
      .filter((p) => p.status === 'pending')
      .reduce((s, p) => s + p.netAmount, 0);

    return {
      income,
      expense,
      net,
      margin,
      receivablePending,
      payablePending,
      overdueCount,
      lowStockProducts,
      inventoryCostValue,
      pendingPayroll,
    };
  }, [monthTransactions, accounts, products, payroll, timezone]);

  const trendBars = useMemo(() => {
    const anchor = monthKey === 'all' ? currentMonthKey(timezone) : monthKey;
    const keys = [-5, -4, -3, -2, -1, 0].map((d) => shiftMonthKey(anchor, d));
    const data = keys.map((k) => {
      let inc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (tx.date.startsWith(k)) {
          if (tx.type === 'income') inc += tx.amount;
          else exp += tx.amount;
        }
      }
      return { key: k, label: formatShortMonth(k, lang), inc, exp };
    });
    const maxVal = Math.max(1, ...data.flatMap((d) => [d.inc, d.exp]));
    return { data, maxVal };
  }, [transactions, monthKey, timezone, lang]);

  const urgentAccounts = useMemo(() => {
    return accounts
      .filter((a) => a.status !== 'paid')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);
  }, [accounts]);

  return (
    <>
      {storeLogoUrl && (
        <section
          className="store-brand-card"
          data-testid="overview-store-brand-card"
          aria-label={tr(lang, 'Store identity', 'Identidad de la tienda')}
        >
          <div className="store-brand-logo-frame">
            <img
              src={storeLogoUrl}
              alt={displayStoreName}
              className="store-brand-logo-img"
            />
          </div>
          <div className="store-brand-info">
            <h2 className="store-brand-name">{displayStoreName}</h2>
            <div className="store-brand-meta">
              <span>{tr(lang, 'Finance & Admin · MXN', 'Finanzas y admón · MXN')}</span>
              <span aria-hidden="true">·</span>
              <span>{formatMonthLabel(monthKey, lang)}</span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm store-brand-edit-btn"
            onClick={() => onNavigate('perfil')}
          >
            <Settings size={14} /> {tr(lang, 'Brand settings', 'Personalizar')}
          </button>
        </section>
      )}

      {!isDemoMode && !hasAnyRealData && (
        <div className="banner">
          <div className="banner-copy">
            <Sparkles size={20} color="var(--tomato)" />
            <div>
              <strong>{tr(lang, 'Your store is ready to go.', 'Tu tienda está lista para empezar.')}</strong>{' '}
              {tr(
                lang,
                'Record your first sale or expense, or load sample test data to explore all modules (you can delete synthetic data anytime in Profile).',
                'Registra tu primer ingreso o gasto, o carga datos de ejemplo para probar todos los módulos (puedes borrarlos después desde Perfil).'
              )}
            </div>
          </div>
          <div className="banner-actions">
            <button
              id="btn-seed-store"
              className="btn btn-secondary btn-sm"
              onClick={onSeedStore}
              disabled={seeding}
            >
              {seeding
                ? tr(lang, 'Loading sample…', 'Cargando ejemplo…')
                : tr(lang, 'Load sample data', 'Cargar datos de ejemplo')}
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => onQuickTransaction('income')}
            >
              <Plus size={15} /> {tr(lang, 'First entry', 'Primer movimiento')}
            </button>
          </div>
        </div>
      )}

      <section className="kpi-grid" aria-label={tr(lang, 'Period financial KPIs', 'Indicadores financieros del periodo')}>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Income', 'Ingresos')} ({formatMonthLabel(monthKey, lang)})</span>
            <ArrowDownLeft size={16} color="var(--sage)" />
          </div>
          <div className="kpi-value positive">{formatMXN(metrics.income)}</div>
          <div className="kpi-sub">
            {monthTransactions.filter((t) => t.type === 'income').length}{' '}
            {tr(lang, 'entries recorded', 'entradas registradas')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Expenses', 'Egresos')} ({formatMonthLabel(monthKey, lang)})</span>
            <ArrowUpRight size={16} color="var(--crimson)" />
          </div>
          <div className="kpi-value negative">{formatMXN(metrics.expense)}</div>
          <div className="kpi-sub">
            {monthTransactions.filter((t) => t.type === 'expense').length}{' '}
            {tr(lang, 'entries recorded', 'salidas registradas')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Net profit', 'Utilidad neta')}</span>
            <Wallet size={16} color="var(--ink-secondary)" />
          </div>
          <div className={`kpi-value ${metrics.net >= 0 ? 'positive' : 'negative'}`}>
            {formatMXN(metrics.net)}
          </div>
          <div className="kpi-sub">
            {tr(lang, 'Operating margin:', 'Margen operativo:')} {metrics.margin.toFixed(1)}%
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Receivable / Payable', 'Por cobrar / Por pagar')}</span>
            <Clock size={16} color="var(--amber)" />
          </div>
          <div className="kpi-value">{formatMXN(metrics.receivablePending)}</div>
          <div className="kpi-sub">
            {tr(lang, 'Payable:', 'Por pagar:')}{' '}
            <strong className="mono">{formatMXN(metrics.payablePending)}</strong>
            {metrics.overdueCount > 0
              ? ` · ${metrics.overdueCount} ${tr(lang, 'overdue', 'vencida(s)')}`
              : ''}
          </div>
        </div>
      </section>

      <div className="split-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                {tr(lang, 'Cash flow — Last 6 months', 'Flujo de caja — Últimos 6 meses')}
              </h2>
              <div className="panel-subtitle">
                {tr(
                  lang,
                  'Monthly income vs. expenses comparison in MXN',
                  'Comparativa mensual de ingresos y egresos en MXN'
                )}
              </div>
            </div>
            <div className="chart-legend">
              <span>
                <span className="legend-dot" style={{ background: 'var(--sage)' }} />
                {tr(lang, 'Income', 'Ingresos')}
              </span>
              <span>
                <span className="legend-dot" style={{ background: 'var(--tomato)' }} />
                {tr(lang, 'Expenses', 'Egresos')}
              </span>
            </div>
          </div>
          <div className="panel-body">
            <div className="bar-chart" role="img" aria-label={tr(lang, 'Monthly cash flow chart', 'Gráfica mensual de ingresos y egresos')}>
              {trendBars.data.map((bar) => (
                <div
                  key={bar.key}
                  className="bar-col"
                  title={`${bar.label}: ${tr(lang, 'Income', 'Ingresos')} ${formatMXN(bar.inc)} | ${tr(lang, 'Expenses', 'Egresos')} ${formatMXN(bar.exp)}`}
                >
                  <div className="bar-pair">
                    <div
                      className="bar-fill income"
                      style={{ height: `${Math.max(4, (bar.inc / trendBars.maxVal) * 155)}px` }}
                    />
                    <div
                      className="bar-fill expense"
                      style={{ height: `${Math.max(4, (bar.exp / trendBars.maxVal) * 155)}px` }}
                    />
                  </div>
                  <div className="bar-label">{bar.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">{tr(lang, 'Needs attention', 'Atención inmediata')}</h2>
              <div className="panel-subtitle">
                {tr(lang, 'Store action items and inventory alerts', 'Pendientes de tienda y alertas de inventario')}
              </div>
            </div>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="toolbar subtle-box">
              <div>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  {tr(lang, 'Inventory value (cost)', 'Valor inventario (costo)')}
                </div>
                <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  {formatMXNCompact(metrics.inventoryCostValue)}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('inventario')}>
                {tr(lang, 'View inventory', 'Ver inventario')}
              </button>
            </div>

            {metrics.lowStockProducts.length > 0 ? (
              <div>
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--amber)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 8,
                  }}
                >
                  <AlertTriangle size={15} /> {metrics.lowStockProducts.length}{' '}
                  {tr(lang, 'low-stock item(s)', 'producto(s) con stock bajo')}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {metrics.lowStockProducts.slice(0, 3).map((p) => (
                    <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
                      <span>{p.name}</span>
                      <span className="pill pill-amber mono">
                        {p.stock} / {tr(lang, 'min', 'mín')} {p.minStock} {getUnitLabel(p.unit, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.86rem', color: 'var(--sage)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Package size={16} />{' '}
                {tr(lang, 'Inventory looks healthy with no critical shortages.', 'Inventario saludable sin faltantes críticos.')}
              </div>
            )}

            {metrics.pendingPayroll > 0 && (
              <div className="toolbar" style={{ padding: '10px 12px', background: 'var(--amber-soft)', borderRadius: 10 }}>
                <div style={{ fontSize: '0.86rem' }}>
                  <strong>{tr(lang, 'Pending payroll:', 'Nómina pendiente:')}</strong>{' '}
                  <span className="mono">{formatMXN(metrics.pendingPayroll)}</span>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('nomina')}>
                  {tr(lang, 'Review', 'Revisar')}
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
              <button
                className="btn btn-sage btn-sm"
                style={{ flex: 1 }}
                onClick={() => onQuickTransaction('income')}
              >
                <Plus size={15} /> {tr(lang, 'Sale / Income', 'Venta / Ingreso')}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => onQuickTransaction('expense')}
              >
                <Plus size={15} /> {tr(lang, 'Expense / Bill', 'Gasto / Pago')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{tr(lang, 'Recent transactions', 'Últimos movimientos')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('caja')}>
              {tr(lang, 'View all', 'Ver todos')}
            </button>
          </div>
          {monthTransactions.length === 0 ? (
            <div className="empty-state">
              <p>
                {tr(lang, 'No transactions in', 'No hay movimientos en')}{' '}
                {formatMonthLabel(monthKey, lang)}.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr(lang, 'Date', 'Fecha')}</th>
                    <th>{tr(lang, 'Description', 'Concepto')}</th>
                    <th className="text-right">{tr(lang, 'Amount', 'Monto')}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthTransactions.slice(0, 6).map((tx) => (
                    <tr key={tx.id}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-muted)' }}>
                        {formatDate(tx.date, lang)}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{tx.description}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                          {translateCategory(tx.category, lang)}
                        </div>
                      </td>
                      <td
                        className="text-right mono"
                        style={{
                          fontWeight: 600,
                          color: tx.type === 'income' ? 'var(--sage)' : 'var(--crimson)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {tx.type === 'income' ? '+' : '−'}
                        {formatMXN(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{tr(lang, 'Upcoming due dates', 'Próximos vencimientos')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('cuentas')}>
              {tr(lang, 'Manage accounts', 'Gestionar cuentas')}
            </button>
          </div>
          {urgentAccounts.length === 0 ? (
            <div className="empty-state">
              <p>
                {tr(
                  lang,
                  'No open receivables or payables.',
                  'Sin saldos pendientes por cobrar ni por pagar.'
                )}
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr(lang, 'Contact', 'Contacto')}</th>
                    <th>{tr(lang, 'Due', 'Vence')}</th>
                    <th className="text-right">{tr(lang, 'Balance', 'Saldo')}</th>
                  </tr>
                </thead>
                <tbody>
                  {urgentAccounts.map((acc) => {
                    const remaining = Math.max(0, acc.totalAmount - acc.paidAmount);
                    const late = isOverdue(acc.dueDate, acc.status, timezone);
                    return (
                      <tr key={acc.id}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{acc.contactName}</div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                            {acc.kind === 'receivable'
                              ? tr(lang, 'Receivable', 'Por cobrar')
                              : tr(lang, 'Payable', 'Por pagar')}{' '}
                            · {acc.concept}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`pill ${late ? 'pill-crimson' : 'pill-neutral'}`}>
                            {formatDate(acc.dueDate, lang)}
                          </span>
                        </td>
                        <td className="text-right mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {formatMXN(remaining)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
