import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { getPaymentMethodLabel, tr } from '../i18n';
import {
  type Account,
  type AccountKind,
  type AppLanguage,
  type Contact,
  type PaymentMethod,
} from '../types';
import { formatDate, formatMXN as rawFormatMXN, isOverdue, todayISO } from '../utils/format';
import { downloadCSV } from '../utils/export';

interface AccountsViewProps {
  lang: AppLanguage;
  timezone: string;
  hideAmounts: boolean;
  accounts: Account[];
  contacts: Contact[];
  onSaveAccount: (
    data: Omit<Account, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
  onRecordPayment: (
    account: Account,
    amount: number,
    date: string,
    method: PaymentMethod,
    logToCashFlow: boolean
  ) => Promise<boolean>;
  onDeleteAccount: (id: string) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = ['efectivo', 'tarjeta', 'transferencia', 'cheque'];

export const AccountsView: React.FC<AccountsViewProps> = ({
  lang,
  timezone,
  hideAmounts,
  accounts,
  contacts,
  onSaveAccount,
  onRecordPayment,
  onDeleteAccount,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const [kindTab, setKindTab] = useState<'all' | AccountKind>('all');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | 'paid'>('open');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<Account | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formState, setFormState] = useState({
    kind: 'receivable' as AccountKind,
    contactName: '',
    concept: '',
    totalAmount: '',
    paidAmount: '0',
    dueDate: todayISO(timezone),
    notes: '',
  });

  const [payingAccount, setPayingAccount] = useState<Account | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO(timezone));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [logCashFlow, setLogCashFlow] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const summary = useMemo(() => {
    let receivable = 0;
    let payable = 0;
    let overdue = 0;
    for (const a of accounts) {
      const rem = Math.max(0, a.totalAmount - a.paidAmount);
      if (rem > 0) {
        if (a.kind === 'receivable') receivable += rem;
        else payable += rem;
        if (isOverdue(a.dueDate, a.status, timezone)) overdue += rem;
      }
    }
    return { receivable, payable, overdue };
  }, [accounts, timezone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (kindTab !== 'all' && a.kind !== kindTab) return false;
      if (statusFilter === 'open' && a.status === 'paid') return false;
      if (statusFilter === 'paid' && a.status !== 'paid') return false;
      if (q && !`${a.contactName} ${a.concept} ${a.notes || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [accounts, kindTab, statusFilter, search]);

  const openCreate = (kind: AccountKind) => {
    setEditing(null);
    setFormState({
      kind,
      contactName: '',
      concept: '',
      totalAmount: '',
      paidAmount: '0',
      dueDate: todayISO(timezone),
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setFormState({
      kind: acc.kind,
      contactName: acc.contactName,
      concept: acc.concept,
      totalAmount: String(acc.totalAmount),
      paidAmount: String(acc.paidAmount),
      dueDate: acc.dueDate,
      notes: acc.notes || '',
    });
    setShowForm(true);
  };

  const openPaymentModal = (acc: Account) => {
    const rem = Math.max(0, Number((acc.totalAmount - acc.paidAmount).toFixed(2)));
    setPayingAccount(acc);
    setPayAmount(String(rem));
    setPayDate(todayISO(timezone));
    setPayMethod('efectivo');
    setLogCashFlow(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(formState.totalAmount);
    const paid = Number(formState.paidAmount) || 0;
    if (!formState.contactName.trim() || !formState.concept.trim() || total <= 0) return;
    setSubmitting(true);
    try {
      const ok = await onSaveAccount(
        {
          kind: formState.kind,
          contactName: formState.contactName,
          concept: formState.concept,
          totalAmount: total,
          paidAmount: Math.min(paid, total),
          dueDate: formState.dueDate,
          status: paid >= total ? 'paid' : paid > 0 ? 'partial' : 'pending',
          notes: formState.notes,
        },
        editing?.id
      );
      if (ok) setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingAccount) return;
    const amt = Number(payAmount);
    if (amt <= 0) return;
    setSubmitting(true);
    try {
      const ok = await onRecordPayment(payingAccount, amt, payDate, payMethod, logCashFlow);
      if (ok) setPayingAccount(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    downloadCSV(
      'tomato-accounts.csv',
      lang === 'es'
        ? ['Tipo', 'Contacto', 'Concepto', 'Total MXN', 'Abonado MXN', 'Saldo Pendiente MXN', 'Vencimiento', 'Estado']
        : ['Type', 'Contact', 'Concept', 'Total MXN', 'Paid MXN', 'Remaining MXN', 'Due Date', 'Status'],
      filtered.map((a) => [
        a.kind === 'receivable' ? tr(lang, 'Receivable', 'Por cobrar') : tr(lang, 'Payable', 'Por pagar'),
        a.contactName,
        a.concept,
        a.totalAmount,
        a.paidAmount,
        Math.max(0, a.totalAmount - a.paidAmount),
        a.dueDate,
        a.status === 'paid'
          ? tr(lang, 'Paid', 'Liquidada')
          : a.status === 'partial'
            ? tr(lang, 'Partial', 'Parcial')
            : tr(lang, 'Pending', 'Pendiente'),
      ])
    );
  };

  return (
    <>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Total receivable (clients)', 'Total por cobrar (clientes)')}</span>
          </div>
          <div className="kpi-value positive">{formatMXN(summary.receivable)}</div>
          <div className="kpi-sub">{tr(lang, 'Money owed to your store', 'Dinero pendiente de recibir')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Total payable (suppliers)', 'Total por pagar (proveedores)')}</span>
          </div>
          <div className="kpi-value negative">{formatMXN(summary.payable)}</div>
          <div className="kpi-sub">{tr(lang, 'Open supplier balances', 'Compromisos pendientes de cubrir')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Overdue balance', 'Saldo vencido')}</span></div>
          <div className={`kpi-value ${summary.overdue > 0 ? 'warning' : ''}`}>
            {formatMXN(summary.overdue)}
          </div>
          <div className="kpi-sub">{tr(lang, 'Accounts past their due date', 'Cuentas con fecha límite vencida')}</div>
        </div>
      </section>

      <div className="panel">
        <div className="panel-header">
          <div className="toolbar" style={{ width: '100%' }}>
            <div className="toolbar-group">
              <div className="segmented">
                <button className={kindTab === 'all' ? 'active' : ''} onClick={() => setKindTab('all')}>
                  {tr(lang, 'All', 'Todas')}
                </button>
                <button
                  className={kindTab === 'receivable' ? 'active' : ''}
                  onClick={() => setKindTab('receivable')}
                >
                  {tr(lang, 'Receivable', 'Por cobrar')}
                </button>
                <button
                  className={kindTab === 'payable' ? 'active' : ''}
                  onClick={() => setKindTab('payable')}
                >
                  {tr(lang, 'Payable', 'Por pagar')}
                </button>
              </div>

              <div className="segmented">
                <button
                  className={statusFilter === 'open' ? 'active' : ''}
                  onClick={() => setStatusFilter('open')}
                >
                  {tr(lang, 'Open', 'Pendientes')}
                </button>
                <button
                  className={statusFilter === 'paid' ? 'active' : ''}
                  onClick={() => setStatusFilter('paid')}
                >
                  {tr(lang, 'Paid', 'Liquidadas')}
                </button>
                <button
                  className={statusFilter === 'all' ? 'active' : ''}
                  onClick={() => setStatusFilter('all')}
                >
                  {tr(lang, 'History', 'Historial')}
                </button>
              </div>

              <div className="search-box">
                <Search size={15} />
                <input
                  type="search"
                  placeholder={tr(lang, 'Search contact or concept…', 'Buscar cliente, proveedor o concepto…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="toolbar-group">
              <button className="btn btn-secondary btn-sm" onClick={handleExport}>
                <Download size={15} /> CSV
              </button>
              <button className="btn btn-sage btn-sm" onClick={() => openCreate('receivable')}>
                <Plus size={15} /> {tr(lang, 'Receivable', 'Por cobrar')}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => openCreate('payable')}>
                <Plus size={15} /> {tr(lang, 'Payable', 'Por pagar')}
              </button>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>{tr(lang, 'No accounts in this view', 'Sin cuentas en esta vista')}</h3>
            <p>
              {tr(
                lang,
                'Track customer credit balances and open supplier bills with due dates and partial payments.',
                'Lleva control exacto de créditos otorgados a clientes y facturas pendientes con proveedores.'
              )}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'Type', 'Tipo')}</th>
                  <th>{tr(lang, 'Contact & concept', 'Contacto y concepto')}</th>
                  <th>{tr(lang, 'Due date', 'Vencimiento')}</th>
                  <th className="text-right">{tr(lang, 'Total', 'Total')}</th>
                  <th className="text-right">{tr(lang, 'Paid', 'Abonado')}</th>
                  <th className="text-right">{tr(lang, 'Balance', 'Saldo')}</th>
                  <th>{tr(lang, 'Status', 'Estado')}</th>
                  <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((acc) => {
                  const remaining = Math.max(0, acc.totalAmount - acc.paidAmount);
                  const late = isOverdue(acc.dueDate, acc.status, timezone);
                  return (
                    <tr key={acc.id}>
                      <td>
                        <span className={`pill ${acc.kind === 'receivable' ? 'pill-sage' : 'pill-crimson'}`}>
                          {acc.kind === 'receivable'
                            ? tr(lang, 'Receivable', 'Por cobrar')
                            : tr(lang, 'Payable', 'Por pagar')}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{acc.contactName}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>{acc.concept}</div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span style={{ color: late ? 'var(--crimson)' : 'inherit', fontWeight: late ? 600 : 400 }}>
                          {formatDate(acc.dueDate, lang)}
                        </span>
                      </td>
                      <td className="text-right mono">{formatMXN(acc.totalAmount)}</td>
                      <td className="text-right mono" style={{ color: 'var(--ink-muted)' }}>
                        {formatMXN(acc.paidAmount)}
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 700 }}>
                        {formatMXN(remaining)}
                      </td>
                      <td>
                        {acc.status === 'paid' ? (
                          <span className="pill pill-sage">{tr(lang, 'Settled', 'Liquidada')}</span>
                        ) : late ? (
                          <span className="pill pill-crimson">{tr(lang, 'Overdue', 'Vencida')}</span>
                        ) : acc.status === 'partial' ? (
                          <span className="pill pill-amber">{tr(lang, 'Partial', 'Parcial')}</span>
                        ) : (
                          <span className="pill pill-neutral">{tr(lang, 'Pending', 'Pendiente')}</span>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          {acc.status !== 'paid' && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openPaymentModal(acc)}
                            >
                              <CheckCircle2 size={14} /> {tr(lang, 'Pay', 'Abonar')}
                            </button>
                          )}
                          <button
                            className="btn btn-ghost btn-icon"
                            title={tr(lang, 'Edit', 'Editar')}
                            onClick={() => openEdit(acc)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-icon"
                            title={tr(lang, 'Delete', 'Eliminar')}
                            onClick={() => onDeleteAccount(acc.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {editing ? tr(lang, 'Edit account', 'Editar cuenta') : tr(lang, 'New account', 'Nueva cuenta')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowForm(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleFormSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>{tr(lang, 'Account type', 'Tipo de cuenta')}</label>
                    <select
                      value={formState.kind}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, kind: e.target.value as AccountKind }))
                      }
                    >
                      <option value="receivable">
                        {tr(lang, 'Receivable (Owed to us)', 'Cuenta por cobrar (Nos deben)')}
                      </option>
                      <option value="payable">
                        {tr(lang, 'Payable (We owe)', 'Cuenta por pagar (Debemos)')}
                      </option>
                    </select>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Due date', 'Fecha de vencimiento')}</label>
                    <input
                      type="date"
                      required
                      value={formState.dueDate}
                      onChange={(e) => setFormState((s) => ({ ...s, dueDate: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Client or supplier', 'Cliente o proveedor')}</label>
                    <input
                      type="text"
                      list="tomato-contacts-list"
                      required
                      maxLength={120}
                      placeholder={tr(lang, 'Name or business', 'Nombre o razón social')}
                      value={formState.contactName}
                      onChange={(e) => setFormState((s) => ({ ...s, contactName: e.target.value }))}
                    />
                    <datalist id="tomato-contacts-list">
                      {contacts.map((c) => (
                        <option key={c.id} value={c.businessName || c.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Concept', 'Concepto')}</label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      placeholder={tr(lang, 'e.g. Invoice NV-005 or Bill F-3019', 'Ej. Nota NV-005 o Factura F-3019')}
                      value={formState.concept}
                      onChange={(e) => setFormState((s) => ({ ...s, concept: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Total amount (MXN)', 'Monto total (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={formState.totalAmount}
                      onChange={(e) => setFormState((s) => ({ ...s, totalAmount: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Initial payment (MXN)', 'Abono inicial (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formState.paidAmount}
                      onChange={(e) => setFormState((s) => ({ ...s, paidAmount: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Notes (optional)', 'Notas (opcional)')}</label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={formState.notes}
                      onChange={(e) => setFormState((s) => ({ ...s, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save account', 'Guardar cuenta')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payingAccount && (
        <div className="modal-backdrop" onClick={() => setPayingAccount(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {payingAccount.kind === 'receivable'
                  ? tr(lang, 'Record customer payment', 'Registrar cobro / abono')
                  : tr(lang, 'Record supplier payment', 'Registrar pago')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setPayingAccount(null)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handlePaymentSubmit}>
              <div className="modal-body">
                <div className="subtle-box">
                  <div style={{ fontWeight: 600 }}>{payingAccount.contactName}</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{payingAccount.concept}</div>
                  <div style={{ marginTop: 6, fontSize: '0.88rem' }}>
                    {tr(lang, 'Remaining balance:', 'Saldo pendiente:')}{' '}
                    <strong className="mono">
                      {formatMXN(Math.max(0, payingAccount.totalAmount - payingAccount.paidAmount))}
                    </strong>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label>{tr(lang, 'Payment amount (MXN)', 'Monto del abono (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={Math.max(0.01, payingAccount.totalAmount - payingAccount.paidAmount)}
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Date', 'Fecha')}</label>
                    <input
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Payment method', 'Método de pago')}</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {getPaymentMethodLabel(m, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={logCashFlow}
                    onChange={(e) => setLogCashFlow(e.target.checked)}
                  />
                  <span>
                    {payingAccount.kind === 'receivable'
                      ? tr(lang, 'Automatically record this income in Cash Flow', 'Registrar automáticamente este ingreso en Flujo de Caja')
                      : tr(lang, 'Automatically record this expense in Cash Flow', 'Registrar automáticamente este egreso en Flujo de Caja')}
                  </span>
                </label>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPayingAccount(null)}
                >
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-sage" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Recording…', 'Registrando…')
                    : tr(lang, 'Confirm payment', 'Confirmar abono')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
