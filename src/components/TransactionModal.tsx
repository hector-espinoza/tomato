import React, { useEffect, useState } from 'react';
import { getPaymentMethodLabel, tr, translateCategory } from '../i18n';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type AppLanguage,
  type Contact,
  type PaymentMethod,
  type Transaction,
  type TransactionType,
} from '../types';
import { todayISO } from '../utils/format';

interface TransactionModalProps {
  lang: AppLanguage;
  timezone: string;
  open: boolean;
  defaultType: TransactionType;
  editing: Transaction | null;
  contacts: Contact[];
  onClose: () => void;
  onSave: (
    data: Omit<Transaction, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
}

const PAYMENT_METHODS: PaymentMethod[] = ['efectivo', 'tarjeta', 'transferencia', 'cheque'];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  lang,
  timezone,
  open,
  defaultType,
  editing,
  contacts,
  onClose,
  onSave,
}) => {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState(todayISO(timezone));
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(INCOME_CATEGORIES[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [description, setDescription] = useState('');
  const [contactName, setContactName] = useState('');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setDate(editing.date);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setPaymentMethod(editing.paymentMethod);
      setDescription(editing.description);
      setContactName(editing.contactName || '');
      setReference(editing.reference || '');
    } else {
      setType(defaultType);
      setDate(todayISO(timezone));
      setAmount('');
      setCategory(defaultType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
      setPaymentMethod('efectivo');
      setDescription('');
      setContactName('');
      setReference('');
    }
  }, [open, editing, defaultType, timezone]);

  if (!open) return null;

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextCats = nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!(nextCats as readonly string[]).includes(category)) {
      setCategory(nextCats[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!description.trim() || numericAmount <= 0) return;
    setSubmitting(true);
    try {
      const ok = await onSave(
        {
          type,
          date,
          amount: numericAmount,
          category,
          paymentMethod,
          description,
          contactName,
          reference,
        },
        editing?.id
      );
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            {editing
              ? tr(lang, 'Edit transaction', 'Editar movimiento')
              : tr(lang, 'New transaction', 'Registrar movimiento')}
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            {tr(lang, 'Close', 'Cerrar')}
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="segmented" style={{ width: '100%' }}>
              <button
                type="button"
                style={{ flex: 1 }}
                className={type === 'income' ? 'active' : ''}
                onClick={() => handleTypeChange('income')}
              >
                {tr(lang, 'Income (Sale / Payment)', 'Ingreso (Venta / Cobro)')}
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={type === 'expense' ? 'active' : ''}
                onClick={() => handleTypeChange('expense')}
              >
                {tr(lang, 'Expense (Stock / Bill)', 'Egreso (Compra / Gasto)')}
              </button>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="tx-amount">{tr(lang, 'Amount (MXN)', 'Monto (MXN)')}</label>
                <input
                  id="tx-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="tx-date">{tr(lang, 'Date', 'Fecha')}</label>
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="tx-category">{tr(lang, 'Category', 'Categoría')}</label>
                <select
                  id="tx-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {translateCategory(cat, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="tx-method">{tr(lang, 'Payment method', 'Método de pago')}</label>
                <select
                  id="tx-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {getPaymentMethodLabel(m, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label htmlFor="tx-desc">{tr(lang, 'Description', 'Concepto / Descripción')}</label>
                <input
                  id="tx-desc"
                  type="text"
                  required
                  maxLength={200}
                  placeholder={
                    type === 'income'
                      ? tr(lang, 'e.g. Daily register close or counter sale', 'Ej. Corte de caja del día o venta de mostrador')
                      : tr(lang, 'e.g. Inventory restock or electricity bill', 'Ej. Surtido de abarrotes o pago de luz')
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="tx-contact">{tr(lang, 'Client / Supplier (optional)', 'Cliente / Proveedor (opcional)')}</label>
                <input
                  id="tx-contact"
                  type="text"
                  list="tx-contacts-list"
                  maxLength={120}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
                <datalist id="tx-contacts-list">
                  {contacts.map((c) => (
                    <option key={c.id} value={c.businessName || c.name} />
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label htmlFor="tx-ref">{tr(lang, 'Reference / Receipt (optional)', 'Folio / Ticket / Factura (opcional)')}</label>
                <input
                  id="tx-ref"
                  type="text"
                  maxLength={80}
                  placeholder="NV-012"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {tr(lang, 'Cancel', 'Cancelar')}
            </button>
            <button
              type="submit"
              className={`btn ${type === 'income' ? 'btn-sage' : 'btn-primary'}`}
              disabled={submitting}
            >
              {submitting
                ? tr(lang, 'Saving…', 'Guardando…')
                : editing
                  ? tr(lang, 'Save changes', 'Guardar cambios')
                  : tr(lang, 'Save transaction', 'Guardar movimiento')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
