import React, { useMemo, useState } from 'react';
import { Download, Minus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { getUnitLabel, tr } from '../i18n';
import { PRODUCT_UNITS, type AppLanguage, type Contact, type Product } from '../types';
import { formatMXN as rawFormatMXN } from '../utils/format';
import { downloadCSV } from '../utils/export';

interface InventoryViewProps {
  lang: AppLanguage;
  hideAmounts: boolean;
  products: Product[];
  contacts: Contact[];
  onSaveProduct: (
    data: Omit<Product, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
  onAdjustStock: (product: Product, delta: number) => Promise<boolean>;
  onDeleteProduct: (id: string) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  lang,
  hideAmounts,
  products,
  contacts,
  onSaveProduct,
  onAdjustStock,
  onDeleteProduct,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const [filterMode, setFilterMode] = useState<'all' | 'low'>('all');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [formState, setFormState] = useState({
    sku: '',
    name: '',
    category: 'General',
    unit: 'pza',
    costPrice: '',
    salePrice: '',
    stock: '0',
    minStock: '5',
    supplierName: '',
  });

  const stats = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    let lowCount = 0;
    for (const p of products) {
      costValue += p.costPrice * p.stock;
      retailValue += p.salePrice * p.stock;
      if (p.stock <= p.minStock) lowCount += 1;
    }
    return { costValue, retailValue, lowCount, totalSkus: products.length };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filterMode === 'low' && p.stock > p.minStock) return false;
      if (q && !`${p.sku} ${p.name} ${p.category} ${p.supplierName || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, filterMode, search]);

  const openCreate = () => {
    const nextCode = `TOM-${String(101 + products.length).padStart(3, '0')}`;
    setEditing(null);
    setFormState({
      sku: nextCode,
      name: '',
      category: 'General',
      unit: 'pza',
      costPrice: '',
      salePrice: '',
      stock: '0',
      minStock: '5',
      supplierName: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setFormState({
      sku: p.sku,
      name: p.name,
      category: p.category,
      unit: p.unit,
      costPrice: String(p.costPrice),
      salePrice: String(p.salePrice),
      stock: String(p.stock),
      minStock: String(p.minStock),
      supplierName: p.supplierName || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.sku.trim() || !formState.name.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onSaveProduct(
        {
          sku: formState.sku,
          name: formState.name,
          category: formState.category || 'General',
          unit: formState.unit,
          costPrice: Number(formState.costPrice) || 0,
          salePrice: Number(formState.salePrice) || 0,
          stock: Number(formState.stock) || 0,
          minStock: Number(formState.minStock) || 0,
          supplierName: formState.supplierName,
        },
        editing?.id
      );
      if (ok) setShowModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    downloadCSV(
      'tomato-inventory.csv',
      lang === 'es'
        ? ['SKU', 'Producto', 'Categoría', 'Unidad', 'Costo MXN', 'Precio Venta MXN', 'Existencia', 'Mínimo', 'Valor Costo MXN', 'Proveedor']
        : ['SKU', 'Product', 'Category', 'Unit', 'Cost MXN', 'Sale Price MXN', 'Stock', 'Min Stock', 'Cost Value MXN', 'Supplier'],
      filtered.map((p) => [
        p.sku,
        p.name,
        p.category,
        getUnitLabel(p.unit, lang),
        p.costPrice,
        p.salePrice,
        p.stock,
        p.minStock,
        p.costPrice * p.stock,
        p.supplierName || '',
      ])
    );
  };

  return (
    <>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Catalog products', 'Productos en catálogo')}</span></div>
          <div className="kpi-value">{stats.totalSkus}</div>
          <div className="kpi-sub">{tr(lang, 'Active SKUs', 'Artículos activos')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Cost value', 'Valor a costo')}</span></div>
          <div className="kpi-value">{formatMXN(stats.costValue)}</div>
          <div className="kpi-sub">{tr(lang, 'Capital invested in stock', 'Capital invertido en mercancía')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Retail value', 'Valor potencial de venta')}</span></div>
          <div className="kpi-value positive">{formatMXN(stats.retailValue)}</div>
          <div className="kpi-sub">
            {tr(lang, 'Potential margin:', 'Utilidad potencial:')}{' '}
            {formatMXN(Math.max(0, stats.retailValue - stats.costValue))}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Low-stock alerts', 'Alertas de stock bajo')}</span></div>
          <div className={`kpi-value ${stats.lowCount > 0 ? 'warning' : 'positive'}`}>
            {stats.lowCount}
          </div>
          <div className="kpi-sub">{tr(lang, 'Items to restock', 'Artículos por resurtir')}</div>
        </div>
      </section>

      <div className="panel">
        <div className="panel-header">
          <div className="toolbar" style={{ width: '100%' }}>
            <div className="toolbar-group">
              <div className="segmented">
                <button className={filterMode === 'all' ? 'active' : ''} onClick={() => setFilterMode('all')}>
                  {tr(lang, 'All', 'Todos')} ({products.length})
                </button>
                <button className={filterMode === 'low' ? 'active' : ''} onClick={() => setFilterMode('low')}>
                  {tr(lang, 'Low stock', 'Stock bajo')} ({stats.lowCount})
                </button>
              </div>
              <div className="search-box">
                <Search size={15} />
                <input
                  type="search"
                  placeholder={tr(lang, 'Search SKU, product, or category…', 'Buscar SKU, producto o categoría…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="toolbar-group">
              <button className="btn btn-secondary btn-sm" onClick={handleExport}>
                <Download size={15} /> {tr(lang, 'Export CSV', 'Exportar CSV')}
              </button>
              <button className="btn btn-primary btn-sm" onClick={openCreate}>
                <Plus size={15} /> {tr(lang, 'New product', 'Nuevo producto')}
              </button>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>{tr(lang, 'No products in this view', 'Sin productos en esta vista')}</h3>
            <p>
              {tr(
                lang,
                'Add your store catalog to track stock levels, margins, and restock alerts.',
                'Agrega el catálogo de tu tienda para controlar existencias, márgenes de ganancia y alertas de resurtido.'
              )}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>{tr(lang, 'Product', 'Producto')}</th>
                  <th className="text-right">{tr(lang, 'Cost', 'Costo')}</th>
                  <th className="text-right">{tr(lang, 'Price', 'Venta')}</th>
                  <th className="text-right">{tr(lang, 'Margin', 'Margen')}</th>
                  <th className="text-right">{tr(lang, 'Stock', 'Existencia')}</th>
                  <th>{tr(lang, 'Status', 'Estado')}</th>
                  <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const margin =
                    p.salePrice > 0 ? ((p.salePrice - p.costPrice) / p.salePrice) * 100 : 0;
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.minStock;
                  return (
                    <tr key={p.id}>
                      <td className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        {p.sku}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                          {p.category}
                          {p.supplierName ? ` · ${p.supplierName}` : ''}
                        </div>
                      </td>
                      <td className="text-right mono">{formatMXN(p.costPrice)}</td>
                      <td className="text-right mono" style={{ fontWeight: 600 }}>
                        {formatMXN(p.salePrice)}
                      </td>
                      <td className="text-right mono" style={{ color: 'var(--sage)' }}>
                        {margin.toFixed(0)}%
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          <button
                            className="btn btn-secondary btn-icon"
                            title={tr(lang, 'Subtract 1', 'Restar 1')}
                            onClick={() => onAdjustStock(p, -1)}
                          >
                            <Minus size={13} />
                          </button>
                          <span className="mono" style={{ minWidth: 58, textAlign: 'center', fontWeight: 700 }}>
                            {p.stock} {getUnitLabel(p.unit, lang)}
                          </span>
                          <button
                            className="btn btn-secondary btn-icon"
                            title={tr(lang, 'Add 1', 'Sumar 1')}
                            onClick={() => onAdjustStock(p, 1)}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </td>
                      <td>
                        {isOut ? (
                          <span className="pill pill-crimson">{tr(lang, 'Out of stock', 'Agotado')}</span>
                        ) : isLow ? (
                          <span className="pill pill-amber">
                            {tr(lang, 'Low', 'Bajo')} ({tr(lang, 'min', 'mín')} {p.minStock})
                          </span>
                        ) : (
                          <span className="pill pill-sage">{tr(lang, 'In stock', 'Disponible')}</span>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-icon"
                            title={tr(lang, 'Edit', 'Editar')}
                            onClick={() => openEdit(p)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-icon"
                            title={tr(lang, 'Delete', 'Eliminar')}
                            onClick={() => onDeleteProduct(p.id)}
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

      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {editing
                  ? tr(lang, 'Edit product', 'Editar producto')
                  : tr(lang, 'New product', 'Nuevo producto')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>{tr(lang, 'SKU / Code', 'SKU / Código')}</label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={formState.sku}
                      onChange={(e) => setFormState((s) => ({ ...s, sku: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Unit', 'Unidad')}</label>
                    <select
                      value={formState.unit}
                      onChange={(e) => setFormState((s) => ({ ...s, unit: e.target.value }))}
                    >
                      {PRODUCT_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {getUnitLabel(u, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Product name', 'Nombre del producto')}</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={formState.name}
                      onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Category', 'Categoría')}</label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={formState.category}
                      onChange={(e) => setFormState((s) => ({ ...s, category: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Main supplier (optional)', 'Proveedor principal (opcional)')}</label>
                    <input
                      type="text"
                      list="inv-suppliers-list"
                      maxLength={120}
                      value={formState.supplierName}
                      onChange={(e) => setFormState((s) => ({ ...s, supplierName: e.target.value }))}
                    />
                    <datalist id="inv-suppliers-list">
                      {contacts
                        .filter((c) => c.role === 'supplier')
                        .map((c) => (
                          <option key={c.id} value={c.businessName || c.name} />
                        ))}
                    </datalist>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Unit cost (MXN)', 'Costo unitario (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formState.costPrice}
                      onChange={(e) => setFormState((s) => ({ ...s, costPrice: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Sale price (MXN)', 'Precio de venta (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formState.salePrice}
                      onChange={(e) => setFormState((s) => ({ ...s, salePrice: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Current stock', 'Existencia actual')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formState.stock}
                      onChange={(e) => setFormState((s) => ({ ...s, stock: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Minimum stock (alert)', 'Stock mínimo (alerta)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formState.minStock}
                      onChange={(e) => setFormState((s) => ({ ...s, minStock: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save product', 'Guardar producto')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
