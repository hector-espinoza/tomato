import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Shield,
  Users,
  WalletCards,
  X,
  type LucideIcon,
} from 'lucide-react';
import { getStandaloneUrl, isEmbeddedPreview } from './firebase';
import { useTomatoStore } from './hooks/useTomatoStore';
import { tr } from './i18n';
import { type NavSection, type Transaction, type TransactionType } from './types';
import {
  currentMonthKey,
  formatMonthLabel,
  isOverdue,
  shiftMonthKey,
} from './utils/format';
import { OverviewView } from './components/OverviewView';
import { CashFlowView } from './components/CashFlowView';
import { AccountsView } from './components/AccountsView';
import { DirectoryDocsView } from './components/DirectoryDocsView';
import { InventoryView } from './components/InventoryView';
import { PayrollView } from './components/PayrollView';
import { ReportsView } from './components/ReportsView';
import { ProfileView } from './components/ProfileView';
import { TransactionModal } from './components/TransactionModal';
import { LoginWallView } from './components/LoginWallView';
import { AdminDashboardView } from './components/AdminDashboardView';

interface NavItemConfig {
  id: NavSection;
  labelEn: string;
  labelEs: string;
  titleEn: string;
  titleEs: string;
  icon: LucideIcon;
}

const ADMIN_NAV_ITEM: NavItemConfig = {
  id: 'admin',
  labelEn: 'Platform Admin',
  labelEs: 'Admin Plataforma',
  titleEn: 'Super Admin Dashboard',
  titleEs: 'Panel Super Admin',
  icon: Shield,
};

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'resumen',
    labelEn: 'Overview',
    labelEs: 'Resumen',
    titleEn: 'Store Overview',
    titleEs: 'Resumen de la tienda',
    icon: LayoutDashboard,
  },
  {
    id: 'caja',
    labelEn: 'Cash Flow',
    labelEs: 'Flujo de caja',
    titleEn: 'Income & Expenses',
    titleEs: 'Ingresos y egresos',
    icon: ArrowLeftRight,
  },
  {
    id: 'cuentas',
    labelEn: 'Accounts',
    labelEs: 'Cuentas',
    titleEn: 'Receivables & Payables',
    titleEs: 'Cuentas por cobrar y pagar',
    icon: Clock,
  },
  {
    id: 'directorio',
    labelEn: 'Clients & Invoices',
    labelEs: 'Clientes y notas',
    titleEn: 'Clients, Suppliers & Invoices',
    titleEs: 'Clientes, proveedores y notas',
    icon: Users,
  },
  {
    id: 'inventario',
    labelEn: 'Inventory',
    labelEs: 'Inventario',
    titleEn: 'Inventory & Catalog',
    titleEs: 'Inventario y catálogo',
    icon: Package,
  },
  {
    id: 'nomina',
    labelEn: 'Payroll',
    labelEs: 'Nómina',
    titleEn: 'Employees & Payroll',
    titleEs: 'Empleados y nómina',
    icon: WalletCards,
  },
  {
    id: 'reportes',
    labelEn: 'Reports',
    labelEs: 'Reportes',
    titleEn: 'Monthly Summary & Reports',
    titleEs: 'Resumen mensual y reportes',
    icon: BarChart3,
  },
  {
    id: 'perfil',
    labelEn: 'Profile & Settings',
    labelEs: 'Perfil y ajustes',
    titleEn: 'Profile & Settings',
    titleEs: 'Perfil y configuración',
    icon: Settings,
  },
];

export function App() {
  const store = useTomatoStore();
  const { lang, timezone } = store;

  const [section, setSection] = useState<NavSection>('resumen');
  const [monthKey, setMonthKey] = useState<string>(() => currentMonthKey(timezone));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  const didAutoLandAdmin = useRef(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('income');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Land Super Admin directly on Platform Admin Dashboard right after login
  useEffect(() => {
    if (!store.user) {
      didAutoLandAdmin.current = false;
      setSection('resumen');
      return;
    }
    if (store.isSuperAdmin && !didAutoLandAdmin.current) {
      didAutoLandAdmin.current = true;
      setSection('admin');
    }
  }, [store.user, store.isSuperAdmin]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const badges = useMemo(() => {
    const overdueAccounts = store.accounts.filter((a) =>
      isOverdue(a.dueDate, a.status, timezone)
    ).length;
    const lowStock = store.products.filter((p) => p.stock <= p.minStock).length;
    return { overdueAccounts, lowStock };
  }, [store.accounts, store.products, timezone]);

  const visibleNavItems = useMemo(
    () => (store.isSuperAdmin ? [ADMIN_NAV_ITEM, ...NAV_ITEMS] : NAV_ITEMS),
    [store.isSuperAdmin]
  );

  const activeNav = visibleNavItems.find((n) => n.id === section) || visibleNavItems[0];
  const embedded = useMemo(() => isEmbeddedPreview(), []);
  const standaloneUrl = useMemo(() => getStandaloneUrl(), []);

  const openQuickTx = (defaultType: TransactionType = 'income') => {
    if (!store.canEdit) return;
    setEditingTx(null);
    setTxDefaultType(defaultType);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    if (!store.canEdit) return;
    setEditingTx(tx);
    setTxDefaultType(tx.type);
    setTxModalOpen(true);
  };

  const handleNavClick = (next: NavSection) => {
    setSection(next);
    setSidebarOpen(false);
  };

  const handleCloseMobileOrCollapse = () => {
    setSidebarOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth > 960) {
      setSidebarCollapsed(true);
    }
  };

  const brandDisplayName = store.effectiveStoreName?.trim() || 'Tomato';

  if (!store.authReady) {
    return (
      <div className="auth-loading-shell" role="status">
        {tr(lang, 'Checking session…', 'Verificando sesión…')}
      </div>
    );
  }

  if (!store.user) {
    return (
      <LoginWallView
        lang={lang}
        authBusy={store.authBusy}
        authNotice={store.authNotice}
        hasPendingInvite={store.hasPendingInvite}
        embedded={embedded}
        standaloneUrl={standaloneUrl}
        onLanguageChange={(nextLang) => store.setPreviewPreferences({ language: nextLang })}
        onSignIn={store.handleSignIn}
      />
    );
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        className={`sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-label={tr(lang, 'Main navigation', 'Navegación principal')}
      >
        <div className={`brand ${store.storeLogoUrl ? 'brand-with-logo' : ''}`}>
          <div className="brand-top-row">
            {!store.storeLogoUrl && (
              <div className="brand-mark" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 64 64" fill="none">
                  <circle cx="32" cy="37" r="21" fill="#FFFDF9" fillOpacity="0.95" />
                  <circle cx="32" cy="37" r="17" fill="#C83E2B" />
                  <path
                    d="M32 10c-2 6-8 7-13 6 4 4 9 5 13 3 4 2 9 1 13-3-5 1-11 0-13-6z"
                    fill="#1E7A56"
                  />
                  <path
                    d="M32 8v8"
                    stroke="#1E7A56"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="brand-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {brandDisplayName}
              </div>
              <span className="brand-subtitle">
                {tr(lang, 'Finance & Admin · MXN', 'Finanzas y admón · MXN')}
              </span>
            </div>
            <button
              id="btn-sidebar-collapse"
              type="button"
              className="sidebar-toggle-btn desktop-only"
              title={tr(lang, 'Collapse menu', 'Ocultar menú')}
              aria-label={tr(lang, 'Collapse menu', 'Ocultar menú')}
              onClick={() => setSidebarCollapsed(true)}
            >
              <PanelLeftClose size={18} />
            </button>
            <button
              id="btn-mobile-close"
              type="button"
              className="sidebar-toggle-btn mobile-only"
              title={tr(lang, 'Close menu', 'Cerrar menú')}
              aria-label={tr(lang, 'Close menu', 'Cerrar menú')}
              onClick={handleCloseMobileOrCollapse}
            >
              <X size={18} />
            </button>
          </div>
          {store.storeLogoUrl && (
            <button
              type="button"
              className="sidebar-logo-banner"
              onClick={() => handleNavClick('resumen')}
              title={brandDisplayName}
            >
              <img src={store.storeLogoUrl} alt={brandDisplayName} className="sidebar-logo-img" />
            </button>
          )}
        </div>

        <nav className="nav-list">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const badgeVal =
              item.id === 'cuentas'
                ? badges.overdueAccounts
                : item.id === 'inventario'
                  ? badges.lowStock
                  : 0;
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                className={`nav-btn ${section === item.id ? 'active' : ''}`}
                onClick={() => handleNavClick(item.id)}
              >
                <Icon size={18} />
                <span>{tr(lang, item.labelEn, item.labelEs)}</span>
                {badgeVal > 0 && <span className="nav-badge">{badgeVal}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {store.user ? (
            <>
              <button
                type="button"
                className="user-chip"
                onClick={() => handleNavClick('perfil')}
                title={tr(lang, 'Open profile & settings', 'Abrir perfil y configuración')}
              >
                <div className="user-avatar">
                  {store.user.photoURL ? (
                    <img src={store.user.photoURL} alt={store.user.displayName || 'User'} />
                  ) : (
                    (store.user.displayName || store.user.email || 'T')[0].toUpperCase()
                  )}
                </div>
                <div className="user-meta">
                  <div className="user-name">
                    {store.user.displayName || tr(lang, 'Owner', 'Propietario')}
                  </div>
                  <div className="user-email">
                    {store.isSuperAdmin
                      ? 'Super Admin'
                      : store.userRole === 'co_owner'
                        ? tr(lang, 'Co-Owner', 'Copropietario')
                        : store.userRole === 'partner'
                          ? tr(lang, 'Partner', 'Socio')
                          : store.userRole === 'viewer'
                            ? tr(lang, 'Read-only', 'Solo lectura')
                            : store.user.email}
                  </div>
                </div>
              </button>
              <button
                id="btn-sign-out"
                className="btn btn-secondary btn-sm"
                style={{ width: '100%' }}
                onClick={store.handleSignOut}
              >
                <LogOut size={15} /> {tr(lang, 'Sign out', 'Cerrar sesión')}
              </button>
            </>
          ) : (
            <button
              id="btn-sign-in-sidebar"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={store.authBusy}
              onClick={store.handleSignIn}
            >
              <LogIn size={16} />
              {store.authBusy
                ? tr(lang, 'Connecting…', 'Conectando…')
                : tr(lang, 'Sign in with Google', 'Iniciar sesión con Google')}
            </button>
          )}
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            {sidebarCollapsed && (
              <button
                id="btn-sidebar-expand"
                type="button"
                className="topbar-toggle-btn desktop-only"
                title={tr(lang, 'Expand menu', 'Mostrar menú')}
                aria-label={tr(lang, 'Expand menu', 'Mostrar menú')}
                onClick={() => setSidebarCollapsed(false)}
              >
                <PanelLeftOpen size={19} />
              </button>
            )}
            <button
              id="btn-mobile-menu"
              type="button"
              className="topbar-toggle-btn mobile-only"
              aria-label={tr(lang, 'Open menu', 'Abrir menú')}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={19} />
            </button>
            <h1 className="page-title">{tr(lang, activeNav.titleEn, activeNav.titleEs)}</h1>
          </div>

          <div className="topbar-right">
            {section !== 'perfil' && section !== 'admin' && (
              <div className="month-picker" aria-label={tr(lang, 'Month selector', 'Selector de mes')}>
                <button
                  title={tr(lang, 'Previous month', 'Mes anterior')}
                  onClick={() =>
                    setMonthKey((prev) =>
                      prev === 'all'
                        ? shiftMonthKey(currentMonthKey(timezone), -1)
                        : shiftMonthKey(prev, -1)
                    )
                  }
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="month-label">{formatMonthLabel(monthKey, lang)}</span>
                <button
                  title={tr(lang, 'Next month', 'Mes siguiente')}
                  onClick={() =>
                    setMonthKey((prev) =>
                      prev === 'all'
                        ? shiftMonthKey(currentMonthKey(timezone), 1)
                        : shiftMonthKey(prev, 1)
                    )
                  }
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  style={{
                    borderLeft: '1px solid var(--border-subtle)',
                    borderRadius: '0 6px 6px 0',
                    paddingLeft: 10,
                    paddingRight: 10,
                    color: monthKey === 'all' ? 'var(--tomato)' : 'var(--ink-secondary)',
                    fontWeight: monthKey === 'all' ? 700 : 500,
                  }}
                  onClick={() =>
                    setMonthKey((prev) => (prev === 'all' ? currentMonthKey(timezone) : 'all'))
                  }
                >
                  {monthKey === 'all'
                    ? tr(lang, 'This month', 'Mes actual')
                    : tr(lang, 'All', 'Todo')}
                </button>
              </div>
            )}

            <button
              id="btn-toggle-amounts"
              type="button"
              className={`btn btn-sm ${hideAmounts ? 'btn-privacy-active' : 'btn-secondary'}`}
              aria-pressed={hideAmounts}
              title={
                hideAmounts
                  ? tr(lang, 'Show monetary values', 'Mostrar montos')
                  : tr(lang, 'Hide monetary values', 'Ocultar montos')
              }
              onClick={() => setHideAmounts((prev) => !prev)}
            >
              {hideAmounts ? <EyeOff size={15} /> : <Eye size={15} />}
              <span>
                {hideAmounts
                  ? tr(lang, 'Hidden', 'Ocultos')
                  : tr(lang, 'Hide $', 'Ocultar $')}
              </span>
            </button>

            {store.canEdit && section !== 'admin' && (
              <button
                id="btn-quick-transaction"
                className="btn btn-primary"
                onClick={() => openQuickTx('income')}
              >
                <Plus size={16} /> {tr(lang, 'Transaction', 'Movimiento')}
              </button>
            )}
          </div>
        </header>

        <main className="content-body">
          {store.userRole === 'viewer' && section !== 'admin' && (
            <div className="banner demo" data-testid="viewer-readonly-banner">
              <div className="banner-copy">
                <div>
                  <strong>{tr(lang, 'Read-only access.', 'Acceso de solo lectura.')}</strong>{' '}
                  {tr(
                    lang,
                    'You can view all financial dashboards, ledgers, and export reports. Ask the store owner if you need editing permissions.',
                    'Puedes consultar todos los tableros, movimientos y exportar reportes. Pide al propietario de la tienda si necesitas permisos de edición.'
                  )}
                </div>
              </div>
            </div>
          )}

          {store.inviteNotice && (
            <div className="banner error" role="alert">
              <div className="banner-copy">{store.inviteNotice}</div>
            </div>
          )}

          {store.authNotice && (
            <div className="banner error" role="alert">
              <div className="banner-copy">{store.authNotice.message}</div>
              {store.authNotice.needsStandaloneBrowser && (
                <div className="banner-actions">
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <ExternalLink size={14} />{' '}
                    {tr(lang, 'Open in Browser to Sign In', 'Abrir en navegador para iniciar sesión')}
                  </a>
                </div>
              )}
            </div>
          )}

          {store.storeError && (
            <div className="banner error" role="alert">
              <div className="banner-copy">{store.storeError}</div>
            </div>
          )}

          {section === 'admin' && store.isSuperAdmin && (
            <AdminDashboardView
              lang={lang}
              timezone={timezone}
              currentStoreId={store.activeStoreId}
              metrics={store.adminMetrics}
              loading={store.adminLoading}
              deletingStore={store.deletingStore}
              error={store.adminError}
              onRefresh={store.refreshAdminMetrics}
              onDeleteStore={store.deleteStore}
            />
          )}

          {section === 'resumen' && (
            <OverviewView
              lang={lang}
              timezone={timezone}
              hideAmounts={hideAmounts}
              monthKey={monthKey}
              storeName={store.effectiveStoreName}
              storeLogoUrl={store.storeLogoUrl}
              transactions={store.transactions}
              accounts={store.accounts}
              products={store.products}
              payroll={store.payroll}
              isDemoMode={store.isDemoMode}
              hasAnyRealData={store.hasAnyRealData}
              seeding={store.seeding}
              onSeedStore={store.seedMyStore}
              onNavigate={setSection}
              onQuickTransaction={openQuickTx}
            />
          )}

          {section === 'caja' && (
            <CashFlowView
              lang={lang}
              hideAmounts={hideAmounts}
              monthKey={monthKey}
              transactions={store.transactions}
              onAdd={openQuickTx}
              onEdit={openEditTx}
              onDelete={store.deleteTransaction}
            />
          )}

          {section === 'cuentas' && (
            <AccountsView
              lang={lang}
              timezone={timezone}
              hideAmounts={hideAmounts}
              accounts={store.accounts}
              contacts={store.contacts}
              onSaveAccount={store.saveAccount}
              onRecordPayment={store.recordAccountPayment}
              onDeleteAccount={store.deleteAccount}
            />
          )}

          {section === 'directorio' && (
            <DirectoryDocsView
              lang={lang}
              timezone={timezone}
              hideAmounts={hideAmounts}
              storeName={store.effectiveStoreName}
              storeLogoUrl={store.storeLogoUrl}
              contacts={store.contacts}
              documents={store.documents}
              products={store.products}
              onSaveContact={store.saveContact}
              onDeleteContact={store.deleteContact}
              onSaveDocument={store.saveDocument}
              onUpdateDocumentStatus={store.updateDocumentStatus}
              onDeleteDocument={store.deleteDocument}
            />
          )}

          {section === 'inventario' && (
            <InventoryView
              lang={lang}
              hideAmounts={hideAmounts}
              products={store.products}
              contacts={store.contacts}
              onSaveProduct={store.saveProduct}
              onAdjustStock={store.adjustProductStock}
              onDeleteProduct={store.deleteProduct}
            />
          )}

          {section === 'nomina' && (
            <PayrollView
              lang={lang}
              timezone={timezone}
              hideAmounts={hideAmounts}
              monthKey={monthKey}
              employees={store.employees}
              payroll={store.payroll}
              onSaveEmployee={store.saveEmployee}
              onDeleteEmployee={store.deleteEmployee}
              onSavePayroll={store.savePayrollEntry}
              onMarkPaid={store.markPayrollPaid}
              onDeletePayroll={store.deletePayrollEntry}
            />
          )}

          {section === 'reportes' && (
            <ReportsView
              lang={lang}
              hideAmounts={hideAmounts}
              monthKey={monthKey}
              transactions={store.transactions}
              accounts={store.accounts}
              products={store.products}
              payroll={store.payroll}
            />
          )}

          {section === 'perfil' && (
            <ProfileView
              user={store.user}
              authBusy={store.authBusy}
              hideAmounts={hideAmounts}
              userRole={store.userRole}
              isPrimaryOwner={store.isPrimaryOwner}
              isSuperAdmin={store.isSuperAdmin}
              effectiveStoreName={store.effectiveStoreName}
              storeLogoUrl={store.storeLogoUrl}
              logoBusy={store.logoBusy}
              logoError={store.logoError}
              teamMembers={store.teamMembers}
              teamInvites={store.teamInvites}
              teamBusy={store.teamBusy}
              teamError={store.teamError}
              profile={store.profile}
              syntheticBreakdown={store.syntheticBreakdown}
              seeding={store.seeding}
              purgingSynthetic={store.purgingSynthetic}
              deletingStore={store.deletingStore}
              onSignIn={store.handleSignIn}
              onSignOut={store.handleSignOut}
              onPreviewChange={store.setPreviewPreferences}
              onSaveProfile={store.saveProfile}
              onUploadLogo={store.uploadStoreLogo}
              onRemoveLogo={store.removeStoreLogo}
              onRefreshTeam={store.refreshTeam}
              onCreateInvite={store.createStoreInvite}
              onRevokeInvite={store.revokeStoreInvite}
              onUpdateMemberRole={store.updateMemberRole}
              onRemoveMember={store.removeStoreMember}
              onSeedStore={store.seedMyStore}
              onDeleteSynthetic={store.deleteAllSyntheticData}
              onDeleteStore={() => store.deleteStore()}
            />
          )}
        </main>
      </div>

      <TransactionModal
        lang={lang}
        timezone={timezone}
        open={txModalOpen}
        defaultType={txDefaultType}
        editing={editingTx}
        contacts={store.contacts}
        onClose={() => setTxModalOpen(false)}
        onSave={store.saveTransaction}
      />

      {store.toastMessage && (
        <div className="toast" role="status">
          {store.toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
