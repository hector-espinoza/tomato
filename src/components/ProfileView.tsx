import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Globe,
  ImagePlus,
  Link2,
  LogIn,
  LogOut,
  Minus,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Type,
  UserPlus,
  Users,
} from 'lucide-react';
import { getBrowserTimezone, tr } from '../i18n';
import { type SyntheticBreakdown } from '../hooks/useTomatoStore';
import {
  COMMON_TIMEZONES,
  FONT_SIZE_ORDER,
  type AppLanguage,
  type AssignableRole,
  type FontSizeMode,
  type StoreInvite,
  type StoreMember,
  type StoreRole,
  type ThemeMode,
  type UserProfile,
} from '../types';
import { formatMXN } from '../utils/format';

interface ProfileViewProps {
  user: User | null;
  authBusy: boolean;
  hideAmounts: boolean;
  userRole: StoreRole;
  isPrimaryOwner: boolean;
  isSuperAdmin: boolean;
  effectiveStoreName: string;
  storeLogoUrl: string | null;
  logoBusy: boolean;
  logoError: string | null;
  teamMembers: StoreMember[];
  teamInvites: StoreInvite[];
  teamBusy: boolean;
  teamError: string | null;
  profile: Omit<UserProfile, 'ownerId' | 'updatedAt'>;
  syntheticBreakdown: SyntheticBreakdown;
  seeding: boolean;
  purgingSynthetic: boolean;
  deletingStore: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onPreviewChange: (patch: Partial<Omit<UserProfile, 'ownerId' | 'updatedAt'>>) => void;
  onSaveProfile: (next: {
    storeName: string;
    theme: ThemeMode;
    language: AppLanguage;
    timezone: string;
    fontSize: FontSizeMode;
  }) => Promise<boolean>;
  onUploadLogo: (file: File) => Promise<boolean>;
  onRemoveLogo: () => Promise<boolean>;
  onRefreshTeam: () => Promise<void>;
  onCreateInvite: (email: string, role: AssignableRole) => Promise<StoreInvite | null>;
  onRevokeInvite: (token: string) => Promise<boolean>;
  onUpdateMemberRole: (memberUid: string, role: AssignableRole) => Promise<boolean>;
  onRemoveMember: (memberUid: string) => Promise<boolean>;
  onSeedStore: () => Promise<boolean>;
  onDeleteSynthetic: () => Promise<number>;
  onDeleteStore: () => Promise<boolean>;
}

function getFontSizeLabel(size: FontSizeMode, lang: AppLanguage): string {
  const en: Record<FontSizeMode, string> = {
    small: 'Small',
    normal: 'Normal',
    large: 'Large',
    xlarge: 'Extra Large',
  };
  const es: Record<FontSizeMode, string> = {
    small: 'Pequeño',
    normal: 'Normal',
    large: 'Grande',
    xlarge: 'Muy grande',
  };
  return (lang === 'es' ? es : en)[size];
}

function getRoleDisplayLabel(role: StoreRole, lang: AppLanguage): string {
  if (role === 'owner') return tr(lang, 'Store Owner', 'Propietario');
  if (role === 'co_owner') return tr(lang, 'Co-Owner', 'Copropietario');
  if (role === 'partner') return tr(lang, 'Partner (Editor)', 'Socio (Editor)');
  return tr(lang, 'Read-only Viewer', 'Solo lectura');
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  authBusy,
  hideAmounts,
  userRole,
  isPrimaryOwner,
  isSuperAdmin,
  effectiveStoreName,
  storeLogoUrl,
  logoBusy,
  logoError,
  teamMembers,
  teamInvites,
  teamBusy,
  teamError,
  profile,
  syntheticBreakdown,
  seeding,
  purgingSynthetic,
  deletingStore,
  onSignIn,
  onSignOut,
  onPreviewChange,
  onSaveProfile,
  onUploadLogo,
  onRemoveLogo,
  onRefreshTeam,
  onCreateInvite,
  onRevokeInvite,
  onUpdateMemberRole,
  onRemoveMember,
  onSeedStore,
  onDeleteSynthetic,
  onDeleteStore,
}) => {
  const lang = profile.language;
  const isOwner = userRole === 'owner' || userRole === 'co_owner';
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [storeName, setStoreName] = useState(effectiveStoreName || profile.storeName || '');
  const [theme, setTheme] = useState<ThemeMode>(profile.theme);
  const [language, setLanguage] = useState<AppLanguage>(profile.language);
  const [timezone, setTimezone] = useState<string>(profile.timezone);
  const [fontSize, setFontSize] = useState<FontSizeMode>(profile.fontSize);
  const [saving, setSaving] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AssignableRole>('partner');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deleteStoreModalOpen, setDeleteStoreModalOpen] = useState(false);
  const [deleteStoreInput, setDeleteStoreInput] = useState('');

  useEffect(() => {
    setStoreName(effectiveStoreName || profile.storeName || '');
    setTheme(profile.theme);
    setLanguage(profile.language);
    setTimezone(profile.timezone);
    setFontSize(profile.fontSize);
  }, [profile, effectiveStoreName]);

  useEffect(() => {
    if (user) {
      void onRefreshTeam();
    }
  }, [user, onRefreshTeam]);

  const timezoneOptions = useMemo(() => {
    const exists = COMMON_TIMEZONES.some((tz) => tz.value === timezone);
    if (exists || !timezone) return COMMON_TIMEZONES;
    return [{ value: timezone, label: `${timezone} (Custom)` }, ...COMMON_TIMEZONES];
  }, [timezone]);

  const currentTimePreview = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(language === 'es' ? 'es-MX' : 'en-US', {
        timeZone: timezone,
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date());
    } catch {
      return '—';
    }
  }, [timezone, language]);

  const fontIndex = FONT_SIZE_ORDER.indexOf(fontSize);
  const canDecreaseFont = fontIndex > 0;
  const canIncreaseFont = fontIndex < FONT_SIZE_ORDER.length - 1;

  const handleThemePick = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    onPreviewChange({ theme: nextTheme });
  };

  const handleLanguagePick = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    onPreviewChange({ language: nextLang });
  };

  const handleTimezoneChange = (nextTz: string) => {
    setTimezone(nextTz);
    onPreviewChange({ timezone: nextTz });
  };

  const handleFontSizePick = (nextSize: FontSizeMode) => {
    setFontSize(nextSize);
    onPreviewChange({ fontSize: nextSize });
  };

  const handleStepFontSize = (delta: -1 | 1) => {
    const nextIdx = Math.min(FONT_SIZE_ORDER.length - 1, Math.max(0, fontIndex + delta));
    handleFontSizePick(FONT_SIZE_ORDER[nextIdx]);
  };

  const handleDetectTimezone = () => {
    const detected = getBrowserTimezone();
    handleTimezoneChange(detected);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onUploadLogo(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile({ storeName, theme, language, timezone, fontSize });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const created = await onCreateInvite(inviteEmail.trim(), inviteRole);
    if (created) {
      setInviteEmail('');
    }
  };

  const handleCopyInviteLink = async (inv: StoreInvite) => {
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${inv.invitePath}`
        : inv.invitePath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedToken(inv.token);
      window.setTimeout(() => {
        setCopiedToken((prev) => (prev === inv.token ? null : prev));
      }, 2400);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const confirmKeyword = lang === 'es' ? 'ELIMINAR' : 'DELETE';
  const deleteStoreKeyword = lang === 'es' ? 'ELIMINAR TIENDA' : 'DELETE STORE';

  const handleConfirmPurge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmInput.trim().toUpperCase() !== confirmKeyword) return;
    await onDeleteSynthetic();
    setConfirmInput('');
    setConfirmModalOpen(false);
  };

  const handleConfirmDeleteStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteStoreInput.trim().toUpperCase() !== deleteStoreKeyword) return;
    const ok = await onDeleteStore();
    if (ok) {
      setDeleteStoreInput('');
      setDeleteStoreModalOpen(false);
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{tr(lang, 'Account', 'Cuenta')}</h2>
            <div className="panel-subtitle">
              {tr(
                lang,
                'Your Google account keeps your store records private and synced across devices.',
                'Tu cuenta de Google mantiene los registros de tu tienda privados y sincronizados en todos tus dispositivos.'
              )}
            </div>
          </div>
          {user ? (
            <button className="btn btn-secondary btn-sm" onClick={onSignOut}>
              <LogOut size={15} /> {tr(lang, 'Sign out', 'Cerrar sesión')}
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" disabled={authBusy} onClick={onSignIn}>
              <LogIn size={15} />{' '}
              {authBusy
                ? tr(lang, 'Connecting…', 'Conectando…')
                : tr(lang, 'Sign in with Google', 'Iniciar sesión con Google')}
            </button>
          )}
        </div>
        <div className="panel-body">
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div className="user-avatar" style={{ width: 48, height: 48, fontSize: '1.1rem' }}>
                {user.photoURL ? (
                  <img src={user.photoURL} alt={user.displayName || 'User'} />
                ) : (
                  (user.displayName || user.email || 'T')[0].toUpperCase()
                )}
              </div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>{user.displayName || tr(lang, 'Store Owner', 'Propietario')}</span>
                  <span
                    className={`pill ${
                      userRole === 'owner'
                        ? 'pill-neutral'
                        : userRole === 'partner'
                          ? 'pill-sage'
                          : 'pill-amber'
                    }`}
                  >
                    {getRoleDisplayLabel(userRole, lang)}
                  </span>
                  {isSuperAdmin && (
                    <span className="pill pill-crimson" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Shield size={11} /> Super Admin
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>{user.email}</div>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
              {tr(
                lang,
                'Sign in with Google to save your preferences.',
                'Inicia sesión con Google para guardar tus preferencias.'
              )}
            </div>
          )}
        </div>
      </div>

      <form className="panel" onSubmit={handleSubmit}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {tr(lang, 'Store & Display Preferences', 'Preferencias de tienda y pantalla')}
            </h2>
            <div className="panel-subtitle">
              {tr(
                lang,
                'Customize store branding, appearance, text size, language, and timezone.',
                'Personaliza la marca de tu tienda, apariencia, tamaño de letra, idioma y zona horaria.'
              )}
            </div>
          </div>
          <button id="btn-save-profile" type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            <Save size={15} />{' '}
            {saving
              ? tr(lang, 'Saving…', 'Guardando…')
              : tr(lang, 'Save settings', 'Guardar configuración')}
          </button>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="profile-store-name">
                {tr(lang, 'Store / Business Name (optional)', 'Nombre de la tienda o negocio (opcional)')}
              </label>
              <input
                id="profile-store-name"
                type="text"
                maxLength={120}
                disabled={!isOwner}
                placeholder={tr(lang, 'e.g. Abarrotes La Esperanza', 'Ej. Abarrotes La Esperanza')}
                value={storeName}
                onChange={(e) => {
                  setStoreName(e.target.value);
                  onPreviewChange({ storeName: e.target.value });
                }}
              />
              {!isOwner && (
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  {tr(lang, 'Managed by the store owner.', 'Administrado por el propietario de la tienda.')}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="input-store-logo">
                {tr(lang, 'Store Logo (optional)', 'Logotipo de la tienda (opcional)')}
              </label>
              <div className="logo-upload-row">
                <div className="logo-preview-tile">
                  {storeLogoUrl ? (
                    <img src={storeLogoUrl} alt={storeName || 'Store logo'} />
                  ) : (
                    <ImagePlus size={22} color="var(--ink-muted)" />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 160 }}>
                  <div className="toolbar-group">
                    <input
                      ref={logoInputRef}
                      id="input-store-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      style={{ display: 'none' }}
                      disabled={!isOwner}
                      onChange={handleLogoFileChange}
                    />
                    <button
                      id="btn-upload-logo"
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={logoBusy || !isOwner}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <ImagePlus size={14} />{' '}
                      {logoBusy
                        ? tr(lang, 'Uploading…', 'Subiendo…')
                        : storeLogoUrl
                          ? tr(lang, 'Change logo', 'Cambiar logo')
                          : tr(lang, 'Upload logo', 'Subir logo')}
                    </button>
                    {storeLogoUrl && isOwner && (
                      <button
                        id="btn-remove-logo"
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        disabled={logoBusy}
                        onClick={onRemoveLogo}
                      >
                        <Trash2 size={14} /> {tr(lang, 'Remove', 'Quitar')}
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    {isOwner
                      ? tr(
                          lang,
                          'PNG, JPEG, WebP, or GIF · Max 1 MB (server-validated)',
                          'PNG, JPEG, WebP o GIF · Máx. 1 MB (validado en servidor)'
                        )
                      : tr(lang, 'Only the store owner can update the logo.', 'Solo el propietario puede cambiar el logotipo.')}
                  </div>
                </div>
              </div>
              {logoError && (
                <div role="alert" style={{ fontSize: '0.82rem', color: 'var(--crimson)', marginTop: 4 }}>
                  {logoError}
                </div>
              )}
            </div>
          </div>

          <div className="field">
            <label>{tr(lang, 'Color Theme', 'Tema de color')}</label>
            <div className="theme-grid" role="radiogroup" aria-label={tr(lang, 'Color Theme', 'Tema de color')}>
              <button
                id="theme-system"
                type="button"
                className={`theme-card ${theme === 'system' ? 'active' : ''}`}
                onClick={() => handleThemePick('system')}
              >
                <Monitor size={18} />
                <div>
                  <div className="theme-card-title">{tr(lang, 'System', 'Sistema')}</div>
                  <div className="theme-card-sub">
                    {tr(lang, 'Match device setting', 'Según tu dispositivo')}
                  </div>
                </div>
              </button>

              <button
                id="theme-light"
                type="button"
                className={`theme-card ${theme === 'light' ? 'active' : ''}`}
                onClick={() => handleThemePick('light')}
              >
                <Sun size={18} />
                <div>
                  <div className="theme-card-title">{tr(lang, 'Light', 'Claro')}</div>
                  <div className="theme-card-sub">
                    {tr(lang, 'Warm paper ledger', 'Papel cálido diurno')}
                  </div>
                </div>
              </button>

              <button
                id="theme-dark"
                type="button"
                className={`theme-card ${theme === 'dark' ? 'active' : ''}`}
                onClick={() => handleThemePick('dark')}
              >
                <Moon size={18} />
                <div>
                  <div className="theme-card-title">{tr(lang, 'Dark', 'Oscuro')}</div>
                  <div className="theme-card-sub">
                    {tr(lang, 'Low-glare warm espresso', 'Tono oscuro descansado')}
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="field">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Type size={14} /> {tr(lang, 'Font Size', 'Tamaño de letra')}
            </label>
            <div className="font-size-bar">
              <button
                id="btn-font-decrease"
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label={tr(lang, 'Decrease font size', 'Reducir tamaño de letra')}
                disabled={!canDecreaseFont}
                onClick={() => handleStepFontSize(-1)}
              >
                <Minus size={14} /> A−
              </button>

              <div
                className="font-size-presets"
                role="radiogroup"
                aria-label={tr(lang, 'Font Size', 'Tamaño de letra')}
              >
                {FONT_SIZE_ORDER.map((sizeOpt) => (
                  <button
                    key={sizeOpt}
                    id={`font-size-${sizeOpt}`}
                    type="button"
                    role="radio"
                    aria-checked={fontSize === sizeOpt}
                    className={fontSize === sizeOpt ? 'active' : ''}
                    onClick={() => handleFontSizePick(sizeOpt)}
                  >
                    {getFontSizeLabel(sizeOpt, lang)}
                  </button>
                ))}
              </div>

              <button
                id="btn-font-increase"
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label={tr(lang, 'Increase font size', 'Aumentar tamaño de letra')}
                disabled={!canIncreaseFont}
                onClick={() => handleStepFontSize(1)}
              >
                <Plus size={14} /> A+
              </button>
            </div>

            <div className="font-preview-box" data-testid="font-size-preview">
              <span>
                {tr(lang, 'Preview:', 'Vista previa:')}{' '}
                <strong>{getFontSizeLabel(fontSize, lang)}</strong> —{' '}
                {tr(lang, 'Daily counter sales', 'Ventas mostrador del día')}
              </span>
              <span className="mono" style={{ fontWeight: 700, color: 'var(--sage)' }}>
                +{formatMXN(6480, hideAmounts)}
              </span>
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="profile-language" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Globe size={14} /> {tr(lang, 'Language', 'Idioma')}
              </label>
              <select
                id="profile-language"
                value={language}
                onChange={(e) => handleLanguagePick(e.target.value as AppLanguage)}
              >
                <option value="en">English (Default)</option>
                <option value="es">Español (México)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="profile-timezone" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Clock size={14} /> {tr(lang, 'Timezone', 'Zona horaria')}
              </label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  id="profile-timezone"
                  value={timezone}
                  onChange={(e) => handleTimezoneChange(e.target.value)}
                  style={{ flex: '1 1 200px', minWidth: 0 }}
                >
                  {timezoneOptions.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleDetectTimezone}
                >
                  {tr(lang, 'Auto-detect', 'Detectar')}
                </button>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                {tr(lang, 'Current local time:', 'Hora local actual:')}{' '}
                <strong className="mono">{currentTimePreview}</strong>
              </div>
            </div>
          </div>
        </div>
      </form>

      <div className="panel" id="team-access-panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={18} color="var(--tomato)" />
            <div>
              <h2 className="panel-title">
                {tr(lang, 'Team & Store Access', 'Equipo y acceso a la tienda')}
              </h2>
              <div className="panel-subtitle">
                {isOwner
                  ? tr(
                      lang,
                      'Invite co-owners, partners, or read-only viewers with a one-time link, change roles anytime, or revoke access immediately.',
                      'Invita copropietarios, socios o usuarios de solo lectura con un enlace único, cambia sus roles en cualquier momento o revoca el acceso al instante.'
                    )
                  : tr(
                      lang,
                      'Users who currently have access to this store workspace.',
                      'Usuarios que actualmente tienen acceso a esta tienda.'
                    )}
              </div>
            </div>
          </div>
          {user && (
            <button
              id="btn-refresh-team"
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={teamBusy}
              onClick={() => void onRefreshTeam()}
            >
              <RefreshCw size={14} />{' '}
              {teamBusy ? tr(lang, 'Refreshing…', 'Actualizando…') : tr(lang, 'Refresh', 'Actualizar')}
            </button>
          )}
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {teamError && (
            <div className="banner error" role="alert">
              <div className="banner-copy">{teamError}</div>
            </div>
          )}

          {isOwner && (
            <form
              onSubmit={handleCreateInviteSubmit}
              className="subtle-box"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div style={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <UserPlus size={15} color="var(--tomato)" />
                {tr(lang, 'Invite a Co-Owner, Partner, or Viewer', 'Invitar a un copropietario, socio o lector')}
              </div>
              <div className="invite-form-row">
                <input
                  id="invite-email-input"
                  type="email"
                  required
                  maxLength={160}
                  placeholder={tr(lang, 'partner@gmail.com', 'socio@gmail.com')}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
                <select
                  id="invite-role-select"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AssignableRole)}
                  aria-label={tr(lang, 'Initial role', 'Rol inicial')}
                >
                  <option value="co_owner">
                    {tr(lang, 'Co-Owner (Full store access)', 'Copropietario (Acceso total)')}
                  </option>
                  <option value="partner">
                    {tr(lang, 'Partner (Edit operations)', 'Socio (Editar operaciones)')}
                  </option>
                  <option value="viewer">
                    {tr(lang, 'Viewer (Read-only)', 'Solo lectura (Ver reportes)')}
                  </option>
                </select>
                <button
                  id="btn-create-invite"
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={teamBusy || !inviteEmail.trim()}
                >
                  <Link2 size={14} /> {tr(lang, 'Generate invite link', 'Generar enlace')}
                </button>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                {tr(
                  lang,
                  'The link works once for 7 days and only for the exact Google email entered above. Co-Owners have full store access (the primary owner can never be removed); Partners edit daily operations; Viewers are read-only.',
                  'El enlace funciona una sola vez durante 7 días y solo para el correo de Google exacto indicado arriba. Los copropietarios tienen acceso total (el propietario principal nunca puede ser eliminado); los socios editan operaciones diarias; los lectores son de solo lectura.'
                )}
              </div>
            </form>
          )}

          {isOwner && teamInvites.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                {tr(lang, 'Pending Invitations', 'Invitaciones pendientes')} ({teamInvites.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {teamInvites.map((inv) => (
                  <div key={inv.token} className="team-row">
                    <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', wordBreak: 'break-word' }}>
                        {inv.email}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                        {getRoleDisplayLabel(inv.role, lang)} ·{' '}
                        {tr(lang, 'Expires', 'Expira')}{' '}
                        {new Date(inv.expiresAt).toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US')}
                      </div>
                    </div>
                    <div className="toolbar-group">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopyInviteLink(inv)}
                      >
                        {copiedToken === inv.token ? <Check size={14} /> : <Copy size={14} />}{' '}
                        {copiedToken === inv.token
                          ? tr(lang, 'Copied!', '¡Copiado!')
                          : tr(lang, 'Copy link', 'Copiar enlace')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        disabled={teamBusy}
                        onClick={() => onRevokeInvite(inv.token)}
                      >
                        <Trash2 size={14} /> {tr(lang, 'Revoke', 'Revocar')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
              {tr(lang, 'Active Members', 'Miembros activos')} ({teamMembers.length})
            </div>
            {teamMembers.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
                {teamBusy
                  ? tr(lang, 'Loading members…', 'Cargando miembros…')
                  : tr(lang, 'Only you currently have access to this store.', 'Solo tú tienes acceso actualmente a esta tienda.')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {teamMembers.map((member) => (
                  <div key={member.uid} className="team-row">
                    <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                        {member.displayName || member.email || member.uid}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', wordBreak: 'break-word' }}>
                        {member.email}
                        {member.lastLoginAt
                          ? ` · ${tr(lang, 'Last login:', 'Último acceso:')} ${new Date(member.lastLoginAt).toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US')}`
                          : ''}
                      </div>
                    </div>
                    <div className="toolbar-group">
                      {member.role === 'owner' || member.uid === user?.uid || !isOwner ? (
                        <span
                          className={`pill ${
                            member.role === 'owner' || member.role === 'co_owner'
                              ? 'pill-neutral'
                              : member.role === 'partner'
                                ? 'pill-sage'
                                : 'pill-amber'
                          }`}
                        >
                          {getRoleDisplayLabel(member.role, lang)}
                        </span>
                      ) : (
                        <>
                          <select
                            className="select-inline"
                            aria-label={`${tr(lang, 'Role for', 'Rol de')} ${member.email}`}
                            value={member.role}
                            disabled={teamBusy}
                            onChange={(e) =>
                              onUpdateMemberRole(member.uid, e.target.value as AssignableRole)
                            }
                          >
                            <option value="co_owner">{tr(lang, 'Co-Owner', 'Copropietario')}</option>
                            <option value="partner">{tr(lang, 'Partner', 'Socio')}</option>
                            <option value="viewer">{tr(lang, 'Read-only Viewer', 'Solo lectura')}</option>
                          </select>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            disabled={teamBusy}
                            onClick={() => onRemoveMember(member.uid)}
                          >
                            <Trash2 size={14} /> {tr(lang, 'Remove', 'Quitar')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {isOwner && (
      <div className="panel danger-panel">
        <div className="panel-header danger-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={18} color="var(--crimson)" />
            <div>
              <h2 className="panel-title" style={{ color: 'var(--crimson)' }}>
                {tr(lang, 'Danger Zone', 'Zona de peligro')}
              </h2>
              <div className="panel-subtitle">
                {isPrimaryOwner
                  ? tr(
                      lang,
                      'Clean up sample test data or permanently delete this entire store workspace.',
                      'Elimina datos de prueba o borra permanentemente toda esta tienda.'
                    )
                  : tr(
                      lang,
                      'Remove all sample records loaded for testing while keeping every real store entry intact.',
                      'Elimina todos los registros de ejemplo cargados para pruebas sin tocar tus datos reales.'
                    )}
              </div>
            </div>
          </div>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!user ? (
            <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
              {tr(
                lang,
                'Sign in with Google to inspect or clear synthetic test data stored in your account.',
                'Inicia sesión con Google para revisar o eliminar datos de prueba guardados en tu cuenta.'
              )}
            </div>
          ) : (
            <>
              <div className="synthetic-summary">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                    {syntheticBreakdown.total > 0
                      ? tr(
                          lang,
                          `${syntheticBreakdown.total} synthetic test record(s) found`,
                          `${syntheticBreakdown.total} registro(s) de prueba detectados`
                        )
                      : tr(
                          lang,
                          'No synthetic test data found in your account',
                          'No hay datos de prueba en tu cuenta'
                        )}
                  </div>
                  {syntheticBreakdown.total > 0 && (
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 4 }}>
                      {[
                        syntheticBreakdown.transactions > 0
                          ? `${syntheticBreakdown.transactions} ${tr(lang, 'transactions', 'movimientos')}`
                          : '',
                        syntheticBreakdown.accounts > 0
                          ? `${syntheticBreakdown.accounts} ${tr(lang, 'accounts', 'cuentas')}`
                          : '',
                        syntheticBreakdown.contacts > 0
                          ? `${syntheticBreakdown.contacts} ${tr(lang, 'contacts', 'contactos')}`
                          : '',
                        syntheticBreakdown.documents > 0
                          ? `${syntheticBreakdown.documents} ${tr(lang, 'quotes/invoices', 'cotizaciones/notas')}`
                          : '',
                        syntheticBreakdown.products > 0
                          ? `${syntheticBreakdown.products} ${tr(lang, 'products', 'productos')}`
                          : '',
                        syntheticBreakdown.employees > 0
                          ? `${syntheticBreakdown.employees} ${tr(lang, 'employees', 'empleados')}`
                          : '',
                        syntheticBreakdown.payroll > 0
                          ? `${syntheticBreakdown.payroll} ${tr(lang, 'payroll entries', 'pagos de nómina')}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>

                <div className="toolbar-group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={seeding || purgingSynthetic || deletingStore}
                    onClick={onSeedStore}
                  >
                    <Sparkles size={14} />{' '}
                    {seeding
                      ? tr(lang, 'Loading…', 'Cargando…')
                      : tr(lang, 'Load sample data', 'Cargar datos de ejemplo')}
                  </button>
                  <button
                    id="btn-open-purge-synthetic"
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={syntheticBreakdown.total === 0 || purgingSynthetic || deletingStore}
                    onClick={() => {
                      setConfirmInput('');
                      setConfirmModalOpen(true);
                    }}
                  >
                    <Trash2 size={14} />{' '}
                    {purgingSynthetic
                      ? tr(lang, 'Deleting…', 'Eliminando…')
                      : tr(lang, 'Delete all synthetic data', 'Eliminar datos de prueba')}
                  </button>
                </div>
              </div>

              {isPrimaryOwner && (
                <div
                  className="synthetic-summary"
                  data-testid="danger-delete-store-section"
                  style={{
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: 16,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--crimson)' }}>
                      {tr(lang, 'Delete entire store', 'Eliminar toda la tienda')}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 4 }}>
                      {tr(
                        lang,
                        'Permanently erase this store and every transaction, account, contact, invoice, inventory item, employee, payroll entry, logo, team member, and pending invite. Available only to the primary store owner.',
                        'Elimina permanentemente esta tienda y todos sus movimientos, cuentas, contactos, notas, inventario, empleados, nómina, logotipo, miembros e invitaciones. Disponible únicamente para el propietario principal.'
                      )}
                    </div>
                  </div>
                  <div className="toolbar-group">
                    <button
                      id="btn-open-delete-store"
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={deletingStore || purgingSynthetic}
                      onClick={() => {
                        setDeleteStoreInput('');
                        setDeleteStoreModalOpen(true);
                      }}
                    >
                      <Trash2 size={14} />{' '}
                      {deletingStore
                        ? tr(lang, 'Deleting store…', 'Eliminando tienda…')
                        : tr(lang, 'Delete entire store', 'Eliminar toda la tienda')}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      )}

      {confirmModalOpen && isOwner && (
        <div className="modal-backdrop" onClick={() => setConfirmModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ color: 'var(--crimson)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} />
                {tr(lang, 'Delete all synthetic test data?', '¿Eliminar todos los datos de prueba?')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmModalOpen(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleConfirmPurge}>
              <div className="modal-body">
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                  {tr(
                    lang,
                    `This will permanently delete ${syntheticBreakdown.total} synthetic test record(s) across transactions, accounts, contacts, quotes/invoices, inventory, employees, and payroll. Any real records you created yourself will NOT be deleted.`,
                    `Esto eliminará permanentemente ${syntheticBreakdown.total} registro(s) de prueba en movimientos, cuentas, contactos, cotizaciones/notas, inventario, empleados y nómina. Los registros reales que hayas creado NO se borrarán.`
                  )}
                </p>
                <div className="field">
                  <label htmlFor="confirm-delete-input">
                    {tr(
                      lang,
                      `Type ${confirmKeyword} to confirm:`,
                      `Escribe ${confirmKeyword} para confirmar:`
                    )}
                  </label>
                  <input
                    id="confirm-delete-input"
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
                  onClick={() => setConfirmModalOpen(false)}
                >
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button
                  id="btn-confirm-purge-synthetic"
                  type="submit"
                  className="btn btn-danger"
                  disabled={
                    confirmInput.trim().toUpperCase() !== confirmKeyword || purgingSynthetic
                  }
                >
                  <Trash2 size={14} />{' '}
                  {purgingSynthetic
                    ? tr(lang, 'Deleting…', 'Eliminando…')
                    : tr(lang, 'Permanently delete', 'Eliminar permanentemente')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteStoreModalOpen && isPrimaryOwner && (
        <div className="modal-backdrop" onClick={() => !deletingStore && setDeleteStoreModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ color: 'var(--crimson)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} />
                {tr(lang, 'Permanently delete entire store?', '¿Eliminar permanentemente toda la tienda?')}
              </h3>
              <button
                className="btn btn-ghost btn-sm"
                disabled={deletingStore}
                onClick={() => setDeleteStoreModalOpen(false)}
              >
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleConfirmDeleteStore}>
              <div className="modal-body">
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                  {tr(
                    lang,
                    `This action cannot be undone. All records, logo, team access, and pending invitations for "${effectiveStoreName || 'Tomato'}" will be permanently deleted and you will be signed out.`,
                    `Esta acción no se puede deshacer. Todos los registros, logotipo, accesos del equipo e invitaciones pendientes de "${effectiveStoreName || 'Tomato'}" se eliminarán permanentemente y se cerrará tu sesión.`
                  )}
                </p>
                <div className="field">
                  <label htmlFor="confirm-delete-store-input">
                    {tr(
                      lang,
                      `Type ${deleteStoreKeyword} to confirm:`,
                      `Escribe ${deleteStoreKeyword} para confirmar:`
                    )}
                  </label>
                  <input
                    id="confirm-delete-store-input"
                    type="text"
                    autoFocus
                    placeholder={deleteStoreKeyword}
                    value={deleteStoreInput}
                    onChange={(e) => setDeleteStoreInput(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={deletingStore}
                  onClick={() => setDeleteStoreModalOpen(false)}
                >
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button
                  id="btn-confirm-delete-store"
                  type="submit"
                  className="btn btn-danger"
                  disabled={
                    deleteStoreInput.trim().toUpperCase() !== deleteStoreKeyword || deletingStore
                  }
                >
                  <Trash2 size={14} />{' '}
                  {deletingStore
                    ? tr(lang, 'Deleting store…', 'Eliminando tienda…')
                    : tr(lang, 'Permanently delete store', 'Eliminar tienda permanentemente')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
