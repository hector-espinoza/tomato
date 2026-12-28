import React, { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { getPaymentMethodLabel, tr, translateCategory } from '../i18n';
import {
  type Account,
  type AppLanguage,
  type PayrollEntry,
  type PaymentMethod,
  type Product,
  type Transaction,
} from '../types';
import { formatMonthLabel, formatMXN as rawFormatMXN, matchesMonth } from '../utils/format';
import { downloadCSV } from '../utils/export';

interface ReportsViewProps {
  lang: AppLanguage;
  hideAmounts: boolean;
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  products: Product[];
  payroll: PayrollEntry[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  lang,
  hideAmounts,
  monthKey,
  transactions,
  accounts,
  products,
  payroll,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const report = useMemo(() => {
    const periodTx = transactions.filter((t) => matchesMonth(t.date, monthKey));
    let income = 0;
    let expense = 0;
    const incomeByCat = new Map<string, number>();
    const expenseByCat = new Map<string, number>();
    const byMethod = new Map<PaymentMethod, { income: number; expense: number }>();

    for (const tx of periodTx) {
      if (tx.type === 'income') {
        income += tx.amount;
        incomeByCat.set(tx.category, (incomeByCat.get(tx.category) || 0) + tx.amount);
      } else {
        expense += tx.amount;
        expenseByCat.set(tx.category, (expenseByCat.get(tx.category) || 0) + tx.amount);
      }
      const m = byMethod.get(tx.paymentMethod) || { income: 0, expense: 0 };
      if (tx.type === 'income') m.income += tx.amount;
      else m.expense += tx.amount;
      byMethod.set(tx.paymentMethod, m);
    }

    const net = income - expense;
    const margin = income > 0 ? (net / income) * 100 : 0;

    const toSorted = (map: Map<string, number>) =>
      Array.from(map.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);

    const receivable = accounts
      .filter((a) => a.kind === 'receivable' && a.status !== 'paid')
      .reduce((s, a) => s + Math.max(0, a.totalAmount - a.paidAmount), 0);
    const payable = accounts
      .filter((a) => a.kind === 'payable' && a.status !== 'paid')
      .reduce((s, a) => s + Math.max(0, a.totalAmount - a.paidAmount), 0);
    const inventoryCost = products.reduce((s, p) => s + p.costPrice * p.stock, 0);
    const inventoryRetail = products.reduce((s, p) => s + p.salePrice * p.stock, 0);
    const payrollPaid = payroll
      .filter((p) => matchesMonth(p.payDate, monthKey) && p.status === 'paid')
      .reduce((s, p) => s + p.netAmount, 0);

    return {
      periodTx,
      income,
      expense,
      net,
      margin,
      incomeCats: toSorted(incomeByCat),
      expenseCats: toSorted(expenseByCat),
      methods: Array.from(byMethod.entries()),
      receivable,
      payable,
      inventoryCost,
      inventoryRetail,
      payrollPaid,
    };
  }, [transactions, accounts, products, payroll, monthKey]);

  const exportSummaryCSV = () => {
    const label = formatMonthLabel(monthKey, lang);
    const asOf = tr(lang, 'As of today', 'Al corte');
    downloadCSV(
      `tomato-summary-${monthKey}.csv`,
      lang === 'es' ? ['Indicador', 'Periodo', 'Monto MXN'] : ['Metric', 'Period', 'Amount MXN'],
      [
        [tr(lang, 'Total income', 'Ingresos totales'), label, report.income],
        [tr(lang, 'Total expenses', 'Egresos totales'), label, report.expense],
        [tr(lang, 'Net profit', 'Utilidad neta'), label, report.net],
        [tr(lang, 'Operating margin (%)', 'Margen operativo (%)'), label, Number(report.margin.toFixed(2))],
        [tr(lang, 'Payroll paid', 'Nómina pagada'), label, report.payrollPaid],
        [tr(lang, 'Open receivables', 'Cuentas por cobrar pendientes'), asOf, report.receivable],
        [tr(lang, 'Open payables', 'Cuentas por pagar pendientes'), asOf, report.payable],
        [tr(lang, 'Inventory at cost', 'Inventario a costo'), asOf, report.inventoryCost],
        [tr(lang, 'Inventory at retail', 'Inventario a precio venta'), asOf, report.inventoryRetail],
      ]
    );
  };

  const exportLedgerCSV = () => {
    downloadCSV(
      `tomato-ledger-${monthKey}.csv`,
      lang === 'es'
        ? ['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Contacto', 'Método', 'Referencia', 'Monto MXN']
        : ['Date', 'Type', 'Category', 'Description', 'Contact', 'Method', 'Reference', 'Amount MXN'],
      report.periodTx.map((tx) => [
        tx.date,
        tx.type === 'income' ? tr(lang, 'Income', 'Ingreso') : tr(lang, 'Expense', 'Egreso'),
        translateCategory(tx.category, lang),
        tx.description,
        tx.contactName || '',
        getPaymentMethodLabel(tx.paymentMethod, lang),
        tx.reference || '',
        tx.type === 'income' ? tx.amount : -tx.amount,
      ])
    );
  };

  return (
    <>
      <div className="panel no-print">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{tr(lang, 'Export & print reports', 'Exportar e imprimir reportes')}</h2>
            <div className="panel-subtitle">
              {tr(
                lang,
                'Excel-compatible CSV exports (UTF-8) and a print-ready financial summary.',
                'Archivos CSV compatibles con Excel (UTF-8) y hoja lista para imprimir o guardar como PDF.'
              )}
            </div>
          </div>
          <div className="toolbar-group">
            <button className="btn btn-secondary btn-sm" onClick={exportSummaryCSV}>
              <Download size={15} /> {tr(lang, 'Summary CSV', 'Resumen CSV')}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={exportLedgerCSV}>
              <Download size={15} /> {tr(lang, 'Transactions CSV', 'Movimientos CSV')}
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> {tr(lang, 'Print / Save PDF', 'Imprimir / Guardar PDF')}
            </button>
          </div>
        </div>
      </div>

      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Income', 'Ingresos')} ({formatMonthLabel(monthKey, lang)})</span>
          </div>
          <div className="kpi-value positive">{formatMXN(report.income)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Expenses', 'Egresos')} ({formatMonthLabel(monthKey, lang)})</span>
          </div>
          <div className="kpi-value negative">{formatMXN(report.expense)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Net profit', 'Utilidad neta')}</span></div>
          <div className={`kpi-value ${report.net >= 0 ? 'positive' : 'negative'}`}>
            {formatMXN(report.net)}
          </div>
          <div className="kpi-sub">
            {tr(lang, 'Margin:', 'Margen:')} {report.margin.toFixed(1)}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Inventory position', 'Posición de inventario')}</span></div>
          <div className="kpi-value">{formatMXN(report.inventoryCost)}</div>
          <div className="kpi-sub">
            {tr(lang, 'Est. retail:', 'Venta estimada:')} {formatMXN(report.inventoryRetail)}
          </div>
        </div>
      </section>

      <div className="two-col">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{tr(lang, 'Income by category', 'Ingresos por categoría')}</h2>
          </div>
          <div className="panel-body">
            {report.incomeCats.length === 0 ? (
              <div className="empty-state">
                <p>{tr(lang, 'No income in this period.', 'Sin ingresos en este periodo.')}</p>
              </div>
            ) : (
              <div className="category-list">
                {report.incomeCats.map((row) => {
                  const pct = report.income > 0 ? (row.amount / report.income) * 100 : 0;
                  return (
                    <div key={row.category} className="category-row">
                      <div className="category-meta">
                        <span style={{ fontWeight: 500 }}>{translateCategory(row.category, lang)}</span>
                        <span className="mono" style={{ fontWeight: 600 }}>
                          {formatMXN(row.amount)} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-bar"
                          style={{ width: `${pct}%`, background: 'var(--sage)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{tr(lang, 'Expenses by category', 'Egresos por categoría')}</h2>
          </div>
          <div className="panel-body">
            {report.expenseCats.length === 0 ? (
              <div className="empty-state">
                <p>{tr(lang, 'No expenses in this period.', 'Sin egresos en este periodo.')}</p>
              </div>
            ) : (
              <div className="category-list">
                {report.expenseCats.map((row) => {
                  const pct = report.expense > 0 ? (row.amount / report.expense) * 100 : 0;
                  return (
                    <div key={row.category} className="category-row">
                      <div className="category-meta">
                        <span style={{ fontWeight: 500 }}>{translateCategory(row.category, lang)}</span>
                        <span className="mono" style={{ fontWeight: 600 }}>
                          {formatMXN(row.amount)} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-bar"
                          style={{ width: `${pct}%`, background: 'var(--tomato)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{tr(lang, 'Cash flow by payment method', 'Flujo por método de pago')}</h2>
          </div>
          {report.methods.length === 0 ? (
            <div className="empty-state">
              <p>{tr(lang, 'No transactions recorded.', 'Sin movimientos registrados.')}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr(lang, 'Method', 'Método')}</th>
                    <th className="text-right">{tr(lang, 'Income', 'Ingresos')}</th>
                    <th className="text-right">{tr(lang, 'Expenses', 'Egresos')}</th>
                    <th className="text-right">{tr(lang, 'Net', 'Neto')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.methods.map(([method, vals]) => (
                    <tr key={method}>
                      <td style={{ fontWeight: 500 }}>{getPaymentMethodLabel(method, lang)}</td>
                      <td className="text-right mono" style={{ color: 'var(--sage)' }}>
                        {formatMXN(vals.income)}
                      </td>
                      <td className="text-right mono" style={{ color: 'var(--crimson)' }}>
                        {formatMXN(vals.expense)}
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 700 }}>
                        {formatMXN(vals.income - vals.expense)}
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
            <h2 className="panel-title">{tr(lang, 'Quick balance snapshot', 'Balance general rápido (al corte)')}</h2>
          </div>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <td>{tr(lang, 'Open accounts receivable', 'Cuentas por cobrar vigentes')}</td>
                  <td className="text-right mono" style={{ fontWeight: 600, color: 'var(--sage)' }}>
                    {formatMXN(report.receivable)}
                  </td>
                </tr>
                <tr>
                  <td>{tr(lang, 'Open accounts payable', 'Cuentas por pagar vigentes')}</td>
                  <td className="text-right mono" style={{ fontWeight: 600, color: 'var(--crimson)' }}>
                    {formatMXN(report.payable)}
                  </td>
                </tr>
                <tr>
                  <td>{tr(lang, 'Payroll paid in period', 'Nómina pagada en el periodo')}</td>
                  <td className="text-right mono" style={{ fontWeight: 600 }}>
                    {formatMXN(report.payrollPaid)}
                  </td>
                </tr>
                <tr>
                  <td>{tr(lang, 'Inventory valued at cost', 'Inventario valuado a costo')}</td>
                  <td className="text-right mono" style={{ fontWeight: 600 }}>
                    {formatMXN(report.inventoryCost)}
                  </td>
                </tr>
                <tr>
                  <td><strong>{tr(lang, 'Period net cash flow', 'Flujo neto del periodo')}</strong></td>
                  <td
                    className="text-right mono"
                    style={{
                      fontWeight: 700,
                      color: report.net >= 0 ? 'var(--sage)' : 'var(--crimson)',
                    }}
                  >
                    {formatMXN(report.net)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
};
