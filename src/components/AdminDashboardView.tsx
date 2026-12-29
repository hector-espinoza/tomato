import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  HardDrive,
  Mail,
  RefreshCw,
  Shield,
  Store,
  Trash2,
  Users,
} from 'lucide-react';
import { tr } from '../i18n';
import { type AdminMetricsSummary, type AdminStoreSummary, type AppLanguage, type StoreRole } from '../types';

interface AdminDashboardViewProps {
  lang: AppLanguage;
  timezone: string;
  currentStoreId?: string | null;
  metrics: AdminMetricsSummary | null;
  loading: boolean;
  deletingStore?: boolean;
  error: string | null;
  onRefresh: () => void;
  onDeleteStore?: (storeId: string) => Promise<boolean>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso: string | null, lang: AppLanguage, timezone: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function roleLabel(role: StoreRole, lang: AppLanguage): string {
  if (role === 'owner') return tr(lang, 'Owner', 'Propietario');
  if (role === 'co_owner') return tr(lang, 'Co-Owner', 'Copropietario');
  if (role === 'partner') return tr(lang, 'Partner', 'Socio');
  return tr(lang, 'Viewer', 'Solo lectura');
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  lang,
  timezone,
  currentStoreId,
  metrics,
  loading,
  deletingStore = false,
  error,
  onRefresh,
  onDeleteStore,
}) => {
  const [targetStore, setTargetStore] = useState<AdminStoreSummary | null>(null);
  const [confirmInput, setConfirmInput] = useState('');

  useEffect(() => {
    if (!metrics && !loading) {
      onRefresh();
    }
  }, [metrics, loading, onRefresh]);

  const confirmKeyword = lang === 'es' ? 'ELIMINAR' : 'DELETE';

  const handleConfirmDeleteStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStore || !onDeleteStore) return;
    if (confirmInput.trim().toUpperCase() !== confirmKeyword) return;
    const ok = await onDeleteStore(targetStore.storeId);
    if (ok) {
      setTargetStore(null);
      setConfirmInput('');
    }
  };

  const usagePct = metrics?.totals.freeTierUsagePercent ?? 0;
  const barWidth = Math.min(100, Math.max(usagePct > 0 ? 1 : 0, usagePct));
  const healthStatus =
    usagePct >= 80
      ? { label: tr(lang, 'Near Limit', 'Cerca del límite'), cls: 'pill-crimson' }
      : usagePct >= 50
        ? { label: tr(lang, 'Monitor', 'Vigilar'), cls: 'pill-amber' }
        : { label: tr(lang, 'Healthy', 'Saludable'), cls: 'pill-sage' };

  return (
    <div id="admin-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="admin-badge-icon">
              <Shield size={18} />
            </div>
            <div>
              <h2 className="panel-title">
                {tr(lang, 'Super Admin — Platform Overview', 'Super Admin — Panel de plataforma')}
              </h2>
              <div className="panel-subtitle">
                {metrics
                  ? `${tr(lang, 'Last refreshed:', 'Última actualización:')} ${formatDateTime(metrics.generatedAt, lang, timezone)}`
                  : tr(
                      lang,
                      'Live store registry, system user activity, and free-tier storage watch.',
                      'Registro de tiendas, actividad de usuarios del sistema y monitoreo de almacenamiento gratuito.'
                    )}
              </div>
            </div>
          </div>

          <button
            id="btn-refresh-admin"
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw size={14} />{' '}
            {loading ? tr(lang, 'Refreshing…', 'Actualizando…') : tr(lang, 'Refresh metrics', 'Actualizar')}
          </button>
        </div>

        {error && (
          <div className="panel-body">
            <div className="banner error" role="alert">
              <div className="banner-copy">{error}</div>
            </div>
          </div>
        )}
      </div>

      <section className="kpi-grid" aria-label={tr(lang, 'Platform KPIs', 'Indicadores de plataforma')}>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Registered Stores', 'Tiendas registradas')}</span>
            <Store size={16} color="var(--tomato)" />
          </div>
          <div className="kpi-value" data-testid="admin-kpi-stores">
            {metrics ? metrics.totals.registeredStores : '—'}
          </div>
          <div className="kpi-sub">
            {tr(lang, 'Active isolated workspaces', 'Espacios aislados activos')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'System Users', 'Usuarios del sistema')}</span>
            <Users size={16} color="var(--sage)" />
          </div>
          <div className="kpi-value" data-testid="admin-kpi-users">
            {metrics ? metrics.totals.totalSystemUsers : '—'}
          </div>
          <div className="kpi-sub">
            {metrics
              ? `${metrics.totals.activeUsers24h} ${tr(lang, 'active 24h', 'activos 24h')} · ${metrics.totals.activeUsers7d} ${tr(lang, 'in 7d', 'en 7d')}`
              : tr(lang, 'Owners, partners & viewers (excl. employees)', 'Propietarios, socios y lectores')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Estimated Storage', 'Almacenamiento estimado')}</span>
            <HardDrive size={16} color="var(--amber)" />
          </div>
          <div className="kpi-value" data-testid="admin-kpi-storage">
            {metrics ? formatBytes(metrics.totals.totalEstimatedBytes) : '—'}
          </div>
          <div className="kpi-sub">
            {metrics
              ? `${metrics.totals.freeTierUsagePercent.toFixed(3)}% ${tr(lang, 'of 1 GiB free tier', 'del límite gratuito de 1 GiB')}`
              : tr(lang, '1 GiB free storage cap', 'Límite gratuito de 1 GiB')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Total Records & Invites', 'Registros e invitaciones')}</span>
            <Database size={16} color="var(--ink-secondary)" />
          </div>
          <div className="kpi-value" data-testid="admin-kpi-docs">
            {metrics ? metrics.totals.totalDocuments.toLocaleString() : '—'}
          </div>
          <div className="kpi-sub">
            <Mail size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            {metrics
              ? `${metrics.totals.pendingInvitesCount} ${tr(lang, 'pending invite(s)', 'invitación(es) pendiente(s)')}`
              : '—'}
          </div>
        </div>
      </section>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              {tr(lang, 'Free-Tier Storage Watch (1 GiB Cap)', 'Monitoreo de cuota gratuita (1 GiB)')}
            </h3>
            <div className="panel-subtitle">
              {tr(
                lang,
                'Estimated database footprint across all stores, logos, and metadata compared against the 1 GiB free storage tier.',
                'Tamaño estimado de la base de datos entre todas las tiendas, logos y metadatos frente al límite gratuito de 1 GiB.'
              )}
            </div>
          </div>
          <span className={`pill ${healthStatus.cls}`}>{healthStatus.label}</span>
        </div>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="quota-meter-track" role="progressbar" aria-valuenow={Math.round(usagePct)} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`quota-meter-fill ${usagePct >= 80 ? 'danger' : usagePct >= 50 ? 'warn' : ''}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            <span>
              <strong className="mono">{metrics ? formatBytes(metrics.totals.totalEstimatedBytes) : '—'}</strong>{' '}
              / 1.00 GB ({usagePct.toFixed(4)}%)
            </span>
            <span>
              {tr(
                lang,
                'Daily free quotas: 50,000 reads · 20,000 writes · 20,000 deletes',
                'Cuotas gratuitas diarias: 50,000 lecturas · 20,000 escrituras · 20,000 eliminaciones'
              )}
            </span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              {tr(lang, 'Registered Stores & Storage Breakdown', 'Tiendas registradas y uso de espacio')}
            </h3>
            <div className="panel-subtitle">
              {tr(
                lang,
                'System access users per store (not payroll employees), last login, document count, and estimated storage size.',
                'Usuarios con acceso al sistema por tienda (no empleados), último acceso, registros y espacio estimado.'
              )}
            </div>
          </div>
        </div>
        {!metrics || metrics.stores.length === 0 ? (
          <div className="empty-state">
            <p>{loading ? tr(lang, 'Loading store metrics…', 'Cargando métricas…') : tr(lang, 'No stores registered yet.', 'Aún no hay tiendas registradas.')}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'Store', 'Tienda')}</th>
                  <th>{tr(lang, 'System Users', 'Usuarios')}</th>
                  <th>{tr(lang, 'Last Login', 'Último acceso')}</th>
                  <th className="text-right">{tr(lang, 'Records', 'Registros')}</th>
                  <th className="text-right">{tr(lang, 'Logo', 'Logo')}</th>
                  <th className="text-right">{tr(lang, 'Est. Size', 'Tamaño est.')}</th>
                  {onDeleteStore && (
                    <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {metrics.stores.map((s) => (
                  <tr key={s.storeId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.storeName}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        {s.ownerEmail || s.storeId} · {s.timezone}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong className="mono">{s.systemUserCount}</strong>
                        <span className="pill pill-neutral">
                          {s.roleCounts.owner} {tr(lang, 'own', 'prop')}
                        </span>
                        {s.roleCounts.co_owner > 0 && (
                          <span className="pill pill-neutral">
                            {s.roleCounts.co_owner} {tr(lang, 'co-own', 'coprop')}
                          </span>
                        )}
                        {s.roleCounts.partner > 0 && (
                          <span className="pill pill-sage">
                            {s.roleCounts.partner} {tr(lang, 'part', 'soc')}
                          </span>
                        )}
                        {s.roleCounts.viewer > 0 && (
                          <span className="pill pill-amber">
                            {s.roleCounts.viewer} {tr(lang, 'view', 'lec')}
                          </span>
                        )}
                        {s.pendingInvitesCount > 0 && (
                          <span className="pill pill-neutral">
                            +{s.pendingInvitesCount} {tr(lang, 'inv', 'inv')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                      {formatDateTime(s.lastLoginAt, lang, timezone)}
                    </td>
                    <td className="text-right mono" style={{ whiteSpace: 'nowrap' }}>
                      <div>{s.totalDocuments.toLocaleString()}</div>
                      {s.syntheticCount > 0 && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          {s.syntheticCount} {tr(lang, 'sample', 'prueba')}
                        </div>
                      )}
                    </td>
                    <td className="text-right mono" style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                      {s.logoSizeBytes > 0 ? formatBytes(s.logoSizeBytes) : '—'}
                    </td>
                    <td className="text-right mono" style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                      <div>{formatBytes(s.estimatedBytes)}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 400 }}>
                        {s.freeTierPercent.toFixed(3)}%
                      </div>
                    </td>
                    {onDeleteStore && (
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          disabled={deletingStore}
                          aria-label={`${tr(lang, 'Delete store', 'Eliminar tienda')} ${s.storeName}`}
                          onClick={() => {
                            setConfirmInput('');
                            setTargetStore(s);
                          }}
                        >
                          <Trash2 size={14} /> {tr(lang, 'Delete', 'Eliminar')}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={17} color="var(--tomato)" />
            <div>
              <h3 className="panel-title">
                {tr(lang, 'Recent System User Logins', 'Accesos recientes de usuarios')}
              </h3>
              <div className="panel-subtitle">
                {tr(
                  lang,
                  'Most recent sign-ins across all registered stores.',
                  'Inicios de sesión más recientes en todas las tiendas.'
                )}
              </div>
            </div>
          </div>
        </div>
        {!metrics || metrics.recentLogins.length === 0 ? (
          <div className="empty-state">
            <p>{tr(lang, 'No recorded logins yet.', 'Aún no hay accesos registrados.')}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'User', 'Usuario')}</th>
                  <th>{tr(lang, 'Store', 'Tienda')}</th>
                  <th>{tr(lang, 'Role', 'Rol')}</th>
                  <th className="text-right">{tr(lang, 'Last Login', 'Último acceso')}</th>
                </tr>
              </thead>
              <tbody>
                {metrics.recentLogins.map((u) => (
                  <tr key={`${u.storeId}-${u.uid}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.displayName || u.email || u.uid}</div>
                      {u.email && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{u.email}</div>
                      )}
                    </td>
                    <td>{u.storeName}</td>
                    <td>
                      <span
                        className={`pill ${
                          u.role === 'owner' || u.role === 'co_owner'
                            ? 'pill-neutral'
                            : u.role === 'partner'
                              ? 'pill-sage'
                              : 'pill-amber'
                        }`}
                      >
                        {roleLabel(u.role, lang)}
                      </span>
                    </td>
                    <td className="text-right mono" style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                      {formatDateTime(u.lastLoginAt, lang, timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {targetStore && onDeleteStore && (
        <div
          className="modal-backdrop"
          onClick={() => !deletingStore && setTargetStore(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ color: 'var(--crimson)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} />
                {tr(lang, 'Delete store permanently?', '¿Eliminar tienda permanentemente?')}
              </h3>
              <button
                className="btn btn-ghost btn-sm"
                disabled={deletingStore}
                onClick={() => setTargetStore(null)}
              >
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleConfirmDeleteStore}>
              <div className="modal-body">
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                  {tr(
                    lang,
                    `You are about to permanently delete "${targetStore.storeName}" (${targetStore.ownerEmail || targetStore.storeId}) including all ${targetStore.totalDocuments.toLocaleString()} record(s), logo, team access, and pending invites. This cannot be undone.`,
                    `Estás por eliminar permanentemente "${targetStore.storeName}" (${targetStore.ownerEmail || targetStore.storeId}) incluyendo sus ${targetStore.totalDocuments.toLocaleString()} registro(s), logotipo, accesos e invitaciones pendientes. Esto no se puede deshacer.`
                  )}
                </p>
                {currentStoreId && targetStore.storeId === currentStoreId && (
                  <div className="banner error" role="alert">
                    <div className="banner-copy">
                      {tr(
                        lang,
                        'Warning: This is your own active store. Deleting it will sign you out immediately.',
                        'Advertencia: Esta es tu propia tienda activa. Eliminarla cerrará tu sesión inmediatamente.'
                      )}
                    </div>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="admin-confirm-delete-store-input">
                    {tr(
                      lang,
                      `Type ${confirmKeyword} to confirm:`,
                      `Escribe ${confirmKeyword} para confirmar:`
                    )}
                  </label>
                  <input
                    id="admin-confirm-delete-store-input"
                    type="text"
                    autoFocus
                    placeholder={confirmKeyword}
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={deletingStore}
                  onClick={() => setTargetStore(null)}
                >
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button
                  id="btn-admin-confirm-delete-store"
                  type="submit"
                  className="btn btn-danger"
                  disabled={
                    confirmInput.trim().toUpperCase() !== confirmKeyword || deletingStore
                  }
                >
                  <Trash2 size={14} />{' '}
                  {deletingStore
                    ? tr(lang, 'Deleting…', 'Eliminando…')
                    : tr(lang, 'Permanently delete store', 'Eliminar tienda permanentemente')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
