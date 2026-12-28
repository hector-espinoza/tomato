import { useCallback, useEffect, useMemo, useState } from 'react';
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
  type AppLanguage,
  type BusinessDocument,
  type Contact,
  type DocStatus,
  type Employee,
  type FontSizeMode,
  type PayrollEntry,
  type Product,
  type ThemeMode,
  type Transaction,
  type UserProfile,
} from '../types';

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

  useEffect(() => {
    const unsubs: Unsubscribe[] = [];
    const clearSubs = () => {
      while (unsubs.length > 0) {
        const fn = unsubs.pop();
        fn?.();
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      clearSubs();
      setUser(currentUser);
      setAuthReady(true);
      setStoreError(null);
      setLogoError(null);

      if (!currentUser) {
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
      const uid = currentUser.uid;

      // Subscribe to user profile document
      const profileRef = doc(db, 'profiles', uid);
      const unsubProfile = onSnapshot(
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
      );
      unsubs.push(unsubProfile);

      // Subscribe to server-validated store logo document (read-only from client)
      const logoRef = doc(db, 'store_logos', uid);
      const unsubLogo = onSnapshot(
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
            void getDocs(collection(db, 'store_logos', uid, 'chunks'))
              .then((chunkSnap) => {
                const ordered = chunkSnap.docs
                  .map((d) => d.data() as { index?: number; data?: string })
                  .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
                  .map((c) => c.data || '')
                  .join('');
                setStoreLogoUrl(ordered ? `data:${data.mimeType};base64,${ordered}` : null);
              })
              .catch((err) => {
                handleFirestoreError(err, OperationType.LIST, `store_logos/${uid}/chunks`);
              });
            return;
          }
          setStoreLogoUrl(null);
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `store_logos/${uid}`);
        }
      );
      unsubs.push(unsubLogo);

      const subscribeCollection = <T extends { id: string }>(
        colName: string,
        setter: (rows: T[]) => void
      ) => {
        const q = query(collection(db, colName), where('ownerId', '==', uid));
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
    });

    return () => {
      clearSubs();
      unsubAuth();
    };
  }, []);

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

  // Preview-only immediate visual update (without persisting if signed out)
  const setPreviewPreferences = useCallback(
    (patch: Partial<Omit<UserProfile, 'ownerId' | 'updatedAt'>>) => {
      setProfile((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  // Persist profile settings to Firestore profiles/{uid}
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

      const payload = stripUndefined({
        ownerId: activeUser.uid,
        storeName: next.storeName.trim().slice(0, 120),
        theme: next.theme,
        language: next.language,
        timezone: next.timezone.trim().slice(0, 80) || 'America/Mexico_City',
        fontSize: next.fontSize,
        updatedAt: new Date().toISOString(),
      });

      try {
        await setDoc(doc(db, 'profiles', activeUser.uid), payload);
        showToast(
          tr(next.language, 'Profile settings saved', 'Configuración guardada')
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `profiles/${activeUser.uid}`);
      }
    },
    [ensureAuthenticated, showToast]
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
        ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
              ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
              ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
        ownerId: activeUser.uid,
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
              ownerId: activeUser.uid,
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
              ownerId: activeUser.uid,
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

  const isDemoMode = !user;

  return {
    user,
    authReady,
    authBusy,
    authNotice,
    storeError,
    toastMessage,
    isDemoMode,
    seeding,
    purgingSynthetic,
    storeLogoUrl,
    logoBusy,
    logoError,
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
