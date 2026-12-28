import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { getDocStatusLabel, tr } from '../i18n';
import {
  type AppLanguage,
  type BusinessDocument,
  type Contact,
  type ContactRole,
  type DocStatus,
  type DocType,
  type DocumentItem,
  type Product,
} from '../types';
import { addDaysISO, formatDate, formatMXN as rawFormatMXN, todayISO } from '../utils/format';

interface DirectoryDocsViewProps {
  lang: AppLanguage;
  timezone: string;
  hideAmounts: boolean;
  storeName?: string;
  storeLogoUrl?: string | null;
  contacts: Contact[];
  documents: BusinessDocument[];
  products: Product[];
  onSaveContact: (
    data: Omit<Contact, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
  onDeleteContact: (id: string) => void;
  onSaveDocument: (
    data: Omit<BusinessDocument, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
  onUpdateDocumentStatus: (
    docItem: BusinessDocument,
    status: DocStatus,
    logIncomeIfPaid?: boolean
  ) => Promise<boolean>;
  onDeleteDocument: (id: string) => void;
}

const DOC_STATUSES: DocStatus[] = ['draft', 'sent', 'approved', 'paid', 'cancelled'];

export const DirectoryDocsView: React.FC<DirectoryDocsViewProps> = ({
  lang,
  timezone,
  hideAmounts,
  storeName,
  storeLogoUrl,
  contacts,
  documents,
  products,
  onSaveContact,
  onDeleteContact,
  onSaveDocument,
  onUpdateDocumentStatus,
  onDeleteDocument,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const [subTab, setSubTab] = useState<'contacts' | 'documents'>('contacts');
  const [roleFilter, setRoleFilter] = useState<'all' | ContactRole>('all');
  const [docFilter, setDocFilter] = useState<'all' | DocType>('all');
  const [search, setSearch] = useState('');

  const [showContactModal, setShowContactModal] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [contactForm, setContactForm] = useState({
    role: 'client' as ContactRole,
    name: '',
    businessName: '',
    phone: '',
    email: '',
    rfc: '',
    address: '',
    notes: '',
  });

  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<BusinessDocument | null>(null);
  const [docForm, setDocForm] = useState({
    docType: 'quote' as DocType,
    folio: '',
    contactName: '',
    issueDate: todayISO(timezone),
    validUntil: addDaysISO(todayISO(timezone), 10),
    status: 'draft' as DocStatus,
    taxRate: '16',
    notes: '',
    items: [{ description: '', qty: 1, unitPrice: 0 }] as DocumentItem[],
  });

  const [previewDoc, setPreviewDoc] = useState<BusinessDocument | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (roleFilter !== 'all' && c.role !== roleFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.businessName || ''} ${c.phone || ''} ${c.email || ''} ${c.rfc || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, roleFilter, search]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (docFilter !== 'all' && d.docType !== docFilter) return false;
      if (q && !`${d.folio} ${d.contactName} ${d.notes || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [documents, docFilter, search]);

  const docTotals = useMemo(() => {
    const subtotal = docForm.items.reduce(
      (s, i) => s + (Number(i.qty) || 0) * (Number(i.unitPrice) || 0),
      0
    );
    const rate = Math.min(100, Math.max(0, Number(docForm.taxRate) || 0));
    const taxAmount = (subtotal * rate) / 100;
    return { subtotal, taxAmount, total: subtotal + taxAmount };
  }, [docForm.items, docForm.taxRate]);

  const openCreateContact = (role: ContactRole) => {
    setEditingContact(null);
    setContactForm({
      role,
      name: '',
      businessName: '',
      phone: '',
      email: '',
      rfc: '',
      address: '',
      notes: '',
    });
    setShowContactModal(true);
  };

  const openEditContact = (c: Contact) => {
    setEditingContact(c);
    setContactForm({
      role: c.role,
      name: c.name,
      businessName: c.businessName || '',
      phone: c.phone || '',
      email: c.email || '',
      rfc: c.rfc || '',
      address: c.address || '',
      notes: c.notes || '',
    });
    setShowContactModal(true);
  };

  const openCreateDoc = (docType: DocType) => {
    const today = todayISO(timezone);
    const prefix = docType === 'quote' ? 'COT' : 'NV';
    const nextNum = String(documents.filter((d) => d.docType === docType).length + 1).padStart(3, '0');
    setEditingDoc(null);
    setDocForm({
      docType,
      folio: `${prefix}-${nextNum}`,
      contactName: '',
      issueDate: today,
      validUntil: docType === 'quote' ? addDaysISO(today, 10) : '',
      status: docType === 'quote' ? 'sent' : 'draft',
      taxRate: '16',
      notes:
        docType === 'quote'
          ? tr(lang, 'Prices in MXN. Valid for 10 calendar days.', 'Precios en MXN. Vigencia 10 días naturales.')
          : '',
      items: [{ description: '', qty: 1, unitPrice: 0 }],
    });
    setShowDocModal(true);
  };

  const openEditDoc = (d: BusinessDocument) => {
    setEditingDoc(d);
    setDocForm({
      docType: d.docType,
      folio: d.folio,
      contactName: d.contactName,
      issueDate: d.issueDate,
      validUntil: d.validUntil || '',
      status: d.status,
      taxRate: String(d.taxRate),
      notes: d.notes || '',
      items:
        d.items.length > 0
          ? d.items.map((i) => ({ ...i }))
          : [{ description: '', qty: 1, unitPrice: 0 }],
    });
    setShowDocModal(true);
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onSaveContact(contactForm, editingContact?.id);
      if (ok) setShowContactModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docForm.folio.trim() || !docForm.contactName.trim()) return;
    const validItems = docForm.items.filter((i) => i.description.trim() && Number(i.qty) > 0);
    if (validItems.length === 0) return;
    setSubmitting(true);
    try {
      const ok = await onSaveDocument(
        {
          docType: docForm.docType,
          folio: docForm.folio,
          contactName: docForm.contactName,
          issueDate: docForm.issueDate,
          validUntil: docForm.validUntil || undefined,
          status: docForm.status,
          items: validItems,
          subtotal: docTotals.subtotal,
          taxRate: Number(docForm.taxRate) || 0,
          taxAmount: docTotals.taxAmount,
          total: docTotals.total,
          notes: docForm.notes,
        },
        editingDoc?.id
      );
      if (ok) setShowDocModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const updateItem = (idx: number, patch: Partial<DocumentItem>) => {
    setDocForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const handleProductPick = (idx: number, val: string) => {
    const match = products.find((p) => p.name.toLowerCase() === val.toLowerCase());
    if (match) {
      updateItem(idx, { description: match.name, unitPrice: match.salePrice });
    } else {
      updateItem(idx, { description: val });
    }
  };

  return (
    <>
      <div className="toolbar">
        <div className="segmented">
          <button
            className={subTab === 'contacts' ? 'active' : ''}
            onClick={() => setSubTab('contacts')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Users size={15} /> {tr(lang, 'Clients & Suppliers', 'Clientes y Proveedores')} ({contacts.length})
            </span>
          </button>
          <button
            className={subTab === 'documents' ? 'active' : ''}
            onClick={() => setSubTab('documents')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FileText size={15} /> {tr(lang, 'Quotes & Invoices', 'Cotizaciones y Notas')} ({documents.length})
            </span>
          </button>
        </div>

        <div className="toolbar-group">
          <div className="search-box">
            <Search size={15} />
            <input
              type="search"
              placeholder={
                subTab === 'contacts'
                  ? tr(lang, 'Search name, business, or RFC…', 'Buscar nombre, negocio o RFC…')
                  : tr(lang, 'Search folio or client…', 'Buscar folio o cliente…')
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {subTab === 'contacts' ? (
            <>
              <button className="btn btn-secondary btn-sm" onClick={() => openCreateContact('supplier')}>
                <Plus size={15} /> {tr(lang, 'Supplier', 'Proveedor')}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => openCreateContact('client')}>
                <Plus size={15} /> {tr(lang, 'Client', 'Cliente')}
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-secondary btn-sm" onClick={() => openCreateDoc('quote')}>
                <Plus size={15} /> {tr(lang, 'Quote', 'Cotización')}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => openCreateDoc('invoice')}>
                <Plus size={15} /> {tr(lang, 'Invoice', 'Nota de venta')}
              </button>
            </>
          )}
        </div>
      </div>

      {subTab === 'contacts' ? (
        <div className="panel">
          <div className="panel-header">
            <div className="segmented">
              <button className={roleFilter === 'all' ? 'active' : ''} onClick={() => setRoleFilter('all')}>
                {tr(lang, 'All', 'Todos')} ({contacts.length})
              </button>
              <button
                className={roleFilter === 'client' ? 'active' : ''}
                onClick={() => setRoleFilter('client')}
              >
                {tr(lang, 'Clients', 'Clientes')} ({contacts.filter((c) => c.role === 'client').length})
              </button>
              <button
                className={roleFilter === 'supplier' ? 'active' : ''}
                onClick={() => setRoleFilter('supplier')}
              >
                {tr(lang, 'Suppliers', 'Proveedores')} ({contacts.filter((c) => c.role === 'supplier').length})
              </button>
            </div>
          </div>

          {filteredContacts.length === 0 ? (
            <div className="empty-state">
              <h3>{tr(lang, 'No contacts yet', 'Sin contactos registrados')}</h3>
              <p>
                {tr(
                  lang,
                  'Keep phone numbers, tax IDs (RFC), and credit terms for frequent clients and suppliers.',
                  'Guarda teléfonos, RFC y notas comerciales de tus clientes frecuentes y proveedores.'
                )}
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr(lang, 'Role', 'Tipo')}</th>
                    <th>{tr(lang, 'Name / Business', 'Nombre / Negocio')}</th>
                    <th>{tr(lang, 'Phone & email', 'Teléfono y correo')}</th>
                    <th>RFC</th>
                    <th>{tr(lang, 'Notes', 'Notas')}</th>
                    <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContacts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span className={`pill ${c.role === 'client' ? 'pill-sage' : 'pill-amber'}`}>
                          {c.role === 'client'
                            ? tr(lang, 'Client', 'Cliente')
                            : tr(lang, 'Supplier', 'Proveedor')}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{c.businessName || c.name}</div>
                        {c.businessName && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{c.name}</div>
                        )}
                      </td>
                      <td>
                        <div>{c.phone || '—'}</div>
                        {c.email && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{c.email}</div>
                        )}
                      </td>
                      <td className="mono" style={{ fontSize: '0.82rem' }}>
                        {c.rfc || '—'}
                      </td>
                      <td style={{ maxWidth: 240, color: 'var(--ink-secondary)', fontSize: '0.83rem' }}>
                        {c.notes || '—'}
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-icon"
                            title={tr(lang, 'Edit', 'Editar')}
                            onClick={() => openEditContact(c)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-icon"
                            title={tr(lang, 'Delete', 'Eliminar')}
                            onClick={() => onDeleteContact(c.id)}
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
      ) : (
        <div className="panel">
          <div className="panel-header">
            <div className="segmented">
              <button className={docFilter === 'all' ? 'active' : ''} onClick={() => setDocFilter('all')}>
                {tr(lang, 'All', 'Todos')} ({documents.length})
              </button>
              <button className={docFilter === 'quote' ? 'active' : ''} onClick={() => setDocFilter('quote')}>
                {tr(lang, 'Quotes', 'Cotizaciones')} ({documents.filter((d) => d.docType === 'quote').length})
              </button>
              <button className={docFilter === 'invoice' ? 'active' : ''} onClick={() => setDocFilter('invoice')}>
                {tr(lang, 'Invoices', 'Notas de venta')} ({documents.filter((d) => d.docType === 'invoice').length})
              </button>
            </div>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="empty-state">
              <h3>{tr(lang, 'No quotes or invoices yet', 'Sin cotizaciones ni notas aún')}</h3>
              <p>
                {tr(
                  lang,
                  'Create itemized quotes and sales invoices with automatic IVA calculation and a print/PDF layout.',
                  'Crea cotizaciones formales o notas de venta con cálculo automático de IVA y formato listo para imprimir.'
                )}
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr(lang, 'Folio', 'Folio')}</th>
                    <th>{tr(lang, 'Type', 'Tipo')}</th>
                    <th>{tr(lang, 'Client', 'Cliente')}</th>
                    <th>{tr(lang, 'Issued', 'Emisión')}</th>
                    <th>{tr(lang, 'Status', 'Estado')}</th>
                    <th className="text-right">{tr(lang, 'Total', 'Total')}</th>
                    <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDocs.map((d) => (
                    <tr key={d.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {d.folio}
                      </td>
                      <td>
                        {d.docType === 'quote'
                          ? tr(lang, 'Quote', 'Cotización')
                          : tr(lang, 'Sales invoice', 'Nota de venta')}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{d.contactName}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                          {d.items.length} {tr(lang, 'line item(s)', 'partida(s)')}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(d.issueDate, lang)}</td>
                      <td>
                        <span
                          className={`pill ${
                            d.status === 'paid' || d.status === 'approved'
                              ? 'pill-sage'
                              : d.status === 'cancelled'
                                ? 'pill-crimson'
                                : 'pill-amber'
                          }`}
                        >
                          {getDocStatusLabel(d.status, lang)}
                        </span>
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {formatMXN(d.total)}
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          {d.status !== 'paid' && d.status !== 'cancelled' && (
                            <button
                              className="btn btn-secondary btn-sm"
                              title={tr(lang, 'Mark paid and record income', 'Marcar como pagada y registrar ingreso')}
                              onClick={() => onUpdateDocumentStatus(d, 'paid', true)}
                            >
                              <CheckCircle2 size={14} /> {tr(lang, 'Paid', 'Pagada')}
                            </button>
                          )}
                          <button
                            className="btn btn-ghost btn-icon"
                            title={tr(lang, 'Preview & print', 'Ver e imprimir')}
                            onClick={() => setPreviewDoc(d)}
                          >
                            <Printer size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-icon"
                            title={tr(lang, 'Edit', 'Editar')}
                            onClick={() => openEditDoc(d)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-icon"
                            title={tr(lang, 'Delete', 'Eliminar')}
                            onClick={() => onDeleteDocument(d.id)}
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
      )}

      {showContactModal && (
        <div className="modal-backdrop" onClick={() => setShowContactModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {editingContact
                  ? tr(lang, 'Edit contact', 'Editar contacto')
                  : tr(lang, 'New contact', 'Nuevo contacto')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowContactModal(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleContactSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>{tr(lang, 'Role', 'Tipo')}</label>
                    <select
                      value={contactForm.role}
                      onChange={(e) =>
                        setContactForm((s) => ({ ...s, role: e.target.value as ContactRole }))
                      }
                    >
                      <option value="client">{tr(lang, 'Client', 'Cliente')}</option>
                      <option value="supplier">{tr(lang, 'Supplier', 'Proveedor')}</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Tax ID / RFC (optional)', 'RFC (opcional)')}</label>
                    <input
                      type="text"
                      maxLength={20}
                      placeholder="XAXX010101000"
                      value={contactForm.rfc}
                      onChange={(e) => setContactForm((s) => ({ ...s, rfc: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Contact name', 'Nombre de contacto')}</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={contactForm.name}
                      onChange={(e) => setContactForm((s) => ({ ...s, name: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Business name', 'Negocio / Razón social')}</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={contactForm.businessName}
                      onChange={(e) => setContactForm((s) => ({ ...s, businessName: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Phone', 'Teléfono')}</label>
                    <input
                      type="tel"
                      maxLength={30}
                      value={contactForm.phone}
                      onChange={(e) => setContactForm((s) => ({ ...s, phone: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Email', 'Correo electrónico')}</label>
                    <input
                      type="email"
                      maxLength={120}
                      value={contactForm.email}
                      onChange={(e) => setContactForm((s) => ({ ...s, email: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Address', 'Dirección')}</label>
                    <input
                      type="text"
                      maxLength={200}
                      value={contactForm.address}
                      onChange={(e) => setContactForm((s) => ({ ...s, address: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Notes', 'Notas')}</label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={contactForm.notes}
                      onChange={(e) => setContactForm((s) => ({ ...s, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowContactModal(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save contact', 'Guardar contacto')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDocModal && (
        <div className="modal-backdrop" onClick={() => setShowDocModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {editingDoc
                  ? `${tr(lang, 'Edit', 'Editar')} ${docForm.folio}`
                  : docForm.docType === 'quote'
                    ? tr(lang, 'New quote', 'Nueva cotización')
                    : tr(lang, 'New sales invoice', 'Nueva nota de venta')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowDocModal(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleDocSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>{tr(lang, 'Document type', 'Tipo de documento')}</label>
                    <select
                      value={docForm.docType}
                      onChange={(e) =>
                        setDocForm((s) => ({ ...s, docType: e.target.value as DocType }))
                      }
                    >
                      <option value="quote">{tr(lang, 'Quote', 'Cotización')}</option>
                      <option value="invoice">{tr(lang, 'Sales invoice', 'Nota de venta / Factura')}</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Folio', 'Folio')}</label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={docForm.folio}
                      onChange={(e) => setDocForm((s) => ({ ...s, folio: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Client', 'Cliente')}</label>
                    <input
                      type="text"
                      list="doc-clients-list"
                      required
                      maxLength={120}
                      placeholder={tr(lang, 'Client name or business', 'Nombre o negocio del cliente')}
                      value={docForm.contactName}
                      onChange={(e) => setDocForm((s) => ({ ...s, contactName: e.target.value }))}
                    />
                    <datalist id="doc-clients-list">
                      {contacts
                        .filter((c) => c.role === 'client')
                        .map((c) => (
                          <option key={c.id} value={c.businessName || c.name} />
                        ))}
                    </datalist>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Issue date', 'Fecha de emisión')}</label>
                    <input
                      type="date"
                      required
                      value={docForm.issueDate}
                      onChange={(e) => setDocForm((s) => ({ ...s, issueDate: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Status', 'Estado')}</label>
                    <select
                      value={docForm.status}
                      onChange={(e) =>
                        setDocForm((s) => ({ ...s, status: e.target.value as DocStatus }))
                      }
                    >
                      {DOC_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {getDocStatusLabel(st, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="line-items-box">
                  <div className="toolbar">
                    <strong style={{ fontSize: '0.86rem' }}>
                      {tr(lang, 'Line items', 'Partidas / Conceptos')}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setDocForm((s) => ({
                          ...s,
                          items: [...s.items, { description: '', qty: 1, unitPrice: 0 }],
                        }))
                      }
                    >
                      <Plus size={14} /> {tr(lang, 'Add row', 'Agregar fila')}
                    </button>
                  </div>

                  <datalist id="doc-products-list">
                    {products.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>

                  {docForm.items.map((item, idx) => (
                    <div key={idx} className="line-item-row">
                      <input
                        type="text"
                        list="doc-products-list"
                        placeholder={tr(lang, 'Product or service', 'Producto o servicio')}
                        required
                        value={item.description}
                        onChange={(e) => handleProductPick(idx, e.target.value)}
                      />
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        placeholder={tr(lang, 'Qty', 'Cant.')}
                        required
                        value={item.qty}
                        onChange={(e) => updateItem(idx, { qty: Number(e.target.value) })}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder={tr(lang, 'Price MXN', 'Precio MXN')}
                        required
                        value={item.unitPrice}
                        onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) })}
                      />
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-icon"
                        disabled={docForm.items.length <= 1}
                        onClick={() =>
                          setDocForm((s) => ({
                            ...s,
                            items: s.items.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}

                  <div className="toolbar" style={{ marginTop: 6 }}>
                    <div className="field" style={{ width: 145 }}>
                      <label>{tr(lang, 'VAT / IVA (%)', 'IVA (%)')}</label>
                      <select
                        value={docForm.taxRate}
                        onChange={(e) => setDocForm((s) => ({ ...s, taxRate: e.target.value }))}
                      >
                        <option value="0">{tr(lang, '0% (No tax)', '0% (Sin IVA)')}</option>
                        <option value="8">{tr(lang, '8% (Border)', '8% (Frontera)')}</option>
                        <option value="16">{tr(lang, '16% (Standard)', '16% (General)')}</option>
                      </select>
                    </div>
                    <div className="doc-totals mono">
                      <div className="doc-totals-row">
                        <span>{tr(lang, 'Subtotal:', 'Subtotal:')}</span>
                        <span>{formatMXN(docTotals.subtotal)}</span>
                      </div>
                      <div className="doc-totals-row">
                        <span>IVA ({docForm.taxRate}%):</span>
                        <span>{formatMXN(docTotals.taxAmount)}</span>
                      </div>
                      <div className="doc-totals-row grand">
                        <span>{tr(lang, 'Total:', 'Total:')}</span>
                        <span>{formatMXN(docTotals.total)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="field">
                  <label>{tr(lang, 'Terms or notes', 'Condiciones o notas')}</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={docForm.notes}
                    onChange={(e) => setDocForm((s) => ({ ...s, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowDocModal(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save document', 'Guardar documento')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewDoc && (
        <div className="modal-backdrop" onClick={() => setPreviewDoc(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head no-print">
              <h3>{tr(lang, 'Preview', 'Vista previa')} — {previewDoc.folio}</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setPreviewDoc(null)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <div className="modal-body">
              <div className="print-sheet">
                <div className="toolbar" style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {storeLogoUrl && (
                      <img
                        src={storeLogoUrl}
                        alt={storeName?.trim() || 'Tomato'}
                        style={{
                          maxWidth: 160,
                          maxHeight: 64,
                          width: 'auto',
                          height: 'auto',
                          borderRadius: 8,
                          objectFit: 'contain',
                        }}
                      />
                    )}
                    <div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--tomato)' }}>
                        {storeName?.trim() || 'Tomato'}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        {previewDoc.docType === 'quote'
                          ? tr(lang, 'COMMERCIAL QUOTE', 'COTIZACIÓN COMERCIAL')
                          : tr(lang, 'SALES INVOICE', 'NOTA DE VENTA')}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                      {previewDoc.folio}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      {tr(lang, 'Date:', 'Fecha:')} {formatDate(previewDoc.issueDate, lang)}
                    </div>
                  </div>
                </div>

                <div className="subtle-box" style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    {tr(lang, 'Client', 'Cliente')}
                  </div>
                  <div style={{ fontWeight: 600 }}>{previewDoc.contactName}</div>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>{tr(lang, 'Description', 'Descripción')}</th>
                      <th className="text-right">{tr(lang, 'Qty', 'Cant.')}</th>
                      <th className="text-right">{tr(lang, 'Unit price', 'P. Unitario')}</th>
                      <th className="text-right">{tr(lang, 'Amount', 'Importe')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewDoc.items.map((it, idx) => (
                      <tr key={idx}>
                        <td>{it.description}</td>
                        <td className="text-right mono">{it.qty}</td>
                        <td className="text-right mono">{formatMXN(it.unitPrice)}</td>
                        <td className="text-right mono" style={{ fontWeight: 600 }}>
                          {formatMXN(it.qty * it.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="doc-totals mono" style={{ marginTop: 18 }}>
                  <div className="doc-totals-row">
                    <span>{tr(lang, 'Subtotal:', 'Subtotal:')}</span>
                    <span>{formatMXN(previewDoc.subtotal)}</span>
                  </div>
                  <div className="doc-totals-row">
                    <span>IVA ({previewDoc.taxRate}%):</span>
                    <span>{formatMXN(previewDoc.taxAmount)}</span>
                  </div>
                  <div className="doc-totals-row grand">
                    <span>Total MXN:</span>
                    <span>{formatMXN(previewDoc.total)}</span>
                  </div>
                </div>

                {previewDoc.notes && (
                  <p style={{ marginTop: 18, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                    <strong>{tr(lang, 'Notes:', 'Notas:')}</strong> {previewDoc.notes}
                  </p>
                )}
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn btn-secondary" onClick={() => setPreviewDoc(null)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> {tr(lang, 'Print / Save PDF', 'Imprimir / Guardar PDF')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
