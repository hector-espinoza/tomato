import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { getPaymentMethodLabel, tr, translateCategory } from '../i18n';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type AppLanguage,
  type PaymentMethod,
  type Transaction,
  type TransactionType,
} from '../types';
import { formatDate, formatMonthLabel, formatMXN as rawFormatMXN, matchesMonth } from '../utils/format';
import { downloadCSV } from '../utils/export';

interface CashFlowViewProps {
  lang: AppLanguage;
  hideAmounts: boolean;
  monthKey: string;
  transactions: Transaction[];
  onAdd: (defaultType?: TransactionType) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
}

export const CashFlowView: React.FC<CashFlowViewProps> = ({
  lang,
  hideAmounts,
  monthKey,
  transactions,
  onAdd,
  onEdit,
  onDelete,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [queryText, setQueryText] = useState('');

  const allCategories = useMemo(
    () => Array.from(new Set([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES])),
    []
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!matchesMonth(tx.date, monthKey)) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (q) {
        const hay = `${tx.description} ${tx.category} ${translateCategory(tx.category, lang)} ${tx.contactName || ''} ${tx.reference || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, monthKey, typeFilter, categoryFilter, queryText, lang]);

  const totals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') inc += tx.amount;
      else exp += tx.amount;
    }
    return { inc, exp, net: inc - exp };
  }, [filtered]);

  const handleExport = () => {
    downloadCSV(
      `tomato-cashflow-${monthKey}.csv`,
      lang === 'es'
        ? ['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Cliente/Proveedor', 'Método de pago', 'Referencia', 'Monto MXN']
        : ['Date', 'Type', 'Category', 'Description', 'Client/Supplier', 'Payment Method', 'Reference', 'Amount MXN'],
      filtered.map((tx) => [
        tx.date,
        tx.type === 'income' ? tr(lang, 'Income', 'Ingreso') : tr(lang, 'Expense', 'Egreso'),
        translateCategory(tx.category, lang),
        tx.description,
        tx.contactName || '',
        getPaymentMethodLabel(tx.paymentMethod as PaymentMethod, lang),
        tx.reference || '',
        tx.type === 'income' ? tx.amount : -tx.amount,
      ])
    );
  };

  return (
    <>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Filtered income', 'Total ingresos filtrados')}</span>
          </div>
          <div className="kpi-value positive">{formatMXN(totals.inc)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Filtered expenses', 'Total egresos filtrados')}</span>
          </div>
          <div className="kpi-value negative">{formatMXN(totals.exp)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>
              {tr(lang, 'Net cash flow', 'Flujo neto')} ({formatMonthLabel(monthKey, lang)})
            </span>
          </div>
          <div className={`kpi-value ${totals.net >= 0 ? 'positive' : 'negative'}`}>
            {formatMXN(totals.net)}
          </div>
        </div>
      </section>

      <div className="panel">
        <div className="panel-header">
          <div className="toolbar" style={{ width: '100%' }}>
            <div className="toolbar-group">
              <div className="segmented" role="tablist">
                <button
                  className={typeFilter === 'all' ? 'active' : ''}
                  onClick={() => setTypeFilter('all')}
                >
                  {tr(lang, 'All', 'Todos')}
                </button>
                <button
                  className={typeFilter === 'income' ? 'active' : ''}
                  onClick={() => setTypeFilter('income')}
                >
                  {tr(lang, 'Income', 'Ingresos')}
                </button>
                <button
                  className={typeFilter === 'expense' ? 'active' : ''}
                  onClick={() => setTypeFilter('expense')}
                >
                  {tr(lang, 'Expenses', 'Egresos')}
                </button>
              </div>

              <select
                className="select-inline"
                aria-label={tr(lang, 'Filter by category', 'Filtrar por categoría')}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">{tr(lang, 'All categories', 'Todas las categorías')}</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {translateCategory(c, lang)}
                  </option>
                ))}
              </select>

              <div className="search-box">
                <Search size={15} />
                <input
                  type="search"
                  placeholder={tr(
                    lang,
                    'Search description, contact, or ref…',
                    'Buscar concepto, cliente o folio…'
                  )}
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                />
              </div>
            </div>

            <div className="toolbar-group">
              <button className="btn btn-secondary btn-sm" onClick={handleExport}>
                <Download size={15} /> {tr(lang, 'Export CSV', 'Exportar CSV')}
              </button>
              <button className="btn btn-sage btn-sm" onClick={() => onAdd('income')}>
                <Plus size={15} /> {tr(lang, 'Income', 'Ingreso')}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => onAdd('expense')}>
                <Plus size={15} /> {tr(lang, 'Expense', 'Egreso')}
              </button>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>{tr(lang, 'No transactions match this filter', 'Sin movimientos en este filtro')}</h3>
            <p>
              {tr(
                lang,
                'Record daily counter sales, customer payments, supplier orders, or operating bills to track cash flow.',
                'Registra ventas de mostrador, cobros, compras a proveedores o gastos operativos para llevar el flujo al día.'
              )}
            </p>
            <button className="btn btn-primary btn-sm" onClick={() => onAdd('income')}>
              <Plus size={15} /> {tr(lang, 'Add transaction', 'Registrar movimiento')}
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'Date', 'Fecha')}</th>
                  <th>{tr(lang, 'Type', 'Tipo')}</th>
                  <th>{tr(lang, 'Description', 'Concepto y detalle')}</th>
                  <th>{tr(lang, 'Category', 'Categoría')}</th>
                  <th>{tr(lang, 'Method', 'Método')}</th>
                  <th className="text-right">{tr(lang, 'Amount', 'Monto')}</th>
                  <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-muted)' }}>
                      {formatDate(tx.date, lang)}
                    </td>
                    <td>
                      <span className={`pill ${tx.type === 'income' ? 'pill-sage' : 'pill-crimson'}`}>
                        {tx.type === 'income'
                          ? tr(lang, 'Income', 'Ingreso')
                          : tr(lang, 'Expense', 'Egreso')}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{tx.description}</div>
                      {(tx.contactName || tx.reference) && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                          {[tx.contactName, tx.reference ? `Ref: ${tx.reference}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td>{translateCategory(tx.category, lang)}</td>
                    <td>{getPaymentMethodLabel(tx.paymentMethod, lang)}</td>
                    <td
                      className="text-right mono"
                      style={{
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        color: tx.type === 'income' ? 'var(--sage)' : 'var(--crimson)',
                      }}
                    >
                      {tx.type === 'income' ? '+' : '−'}
                      {formatMXN(tx.amount)}
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button
                          className="btn btn-ghost btn-icon"
                          title={tr(lang, 'Edit', 'Editar')}
                          onClick={() => onEdit(tx)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="btn btn-danger-ghost btn-icon"
                          title={tr(lang, 'Delete', 'Eliminar')}
                          onClick={() => onDelete(tx.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};
