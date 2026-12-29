import React from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  ExternalLink,
  Globe,
  Lock,
  LogIn,
  Package,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { type AuthNotice } from '../hooks/useTomatoStore';
import { tr } from '../i18n';
import { type AppLanguage } from '../types';

interface LoginWallViewProps {
  lang: AppLanguage;
  authBusy: boolean;
  authNotice: AuthNotice | null;
  hasPendingInvite?: boolean;
  embedded: boolean;
  standaloneUrl: string;
  onLanguageChange: (lang: AppLanguage) => void;
  onSignIn: () => void;
}

export const LoginWallView: React.FC<LoginWallViewProps> = ({
  lang,
  authBusy,
  authNotice,
  hasPendingInvite = false,
  embedded,
  standaloneUrl,
  onLanguageChange,
  onSignIn,
}) => {
  const highlights = [
    {
      icon: ArrowLeftRight,
      title: tr(lang, 'Daily Cash Flow', 'Flujo de caja diario'),
      desc: tr(
        lang,
        'Track income, expenses, payment methods, and monthly profit margins in MXN.',
        'Registra ingresos, gastos, métodos de pago y márgenes mensuales en MXN.'
      ),
    },
    {
      icon: Users,
      title: tr(lang, 'Clients, Quotes & Accounts', 'Clientes, notas y cuentas'),
      desc: tr(
        lang,
        'Manage receivables, payables, contacts, and printable invoices with IVA.',
        'Controla cuentas por cobrar/pagar, contactos y notas imprimibles con IVA.'
      ),
    },
    {
      icon: Package,
      title: tr(lang, 'Inventory & Payroll', 'Inventario y nómina'),
      desc: tr(
        lang,
        'Monitor product stock alerts, unit margins, staff rosters, and payroll runs.',
        'Monitorea alertas de stock, márgenes, empleados y pagos de nómina.'
      ),
    },
    {
      icon: BarChart3,
      title: tr(lang, 'Exportable Monthly Reports', 'Reportes mensuales exportables'),
      desc: tr(
        lang,
        'Review category breakdowns and export clean CSV or printable PDF summaries.',
        'Consulta desgloses por categoría y exporta resúmenes en CSV o PDF.'
      ),
    },
  ];

  return (
    <div id="login-wall" className="login-wall-shell">
      <div className="login-wall-topbar">
        <div className="login-wall-brand-mini">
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
          <div>
            <div className="brand-title">Tomato</div>
            <span className="brand-subtitle">
              {tr(lang, 'Finance & Admin · MXN', 'Finanzas y admón · MXN')}
            </span>
          </div>
        </div>

        <div className="segmented" role="group" aria-label={tr(lang, 'Language', 'Idioma')}>
          <button
            id="login-lang-en"
            type="button"
            className={lang === 'en' ? 'active' : ''}
            onClick={() => onLanguageChange('en')}
          >
            <Globe size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            EN
          </button>
          <button
            id="login-lang-es"
            type="button"
            className={lang === 'es' ? 'active' : ''}
            onClick={() => onLanguageChange('es')}
          >
            ES
          </button>
        </div>
      </div>

      <main className="login-wall-main">
        <div className="login-wall-card">
          <section className="login-wall-pitch">
            <div className="login-wall-badge">
              <Lock size={13} />
              <span>{tr(lang, 'Private Store Workspace', 'Espacio privado de tienda')}</span>
            </div>

            <h1 className="login-wall-heading">
              {tr(
                lang,
                'Your retail finances, organized and private.',
                'Las finanzas de tu tienda, claras y privadas.'
              )}
            </h1>

            <p className="login-wall-copy">
              {tr(
                lang,
                'Sign in with your Google account to open your store ledger. No store records or editing tools are exposed before authentication.',
                'Inicia sesión con tu cuenta de Google para abrir el panel de tu tienda. Ningún registro ni herramienta de edición queda expuesto antes de autenticarte.'
              )}
            </p>

            <div className="login-wall-features">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="login-wall-feature">
                    <div className="login-wall-feature-icon">
                      <Icon size={17} />
                    </div>
                    <div>
                      <div className="login-wall-feature-title">{item.title}</div>
                      <div className="login-wall-feature-desc">{item.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="login-wall-auth-panel" aria-label={tr(lang, 'Sign in', 'Iniciar sesión')}>
            <div className="login-wall-auth-inner">
              <div className="login-wall-emblem" aria-hidden="true">
                <svg width="34" height="34" viewBox="0 0 64 64" fill="none">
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

              <h2 className="login-wall-auth-title">
                {tr(lang, 'Sign in to continue', 'Inicia sesión para continuar')}
              </h2>
              <p className="login-wall-auth-sub">
                {tr(
                  lang,
                  'Each Google account gets its own isolated retail workspace.',
                  'Cada cuenta de Google cuenta con su propio espacio aislado.'
                )}
              </p>

              {hasPendingInvite && (
                <div
                  className="banner demo"
                  style={{ width: '100%', textAlign: 'left', padding: '10px 12px' }}
                  data-testid="login-wall-invite-banner"
                >
                  <div className="banner-copy" style={{ fontSize: '0.84rem' }}>
                    {tr(
                      lang,
                      'You have a store invitation waiting. Sign in with your invited Google email to accept access.',
                      'Tienes una invitación a una tienda pendiente. Inicia sesión con tu correo de Google invitado para aceptarla.'
                    )}
                  </div>
                </div>
              )}

              {authNotice && (
                <div className="banner error" role="alert" style={{ width: '100%', textAlign: 'left' }}>
                  <div className="banner-copy" style={{ fontSize: '0.84rem' }}>
                    {authNotice.message}
                  </div>
                </div>
              )}

              <button
                id="btn-login-wall-signin"
                type="button"
                className="btn btn-primary login-wall-cta"
                disabled={authBusy}
                onClick={onSignIn}
              >
                <LogIn size={18} />
                {authBusy
                  ? tr(lang, 'Connecting to Google…', 'Conectando con Google…')
                  : tr(lang, 'Sign in with Google', 'Iniciar sesión con Google')}
              </button>

              {(embedded || authNotice?.needsStandaloneBrowser) && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary login-wall-cta"
                >
                  <ExternalLink size={15} />
                  {tr(lang, 'Open in Browser to Sign In', 'Abrir en navegador para iniciar sesión')}
                </a>
              )}

              <div className="login-wall-trust">
                <ShieldCheck size={15} color="var(--sage)" />
                <span>
                  {tr(
                    lang,
                    'Protected by Google Sign-In, per-owner access isolation, and encryption in transit & at rest.',
                    'Protegido con inicio de sesión de Google, aislamiento por propietario y cifrado en tránsito y en reposo.'
                  )}
                </span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
