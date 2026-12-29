import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  completeRedirectSignIn,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import {
  buildRetailSeedData,
  isSyntheticAccount,
  isSyntheticContact,
  isSyntheticDocument,
  isSyntheticEmployee,
  isSyntheticPayroll,
  isSyntheticProduct,
  isSyntheticTransaction,
} from '../data/seedData';
import { getBrowserTimezone, tr } from '../i18n';
import {
  type Account,
  type AdminMetricsSummary,
  type AppLanguage,
  type AssignableRole,
  type BusinessDocument,
  type Contact,
  type DocStatus,
  type Employee,
  type FontSizeMode,
  type PayrollEntry,
  type Product,
  type StoreInvite,
  type StoreMember,
  type StoreRole,
  type ThemeMode,
  type Transaction,
  type UserProfile,
} from '../types';

const INVITE_STORAGE_KEY = 'tomato_invite_token';
const INVITE_LOCAL_STORAGE_KEY = 'tomato_invite_token_v2';
const INVITE_LOCAL_TTL_MS = 60 * 60 * 1000; // 1 hour

function isValidInviteToken(token: string): boolean {
  return /^[a-f0-9]{24,96}$/i.test(token);
}

function saveStoredInviteToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(INVITE_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
  try {
    window.localStorage.setItem(
      INVITE_LOCAL_STORAGE_KEY,
      JSON.stringify({ token, savedAt: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

function readStoredInviteToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromSession = window.sessionStorage.getItem(INVITE_STORAGE_KEY)?.trim() || '';
    if (isValidInviteToken(fromSession)) return fromSession;
  } catch {
    // ignore
  }
  try {
    const raw = window.localStorage.getItem(INVITE_LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { token?: unknown; savedAt?: unknown };
      const tok = typeof parsed.token === 'string' ? parsed.token.trim() : '';
      const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
      if (isValidInviteToken(tok) && Date.now() - savedAt <= INVITE_LOCAL_TTL_MS) {
        return tok;
      }
      window.localStorage.removeItem(INVITE_LOCAL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  return null;
}

function clearStoredInviteToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(INVITE_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(INVITE_LOCAL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readInitialInviteToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('invite')?.trim() || '';
    if (isValidInviteToken(fromUrl)) {
      saveStoredInviteToken(fromUrl);
      params.delete('invite');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      return fromUrl;
    }
    return readStoredInviteToken();
  } catch {
    return null;
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== '') {
      clean[key] = value;
    }
  }
  return clean;
}

function sortByDateDesc<T extends { createdAt?: string }>(
  items: T[],
  dateGetter: (item: T) => string
): T[] {
  return [...items].sort((a, b) => {
    const cmp = dateGetter(b).localeCompare(dateGetter(a));
    if (cmp !== 0) return cmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export interface AuthNotice {
  message: string;
  needsStandaloneBrowser?: boolean;
}

export interface SyntheticBreakdown {
  transactions: number;
  accounts: number;
  contacts: number;
  documents: number;
  products: number;
  employees: number;
  payroll: number;
  total: number;
}

const DEFAULT_PROFILE: Omit<UserProfile, 'ownerId' | 'updatedAt'> = {
  storeName: '',
  theme: 'system',
  language: 'en',
  timezone: getBrowserTimezone(),
  fontSize: 'normal',
};

export function useTomatoStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [purgingSynthetic, setPurgingSynthetic] = useState(false);
  const [storeLogoUrl, setStoreLogoUrl] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [deletingStore, setDeletingStore] = useState(false);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() =>
    readInitialInviteToken()
  );
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<StoreRole>('owner');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [sharedStoreName, setSharedStoreName] = useState<string>('');

  const [teamMembers, setTeamMembers] = useState<StoreMember[]>([]);
  const [teamInvites, setTeamInvites] = useState<StoreInvite[]>([]);
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);

  const [adminMetrics, setAdminMetrics] = useState<AdminMetricsSummary | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const [profile, setProfile] = useState<Omit<UserProfile, 'ownerId' | 'updatedAt'>>(DEFAULT_PROFILE);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [documents, setDocuments] = useState<BusinessDocument[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payroll, setPayroll] = useState<PayrollEntry[]>([]);

  const lang: AppLanguage = profile.language;
  const timezone: string = profile.timezone;
  const isPrimaryOwner = Boolean(
    user && activeStoreId && user.uid === activeStoreId && userRole === 'owner'
  );
  const isOwner = userRole === 'owner' || userRole === 'co_owner';
  const canEdit = userRole === 'owner' || userRole === 'co_owner' || userRole === 'partner';
  const effectiveStoreName = sharedStoreName || profile.storeName || '';

  const langRef = useRef<AppLanguage>(lang);
  langRef.current = lang;
  const pendingInviteTokenRef = useRef<string | null>(pendingInviteToken);
  pendingInviteTokenRef.current = pendingInviteToken;

  // Apply color theme (light / dark / system) to root element
  useEffect(() => {
    const root = document.documentElement;
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const resolved =
        profile.theme === 'system' ? (media?.matches ? 'dark' : 'light') : profile.theme;
      root.dataset.theme = resolved;
    };

    applyTheme();
    media?.addEventListener('change', applyTheme);
    return () => media?.removeEventListener('change', applyTheme);
  }, [profile.theme]);

  // Apply font size scale (small / normal / large / xlarge) to root element
  useEffect(() => {
    document.documentElement.dataset.fontSize = profile.fontSize;
  }, [profile.fontSize]);

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = lang === 'es' ? 'es-MX' : 'en';
  }, [lang]);

  const demoBundle = useMemo(() => {
    const raw = buildRetailSeedData(lang, timezone);
    const withIds = <T extends object>(arr: T[], prefix: string) =>
      arr.map((item, idx) => ({ ...item, id: `${prefix}-${idx + 1}`, ownerId: 'preview' }));
    return {
      transactions: withIds(raw.transactions, 'demo-tx') as Transaction[],
      accounts: withIds(raw.accounts, 'demo-acc') as Account[],
      contacts: withIds(raw.contacts, 'demo-con') as Contact[],
      documents: withIds(raw.documents, 'demo-doc') as BusinessDocument[],
      products: withIds(raw.products, 'demo-prod') as Product[],
      employees: withIds(raw.employees, 'demo-emp') as Employee[],
      payroll: withIds(raw.payroll, 'demo-pay') as PayrollEntry[],
    };
  }, [lang, timezone]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Resolve any pending mobile/fallback redirect sign-in on mount
  useEffect(() => {
    let active = true;
    void completeRedirectSignIn().then((result) => {
      if (!active) return;
      if (result.errorMessage) {
        setAuthNotice({
          message: result.errorMessage,
          needsStandaloneBrowser: result.needsStandaloneBrowser,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth listener + server session bootstrap (resolves activeStoreId, role, invite redemption, isSuperAdmin)
  useEffect(() => {
    let cancelled = false;
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setStoreError(null);
      setLogoError(null);
      setInviteNotice(null);

      if (!currentUser) {
        setActiveStoreId(null);
        setUserRole('owner');
        setIsSuperAdmin(false);
        setSharedStoreName('');
        setTeamMembers([]);
        setTeamInvites([]);
        setAdminMetrics(null);
        setStoreLogoUrl(null);
        setTransactions([]);
        setAccounts([]);
        setContacts([]);
        setDocuments([]);
        setProducts([]);
        setEmployees([]);
        setPayroll([]);
        return;
      }

      setAuthNotice(null);

      // Unit tests or mock users without getIdToken fall back immediately to owner mode
      if (typeof currentUser.getIdToken !== 'function') {
        setActiveStoreId(currentUser.uid);
        setUserRole('owner');
        return;
      }

      const tokenToRedeem = pendingInviteTokenRef.current || readStoredInviteToken();

      void currentUser
        .getIdToken()
        .then((idToken) =>
          fetch('/api/session/bootstrap', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(tokenToRedeem ? { inviteToken: tokenToRedeem } : {}),
          })
        )
        .then(async (res) => {
          if (cancelled) return;
          if (!res.ok) {
            setActiveStoreId((prev) => prev || currentUser.uid);
            return;
          }
          const data = (await res.json().catch(() => null)) as {
            storeId?: string;
            role?: StoreRole;
            storeName?: string;
            isSuperAdmin?: boolean;
            inviteAccepted?: boolean;
            inviteError?: string | null;
          } | null;
          if (!data || cancelled) {
            setActiveStoreId((prev) => prev || currentUser.uid);
            return;
          }

          if (tokenToRedeem || data.inviteAccepted) {
            clearStoredInviteToken();
            setPendingInviteToken(null);
          }

          if (typeof data.storeId === 'string' && data.storeId) {
            setActiveStoreId(data.storeId);
          } else {
            setActiveStoreId(currentUser.uid);
          }
          if (
            data.role === 'owner' ||
            data.role === 'co_owner' ||
            data.role === 'partner' ||
            data.role === 'viewer'
          ) {
            setUserRole(data.role);
          }
          setIsSuperAdmin(Boolean(data.isSuperAdmin));
          if (typeof data.storeName === 'string' && data.storeName.trim()) {
            setSharedStoreName(data.storeName.trim());
          }
          if (data.inviteAccepted) {
            const activeLang = langRef.current;
            const joinedRoleLabel =
              data.role === 'co_owner'
                ? tr(activeLang, 'Co-Owner', 'Copropietario')
                : data.role === 'partner'
                  ? tr(activeLang, 'Partner', 'Socio')
                  : tr(activeLang, 'Viewer', 'Solo lectura');
            showToast(
              tr(
                activeLang,
                `Joined store workspace as ${joinedRoleLabel}`,
                `Te uniste a la tienda como ${joinedRoleLabel}`
              )
            );
          } else if (data.inviteError) {
            setInviteNotice(data.inviteError);
          }
        })
        .catch(() => {
          // Offline / local Vite dev without Express server falls back cleanly to owner mode
          if (!cancelled) {
            setActiveStoreId((prev) => prev || currentUser.uid);
            setUserRole('owner');
          }
        });
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, [showToast]);

  // Firestore real-time subscriptions scoped to the user's activeStoreId
  useEffect(() => {
    if (!user || !activeStoreId) return;

    const uid = user.uid;
    const storeId = activeStoreId;
    const unsubs: Unsubscribe[] = [];

    // 1. Personal profile preferences (theme, language, fontSize, timezone)
    const profileRef = doc(db, 'profiles', uid);
    unsubs.push(
      onSnapshot(
        profileRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Partial<UserProfile>;
            setProfile({
              storeName: typeof data.storeName === 'string' ? data.storeName : '',
              theme:
                data.theme === 'light' || data.theme === 'dark' || data.theme === 'system'
                  ? data.theme
                  : 'system',
              language: data.language === 'es' || data.language === 'en' ? data.language : 'en',
              timezone:
                typeof data.timezone === 'string' && data.timezone.length > 0
                  ? data.timezone
                  : getBrowserTimezone(),
              fontSize:
                data.fontSize === 'small' ||
                data.fontSize === 'normal' ||
                data.fontSize === 'large' ||
                data.fontSize === 'xlarge'
                  ? data.fontSize
                  : 'normal',
            });
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
        }
      )
    );

    // 2. Shared store metadata (storeName synced across owner, partner, and viewer)
    const storeDocRef = doc(db, 'stores', storeId);
    unsubs.push(
      onSnapshot(
        storeDocRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as { storeName?: unknown };
            if (typeof data.storeName === 'string') {
              setSharedStoreName(data.storeName);
            }
          }
        },
        () => {
          // Ignore if store doc not yet bootstrapped
        }
      )
    );

    // 3. Server-validated store logo document (readable by all store members)
    const logoRef = doc(db, 'store_logos', storeId);
    unsubs.push(
      onSnapshot(
        logoRef,
        (snap) => {
          if (!snap.exists()) {
            setStoreLogoUrl(null);
            return;
          }
          const data = snap.data() as {
            dataUrl?: unknown;
            chunkCount?: unknown;
            mimeType?: unknown;
          };
          if (typeof data.dataUrl === 'string' && data.dataUrl.length > 0) {
            setStoreLogoUrl(data.dataUrl);
            return;
          }
          if (
            typeof data.chunkCount === 'number' &&
            data.chunkCount > 0 &&
            typeof data.mimeType === 'string'
          ) {
            void getDocs(collection(db, 'store_logos', storeId, 'chunks'))
              .then((chunkSnap) => {
                const ordered = chunkSnap.docs
                  .map((d) => d.data() as { index?: number; data?: string })
                  .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
                  .map((c) => c.data || '')
                  .join('');
                setStoreLogoUrl(ordered ? `data:${data.mimeType};base64,${ordered}` : null);
              })
              .catch((err) => {
                handleFirestoreError(err, OperationType.LIST, `store_logos/${storeId}/chunks`);
              });
            return;
          }
          setStoreLogoUrl(null);
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `store_logos/${storeId}`);
        }
      )
    );

    const subscribeCollection = <T extends { id: string }>(
      colName: string,
      setter: (rows: T[]) => void
    ) => {
      const q = query(collection(db, colName), where('ownerId', '==', storeId));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<T, 'id'>),
          })) as T[];
          setter(rows);
        },
        (err) => {
          setStoreError(
            'Could not load some store data. Check your connection or sign in again.'
          );
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      );
      unsubs.push(unsub);
    };

    subscribeCollection<Transaction>('transactions', (rows) =>
      setTransactions(sortByDateDesc(rows, (r) => r.date))
    );
    subscribeCollection<Account>('accounts', (rows) =>
      setAccounts(sortByDateDesc(rows, (r) => r.dueDate))
    );
    subscribeCollection<Contact>('contacts', (rows) =>
      setContacts([...rows].sort((a, b) => a.name.localeCompare(b.name)))
    );
    subscribeCollection<BusinessDocument>('documents', (rows) =>
      setDocuments(sortByDateDesc(rows, (r) => r.issueDate))
    );
    subscribeCollection<Product>('products', (rows) =>
      setProducts([...rows].sort((a, b) => a.name.localeCompare(b.name)))
    );
    subscribeCollection<Employee>('employees', (rows) =>
      setEmployees([...rows].sort((a, b) => a.name.localeCompare(b.name)))
    );
    subscribeCollection<PayrollEntry>('payroll', (rows) =>
      setPayroll(sortByDateDesc(rows, (r) => r.payDate))
    );

    return () => {
      while (unsubs.length > 0) {
        unsubs.pop()?.();
      }
    };
  }, [user, activeStoreId]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      const result = await signInWithGoogle();
      if (result.user) {
        showToast(
          tr(
            lang,
            `Signed in as ${result.user.displayName || result.user.email}`,
            `Sesión iniciada como ${result.user.displayName || result.user.email}`
          )
        );
        return result.user;
      }
      if (result.errorMessage) {
        setAuthNotice({
          message: result.errorMessage,
          needsStandaloneBrowser: result.needsStandaloneBrowser,
        });
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [lang, showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    showToast(tr(lang, 'Signed out', 'Sesión cerrada'));
  }, [lang, showToast]);

  const ensureAuthenticated = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    return await handleSignIn();
  }, [handleSignIn]);

  // Preview-only immediate visual update
  const setPreviewPreferences = useCallback(
    (patch: Partial<Omit<UserProfile, 'ownerId' | 'updatedAt'>>) => {
      setProfile((prev) => ({ ...prev, ...patch }));
      if (typeof patch.storeName === 'string' && isOwner) {
        setSharedStoreName(patch.storeName);
      }
    },
    [isOwner]
  );

  // Persist profile settings (merge:true preserves server-managed activeStoreId & lastLoginAt)
  const saveProfile = useCallback(
    async (next: {
      storeName: string;
      theme: ThemeMode;
      language: AppLanguage;
      timezone: string;
      fontSize: FontSizeMode;
    }): Promise<boolean> => {
      setProfile(next);
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;

      const nowIso = new Date().toISOString();
      const cleanName = next.storeName.trim().slice(0, 120);
      const cleanTz = next.timezone.trim().slice(0, 80) || 'America/Mexico_City';

      const payload = stripUndefined({
        ownerId: activeUser.uid,
        storeName: isOwner ? cleanName : undefined,
        theme: next.theme,
        language: next.language,
        timezone: cleanTz,
        fontSize: next.fontSize,
        updatedAt: nowIso,
      });

      try {
        await setDoc(doc(db, 'profiles', activeUser.uid), payload, { merge: true });
        if (isOwner) {
          const storeId = activeStoreId || activeUser.uid;
          setSharedStoreName(cleanName);
          const storeRef = doc(db, 'stores', storeId);
          try {
            await updateDoc(storeRef, {
              storeName: cleanName || 'Tomato',
              timezone: cleanTz,
              updatedAt: nowIso,
            });
          } catch {
            await setDoc(storeRef, {
              ownerId: storeId,
              storeName: cleanName || 'Tomato',
              timezone: cleanTz,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
        showToast(
          tr(next.language, 'Profile settings saved', 'Configuración guardada')
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `profiles/${activeUser.uid}`);
      }
    },
    [ensureAuthenticated, isOwner, activeStoreId, showToast]
  );

  // Transactions
  const saveTransaction = useCallback(
    async (
      input: Omit<Transaction, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        type: input.type,
        date: input.date,
        amount: Number(input.amount),
        category: input.category.trim().slice(0, 60),
        paymentMethod: input.paymentMethod,
        description: input.description.trim().slice(0, 200),
        contactName: input.contactName?.trim().slice(0, 120),
        reference: input.reference?.trim().slice(0, 80),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'transactions', existingId), updateFields);
          showToast(tr(lang, 'Transaction updated', 'Movimiento actualizado'));
        } else {
          await addDoc(collection(db, 'transactions'), payload);
          showToast(
            input.type === 'income'
              ? tr(lang, 'Income recorded', 'Ingreso registrado')
              : tr(lang, 'Expense recorded', 'Egreso registrado')
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'transactions'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deleteTransaction = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'transactions', id));
        showToast(tr(lang, 'Transaction deleted', 'Movimiento eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `transactions/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Accounts (Receivable / Payable)
  const saveAccount = useCallback(
    async (
      input: Omit<Account, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const total = Number(input.totalAmount);
      const paid = Math.min(Math.max(Number(input.paidAmount) || 0, 0), total);
      const status: Account['status'] = paid >= total ? 'paid' : paid > 0 ? 'partial' : 'pending';
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        kind: input.kind,
        contactName: input.contactName.trim().slice(0, 120),
        concept: input.concept.trim().slice(0, 200),
        totalAmount: total,
        paidAmount: paid,
        dueDate: input.dueDate,
        status,
        notes: input.notes?.trim().slice(0, 300),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'accounts', existingId), updateFields);
          showToast(tr(lang, 'Account updated', 'Cuenta actualizada'));
        } else {
          await addDoc(collection(db, 'accounts'), payload);
          showToast(
            input.kind === 'receivable'
              ? tr(lang, 'Receivable recorded', 'Cuenta por cobrar registrada')
              : tr(lang, 'Payable recorded', 'Cuenta por pagar registrada')
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'accounts'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const recordAccountPayment = useCallback(
    async (
      account: Account,
      paymentAmount: number,
      paymentDate: string,
      paymentMethod: Transaction['paymentMethod'],
      logToCashFlow: boolean
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || account.id.startsWith('demo-')) return false;
      const cleanPayment = Math.max(0, Number(paymentAmount));
      if (cleanPayment <= 0) return false;
      const newPaid = Math.min(
        account.totalAmount,
        Number((account.paidAmount + cleanPayment).toFixed(2))
      );
      const newStatus: Account['status'] = newPaid >= account.totalAmount ? 'paid' : 'partial';
      try {
        await updateDoc(doc(db, 'accounts', account.id), {
          paidAmount: newPaid,
          status: newStatus,
        });
        if (logToCashFlow) {
          await addDoc(
            collection(db, 'transactions'),
            stripUndefined({
              ownerId: activeStoreId || activeUser.uid,
              type: account.kind === 'receivable' ? 'income' : 'expense',
              date: paymentDate,
              amount: cleanPayment,
              category:
                account.kind === 'receivable'
                  ? 'Cobro a clientes'
                  : 'Mercancía / Proveedores',
              paymentMethod,
              description: `${
                account.kind === 'receivable'
                  ? tr(lang, 'Payment received', 'Abono recibido')
                  : tr(lang, 'Payment sent', 'Pago realizado')
              }: ${account.concept}`.slice(0, 200),
              contactName: account.contactName.slice(0, 120),
              createdAt: new Date().toISOString(),
            })
          );
        }
        showToast(
          newStatus === 'paid'
            ? tr(lang, 'Account settled', 'Cuenta liquidada')
            : tr(lang, 'Payment recorded', 'Abono registrado')
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `accounts/${account.id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deleteAccount = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'accounts', id));
        showToast(tr(lang, 'Account deleted', 'Cuenta eliminada'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `accounts/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Contacts
  const saveContact = useCallback(
    async (
      input: Omit<Contact, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        role: input.role,
        name: input.name.trim().slice(0, 120),
        businessName: input.businessName?.trim().slice(0, 120),
        phone: input.phone?.trim().slice(0, 30),
        email: input.email?.trim().slice(0, 120),
        rfc: input.rfc?.trim().toUpperCase().slice(0, 20),
        address: input.address?.trim().slice(0, 200),
        notes: input.notes?.trim().slice(0, 300),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'contacts', existingId), updateFields);
          showToast(tr(lang, 'Contact updated', 'Contacto actualizado'));
        } else {
          await addDoc(collection(db, 'contacts'), payload);
          showToast(
            input.role === 'client'
              ? tr(lang, 'Client saved', 'Cliente guardado')
              : tr(lang, 'Supplier saved', 'Proveedor guardado')
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'contacts'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deleteContact = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'contacts', id));
        showToast(tr(lang, 'Contact deleted', 'Contacto eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `contacts/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Quotes & Invoices
  const saveDocument = useCallback(
    async (
      input: Omit<BusinessDocument, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const cleanItems = input.items
        .filter((i) => i.description.trim() && Number(i.qty) > 0)
        .slice(0, 50)
        .map((i) => ({
          description: i.description.trim().slice(0, 140),
          qty: Number(i.qty),
          unitPrice: Number(i.unitPrice),
        }));
      if (cleanItems.length === 0) return false;

      const subtotal = Number(
        cleanItems.reduce((sum, item) => sum + item.qty * item.unitPrice, 0).toFixed(2)
      );
      const taxRate = Math.min(100, Math.max(0, Number(input.taxRate) || 0));
      const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
      const total = Number((subtotal + taxAmount).toFixed(2));

      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        docType: input.docType,
        folio: input.folio.trim().slice(0, 40),
        contactName: input.contactName.trim().slice(0, 120),
        issueDate: input.issueDate,
        validUntil: input.validUntil?.trim().slice(0, 10),
        status: input.status,
        items: cleanItems,
        subtotal,
        taxRate,
        taxAmount,
        total,
        notes: input.notes?.trim().slice(0, 300),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'documents', existingId), updateFields);
          showToast(tr(lang, 'Document updated', 'Documento actualizado'));
        } else {
          await addDoc(collection(db, 'documents'), payload);
          showToast(
            input.docType === 'quote'
              ? tr(lang, 'Quote created', 'Cotización creada')
              : tr(lang, 'Sales invoice created', 'Nota de venta creada')
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'documents'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const updateDocumentStatus = useCallback(
    async (
      docItem: BusinessDocument,
      status: DocStatus,
      logIncomeIfPaid?: boolean
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || docItem.id.startsWith('demo-')) return false;
      try {
        await updateDoc(doc(db, 'documents', docItem.id), { status });
        if (status === 'paid' && logIncomeIfPaid) {
          await addDoc(
            collection(db, 'transactions'),
            stripUndefined({
              ownerId: activeStoreId || activeUser.uid,
              type: 'income',
              date: docItem.issueDate,
              amount: docItem.total,
              category: 'Ventas mostrador',
              paymentMethod: 'transferencia',
              description: `${tr(lang, 'Payment for', 'Pago de')} ${docItem.folio}`.slice(0, 200),
              contactName: docItem.contactName.slice(0, 120),
              reference: docItem.folio.slice(0, 80),
              createdAt: new Date().toISOString(),
            })
          );
        }
        showToast(tr(lang, 'Document status updated', 'Estado del documento actualizado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${docItem.id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deleteDocument = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'documents', id));
        showToast(tr(lang, 'Document deleted', 'Documento eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `documents/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Inventory Products
  const saveProduct = useCallback(
    async (
      input: Omit<Product, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        sku: input.sku.trim().toUpperCase().slice(0, 40),
        name: input.name.trim().slice(0, 120),
        category: input.category.trim().slice(0, 60),
        unit: input.unit.trim().slice(0, 30),
        costPrice: Math.max(0, Number(input.costPrice)),
        salePrice: Math.max(0, Number(input.salePrice)),
        stock: Math.max(0, Number(input.stock)),
        minStock: Math.max(0, Number(input.minStock)),
        supplierName: input.supplierName?.trim().slice(0, 120),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'products', existingId), updateFields);
          showToast(tr(lang, 'Product updated', 'Producto actualizado'));
        } else {
          await addDoc(collection(db, 'products'), payload);
          showToast(tr(lang, 'Product added to inventory', 'Producto agregado al inventario'));
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'products'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const adjustProductStock = useCallback(
    async (product: Product, delta: number): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || product.id.startsWith('demo-')) return false;
      const nextStock = Math.max(0, Number((product.stock + delta).toFixed(2)));
      try {
        await updateDoc(doc(db, 'products', product.id), { stock: nextStock });
        showToast(`${product.name}: ${nextStock} ${product.unit}`);
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
      }
    },
    [ensureAuthenticated, showToast]
  );

  const deleteProduct = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'products', id));
        showToast(tr(lang, 'Product deleted', 'Producto eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Employees & Payroll
  const saveEmployee = useCallback(
    async (
      input: Omit<Employee, 'id' | 'ownerId' | 'createdAt'>,
      existingId?: string
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        name: input.name.trim().slice(0, 120),
        role: input.role.trim().slice(0, 80),
        phone: input.phone?.trim().slice(0, 30),
        payFrequency: input.payFrequency,
        baseSalary: Math.max(0, Number(input.baseSalary)),
        startDate: input.startDate,
        active: Boolean(input.active),
        createdAt: new Date().toISOString(),
      });
      try {
        if (existingId && !existingId.startsWith('demo-')) {
          const { createdAt: _c, ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, 'employees', existingId), updateFields);
          showToast(tr(lang, 'Employee updated', 'Empleado actualizado'));
        } else {
          await addDoc(collection(db, 'employees'), payload);
          showToast(tr(lang, 'Employee added', 'Empleado registrado'));
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          'employees'
        );
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deleteEmployee = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'employees', id));
        showToast(tr(lang, 'Employee deleted', 'Empleado eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `employees/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const savePayrollEntry = useCallback(
    async (
      input: Omit<PayrollEntry, 'id' | 'ownerId' | 'createdAt'>,
      logToCashFlow: boolean
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const baseAmount = Math.max(0, Number(input.baseAmount));
      const bonus = Math.max(0, Number(input.bonus) || 0);
      const deductions = Math.max(0, Number(input.deductions) || 0);
      const netAmount = Math.max(0, Number((baseAmount + bonus - deductions).toFixed(2)));
      const payload = stripUndefined({
        ownerId: activeStoreId || activeUser.uid,
        employeeId: input.employeeId.slice(0, 128),
        employeeName: input.employeeName.trim().slice(0, 120),
        payDate: input.payDate,
        periodLabel: input.periodLabel.trim().slice(0, 80),
        baseAmount,
        bonus,
        deductions,
        netAmount,
        status: input.status,
        notes: input.notes?.trim().slice(0, 200),
        createdAt: new Date().toISOString(),
      });
      try {
        await addDoc(collection(db, 'payroll'), payload);
        if (input.status === 'paid' && logToCashFlow && netAmount > 0) {
          await addDoc(
            collection(db, 'transactions'),
            stripUndefined({
              ownerId: activeStoreId || activeUser.uid,
              type: 'expense',
              date: input.payDate,
              amount: netAmount,
              category: 'Nómina',
              paymentMethod: 'efectivo',
              description: `${tr(lang, 'Payroll', 'Nómina')} ${input.employeeName} — ${input.periodLabel}`.slice(0, 200),
              contactName: input.employeeName.slice(0, 120),
              createdAt: new Date().toISOString(),
            })
          );
        }
        showToast(tr(lang, 'Payroll payment recorded', 'Pago de nómina registrado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'payroll');
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const markPayrollPaid = useCallback(
    async (entry: PayrollEntry, logToCashFlow: boolean): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || entry.id.startsWith('demo-')) return false;
      try {
        await updateDoc(doc(db, 'payroll', entry.id), { status: 'paid' });
        if (logToCashFlow && entry.netAmount > 0) {
          await addDoc(
            collection(db, 'transactions'),
            stripUndefined({
              ownerId: activeStoreId || activeUser.uid,
              type: 'expense',
              date: entry.payDate,
              amount: entry.netAmount,
              category: 'Nómina',
              paymentMethod: 'efectivo',
              description: `${tr(lang, 'Payroll', 'Nómina')} ${entry.employeeName} — ${entry.periodLabel}`.slice(0, 200),
              contactName: entry.employeeName.slice(0, 120),
              createdAt: new Date().toISOString(),
            })
          );
        }
        showToast(tr(lang, 'Marked as paid', 'Pago marcado como pagado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `payroll/${entry.id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const deletePayrollEntry = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || id.startsWith('demo-')) return false;
      try {
        await deleteDoc(doc(db, 'payroll', id));
        showToast(tr(lang, 'Payroll entry deleted', 'Registro de nómina eliminado'));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `payroll/${id}`);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  // Seed synthetic retail data (all tagged isSynthetic: true)
  const seedMyStore = useCallback(async (): Promise<boolean> => {
    const activeUser = await ensureAuthenticated();
    if (!activeUser) return false;
    setSeeding(true);
    try {
      const uid = activeUser.uid;
      const seed = buildRetailSeedData(lang, timezone);
      const batch = writeBatch(db);

      const empIdMap: string[] = [];
      for (const emp of seed.employees) {
        const ref = doc(collection(db, 'employees'));
        empIdMap.push(ref.id);
        batch.set(ref, stripUndefined({ ...emp, ownerId: uid, isSynthetic: true }));
      }
      for (let i = 0; i < seed.payroll.length; i++) {
        const pay = seed.payroll[i];
        const ref = doc(collection(db, 'payroll'));
        batch.set(
          ref,
          stripUndefined({
            ...pay,
            employeeId: empIdMap[i % empIdMap.length] || 'emp-1',
            ownerId: uid,
            isSynthetic: true,
          })
        );
      }
      for (const tx of seed.transactions) {
        batch.set(
          doc(collection(db, 'transactions')),
          stripUndefined({ ...tx, ownerId: uid, isSynthetic: true })
        );
      }
      for (const acc of seed.accounts) {
        batch.set(
          doc(collection(db, 'accounts')),
          stripUndefined({ ...acc, ownerId: uid, isSynthetic: true })
        );
      }
      for (const con of seed.contacts) {
        batch.set(
          doc(collection(db, 'contacts')),
          stripUndefined({ ...con, ownerId: uid, isSynthetic: true })
        );
      }
      for (const docItem of seed.documents) {
        batch.set(
          doc(collection(db, 'documents')),
          stripUndefined({ ...docItem, ownerId: uid, isSynthetic: true })
        );
      }
      for (const prod of seed.products) {
        batch.set(
          doc(collection(db, 'products')),
          stripUndefined({ ...prod, ownerId: uid, isSynthetic: true })
        );
      }

      await batch.commit();
      showToast(
        tr(lang, 'Sample test data loaded into your store', 'Datos de ejemplo cargados en tu tienda')
      );
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch-seed');
    } finally {
      setSeeding(false);
    }
  }, [ensureAuthenticated, lang, timezone, showToast]);

  // Danger Zone: count and delete ONLY synthetic records across all 7 collections
  const syntheticBreakdown: SyntheticBreakdown = useMemo(() => {
    if (!user) {
      return {
        transactions: 0,
        accounts: 0,
        contacts: 0,
        documents: 0,
        products: 0,
        employees: 0,
        payroll: 0,
        total: 0,
      };
    }
    const txCount = transactions.filter(isSyntheticTransaction).length;
    const accCount = accounts.filter(isSyntheticAccount).length;
    const conCount = contacts.filter(isSyntheticContact).length;
    const docCount = documents.filter(isSyntheticDocument).length;
    const prodCount = products.filter(isSyntheticProduct).length;
    const empCount = employees.filter(isSyntheticEmployee).length;
    const payCount = payroll.filter(isSyntheticPayroll).length;
    return {
      transactions: txCount,
      accounts: accCount,
      contacts: conCount,
      documents: docCount,
      products: prodCount,
      employees: empCount,
      payroll: payCount,
      total: txCount + accCount + conCount + docCount + prodCount + empCount + payCount,
    };
  }, [user, transactions, accounts, contacts, documents, products, employees, payroll]);

  const deleteAllSyntheticData = useCallback(async (): Promise<number> => {
    const activeUser = await ensureAuthenticated();
    if (!activeUser) return 0;

    const refs: DocumentReference[] = [
      ...transactions.filter(isSyntheticTransaction).map((r) => doc(db, 'transactions', r.id)),
      ...accounts.filter(isSyntheticAccount).map((r) => doc(db, 'accounts', r.id)),
      ...contacts.filter(isSyntheticContact).map((r) => doc(db, 'contacts', r.id)),
      ...documents.filter(isSyntheticDocument).map((r) => doc(db, 'documents', r.id)),
      ...products.filter(isSyntheticProduct).map((r) => doc(db, 'products', r.id)),
      ...employees.filter(isSyntheticEmployee).map((r) => doc(db, 'employees', r.id)),
      ...payroll.filter(isSyntheticPayroll).map((r) => doc(db, 'payroll', r.id)),
    ];

    if (refs.length === 0) {
      showToast(tr(lang, 'No synthetic data found to delete', 'No se encontraron datos de prueba'));
      return 0;
    }

    setPurgingSynthetic(true);
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
          batch.delete(ref);
        }
        await batch.commit();
      }
      showToast(
        tr(
          lang,
          `Deleted ${refs.length} synthetic record(s). Your real data is safe.`,
          `Se eliminaron ${refs.length} registro(s) de prueba. Tus datos reales siguen intactos.`
        )
      );
      return refs.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'batch-purge-synthetic');
    } finally {
      setPurgingSynthetic(false);
    }
  }, [
    ensureAuthenticated,
    transactions,
    accounts,
    contacts,
    documents,
    products,
    employees,
    payroll,
    lang,
    showToast,
  ]);

  const uploadStoreLogo = useCallback(
    async (file: File): Promise<boolean> => {
      setLogoError(null);
      const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
      const maxBytes = 1024 * 1024;
      if (!allowedTypes.has(file.type)) {
        setLogoError(
          tr(
            lang,
            'Only PNG, JPEG, WebP, or GIF image files are allowed.',
            'Solo se permiten imágenes PNG, JPEG, WebP o GIF.'
          )
        );
        return false;
      }
      if (file.size === 0 || file.size > maxBytes) {
        setLogoError(
          tr(
            lang,
            'Image must be between 1 byte and 1 MB.',
            'La imagen debe pesar máximo 1 MB.'
          )
        );
        return false;
      }

      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;

      setLogoBusy(true);
      try {
        const idToken = await activeUser.getIdToken();
        const res = await fetch('/api/profile/logo', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': file.type,
          },
          body: file,
        });
        const data = (await res.json().catch(() => ({}))) as { dataUrl?: string; error?: string };
        if (!res.ok) {
          setLogoError(
            data.error ||
              tr(lang, 'Could not upload logo image.', 'No se pudo subir el logotipo.')
          );
          return false;
        }
        if (typeof data.dataUrl === 'string') {
          setStoreLogoUrl(data.dataUrl);
        }
        showToast(tr(lang, 'Store logo updated', 'Logotipo de la tienda actualizado'));
        return true;
      } catch {
        setLogoError(
          tr(lang, 'Network error uploading logo. Please try again.', 'Error de red al subir el logotipo.')
        );
        return false;
      } finally {
        setLogoBusy(false);
      }
    },
    [ensureAuthenticated, lang, showToast]
  );

  const removeStoreLogo = useCallback(async (): Promise<boolean> => {
    setLogoError(null);
    const activeUser = await ensureAuthenticated();
    if (!activeUser) return false;

    setLogoBusy(true);
    try {
      const idToken = await activeUser.getIdToken();
      const res = await fetch('/api/profile/logo', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!res.ok) {
        setLogoError(tr(lang, 'Could not remove logo.', 'No se pudo eliminar el logotipo.'));
        return false;
      }
      setStoreLogoUrl(null);
      showToast(tr(lang, 'Store logo removed', 'Logotipo eliminado'));
      return true;
    } catch {
      setLogoError(tr(lang, 'Network error removing logo.', 'Error de red al eliminar el logotipo.'));
      return false;
    } finally {
      setLogoBusy(false);
    }
  }, [ensureAuthenticated, lang, showToast]);

  const refreshTeam = useCallback(async (): Promise<void> => {
    if (!user || !activeStoreId || typeof user.getIdToken !== 'function') return;
    setTeamError(null);
    setTeamBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/stores/${encodeURIComponent(activeStoreId)}/team`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        members?: StoreMember[];
        invites?: StoreInvite[];
        role?: StoreRole;
        error?: string;
      };
      if (!res.ok) {
        setTeamError(data.error || tr(lang, 'Could not load team access.', 'No se pudo cargar el equipo.'));
        return;
      }
      setTeamMembers(Array.isArray(data.members) ? data.members : []);
      setTeamInvites(Array.isArray(data.invites) ? data.invites : []);
      if (
        data.role === 'owner' ||
        data.role === 'co_owner' ||
        data.role === 'partner' ||
        data.role === 'viewer'
      ) {
        setUserRole(data.role);
      }
    } catch {
      setTeamError(tr(lang, 'Network error loading team access.', 'Error de red al cargar el equipo.'));
    } finally {
      setTeamBusy(false);
    }
  }, [user, activeStoreId, lang]);

  const createStoreInvite = useCallback(
    async (email: string, role: AssignableRole): Promise<StoreInvite | null> => {
      if (!user || !activeStoreId || !isOwner || typeof user.getIdToken !== 'function') return null;
      setTeamError(null);
      setTeamBusy(true);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/stores/${encodeURIComponent(activeStoreId)}/invites`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, role }),
        });
        const data = (await res.json().catch(() => ({}))) as StoreInvite & { error?: string };
        if (!res.ok) {
          setTeamError(
            data.error || tr(lang, 'Could not create invitation.', 'No se pudo crear la invitación.')
          );
          return null;
        }
        setTeamInvites((prev) => [data, ...prev]);
        showToast(tr(lang, 'Invite link created', 'Enlace de invitación creado'));
        return data;
      } catch {
        setTeamError(tr(lang, 'Network error creating invite.', 'Error de red al crear la invitación.'));
        return null;
      } finally {
        setTeamBusy(false);
      }
    },
    [user, activeStoreId, isOwner, lang, showToast]
  );

  const revokeStoreInvite = useCallback(
    async (token: string): Promise<boolean> => {
      if (!user || !activeStoreId || !isOwner || typeof user.getIdToken !== 'function') return false;
      setTeamError(null);
      setTeamBusy(true);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(
          `/api/stores/${encodeURIComponent(activeStoreId)}/invites/${encodeURIComponent(token)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` },
          }
        );
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setTeamError(data.error || tr(lang, 'Could not revoke invite.', 'No se pudo revocar la invitación.'));
          return false;
        }
        setTeamInvites((prev) => prev.filter((inv) => inv.token !== token));
        showToast(tr(lang, 'Invitation revoked', 'Invitación revocada'));
        return true;
      } catch {
        setTeamError(tr(lang, 'Network error revoking invite.', 'Error de red al revocar la invitación.'));
        return false;
      } finally {
        setTeamBusy(false);
      }
    },
    [user, activeStoreId, isOwner, lang, showToast]
  );

  const updateMemberRole = useCallback(
    async (memberUid: string, nextRole: AssignableRole): Promise<boolean> => {
      if (!user || !activeStoreId || !isOwner || typeof user.getIdToken !== 'function') return false;
      setTeamError(null);
      setTeamBusy(true);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(
          `/api/stores/${encodeURIComponent(activeStoreId)}/members/${encodeURIComponent(memberUid)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ role: nextRole }),
          }
        );
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setTeamError(data.error || tr(lang, 'Could not update role.', 'No se pudo actualizar el rol.'));
          return false;
        }
        setTeamMembers((prev) =>
          prev.map((m) => (m.uid === memberUid ? { ...m, role: nextRole } : m))
        );
        showToast(tr(lang, 'Member role updated', 'Rol actualizado'));
        return true;
      } catch {
        setTeamError(tr(lang, 'Network error updating role.', 'Error de red al actualizar el rol.'));
        return false;
      } finally {
        setTeamBusy(false);
      }
    },
    [user, activeStoreId, isOwner, lang, showToast]
  );

  const removeStoreMember = useCallback(
    async (memberUid: string): Promise<boolean> => {
      if (!user || !activeStoreId || !isOwner || typeof user.getIdToken !== 'function') return false;
      setTeamError(null);
      setTeamBusy(true);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(
          `/api/stores/${encodeURIComponent(activeStoreId)}/members/${encodeURIComponent(memberUid)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` },
          }
        );
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setTeamError(data.error || tr(lang, 'Could not remove member.', 'No se pudo quitar el acceso.'));
          return false;
        }
        setTeamMembers((prev) => prev.filter((m) => m.uid !== memberUid));
        showToast(tr(lang, 'Member access revoked', 'Acceso revocado'));
        return true;
      } catch {
        setTeamError(tr(lang, 'Network error removing member.', 'Error de red al quitar el acceso.'));
        return false;
      } finally {
        setTeamBusy(false);
      }
    },
    [user, activeStoreId, isOwner, lang, showToast]
  );

  const refreshAdminMetrics = useCallback(async (): Promise<void> => {
    if (!user || !isSuperAdmin || typeof user.getIdToken !== 'function') return;
    setAdminError(null);
    setAdminLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/metrics', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as AdminMetricsSummary & { error?: string };
      if (!res.ok) {
        setAdminError(
          data.error || tr(lang, 'Could not load platform metrics.', 'No se pudieron cargar las métricas.')
        );
        return;
      }
      setAdminMetrics(data);
    } catch {
      setAdminError(tr(lang, 'Network error loading platform metrics.', 'Error de red al cargar métricas.'));
    } finally {
      setAdminLoading(false);
    }
  }, [user, isSuperAdmin, lang]);

  const deleteStore = useCallback(
    async (targetStoreId?: string): Promise<boolean> => {
      if (!user || typeof user.getIdToken !== 'function') return false;
      const storeIdToDelete = (targetStoreId || activeStoreId || '').trim();
      if (!storeIdToDelete) return false;
      const allowed = isSuperAdmin || (user.uid === storeIdToDelete && userRole === 'owner');
      if (!allowed) return false;

      setDeletingStore(true);
      setStoreError(null);
      setAdminError(null);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/stores/${encodeURIComponent(storeIdToDelete)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const msg =
            data.error ||
            tr(lang, 'Could not delete the store.', 'No se pudo eliminar la tienda.');
          if (targetStoreId && targetStoreId !== activeStoreId) {
            setAdminError(msg);
          } else {
            setStoreError(msg);
          }
          return false;
        }

        if (storeIdToDelete === activeStoreId) {
          await signOutUser();
          showToast(
            tr(lang, 'Store permanently deleted', 'Tienda eliminada permanentemente')
          );
        } else {
          await refreshAdminMetrics();
          showToast(
            tr(lang, 'Store permanently deleted', 'Tienda eliminada permanentemente')
          );
        }
        return true;
      } catch {
        const msg = tr(
          lang,
          'Network error deleting store. Please try again.',
          'Error de red al eliminar la tienda.'
        );
        if (targetStoreId && targetStoreId !== activeStoreId) {
          setAdminError(msg);
        } else {
          setStoreError(msg);
        }
        return false;
      } finally {
        setDeletingStore(false);
      }
    },
    [user, activeStoreId, isSuperAdmin, userRole, lang, showToast, refreshAdminMetrics]
  );

  const isDemoMode = !user;

  return {
    user,
    authReady,
    authBusy,
    authNotice,
    storeError,
    inviteNotice,
    hasPendingInvite: Boolean(pendingInviteToken),
    toastMessage,
    isDemoMode,
    activeStoreId,
    userRole,
    isPrimaryOwner,
    isOwner,
    canEdit,
    isSuperAdmin,
    effectiveStoreName,
    seeding,
    purgingSynthetic,
    deletingStore,
    storeLogoUrl,
    logoBusy,
    logoError,
    teamMembers,
    teamInvites,
    teamBusy,
    teamError,
    adminMetrics,
    adminLoading,
    adminError,
    profile,
    lang,
    timezone,
    syntheticBreakdown,
    transactions: isDemoMode ? demoBundle.transactions : transactions,
    accounts: isDemoMode ? demoBundle.accounts : accounts,
    contacts: isDemoMode ? demoBundle.contacts : contacts,
    documents: isDemoMode ? demoBundle.documents : documents,
    products: isDemoMode ? demoBundle.products : products,
    employees: isDemoMode ? demoBundle.employees : employees,
    payroll: isDemoMode ? demoBundle.payroll : payroll,
    hasAnyRealData:
      !isDemoMode &&
      (transactions.length > 0 ||
        accounts.length > 0 ||
        contacts.length > 0 ||
        documents.length > 0 ||
        products.length > 0 ||
        employees.length > 0 ||
        payroll.length > 0),
    handleSignIn,
    handleSignOut,
    setPreviewPreferences,
    saveProfile,
    uploadStoreLogo,
    removeStoreLogo,
    refreshTeam,
    createStoreInvite,
    revokeStoreInvite,
    updateMemberRole,
    removeStoreMember,
    refreshAdminMetrics,
    deleteStore,
    saveTransaction,
    deleteTransaction,
    saveAccount,
    recordAccountPayment,
    deleteAccount,
    saveContact,
    deleteContact,
    saveDocument,
    updateDocumentStatus,
    deleteDocument,
    saveProduct,
    adjustProductStock,
    deleteProduct,
    saveEmployee,
    deleteEmployee,
    savePayrollEntry,
    markPayrollPaid,
    deletePayrollEntry,
    seedMyStore,
    deleteAllSyntheticData,
  };
}
