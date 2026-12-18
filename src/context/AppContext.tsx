import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback, startTransition } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import {
  auth,
  formatCloudConnectionError,
  formatFirebaseAuthError,
  getFirebaseAuthErrorCode,
  googleProvider,
  isNativeGoogleAuthAvailable,
  isPopupAuthError,
  signInWithNativeAndroidGoogle,
  signOutNativeAndroidGoogle,
} from '../firebase';
import {
  ADMIN_OWNER_EMAIL,
  deleteSubcollectionDoc,
  ensureWorkspaceExists,
  fetchWorkspaceDocument,
  normalizeAllowedEmails,
  propagateAllowedEmails,
  pushFullDatasetToCloud,
  replaceFullDatasetInCloud,
  sanitizeDocId,
  subscribeWorkspaceRealtime,
  updateWorkspaceConfigDoc,
  upsertSubcollectionDoc,
  WORKSPACE_ID,
} from '../services/firestoreSync';
import {
  Product,
  Client,
  Order,
  Invoice,
  Payment,
  StockMovement,
  PDAConfig,
  MovementType,
  OrderStatus,
  InvoiceStatus,
  CancelledInvoiceLine,
  PaymentMethod,
  Depot,
  StockEntry,
  StockEntryItem,
  AccessRole,
  AppUser,
  FormPermissionKey,
  ActionPermissionKey,
  CaisseFloat,
  DeviceSession,
  CloudSyncStatus,
} from '../types';
import {
  ALL_FORM_KEYS,
  getFirstPermittedTab,
  getParentFormForAction,
} from '../utils/permissions';
import {
  hasProductColisage,
  getPiecesPerCarton,
  findProductForOrderItem,
  getOrderItemGrossLineTTC,
  getItemSaleUnit,
  computeDocumentTaxTotals,
  snapshotOrderItemPurchaseFields,
  getMergedPriceCategories,
  normalizePriceCategoryName,
} from '../utils/packaging';
import {
  initialConfig,
  initialProducts,
  initialClients,
  initialOrders,
  initialInvoices,
  initialPayments,
  initialStockMovements,
  initialDepots,
  initialStockEntries,
  demoProducts,
  demoClients,
} from '../data/initialData';
import { playScanBeep, playCashChime, triggerHaptic } from '../utils/sound';
import { saveBackupToLocalVault } from '../utils/backupDownload';
import { getLocalDateInputValue, resolveDateInputToIso } from '../utils/formatters';

export interface RefreshSalesPurchasePricesOptions {
  mode?: 'ALL_CATALOG' | 'MISSING_ONLY';
  depotId?: string | 'ALL';
  dateFrom?: string;
  dateTo?: string;
  productId?: string;
  productCode?: string;
}

export interface RefreshSalesPurchasePricesResult {
  updatedInvoicesCount: number;
  updatedOrdersCount: number;
  updatedInvoiceLinesCount: number;
  updatedOrderLinesCount: number;
}

export interface ClientFinancialSummary {
  initialBal: number;
  totalInvoiced: number;
  totalPaid: number;
  totalDue: number;
  unpaidInvoicesRemaining: number;
  remainingInitialBal: number;
  unpaidInvoices: Invoice[];
}

export const getProductStockInDepot = (product: Product, depotId: string | 'ALL'): number => {
  if (depotId === 'ALL') {
    if (product.depotStock && Object.keys(product.depotStock).length > 0) {
      return Object.values(product.depotStock).reduce((sum, q) => sum + (Number(q) || 0), 0);
    }
    return product.stockQty || 0;
  }
  if (product.depotStock) {
    return Number(product.depotStock[depotId] || 0);
  }
  return 0;
};

const makeUniqueId = (prefix: string): string =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const getNextSequenceNumber = (existingNumbers: string[], prefix: string): string => {
  const upperPrefix = `${prefix}-`;
  let maxNum = existingNumbers.length;
  for (const numStr of existingNumbers) {
    if (typeof numStr === 'string' && numStr.startsWith(upperPrefix)) {
      const tail = numStr.slice(upperPrefix.length);
      const parsed = parseInt(tail, 10);
      if (!isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
};

const getOrCreateLocalDeviceId = (): string => {
  try {
    const existing = localStorage.getItem('stockpda_v3_device_id');
    if (existing) return sanitizeDocId(existing);
    const created = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem('stockpda_v3_device_id', created);
    return created;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
};

const detectDeviceLabel = (): string => {
  if (typeof navigator === 'undefined') return 'Terminal Web';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'Téléphone Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iPhone / iPad';
  if (/windows|macintosh|linux/i.test(ua)) return 'PC / Supervision';
  return 'Terminal PDA';
};

interface AppContextType {
  products: Product[];
  clients: Client[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  stockMovements: StockMovement[];
  depots: Depot[];
  visibleDepots: Depot[];
  users: AppUser[];
  stockEntries: StockEntry[];
  activeDepot: Depot;
  config: PDAConfig;
  accessRole: AccessRole | null;
  currentUser: AppUser | null;
  lockedDepotId: string | null;
  isSuperAdmin: boolean;
  hasFormAccess: (form: FormPermissionKey) => boolean;
  hasActionAccess: (action: ActionPermissionKey) => boolean;
  authenticateWithPassword: (password: string) => {
    ok: boolean;
    role?: AccessRole;
    user?: AppUser;
    depot?: Depot;
    error?: string;
  };
  logoutSession: () => void;
  saveUser: (user: Omit<AppUser, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => AppUser;
  deleteUser: (userId: string) => void;
  activeTab: 'stock' | 'orders' | 'invoices' | 'payments' | 'scanner';
  setActiveTab: (tab: 'stock' | 'orders' | 'invoices' | 'payments' | 'scanner') => void;
  deviceMode: 'pda' | 'expanded';
  setDeviceMode: (mode: 'pda' | 'expanded') => void;
  ruggedBezel: boolean;
  setRuggedBezel: (val: boolean) => void;

  // Cloud Real-Time Sync & Multi-Phone Supervision
  firebaseUser: User | null;
  authReady: boolean;
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  lastCloudSyncAt: string | null;
  allowedEmails: string[];
  deviceSessions: DeviceSession[];
  localDeviceId: string;
  signInWithGoogleCloud: (options?: {
    preferRedirect?: boolean;
  }) => Promise<{ ok: boolean; error?: string; code?: string; canFallbackRedirect?: boolean; sha1?: string }>;
  signInWithEmailCloud: (
    email: string,
    password: string,
    mode?: 'signin' | 'signup'
  ) => Promise<{ ok: boolean; error?: string; code?: string; verificationSent?: boolean }>;
  resendCloudVerificationEmail: () => Promise<{ ok: boolean; error?: string }>;
  verifyCloudEmailNow: () => Promise<{ ok: boolean; error?: string }>;
  sendCloudPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  signOutGoogleCloud: () => Promise<void>;
  pushLocalDatabaseToCloud: () => Promise<boolean>;
  addAllowedCloudEmail: (email: string) => Promise<{ ok: boolean; error?: string }>;
  removeAllowedCloudEmail: (email: string) => Promise<{ ok: boolean; error?: string }>;

  // Stock operations
  adjustStock: (productId: string, qtyDelta: number, type: MovementType, reason: string, refDoc?: string, depotId?: string) => boolean;
  saveProduct: (product: Omit<Product, 'id' | 'updatedAt'> & { id?: string }) => Product;
  deleteProduct: (productId: string) => void;
  createStockEntry: (entryInput: Omit<StockEntry, 'id' | 'entryNumber' | 'operator'>) => StockEntry;

  // Depot operations
  setActiveDepotId: (depotId: string) => void;
  saveDepot: (depot: Omit<Depot, 'id'> & { id?: string }) => Depot;
  deleteDepot: (depotId: string) => void;

  // Client operations
  saveClient: (client: Omit<Client, 'id' | 'balance'> & { id?: string; balance?: number }) => Client;
  updateClientInitialBalance: (clientId: string, initialBalance: number) => void;
  deleteClient: (clientId: string) => void;

  // Price categories (Gros, Gros1, custom)
  priceCategories: string[];
  addPriceCategory: (name: string) => string | null;

  // Order operations
  createOrder: (orderInput: Omit<Order, 'id' | 'orderNumber' | 'date' | 'status' | 'operator'> & { date?: string; deductStock?: boolean }) => Order | null;
  updateOrder: (order: Order) => boolean;
  updateOrderStatus: (orderId: string, status: OrderStatus) => boolean;
  convertOrderToInvoice: (orderId: string, customDate?: string) => Invoice | null;

  // Invoice operations
  createInvoice: (invoiceInput: Omit<Invoice, 'id' | 'invoiceNumber' | 'date' | 'paidAmount' | 'remainingAmount' | 'status' | 'operator'> & { date?: string; deductStock?: boolean }) => Invoice;
  updateInvoice: (invoice: Invoice) => void;
  cancelInvoice: (invoiceId: string, options?: { reason?: string; restoreStock?: boolean }) => Invoice | null;
  cancelInvoiceLine: (
    invoiceId: string,
    productId: string,
    qtyToCancel: number,
    options?: { reason?: string; restoreStock?: boolean }
  ) => Invoice | null;
  refreshSalesPurchasePricesFromCatalog: (
    options?: RefreshSalesPurchasePricesOptions
  ) => RefreshSalesPurchasePricesResult;

  // Payment operations
  recordPayment: (paymentInput: {
    invoiceId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    referenceNote?: string;
    receivedCash?: number;
    receivedBilletsAmount?: number;
    receivedMonnaieAmount?: number;
    returnedChange?: number;
    returnedChangeBillets?: number;
    returnedChangeMonnaie?: number;
    cashBilletsAmount?: number;
    cashMonnaieAmount?: number;
  }) => Payment | null;
  recordClientPayment: (paymentInput: {
    clientId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    invoiceId?: string;
    settleTarget?: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE';
    referenceNote?: string;
    receivedCash?: number;
    receivedBilletsAmount?: number;
    receivedMonnaieAmount?: number;
    returnedChange?: number;
    returnedChangeBillets?: number;
    returnedChangeMonnaie?: number;
    cashBilletsAmount?: number;
    cashMonnaieAmount?: number;
  }) => Payment | null;
  deletePayment: (paymentId: string) => boolean;
  getClientFinancialSummary: (clientId: string) => ClientFinancialSummary;
  getCaisseFloat: (dateKey: string, depotScope?: string) => CaisseFloat;
  setCaisseFloat: (dateKey: string, billets: number, monnaie: number, depotScope?: string) => void;

  // Search & Scanner
  findProductByBarcodeOrCode: (codeOrBarcode: string) => Product | undefined;

  // Settings & Reset & Quit Save
  updateConfig: (newConfig: Partial<PDAConfig>) => void;
  clearAllData: () => void;
  loadDemoData: () => void;
  flushAllDataForSave: () => Promise<{
    savedLocally: boolean;
    syncedToCloud: boolean;
    cloudPending: boolean;
  }>;
  caisseFloats: Record<string, CaisseFloat>;
  importJSONData: (data: {
    config?: Partial<PDAConfig>;
    products?: Product[];
    clients?: Client[];
    orders?: Order[];
    invoices?: Invoice[];
    payments?: Payment[];
    caisseFloats?: Record<string, CaisseFloat>;
    stockMovements?: StockMovement[];
    depots?: Depot[];
    stockEntries?: StockEntry[];
    users?: AppUser[];
  }) => void;

  // Selected items for quick actions
  selectedProductId: string | null;
  setSelectedProductId: (id: string | null) => void;
  selectedOrderId: string | null;
  setSelectedOrderId: (id: string | null) => void;
  selectedInvoiceId: string | null;
  setSelectedInvoiceId: (id: string | null) => void;
}

const STORAGE_KEY_PREFIX = 'stockpda_v3_clean_';
const LOCAL_ACTIVE_DEPOT_KEY = 'stockpda_v3_local_active_depot';
const PENDING_CLOUD_REPLACE_KEY = `stockpda_v3_pending_cloud_replace_${WORKSPACE_ID}`;

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [localDeviceId] = useState<string>(() => getOrCreateLocalDeviceId());

  useEffect(() => {
    try {
      localStorage.removeItem('stockpda_pro_products');
      localStorage.removeItem('stockpda_pro_orders');
      localStorage.removeItem('stockpda_pro_invoices');
      localStorage.removeItem('stockpda_pro_payments');
      localStorage.removeItem('stockpda_pro_clients');
      localStorage.removeItem('stockpda_pro_movements');
    } catch {
      // Ignore error
    }
  }, []);

  const [depots, setDepots] = useState<Depot[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'depots');
    if (saved) {
      try {
        const parsed: Depot[] = JSON.parse(saved);
        return parsed.map((d, idx) => {
          const fallback = initialDepots.find((initD) => initD.id === d.id);
          return {
            ...d,
            password: d.password !== undefined ? d.password : fallback?.password || String(1001 + idx),
          };
        });
      } catch {
        return initialDepots;
      }
    }
    return initialDepots;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'products');
    if (saved) {
      try {
        const parsed: Product[] = JSON.parse(saved);
        return parsed.map((p) => {
          if ((!p.depotStock || Object.keys(p.depotStock).length === 0) && p.stockQty > 0) {
            return {
              ...p,
              depotStock: { 'depot-1': p.stockQty },
            };
          }
          if (p.depotStock && Object.keys(p.depotStock).length > 0) {
            const totalSum = Object.values(p.depotStock).reduce((s, q) => s + (Number(q) || 0), 0);
            if (totalSum !== p.stockQty) {
              return { ...p, stockQty: totalSum };
            }
          }
          return p;
        });
      } catch {
        return initialProducts;
      }
    }
    return initialProducts;
  });

  const [clients, setClients] = useState<Client[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'clients');
    return saved ? JSON.parse(saved) : initialClients;
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'orders');
    return saved ? JSON.parse(saved) : initialOrders;
  });

  const [invoices, setInvoices] = useState<Invoice[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'invoices');
    return saved ? JSON.parse(saved) : initialInvoices;
  });

  const [payments, setPayments] = useState<Payment[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'payments');
    return saved ? JSON.parse(saved) : initialPayments;
  });

  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'movements');
    return saved ? JSON.parse(saved) : initialStockMovements;
  });

  const [stockEntries, setStockEntries] = useState<StockEntry[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'stock_entries');
    return saved ? JSON.parse(saved) : initialStockEntries;
  });

  const [config, setConfig] = useState<PDAConfig>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'config');
    const localDepot = localStorage.getItem(LOCAL_ACTIVE_DEPOT_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...parsed,
          currency: 'TND',
          companyName:
            parsed.companyName && parsed.companyName !== 'STOCKPDA PRO'
              ? parsed.companyName
              : 'Ste Zitouni Frères de commerce',
          companyMF: parsed.companyMF || '1854487SPM000',
          companyPhone: parsed.companyPhone || '98405183 / 98231795',
          activeDepotId: localDepot || parsed.activeDepotId || 'depot-1',
          bePrefix: parsed.bePrefix || 'BE-2026',
          invoicePrefix: parsed.invoicePrefix || 'FACT-2026',
          superAdminPassword: parsed.superAdminPassword || 'admin',
        };
      } catch {
        return { ...initialConfig, activeDepotId: localDepot || initialConfig.activeDepotId };
      }
    }
    return { ...initialConfig, activeDepotId: localDepot || initialConfig.activeDepotId };
  });

  const [users, setUsers] = useState<AppUser[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'users');
    if (saved) {
      try {
        const parsed: AppUser[] = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  });

  const [caisseFloats, setCaisseFloats] = useState<Record<string, CaisseFloat>>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + 'caisse_floats');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return {};
      }
    }
    return {};
  });

  // Cloud & Auth State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('disconnected');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [allowedEmails, setAllowedEmails] = useState<string[]>([ADMIN_OWNER_EMAIL]);
  const [deviceSessions, setDeviceSessions] = useState<DeviceSession[]>([]);
  const cloudSyncActiveRef = useRef<boolean>(false);
  const cloudRestoreInProgressRef = useRef<boolean>(false);
  const lastSyncStampRef = useRef<number>(0);

  // Refs to latest snapshot state for clean initial cloud push without stale closures
  const latestDataRef = useRef({
    config,
    depots,
    users,
    products,
    clients,
    orders,
    invoices,
    payments,
    stockEntries,
    stockMovements,
    caisseFloats,
    allowedEmails,
  });

  useEffect(() => {
    latestDataRef.current = {
      config,
      depots,
      users,
      products,
      clients,
      orders,
      invoices,
      payments,
      stockEntries,
      stockMovements,
      caisseFloats,
      allowedEmails,
    };
  }, [
    config,
    depots,
    users,
    products,
    clients,
    orders,
    invoices,
    payments,
    stockEntries,
    stockMovements,
    caisseFloats,
    allowedEmails,
  ]);

  const cloudWriteQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Helper to sync an entity write to Firestore when authenticated & synced (FIFO ordered)
  const syncDocToCloud = <T extends { id: string }>(subcollection: string, entity: T) => {
    const user = auth.currentUser;
    if (!user || !cloudSyncActiveRef.current) return;
    cloudWriteQueueRef.current = cloudWriteQueueRef.current
      .then(() =>
        upsertSubcollectionDoc(subcollection, entity, user.uid, latestDataRef.current.allowedEmails)
      )
      .catch((err) => {
        console.error(`Cloud sync write failed (${subcollection}):`, err);
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const syncDeleteToCloud = (subcollection: string, docId: string) => {
    const user = auth.currentUser;
    if (!user || !cloudSyncActiveRef.current) return;
    cloudWriteQueueRef.current = cloudWriteQueueRef.current
      .then(() => deleteSubcollectionDoc(subcollection, docId))
      .catch((err) => {
        console.error(`Cloud sync delete failed (${subcollection}):`, err);
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  // Session d'accès (Super Admin, Utilisateur à accès restreint, ou Dépôt verrouillé par mot de passe)
  const [accessRole, setAccessRole] = useState<AccessRole | null>(() => {
    try {
      const saved = sessionStorage.getItem('stockpda_v3_auth_role');
      return saved === 'SUPER_ADMIN' || saved === 'DEPOT' || saved === 'USER' ? saved : null;
    } catch {
      return null;
    }
  });

  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('stockpda_v3_user_id');
    } catch {
      return null;
    }
  });

  const [lockedDepotId, setLockedDepotId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('stockpda_v3_locked_depot_id');
    } catch {
      return null;
    }
  });

  const isSuperAdmin = accessRole === 'SUPER_ADMIN';

  const currentUser: AppUser | null = useMemo(
    () =>
      accessRole === 'USER' && currentUserId
        ? users.find((u) => u.id === currentUserId) || null
        : null,
    [accessRole, currentUserId, users]
  );

  const activeOperatorName = currentUser ? currentUser.name : config.operatorName;

  const effectiveLockedDepotId =
    !isSuperAdmin ? currentUser?.depotId || lockedDepotId || depots[0]?.id || 'depot-1' : null;

  const visibleDepots: Depot[] = useMemo(
    () =>
      !isSuperAdmin && effectiveLockedDepotId
        ? depots.filter((d) => d.id === effectiveLockedDepotId)
        : depots,
    [isSuperAdmin, effectiveLockedDepotId, depots]
  );

  const activeDepot: Depot = useMemo(
    () =>
      (!isSuperAdmin && effectiveLockedDepotId
        ? depots.find((d) => d.id === effectiveLockedDepotId)
        : depots.find((d) => d.id === config.activeDepotId)) ||
      visibleDepots[0] ||
      depots[0] ||
      initialDepots[0],
    [isSuperAdmin, effectiveLockedDepotId, depots, config.activeDepotId, visibleDepots]
  );

  // =========================================================================
  // FIREBASE AUTH + REAL-TIME ONSNAPSHOT WORKSPACE SUBSCRIPTION
  // =========================================================================
  const googleSignInInFlightRef = useRef(false);

  const [cloudReconnectTick, setCloudReconnectTick] = useState(0);

  useEffect(() => {
    let unsubRealtime: (() => void) | null = null;

    getRedirectResult(auth).catch((err: unknown) => {
      const code = getFirebaseAuthErrorCode(err);
      if (code && code !== 'auth/no-auth-event') {
        setCloudError(formatFirebaseAuthError(err));
      }
    });

    let authSessionSeq = 0;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      const mySeq = ++authSessionSeq;
      if (unsubRealtime) {
        unsubRealtime();
        unsubRealtime = null;
      }

      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        cloudSyncActiveRef.current = false;
        setCloudStatus('disconnected');
        setCloudError(null);
        setDeviceSessions([]);
        return;
      }

      const userEmail = (user.email || '').trim().toLowerCase();
      if (!user.emailVerified || !userEmail) {
        cloudSyncActiveRef.current = false;
        setCloudStatus('error');
        setCloudError(
          `Votre adresse e-mail (${userEmail || 'inconnue'}) doit être vérifiée une fois. Cliquez sur le lien reçu par e-mail puis appuyez sur « Vérifier maintenant ».`
        );
        return;
      }

      setCloudStatus('connecting');
      setCloudError(null);

      const withCloudTimeout = <T,>(promise: Promise<T>, ms: number, stepLabel: string): Promise<T> => {
        let timerId: number | null = null;
        return Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timerId = window.setTimeout(() => {
              reject(new Error(`Délai dépassé (${stepLabel}) : impossible d'obtenir une réponse de Firestore.`));
            }, ms);
          }),
        ]).finally(() => {
          if (timerId !== null) window.clearTimeout(timerId);
        });
      };

      try {
        let ws = await withCloudTimeout(
          fetchWorkspaceDocument(userEmail),
          15000,
          'lecture espace Cloud'
        );
        if (mySeq !== authSessionSeq) return;
        const cloudBootKey = `stockpda_v3_cloud_synced_${WORKSPACE_ID}`;
        const hasPendingCloudReplace = (() => {
          try {
            return localStorage.getItem(PENDING_CLOUD_REPLACE_KEY) === '1';
          } catch {
            return false;
          }
        })();

        if (!ws) {
          if (userEmail === ADMIN_OWNER_EMAIL) {
            const snap = latestDataRef.current;
            const ensured = await withCloudTimeout(
              ensureWorkspaceExists({
                uid: user.uid,
                userEmail,
                config: snap.config,
                allowedEmails: snap.allowedEmails,
              }),
              15000,
              'création espace Cloud'
            );
            if (mySeq !== authSessionSeq) return;
            ws = ensured.workspace;
            await withCloudTimeout(
              pushFullDatasetToCloud({
                uid: user.uid,
                userEmail,
                allowedEmails: ws.allowedEmails,
                config: snap.config,
                depots: snap.depots,
                users: snap.users,
                products: snap.products,
                clients: snap.clients,
                orders: snap.orders,
                invoices: snap.invoices,
                payments: snap.payments,
                stockEntries: snap.stockEntries,
                stockMovements: snap.stockMovements,
                caisseFloats: snap.caisseFloats,
              }),
              90000,
              'envoi initial des données'
            );
            try {
              localStorage.setItem(cloudBootKey, '1');
              localStorage.removeItem(PENDING_CLOUD_REPLACE_KEY);
            } catch {
              // Ignore
            }
          } else {
            cloudSyncActiveRef.current = false;
            setCloudStatus('error');
            setCloudError(
              "Aucun espace société trouvé ou accès non autorisé. Le Super Admin doit d'abord activer le Cloud et autoriser votre Gmail."
            );
            return;
          }
        } else if (userEmail === ADMIN_OWNER_EMAIL && hasPendingCloudReplace) {
          const snap = latestDataRef.current;
          await withCloudTimeout(
            replaceFullDatasetInCloud({
              uid: user.uid,
              userEmail,
              allowedEmails: ws.allowedEmails,
              config: snap.config,
              depots: snap.depots,
              users: snap.users,
              products: snap.products,
              clients: snap.clients,
              orders: snap.orders,
              invoices: snap.invoices,
              payments: snap.payments,
              stockEntries: snap.stockEntries,
              stockMovements: snap.stockMovements,
              caisseFloats: snap.caisseFloats,
            }),
            90000,
            'remplacement Cloud'
          );
          try {
            localStorage.removeItem(PENDING_CLOUD_REPLACE_KEY);
            localStorage.setItem(cloudBootKey, '1');
          } catch {
            // Ignore
          }
        } else if (
          userEmail === ADMIN_OWNER_EMAIL &&
          !localStorage.getItem(cloudBootKey)
        ) {
          const snap = latestDataRef.current;
          const hasLocalData =
            snap.products.length > 0 ||
            snap.clients.length > 0 ||
            snap.orders.length > 0 ||
            snap.invoices.length > 0 ||
            snap.payments.length > 0 ||
            snap.stockEntries.length > 0;
          if (hasLocalData) {
            await withCloudTimeout(
              pushFullDatasetToCloud({
                uid: user.uid,
                userEmail,
                allowedEmails: ws.allowedEmails,
                config: snap.config,
                depots: snap.depots,
                users: snap.users,
                products: snap.products,
                clients: snap.clients,
                orders: snap.orders,
                invoices: snap.invoices,
                payments: snap.payments,
                stockEntries: snap.stockEntries,
                stockMovements: snap.stockMovements,
                caisseFloats: snap.caisseFloats,
              }),
              90000,
              'synchronisation initiale'
            );
          }
          try {
            localStorage.setItem(cloudBootKey, '1');
          } catch {
            // Ignore
          }
        }

        if (mySeq !== authSessionSeq) return;

        const normalizedEmails = normalizeAllowedEmails(ws.allowedEmails);
        setAllowedEmails(normalizedEmails);
        cloudSyncActiveRef.current = true;
        setCloudStatus(navigator.onLine === false ? 'offline' : 'synced');

        // Coalesce rapid initial/burst onSnapshot callbacks into one non-blocking transition
        let cloudBatchTimer: number | null = null;
        const pendingPatch: {
          allowedEmails?: string[];
          wsConfig?: PDAConfig;
          depots?: Depot[];
          users?: AppUser[];
          products?: Product[];
          clients?: Client[];
          orders?: Order[];
          invoices?: Invoice[];
          payments?: Payment[];
          stockEntries?: StockEntry[];
          stockMovements?: StockMovement[];
          caisseFloats?: Record<string, CaisseFloat>;
          deviceSessions?: DeviceSession[];
        } = {};

        const flushCloudBatch = () => {
          cloudBatchTimer = null;
          if (cloudRestoreInProgressRef.current) return;
          const patch = { ...pendingPatch };
          (Object.keys(pendingPatch) as Array<keyof typeof pendingPatch>).forEach((k) => {
            delete pendingPatch[k];
          });
          startTransition(() => {
            if (patch.allowedEmails !== undefined) setAllowedEmails(patch.allowedEmails);
            if (patch.wsConfig !== undefined) {
              const cfg = patch.wsConfig;
              setConfig((prev) => {
                let localActiveDepot: string | null = null;
                try {
                  localActiveDepot = localStorage.getItem(LOCAL_ACTIVE_DEPOT_KEY);
                } catch {
                  localActiveDepot = null;
                }
                return {
                  ...prev,
                  ...cfg,
                  deviceSerial: prev.deviceSerial,
                  activeDepotId: localActiveDepot || prev.activeDepotId || cfg.activeDepotId || 'depot-1',
                  currency: 'TND',
                };
              });
            }
            if (patch.depots !== undefined && patch.depots.length > 0) setDepots(patch.depots);
            if (patch.users !== undefined) setUsers(patch.users);
            if (patch.products !== undefined) setProducts(patch.products);
            if (patch.clients !== undefined) setClients(patch.clients);
            if (patch.orders !== undefined) setOrders(patch.orders);
            if (patch.invoices !== undefined) setInvoices(patch.invoices);
            if (patch.payments !== undefined) setPayments(patch.payments);
            if (patch.stockEntries !== undefined) setStockEntries(patch.stockEntries);
            if (patch.stockMovements !== undefined) setStockMovements(patch.stockMovements);
            if (patch.caisseFloats !== undefined) setCaisseFloats(patch.caisseFloats);
            if (patch.deviceSessions !== undefined) setDeviceSessions(patch.deviceSessions);
          });
        };

        const scheduleCloudBatch = () => {
          if (cloudBatchTimer !== null) return;
          cloudBatchTimer = window.setTimeout(flushCloudBatch, 45);
        };

        const rawUnsub = subscribeWorkspaceRealtime(userEmail, {
          onWorkspace: (wsDoc) => {
            if (!wsDoc || cloudRestoreInProgressRef.current) return;
            pendingPatch.allowedEmails = normalizeAllowedEmails(wsDoc.allowedEmails);
            if (wsDoc.config) {
              pendingPatch.wsConfig = wsDoc.config;
            }
            scheduleCloudBatch();
          },
          onDepots: (cloudDepots) => {
            if (cloudRestoreInProgressRef.current) return;
            if (cloudDepots.length > 0) {
              pendingPatch.depots = cloudDepots;
              scheduleCloudBatch();
            }
          },
          onUsers: (cloudUsers) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.users = cloudUsers;
            scheduleCloudBatch();
          },
          onProducts: (cloudProducts) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.products = cloudProducts;
            scheduleCloudBatch();
          },
          onClients: (cloudClients) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.clients = cloudClients;
            scheduleCloudBatch();
          },
          onOrders: (cloudOrders) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.orders = cloudOrders;
            scheduleCloudBatch();
          },
          onInvoices: (cloudInvoices) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.invoices = cloudInvoices;
            scheduleCloudBatch();
          },
          onPayments: (cloudPayments) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.payments = cloudPayments;
            scheduleCloudBatch();
          },
          onStockEntries: (cloudEntries) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.stockEntries = cloudEntries;
            scheduleCloudBatch();
          },
          onStockMovements: (cloudMovs) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.stockMovements = cloudMovs;
            scheduleCloudBatch();
          },
          onCaisseFloats: (cloudFloats) => {
            if (cloudRestoreInProgressRef.current) return;
            pendingPatch.caisseFloats = cloudFloats;
            scheduleCloudBatch();
          },
          onDeviceSessions: (sessions) => {
            pendingPatch.deviceSessions = sessions;
            scheduleCloudBatch();
          },
          onSyncActivity: (fromCache) => {
            if (cloudRestoreInProgressRef.current) return;
            const nextStatus: CloudSyncStatus = fromCache && !navigator.onLine ? 'offline' : 'synced';
            setCloudStatus((prev) => (prev === nextStatus ? prev : nextStatus));
            setCloudError((prev) => (prev === null ? prev : null));
            const nowMs = Date.now();
            if (nowMs - lastSyncStampRef.current >= 15000) {
              lastSyncStampRef.current = nowMs;
              startTransition(() => {
                setLastCloudSyncAt(new Date(nowMs).toISOString());
              });
            }
          },
          onError: (err) => {
            setCloudStatus('error');
            setCloudError(formatCloudConnectionError(err));
          },
        });
        unsubRealtime = () => {
          if (cloudBatchTimer !== null) {
            window.clearTimeout(cloudBatchTimer);
            cloudBatchTimer = null;
          }
          rawUnsub();
        };
      } catch (err) {
        if (mySeq !== authSessionSeq) return;
        cloudSyncActiveRef.current = false;
        setCloudStatus('error');
        setCloudError(formatCloudConnectionError(err));
      }
    });

    return () => {
      authSessionSeq++;
      unsubAuth();
      if (unsubRealtime) unsubRealtime();
    };
  }, [cloudReconnectTick]);

  // Device session live heartbeat for Super Admin real-time monitoring across phones
  useEffect(() => {
    if (!firebaseUser || (cloudStatus !== 'synced' && cloudStatus !== 'offline')) return;

    const sendHeartbeat = () => {
      if (!auth.currentUser || !cloudSyncActiveRef.current) return;
      const sessionPayload: DeviceSession = {
        id: localDeviceId,
        deviceSerial: (config.deviceSerial || 'PDA-01').slice(0, 80),
        deviceLabel: detectDeviceLabel(),
        depotId: activeDepot?.id || 'depot-1',
        depotName: activeDepot?.name || 'Dépôt',
        operatorName: activeOperatorName || 'Opérateur',
        accessRole: accessRole || 'VERROUILLÉ',
        userEmail: (auth.currentUser.email || '').toLowerCase(),
        platform: (typeof navigator !== 'undefined' ? navigator.platform : 'Web').slice(0, 64),
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        lastSeenAt: new Date().toISOString(),
      };
      void upsertSubcollectionDoc(
        'deviceSessions',
        sessionPayload,
        auth.currentUser.uid,
        latestDataRef.current.allowedEmails
      ).catch(() => {
        // Non-blocking heartbeat error
      });
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 45000);
    window.addEventListener('online', sendHeartbeat);
    window.addEventListener('focus', sendHeartbeat);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', sendHeartbeat);
      window.removeEventListener('focus', sendHeartbeat);
    };
  }, [firebaseUser, cloudStatus, activeDepot?.id, activeDepot?.name, activeOperatorName, accessRole, config.deviceSerial, localDeviceId]);

  const signInWithGoogleCloud = async (options?: {
    preferRedirect?: boolean;
  }): Promise<{ ok: boolean; error?: string; code?: string; canFallbackRedirect?: boolean; sha1?: string }> => {
    if (googleSignInInFlightRef.current) {
      return {
        ok: false,
        code: 'auth/cancelled-popup-request',
        error: 'Une fenêtre de connexion Google est déjà ouverte. Patientez quelques instants.',
      };
    }

    const useNativeAndroidGoogle = isNativeGoogleAuthAvailable();
    const isNativeAndroid = Capacitor.isNativePlatform();
    const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
    const useRedirect = Boolean(options?.preferRedirect) || isNativeAndroid;

    googleSignInInFlightRef.current = true;
    try {
      setCloudError(null);
      if (useNativeAndroidGoogle) {
        const nativeRes = await signInWithNativeAndroidGoogle();
        if (!nativeRes.ok && nativeRes.error && nativeRes.code !== 'auth/popup-closed-by-user') {
          setCloudError(nativeRes.error);
        }
        return nativeRes;
      }
      if (useRedirect) {
        await signInWithRedirect(auth, googleProvider);
        return { ok: true };
      }
      await signInWithPopup(auth, googleProvider);
      return { ok: true };
    } catch (err: unknown) {
      const code = getFirebaseAuthErrorCode(err);
      const friendlyMsg = formatFirebaseAuthError(err);
      const isPopupErr = isPopupAuthError(err);
      if (!isPopupErr) {
        setCloudError(friendlyMsg);
      }
      return {
        ok: false,
        code,
        error: friendlyMsg,
        canFallbackRedirect: isPopupErr && isTopLevelWindow,
      };
    } finally {
      googleSignInInFlightRef.current = false;
    }
  };

  const signInWithEmailCloud = async (
    emailInput: string,
    passwordInput: string,
    mode: 'signin' | 'signup' = 'signin'
  ): Promise<{ ok: boolean; error?: string; code?: string; verificationSent?: boolean }> => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, code: 'auth/invalid-email', error: 'Saisissez une adresse e-mail valide.' };
    }
    if (!passwordInput || passwordInput.length < 6) {
      return {
        ok: false,
        code: 'auth/weak-password',
        error: 'Saisissez un mot de passe d’au moins 6 caractères.',
      };
    }

    try {
      setCloudError(null);
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, passwordInput);
        if (cred.user && !cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Non-blocking; user can resend from UI
          }
          return {
            ok: true,
            verificationSent: true,
          };
        }
        return { ok: true };
      }

      const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
      if (cred.user && !cred.user.emailVerified) {
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-blocking
        }
        return {
          ok: true,
          verificationSent: true,
        };
      }
      return { ok: true };
    } catch (err: unknown) {
      const code = getFirebaseAuthErrorCode(err);
      const friendlyMsg = formatFirebaseAuthError(err);
      setCloudError(friendlyMsg);
      return { ok: false, code, error: friendlyMsg };
    }
  };

  const resendCloudVerificationEmail = async (): Promise<{ ok: boolean; error?: string }> => {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, error: 'Aucun compte connecté.' };
    }
    try {
      await sendEmailVerification(user);
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: formatFirebaseAuthError(err) };
    }
  };

  const verifyCloudEmailNow = async (): Promise<{ ok: boolean; error?: string }> => {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, error: 'Aucun compte connecté.' };
    }
    try {
      await user.reload();
      await user.getIdToken(true);
      const refreshed = auth.currentUser;
      setFirebaseUser(refreshed ? ({ ...refreshed } as User) : null);
      if (!refreshed?.emailVerified) {
        return {
          ok: false,
          error: 'E-mail pas encore confirmé. Ouvrez le lien reçu dans votre boîte mail (vérifiez les spams) puis réessayez.',
        };
      }
      setCloudError(null);
      setCloudReconnectTick((t) => t + 1);
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: formatFirebaseAuthError(err) };
    }
  };

  const sendCloudPasswordReset = async (
    emailInput: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, error: 'Saisissez votre adresse e-mail ci-dessus pour recevoir le lien de réinitialisation.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: formatFirebaseAuthError(err) };
    }
  };

  const signOutGoogleCloud = async (): Promise<void> => {
    cloudSyncActiveRef.current = false;
    signOutNativeAndroidGoogle();
    await signOut(auth);
    setCloudStatus('disconnected');
    setCloudError(null);
    setDeviceSessions([]);
  };

  const pushLocalDatabaseToCloud = async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user || !user.email) return false;
    try {
      setCloudStatus('connecting');
      setCloudError(null);
      const snap = latestDataRef.current;
      const hasPendingCloudReplace = (() => {
        try {
          return localStorage.getItem(PENDING_CLOUD_REPLACE_KEY) === '1';
        } catch {
          return false;
        }
      })();
      const payload = {
        uid: user.uid,
        userEmail: user.email.toLowerCase(),
        allowedEmails: snap.allowedEmails,
        config: snap.config,
        depots: snap.depots,
        users: snap.users,
        products: snap.products,
        clients: snap.clients,
        orders: snap.orders,
        invoices: snap.invoices,
        payments: snap.payments,
        stockEntries: snap.stockEntries,
        stockMovements: snap.stockMovements,
        caisseFloats: snap.caisseFloats,
      };
      if (hasPendingCloudReplace) {
        cloudRestoreInProgressRef.current = true;
        try {
          await replaceFullDatasetInCloud(payload);
        } finally {
          cloudRestoreInProgressRef.current = false;
        }
      } else {
        await pushFullDatasetToCloud(payload);
      }
      try {
        localStorage.removeItem(PENDING_CLOUD_REPLACE_KEY);
        localStorage.setItem(`stockpda_v3_cloud_synced_${WORKSPACE_ID}`, '1');
      } catch {
        // Ignore
      }
      setCloudStatus('synced');
      setCloudError(null);
      setLastCloudSyncAt(new Date().toISOString());
      if (config.soundEnabled) playScanBeep(true);
      return true;
    } catch (err) {
      setCloudStatus('error');
      setCloudError(formatCloudConnectionError(err));
      return false;
    }
  };

  const addAllowedCloudEmail = async (
    emailInput: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const user = auth.currentUser;
    if (!isSuperAdmin || !user || !user.email) {
      return { ok: false, error: 'Connectez-vous au Cloud en tant que Super Admin.' };
    }
    const clean = emailInput.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return { ok: false, error: 'Adresse Gmail invalide.' };
    }
    if (allowedEmails.includes(clean)) {
      return { ok: false, error: 'Cet email est déjà autorisé.' };
    }
    if (allowedEmails.length >= 20) {
      return { ok: false, error: 'Limite de 20 comptes Google autorisés atteinte.' };
    }
    const nextEmails = normalizeAllowedEmails([...allowedEmails, clean]);
    try {
      setAllowedEmails(nextEmails);
      await propagateAllowedEmails(user.email.toLowerCase(), nextEmails);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const removeAllowedCloudEmail = async (
    emailInput: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const user = auth.currentUser;
    if (!isSuperAdmin || !user || !user.email) {
      return { ok: false, error: 'Action réservée au Super Admin connecté au Cloud.' };
    }
    const clean = emailInput.trim().toLowerCase();
    if (clean === ADMIN_OWNER_EMAIL) {
      return { ok: false, error: 'Le compte propriétaire Super Admin ne peut pas être retiré.' };
    }
    const nextEmails = normalizeAllowedEmails(allowedEmails.filter((e) => e !== clean));
    try {
      setAllowedEmails(nextEmails);
      await propagateAllowedEmails(user.email.toLowerCase(), nextEmails);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const hasFormAccess = useCallback(
    (form: FormPermissionKey): boolean => {
      if (isSuperAdmin) return true;
      if (accessRole === 'USER') {
        return Boolean(currentUser && currentUser.active && currentUser.allowedForms.includes(form));
      }
      if (accessRole === 'DEPOT') {
        const lockedDepot = depots.find((d) => d.id === (lockedDepotId || activeDepot.id));
        if (lockedDepot?.allowedForms) {
          return lockedDepot.allowedForms.includes(form);
        }
        return true;
      }
      return false;
    },
    [isSuperAdmin, accessRole, currentUser, depots, lockedDepotId, activeDepot.id]
  );

  const hasActionAccess = useCallback(
    (action: ActionPermissionKey): boolean => {
      if (isSuperAdmin) return true;
      const parentForm = getParentFormForAction(action);
      if (!hasFormAccess(parentForm)) return false;

      if (accessRole === 'USER') {
        if (!currentUser || !currentUser.active) return false;
        if (currentUser.allowedActions === undefined) return true;
        return currentUser.allowedActions.includes(action);
      }
      if (accessRole === 'DEPOT') {
        const lockedDepot = depots.find((d) => d.id === (lockedDepotId || activeDepot.id));
        if (lockedDepot?.allowedActions === undefined) return true;
        return lockedDepot.allowedActions.includes(action);
      }
      return false;
    },
    [isSuperAdmin, hasFormAccess, accessRole, currentUser, depots, lockedDepotId, activeDepot.id]
  );

  const authenticateWithPassword = (
    passwordInput: string
  ): { ok: boolean; role?: AccessRole; user?: AppUser; depot?: Depot; error?: string } => {
    const pwd = passwordInput.trim();
    if (!pwd) {
      return { ok: false, error: 'Veuillez saisir un mot de passe.' };
    }

    const adminPwd = (config.superAdminPassword || 'admin').trim();
    if (pwd === adminPwd) {
      setAccessRole('SUPER_ADMIN');
      setCurrentUserId(null);
      setLockedDepotId(null);
      try {
        sessionStorage.setItem('stockpda_v3_auth_role', 'SUPER_ADMIN');
        sessionStorage.removeItem('stockpda_v3_user_id');
        sessionStorage.removeItem('stockpda_v3_locked_depot_id');
      } catch {
        // Ignore
      }
      if (config.soundEnabled) playScanBeep(true);
      return { ok: true, role: 'SUPER_ADMIN' };
    }

    const matchedUser = users.find((u) => u.password && u.password.trim() === pwd);
    if (matchedUser) {
      if (!matchedUser.active) {
        return {
          ok: false,
          error: `Le compte "${matchedUser.name}" est désactivé. Contactez l'administrateur.`,
        };
      }
      const userDepot = depots.find((d) => d.id === matchedUser.depotId) || depots[0] || initialDepots[0];
      const targetDepotId = userDepot?.id || 'depot-1';

      setAccessRole('USER');
      setCurrentUserId(matchedUser.id);
      setLockedDepotId(targetDepotId);
      setConfig((prev) => ({ ...prev, activeDepotId: targetDepotId }));
      try {
        localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, targetDepotId);
      } catch {
        // Ignore
      }
      setActiveTab(getFirstPermittedTab((f) => matchedUser.allowedForms.includes(f)));

      try {
        sessionStorage.setItem('stockpda_v3_auth_role', 'USER');
        sessionStorage.setItem('stockpda_v3_user_id', matchedUser.id);
        sessionStorage.setItem('stockpda_v3_locked_depot_id', targetDepotId);
      } catch {
        // Ignore
      }
      if (config.soundEnabled) playScanBeep(true);
      return { ok: true, role: 'USER', user: matchedUser, depot: userDepot };
    }

    const matchedDepot = depots.find((d) => d.password && d.password.trim() === pwd);
    if (matchedDepot) {
      const depotAllowed = matchedDepot.allowedForms || ALL_FORM_KEYS;
      setAccessRole('DEPOT');
      setCurrentUserId(null);
      setLockedDepotId(matchedDepot.id);
      setConfig((prev) => ({ ...prev, activeDepotId: matchedDepot.id }));
      try {
        localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, matchedDepot.id);
      } catch {
        // Ignore
      }
      setActiveTab(getFirstPermittedTab((f) => depotAllowed.includes(f)));
      try {
        sessionStorage.setItem('stockpda_v3_auth_role', 'DEPOT');
        sessionStorage.removeItem('stockpda_v3_user_id');
        sessionStorage.setItem('stockpda_v3_locked_depot_id', matchedDepot.id);
      } catch {
        // Ignore
      }
      if (config.soundEnabled) playScanBeep(true);
      return { ok: true, role: 'DEPOT', depot: matchedDepot };
    }

    return {
      ok: false,
      error: 'Mot de passe incorrect. Vérifiez votre mot de passe Utilisateur, Dépôt ou Super Admin.',
    };
  };

  const logoutSession = () => {
    setAccessRole(null);
    setCurrentUserId(null);
    setLockedDepotId(null);
    try {
      sessionStorage.removeItem('stockpda_v3_auth_role');
      sessionStorage.removeItem('stockpda_v3_user_id');
      sessionStorage.removeItem('stockpda_v3_locked_depot_id');
    } catch {
      // Ignore
    }
  };

  const [activeTab, setActiveTab] = useState<'stock' | 'orders' | 'invoices' | 'payments' | 'scanner'>('stock');
  const [deviceMode, setDeviceMode] = useState<'pda' | 'expanded'>('pda');
  const [ruggedBezel, setRuggedBezel] = useState<boolean>(true);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  // One-time migration: snapshot purchase price onto existing orders & invoices
  useEffect(() => {
    try {
      const migrationKey = STORAGE_KEY_PREFIX + 'purchase_snapshot_v1';
      if (localStorage.getItem(migrationKey) === '1') return;

      let anyOrderChanged = false;
      const nextOrders = orders.map((ord) => {
        const needsSnapshot = ord.items.some(
          (it) => typeof it.purchasePriceHT !== 'number' || isNaN(it.purchasePriceHT)
        );
        if (!needsSnapshot) return ord;
        anyOrderChanged = true;
        return {
          ...ord,
          items: ord.items.map((it) => snapshotOrderItemPurchaseFields(it, products, false)),
        };
      });

      let anyInvoiceChanged = false;
      const nextInvoices = invoices.map((inv) => {
        const needsSnapshot = inv.items.some(
          (it) => typeof it.purchasePriceHT !== 'number' || isNaN(it.purchasePriceHT)
        );
        if (!needsSnapshot) return inv;
        anyInvoiceChanged = true;
        return {
          ...inv,
          items: inv.items.map((it) => snapshotOrderItemPurchaseFields(it, products, false)),
        };
      });

      if (anyOrderChanged) setOrders(nextOrders);
      if (anyInvoiceChanged) setInvoices(nextInvoices);

      localStorage.setItem(migrationKey, '1');
    } catch {
      // Ignore storage error
    }
  }, []);

  // Auto-sync to localStorage (debounced & staggered one key per frame to prevent main-thread JSON.stringify stalls)
  const storageMountSkipRef = useRef(true);
  const dirtyStorageKeysRef = useRef<Set<string>>(new Set());
  const storageFlushTimerRef = useRef<number | null>(null);

  const flushDirtyStorageKeys = useCallback((flushAllSync = false) => {
    if (storageFlushTimerRef.current !== null) {
      window.clearTimeout(storageFlushTimerRef.current);
      storageFlushTimerRef.current = null;
    }
    const keys = dirtyStorageKeysRef.current;
    if (keys.size === 0) return;
    const snap = latestDataRef.current;
    const keyMap: Record<string, unknown> = {
      products: snap.products,
      clients: snap.clients,
      orders: snap.orders,
      invoices: snap.invoices,
      payments: snap.payments,
      caisse_floats: snap.caisseFloats,
      movements: snap.stockMovements,
      depots: snap.depots,
      stock_entries: snap.stockEntries,
      config: snap.config,
      users: snap.users,
    };

    if (flushAllSync) {
      try {
        keys.forEach((k) => {
          if (k in keyMap) {
            localStorage.setItem(STORAGE_KEY_PREFIX + k, JSON.stringify(keyMap[k]));
          }
        });
      } catch {
        // Ignore storage quota errors
      }
      keys.clear();
      return;
    }

    const firstIter = keys.values().next();
    if (firstIter.done) return;
    const nextKey = firstIter.value;
    keys.delete(nextKey);
    try {
      if (nextKey in keyMap) {
        localStorage.setItem(STORAGE_KEY_PREFIX + nextKey, JSON.stringify(keyMap[nextKey]));
      }
    } catch {
      // Ignore storage quota errors
    }
    if (keys.size > 0) {
      storageFlushTimerRef.current = window.setTimeout(() => flushDirtyStorageKeys(false), 20);
    }
  }, []);

  const scheduleStorageKeyWrite = useCallback(
    (key: string) => {
      if (storageMountSkipRef.current) return;
      dirtyStorageKeysRef.current.add(key);
      if (storageFlushTimerRef.current !== null) {
        window.clearTimeout(storageFlushTimerRef.current);
      }
      storageFlushTimerRef.current = window.setTimeout(() => flushDirtyStorageKeys(false), 220);
    },
    [flushDirtyStorageKeys]
  );

  useEffect(() => {
    storageMountSkipRef.current = false;
    const handlePageFlush = () => {
      flushDirtyStorageKeys(true);
    };
    window.addEventListener('pagehide', handlePageFlush);
    window.addEventListener('beforeunload', handlePageFlush);
    return () => {
      window.removeEventListener('pagehide', handlePageFlush);
      window.removeEventListener('beforeunload', handlePageFlush);
      flushDirtyStorageKeys(true);
    };
  }, [flushDirtyStorageKeys]);

  useEffect(() => {
    scheduleStorageKeyWrite('products');
  }, [products, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('clients');
  }, [clients, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('orders');
  }, [orders, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('invoices');
  }, [invoices, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('payments');
  }, [payments, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('caisse_floats');
  }, [caisseFloats, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('movements');
  }, [stockMovements, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('depots');
  }, [depots, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('stock_entries');
  }, [stockEntries, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('config');
  }, [config, scheduleStorageKeyWrite]);

  useEffect(() => {
    scheduleStorageKeyWrite('users');
  }, [users, scheduleStorageKeyWrite]);

  // Guard active session & keep activeTab aligned with allowed forms
  useEffect(() => {
    if (accessRole === 'USER') {
      const found = currentUserId ? users.find((u) => u.id === currentUserId) : undefined;
      if (!found || !found.active) {
        logoutSession();
        return;
      }
    }
    if (accessRole && !isSuperAdmin) {
      const tabAllowed =
        (activeTab === 'stock' && hasFormAccess('stock')) ||
        (activeTab === 'orders' && hasFormAccess('orders')) ||
        (activeTab === 'invoices' && hasFormAccess('invoices')) ||
        (activeTab === 'payments' && hasFormAccess('payments'));
      if (!tabAllowed) {
        setActiveTab(getFirstPermittedTab(hasFormAccess));
      }
    }
  }, [accessRole, currentUserId, users, depots, activeTab, isSuperAdmin]);

  // Adjust stock quantity for a specific depot
  const adjustStock = (
    productId: string,
    qtyDelta: number,
    type: MovementType,
    reason: string,
    refDoc?: string,
    depotId?: string
  ): boolean => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return false;

    const targetDepotId =
      !isSuperAdmin && effectiveLockedDepotId ? effectiveLockedDepotId : depotId || activeDepot.id;
    const targetDepot = depots.find((d) => d.id === targetDepotId) || activeDepot;

    const currentDepotStock = prod.depotStock || {};
    const prevDepotQty = Number(currentDepotStock[targetDepot.id] || 0);
    const newDepotQty = Math.max(0, prevDepotQty + qtyDelta);
    const updatedDepotStock = {
      ...currentDepotStock,
      [targetDepot.id]: newDepotQty,
    };

    const newTotalQty = Object.values(updatedDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0);
    const nowIso = new Date().toISOString();

    const updatedProduct: Product = {
      ...prod,
      stockQty: newTotalQty,
      depotStock: updatedDepotStock,
      updatedAt: nowIso,
    };

    const movement: StockMovement = {
      id: makeUniqueId('mov'),
      productId: prod.id,
      productName: prod.name,
      productCode: prod.code,
      date: nowIso,
      type,
      qty: Math.abs(qtyDelta),
      previousQty: prevDepotQty,
      newQty: newDepotQty,
      reason: reason || (qtyDelta >= 0 ? 'Entrée de stock' : 'Sortie de stock'),
      referenceDoc: refDoc,
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      operator: activeOperatorName,
    };

    setProducts((prev) => prev.map((p) => (p.id === productId ? updatedProduct : p)));
    setStockMovements((prev) => [movement, ...prev]);

    syncDocToCloud('products', updatedProduct);
    syncDocToCloud('stockMovements', movement);

    if (config.soundEnabled) playScanBeep(true);
    if (config.vibrationEnabled) triggerHaptic(30);

    return true;
  };

  const priceCategories = useMemo(
    () => getMergedPriceCategories(config.priceCategories, products, clients),
    [config.priceCategories, products, clients]
  );

  const registerPriceCategories = useCallback(
    (rawNames: Array<string | undefined | null>) => {
      const cleanAdditions = rawNames
        .map((n) => normalizePriceCategoryName(n))
        .filter((n) => n.length > 0);
      if (cleanAdditions.length === 0) return;
      const merged = getMergedPriceCategories([...(config.priceCategories || []), ...cleanAdditions]);
      const currentMerged = getMergedPriceCategories(config.priceCategories);
      if (
        merged.length !== currentMerged.length ||
        merged.some((v, idx) => currentMerged[idx] !== v)
      ) {
        const nextConfig: PDAConfig = { ...config, priceCategories: merged, currency: 'TND' };
        setConfig(nextConfig);
        if (auth.currentUser && cloudSyncActiveRef.current && isSuperAdmin) {
          void updateWorkspaceConfigDoc(nextConfig, latestDataRef.current.allowedEmails).catch(
            (err) => console.error('Cloud priceCategories update failed:', err)
          );
        }
      }
    },
    [config, isSuperAdmin]
  );

  const addPriceCategory = useCallback(
    (name: string): string | null => {
      const clean = normalizePriceCategoryName(name);
      if (!clean) return null;
      const existingMatch = priceCategories.find(
        (c) => c.toLowerCase() === clean.toLowerCase()
      );
      if (existingMatch) return existingMatch;
      registerPriceCategories([clean]);
      return clean;
    },
    [priceCategories, registerPriceCategories]
  );

  const sanitizePriceMap = (
    raw?: Record<string, number>
  ): Record<string, number> | undefined => {
    if (!raw || typeof raw !== 'object') return undefined;
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      const cleanKey = normalizePriceCategoryName(k);
      const num = Number(v);
      if (cleanKey && Number.isFinite(num) && num > 0) {
        cleaned[cleanKey] = Number(num.toFixed(3));
      }
    }
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  };

  // Save product (create or update)
  const saveProduct = (productInput: Omit<Product, 'id' | 'updatedAt'> & { id?: string }): Product => {
    const isEdit = !!productInput.id;
    let saved: Product;

    const cleanCategoryPrices =
      'categoryPricesTTC' in productInput
        ? sanitizePriceMap(productInput.categoryPricesTTC)
        : undefined;
    const cleanPieceCategoryPrices =
      'pieceCategoryPricesTTC' in productInput
        ? sanitizePriceMap(productInput.pieceCategoryPricesTTC)
        : undefined;

    if (isEdit) {
      const existing = products.find((p) => p.id === productInput.id);
      const preservedDepotStock = productInput.depotStock || existing?.depotStock;
      const computedStockQty =
        preservedDepotStock && Object.keys(preservedDepotStock).length > 0
          ? Object.values(preservedDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0)
          : productInput.stockQty !== undefined
          ? Number(productInput.stockQty)
          : existing?.stockQty ?? 0;

      saved = {
        ...(productInput as Product),
        categoryPricesTTC:
          'categoryPricesTTC' in productInput
            ? cleanCategoryPrices
            : existing?.categoryPricesTTC,
        pieceCategoryPricesTTC:
          'pieceCategoryPricesTTC' in productInput
            ? productInput.hasColisage === false
              ? undefined
              : cleanPieceCategoryPrices
            : existing?.pieceCategoryPricesTTC,
        active:
          productInput.active === undefined
            ? existing?.active ?? true
            : Boolean(productInput.active),
        depotStock: preservedDepotStock,
        stockQty: computedStockQty,
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    } else {
      const initQty = Number(productInput.stockQty || 0);
      const targetDepotId =
        !isSuperAdmin && effectiveLockedDepotId ? effectiveLockedDepotId : activeDepot.id;
      const initDepotStock =
        productInput.depotStock && Object.keys(productInput.depotStock).length > 0
          ? productInput.depotStock
          : initQty > 0
          ? { [targetDepotId]: initQty }
          : {};

      saved = {
        ...productInput,
        categoryPricesTTC: cleanCategoryPrices,
        pieceCategoryPricesTTC: productInput.hasColisage ? cleanPieceCategoryPrices : undefined,
        active: productInput.active !== false,
        id: makeUniqueId('prod'),
        depotStock: initDepotStock,
        stockQty: Object.values(initDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0),
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => [saved, ...prev]);
    }

    registerPriceCategories([
      ...Object.keys(saved.categoryPricesTTC || {}),
      ...Object.keys(saved.pieceCategoryPricesTTC || {}),
    ]);
    syncDocToCloud('products', saved);
    if (config.soundEnabled) playScanBeep(true);
    return saved;
  };

  const deleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    syncDeleteToCloud('products', productId);
  };

  // Save client
  const saveClient = (
    clientInput: Omit<Client, 'id' | 'balance'> & { id?: string; balance?: number }
  ): Client => {
    const cleanMF = clientInput.matriculeFiscal?.trim() || undefined;
    const cleanPriceCategory = normalizePriceCategoryName(clientInput.priceCategory) || undefined;

    if (clientInput.id) {
      const existing = clients.find((c) => c.id === clientInput.id);
      const oldInitBal = Number((existing?.initialBalance || 0).toFixed(3));
      const initBal =
        isSuperAdmin && clientInput.initialBalance !== undefined
          ? Math.max(0, Number((clientInput.initialBalance || 0).toFixed(3)))
          : oldInitBal;
      const diffInit = initBal - oldInitBal;
      const currentBal = existing ? existing.balance : 0;
      const newBal = Math.max(0, Number((currentBal + diffInit).toFixed(3)));

      const resolvedPriceCategory =
        'priceCategory' in clientInput ? cleanPriceCategory : existing?.priceCategory;

      const updated: Client = {
        ...existing,
        ...clientInput,
        id: clientInput.id,
        matriculeFiscal:
          clientInput.matriculeFiscal !== undefined ? cleanMF : existing?.matriculeFiscal,
        priceCategory: resolvedPriceCategory,
        initialBalance: initBal,
        balance: newBal,
      };
      setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (resolvedPriceCategory) registerPriceCategories([resolvedPriceCategory]);
      syncDocToCloud('clients', updated);
      return updated;
    } else {
      const initBal = isSuperAdmin
        ? Math.max(0, Number((clientInput.initialBalance || 0).toFixed(3)))
        : 0;
      const newClient: Client = {
        ...clientInput,
        id: makeUniqueId('client'),
        matriculeFiscal: cleanMF,
        priceCategory: cleanPriceCategory,
        initialBalance: initBal,
        balance: initBal,
      };
      setClients((prev) => [...prev, newClient]);
      if (cleanPriceCategory) registerPriceCategories([cleanPriceCategory]);
      syncDocToCloud('clients', newClient);
      return newClient;
    }
  };

  const updateClientInitialBalance = (clientId: string, newInitialBalance: number) => {
    if (!isSuperAdmin) return;
    const initBal = Math.max(0, Number(newInitialBalance.toFixed(3)));
    let updatedClient: Client | null = null;
    setClients((prev) =>
      prev.map((c) => {
        if (c.id !== clientId) return c;
        const oldInit = Number(c.initialBalance || 0);
        const diff = initBal - oldInit;
        const newBal = Math.max(0, Number(((c.balance || 0) + diff).toFixed(3)));
        updatedClient = {
          ...c,
          initialBalance: initBal,
          balance: newBal,
        };
        return updatedClient;
      })
    );
    if (updatedClient) {
      syncDocToCloud('clients', updatedClient);
    }
  };

  const deleteClient = (clientId: string) => {
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    syncDeleteToCloud('clients', clientId);
  };

  // Depot management operations
  const setActiveDepotId = (depotId: string) => {
    if (!isSuperAdmin && effectiveLockedDepotId && depotId !== effectiveLockedDepotId) {
      return;
    }
    try {
      localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, depotId);
    } catch {
      // Ignore
    }
    setConfig((prev) => ({ ...prev, activeDepotId: depotId }));
  };

  const saveDepot = (depotInput: Omit<Depot, 'id'> & { id?: string }): Depot => {
    if (depotInput.id) {
      const updated: Depot = {
        ...depotInput,
        id: depotInput.id,
      };
      setDepots((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      syncDocToCloud('depots', updated);
      return updated;
    } else {
      const newDepot: Depot = {
        ...depotInput,
        id: makeUniqueId('depot'),
      };
      setDepots((prev) => [...prev, newDepot]);
      syncDocToCloud('depots', newDepot);
      return newDepot;
    }
  };

  const deleteDepot = (depotId: string) => {
    if (!isSuperAdmin || depots.length <= 1) return;
    setDepots((prev) => prev.filter((d) => d.id !== depotId));
    syncDeleteToCloud('depots', depotId);
    if (config.activeDepotId === depotId) {
      const remaining = depots.filter((d) => d.id !== depotId);
      if (remaining[0]) {
        setActiveDepotId(remaining[0].id);
      }
    }
  };

  // User access management (Super Admin uniquement)
  const saveUser = (
    userInput: Omit<AppUser, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ): AppUser => {
    if (userInput.id) {
      const updated: AppUser = {
        ...userInput,
        id: userInput.id,
        createdAt: userInput.createdAt || new Date().toISOString(),
      };
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      syncDocToCloud('appUsers', updated);
      return updated;
    } else {
      const created: AppUser = {
        ...userInput,
        id: makeUniqueId('user'),
        createdAt: new Date().toISOString(),
      };
      setUsers((prev) => [...prev, created]);
      syncDocToCloud('appUsers', created);
      return created;
    }
  };

  const deleteUser = (userId: string) => {
    if (!isSuperAdmin) return;
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    syncDeleteToCloud('appUsers', userId);
  };

  // Création autoritaire d'un Bon d'Entrée en stock
  const createStockEntry = (
    entryInput: Omit<StockEntry, 'id' | 'entryNumber' | 'operator'>
  ): StockEntry => {
    const prefix = config.bePrefix || 'BE-2026';
    const nextEntryNum = getNextSequenceNumber(
      stockEntries.map((e) => e.entryNumber),
      prefix
    );
    const newEntry: StockEntry = {
      ...entryInput,
      id: makeUniqueId('be'),
      entryNumber: nextEntryNum,
      operator: activeOperatorName,
    };

    const itemMap = new Map<string, StockEntryItem>();
    entryInput.items.forEach((item) => {
      itemMap.set(item.productId, item);
    });

    const newMovements: StockMovement[] = [];
    const updatedProductsToSync: Product[] = [];
    const nowIso = new Date().toISOString();

    const updatedProducts = products.map((p) => {
      const entryItem = itemMap.get(p.id);
      if (!entryItem || entryItem.quantity <= 0) return p;

      const addedQty = entryItem.quantity;
      const currentDepotStock = p.depotStock || {};
      const prevDepotQty = Number(currentDepotStock[entryInput.depotId] || 0);
      const newDepotQty = prevDepotQty + addedQty;
      const updatedDepotStock = {
        ...currentDepotStock,
        [entryInput.depotId]: newDepotQty,
      };
      const newQty = Object.values(updatedDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0);

      let updatedPurchasePrice = p.purchasePrice;
      if (entryItem.unitPriceHT !== undefined && entryItem.unitPriceHT > 0) {
        if (hasProductColisage(p) && entryItem.saleUnit === 'PIECE') {
          const ppc = getPiecesPerCarton(p, entryItem);
          updatedPurchasePrice = Number((entryItem.unitPriceHT * ppc).toFixed(3));
        } else {
          updatedPurchasePrice = entryItem.unitPriceHT;
        }
      }

      newMovements.push({
        id: makeUniqueId('mov'),
        productId: p.id,
        productName: p.name,
        productCode: p.code,
        date: entryInput.date || nowIso,
        type: 'IN',
        qty: addedQty,
        previousQty: prevDepotQty,
        newQty: newDepotQty,
        reason: `Bon d'Entrée ${nextEntryNum} (${entryInput.supplierName ? 'Fourn: ' + entryInput.supplierName : 'Réception'}) - Dépôt: ${entryInput.depotName}`,
        referenceDoc: nextEntryNum,
        depotId: entryInput.depotId,
        depotName: entryInput.depotName,
        stockEntryId: newEntry.id,
        operator: activeOperatorName,
      });

      const nextProd: Product = {
        ...p,
        stockQty: newQty,
        depotStock: updatedDepotStock,
        purchasePrice: updatedPurchasePrice,
        updatedAt: nowIso,
      };
      updatedProductsToSync.push(nextProd);
      return nextProd;
    });

    setProducts(updatedProducts);
    if (newMovements.length > 0) {
      setStockMovements((prevMov) => [...newMovements, ...prevMov]);
    }
    setStockEntries((prev) => [newEntry, ...prev]);

    syncDocToCloud('stockEntries', newEntry);
    updatedProductsToSync.forEach((p) => syncDocToCloud('products', p));
    newMovements.forEach((m) => syncDocToCloud('stockMovements', m));

    if (config.soundEnabled) playCashChime();
    if (config.vibrationEnabled) triggerHaptic(60);

    return newEntry;
  };

  // Batch adjust stock with atomic state update scoped to a specific depot
  const batchAdjustStock = (
    items: { productId: string; quantity: number }[],
    type: MovementType,
    reasonPrefix: string,
    refDoc?: string,
    depotId?: string,
    movementDateIso?: string
  ) => {
    if (!items || items.length === 0) return;

    const targetDepotId =
      !isSuperAdmin && effectiveLockedDepotId ? effectiveLockedDepotId : depotId || activeDepot.id;
    const targetDepot = depots.find((d) => d.id === targetDepotId) || activeDepot;

    const qtyMap = new Map<string, number>();
    items.forEach((it) => {
      qtyMap.set(it.productId, (qtyMap.get(it.productId) || 0) + it.quantity);
    });

    const nowIso = new Date().toISOString();
    const effectiveMovDate = movementDateIso || nowIso;
    const movementsToAdd: StockMovement[] = [];
    const updatedProductsToSync: Product[] = [];

    const nextProducts = products.map((p) => {
      const delta = qtyMap.get(p.id);
      if (!delta || delta === 0) return p;

      const currentDepotStock = p.depotStock || {};
      const prevDepotQty = Number(currentDepotStock[targetDepot.id] || 0);
      const newDepotQty = Math.max(0, prevDepotQty - delta);
      const updatedDepotStock = {
        ...currentDepotStock,
        [targetDepot.id]: newDepotQty,
      };
      const newQty = Object.values(updatedDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0);

      movementsToAdd.push({
        id: makeUniqueId('mov'),
        productId: p.id,
        productName: p.name,
        productCode: p.code,
        date: effectiveMovDate,
        type,
        qty: Math.abs(delta),
        previousQty: prevDepotQty,
        newQty: newDepotQty,
        reason: `${reasonPrefix} ${refDoc || ''}`.trim(),
        referenceDoc: refDoc,
        depotId: targetDepot.id,
        depotName: targetDepot.name,
        operator: activeOperatorName,
      });

      const nextProd: Product = {
        ...p,
        stockQty: newQty,
        depotStock: updatedDepotStock,
        updatedAt: nowIso,
      };
      updatedProductsToSync.push(nextProd);
      return nextProd;
    });

    setProducts(nextProducts);
    if (movementsToAdd.length > 0) {
      setStockMovements((prevMov) => [...movementsToAdd, ...prevMov]);
    }

    updatedProductsToSync.forEach((p) => syncDocToCloud('products', p));
    movementsToAdd.forEach((m) => syncDocToCloud('stockMovements', m));
  };

  // Create order with strict per-depot stock validation
  const createOrder = (
    orderInput: Omit<Order, 'id' | 'orderNumber' | 'date' | 'status' | 'operator'> & { date?: string; deductStock?: boolean }
  ): Order | null => {
    const targetDepotId =
      !isSuperAdmin && effectiveLockedDepotId
        ? effectiveLockedDepotId
        : orderInput.depotId || config.activeDepotId || depots[0]?.id || 'depot-1';
    const targetDepot = depots.find((d) => d.id === targetDepotId) || activeDepot;
    const orderPrefix = targetDepot?.orderPrefix || 'CMD-SFAX';
    const nextOrderNum = getNextSequenceNumber(
      orders.map((o) => o.orderNumber),
      `${orderPrefix}-2026`
    );
    const shouldDeduct = orderInput.deductStock !== undefined ? orderInput.deductStock : true;

    const requestedMap = new Map<string, number>();
    orderInput.items.forEach((it) => {
      requestedMap.set(it.productId, (requestedMap.get(it.productId) || 0) + it.quantity);
    });

    for (const [productId, reqQty] of requestedMap.entries()) {
      const prod = products.find((p) => p.id === productId);
      if (!prod || reqQty <= 0) {
        if (config.soundEnabled) playScanBeep(false);
        return null;
      }
      const availInDepot = getProductStockInDepot(prod, targetDepot.id);
      if (reqQty > availInDepot) {
        if (config.soundEnabled) playScanBeep(false);
        return null;
      }
    }

    const snapshottedItems = orderInput.items.map((it) =>
      snapshotOrderItemPurchaseFields(it, products, false)
    );

    const resolvedOrderDate =
      isSuperAdmin && orderInput.date
        ? resolveDateInputToIso(orderInput.date)
        : new Date().toISOString();

    const newOrder: Order = {
      ...orderInput,
      items: snapshottedItems,
      id: makeUniqueId('ord'),
      orderNumber: nextOrderNum,
      date: resolvedOrderDate,
      status: 'CONFIRMED',
      deductStock: shouldDeduct,
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      depotOrderPrefix: targetDepot.orderPrefix,
      operator: activeOperatorName,
    };

    if (shouldDeduct) {
      batchAdjustStock(
        orderInput.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
        'ORDER_DEDUCT',
        'Sortie sur commande',
        nextOrderNum,
        targetDepot.id,
        resolvedOrderDate
      );
    }

    setOrders((prev) => [newOrder, ...prev]);
    syncDocToCloud('orders', newOrder);
    if (config.soundEnabled) playScanBeep(true);
    if (config.vibrationEnabled) triggerHaptic(50);
    return newOrder;
  };

  // Update existing order
  const updateOrder = (updatedOrder: Order): boolean => {
    const existing = orders.find((o) => o.id === updatedOrder.id);
    if (!existing) return false;

    const orderDepotId = existing.depotId || updatedOrder.depotId || activeDepot.id;
    const orderDepot = depots.find((d) => d.id === orderDepotId) || activeDepot;

    if (existing.deductStock !== false && existing.status !== 'CANCELLED' && existing.status !== 'INVOICED') {
      const oldQtyMap = new Map<string, number>();
      existing.items.forEach((it) => {
        oldQtyMap.set(it.productId, (oldQtyMap.get(it.productId) || 0) + it.quantity);
      });

      const newQtyMap = new Map<string, number>();
      updatedOrder.items.forEach((it) => {
        newQtyMap.set(it.productId, (newQtyMap.get(it.productId) || 0) + it.quantity);
      });

      const allProductIds = new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]);

      for (const prodId of allProductIds) {
        const oldQty = oldQtyMap.get(prodId) || 0;
        const newQty = newQtyMap.get(prodId) || 0;
        const delta = newQty - oldQty;
        if (delta > 0) {
          const prod = products.find((p) => p.id === prodId);
          if (!prod) {
            if (config.soundEnabled) playScanBeep(false);
            return false;
          }
          const avail = getProductStockInDepot(prod, orderDepot.id);
          if (delta > avail) {
            if (config.soundEnabled) playScanBeep(false);
            return false;
          }
        }
      }

      const deltaMap = new Map<string, number>();
      allProductIds.forEach((prodId) => {
        const delta = (newQtyMap.get(prodId) || 0) - (oldQtyMap.get(prodId) || 0);
        if (delta !== 0) deltaMap.set(prodId, delta);
      });

      if (deltaMap.size > 0) {
        const nowIso = new Date().toISOString();
        const movementsToAdd: StockMovement[] = [];
        const updatedProductsToSync: Product[] = [];

        const nextProducts = products.map((p) => {
          const delta = deltaMap.get(p.id);
          if (!delta || delta === 0) return p;

          const currentDepotStock = p.depotStock || {};
          const prevDepotQty = Number(currentDepotStock[orderDepot.id] || 0);
          const newDepotQty = Math.max(0, prevDepotQty - delta);
          const updatedDepotStock = {
            ...currentDepotStock,
            [orderDepot.id]: newDepotQty,
          };
          const newTotal = Object.values(updatedDepotStock).reduce((sum, q) => sum + (Number(q) || 0), 0);

          movementsToAdd.push({
            id: makeUniqueId('mov'),
            productId: p.id,
            productName: p.name,
            productCode: p.code,
            date: nowIso,
            type: delta > 0 ? 'ORDER_DEDUCT' : 'IN',
            qty: Math.abs(delta),
            previousQty: prevDepotQty,
            newQty: newDepotQty,
            reason:
              delta > 0
                ? `Ajustement modif commande ${updatedOrder.orderNumber} (+${delta})`
                : `Restitution modif commande ${updatedOrder.orderNumber} (-${Math.abs(delta)})`,
            referenceDoc: updatedOrder.orderNumber,
            depotId: orderDepot.id,
            depotName: orderDepot.name,
            operator: activeOperatorName,
          });

          const nextProd: Product = {
            ...p,
            stockQty: newTotal,
            depotStock: updatedDepotStock,
            updatedAt: nowIso,
          };
          updatedProductsToSync.push(nextProd);
          return nextProd;
        });

        setProducts(nextProducts);
        if (movementsToAdd.length > 0) {
          setStockMovements((prevMov) => [...movementsToAdd, ...prevMov]);
        }
        updatedProductsToSync.forEach((p) => syncDocToCloud('products', p));
        movementsToAdd.forEach((m) => syncDocToCloud('stockMovements', m));
      }
    }

    const normalizedOrder: Order = {
      ...updatedOrder,
      items: updatedOrder.items.map((it) => snapshotOrderItemPurchaseFields(it, products, false)),
    };
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? normalizedOrder : o)));
    syncDocToCloud('orders', normalizedOrder);
    if (config.soundEnabled) playScanBeep(true);
    return true;
  };

  // Update order status
  const updateOrderStatus = (orderId: string, status: OrderStatus): boolean => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return false;

    if (!isSuperAdmin) {
      if ((status === 'CANCELLED' || order.status === 'CANCELLED') && !hasActionAccess('orders.cancel')) {
        return false;
      }
      if (status !== 'CANCELLED' && order.status !== 'CANCELLED' && !hasActionAccess('orders.change_status')) {
        return false;
      }
    }

    const orderDepotId = order.depotId || activeDepot.id;

    if (order.deductStock !== false && order.status !== status) {
      if (status === 'CANCELLED' && order.status !== 'CANCELLED') {
        batchAdjustStock(
          order.items.map((it) => ({ productId: it.productId, quantity: -it.quantity })),
          'IN',
          'Restitution annulation commande',
          order.orderNumber,
          orderDepotId
        );
      } else if (order.status === 'CANCELLED' && status !== 'CANCELLED') {
        const reqMap = new Map<string, number>();
        order.items.forEach((it) => {
          reqMap.set(it.productId, (reqMap.get(it.productId) || 0) + it.quantity);
        });
        for (const [productId, reqQty] of reqMap.entries()) {
          const prod = products.find((p) => p.id === productId);
          if (!prod || reqQty > getProductStockInDepot(prod, orderDepotId)) {
            if (config.soundEnabled) playScanBeep(false);
            return false;
          }
        }
        batchAdjustStock(
          order.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
          'ORDER_DEDUCT',
          'Réactivation commande',
          order.orderNumber,
          orderDepotId
        );
      }
    }

    const updatedOrder: Order = { ...order, status };
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    syncDocToCloud('orders', updatedOrder);
    return true;
  };

  // Convert order to invoice
  const convertOrderToInvoice = (orderId: string, customDate?: string): Invoice | null => {
    const order = orders.find((o) => o.id === orderId);
    if (!order || order.status === 'CANCELLED') return null;

    const invoicePrefix = config.invoicePrefix || 'FACT-2026';
    const nextInvoiceNum = getNextSequenceNumber(
      invoices.map((i) => i.invoiceNumber),
      invoicePrefix
    );
    const client = clients.find((c) => c.id === order.clientId);

    const timbre =
      config.defaultTimbreFiscal !== undefined ? Number(config.defaultTimbreFiscal) : 1;
    const finalTotalTTC = Number((order.totalTTC + timbre).toFixed(3));

    const orderDepot = depots.find((d) => d.id === (order.depotId || activeDepot.id)) || activeDepot;
    const resolvedInvoiceDate =
      isSuperAdmin && customDate
        ? resolveDateInputToIso(customDate)
        : new Date().toISOString();
    const resolvedDueDate = new Date(
      new Date(resolvedInvoiceDate).getTime() + 30 * 24 * 3600 * 1000
    ).toISOString();

    const newInvoice: Invoice = {
      id: makeUniqueId('inv'),
      invoiceNumber: nextInvoiceNum,
      orderId: order.id,
      orderNumber: order.orderNumber,
      depotId: orderDepot.id,
      depotName: order.depotName || orderDepot.name,
      depotOrderPrefix: order.depotOrderPrefix || orderDepot.orderPrefix,
      driverName: orderDepot.driverName?.trim() || undefined,
      vehiclePlate: orderDepot.vehiclePlate?.trim().toUpperCase() || undefined,
      date: resolvedInvoiceDate,
      dueDate: resolvedDueDate,
      clientId: order.clientId,
      clientName: order.clientName,
      clientMF: client?.matriculeFiscal?.trim() || undefined,
      clientAddress: client ? `${client.address}, ${client.city}` : undefined,
      clientPhone: order.clientPhone,
      items: order.items.map((it) => snapshotOrderItemPurchaseFields(it, products, false)),
      totalBrutHT: order.totalBrutHT,
      totalBrutTTC: order.totalBrutTTC,
      discountAmount: order.discountAmount,
      globalDiscountAmount: order.globalDiscountAmount,
      totalHT: order.totalHT,
      totalVAT: order.totalVAT,
      timbreFiscal: timbre,
      totalTTC: finalTotalTTC,
      paidAmount: 0,
      remainingAmount: finalTotalTTC,
      status: 'UNPAID',
      deductStock: false,
      notes: order.notes
        ? `Issu de la commande ${order.orderNumber} - ${order.notes}`
        : `Issu de la commande ${order.orderNumber}`,
      operator: activeOperatorName,
    };

    const updatedOrder: Order = { ...order, status: 'INVOICED', invoiceId: newInvoice.id };
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    syncDocToCloud('orders', updatedOrder);

    if (client) {
      const updatedClient: Client = {
        ...client,
        balance: Number((client.balance + finalTotalTTC).toFixed(3)),
      };
      setClients((prev) => prev.map((c) => (c.id === client.id ? updatedClient : c)));
      syncDocToCloud('clients', updatedClient);
    }

    setInvoices((prev) => [newInvoice, ...prev]);
    syncDocToCloud('invoices', newInvoice);
    if (config.soundEnabled) playScanBeep(true);
    return newInvoice;
  };

  // Create direct invoice
  const createInvoice = (
    invoiceInput: Omit<Invoice, 'id' | 'invoiceNumber' | 'date' | 'paidAmount' | 'remainingAmount' | 'status' | 'operator'> & { date?: string; deductStock?: boolean }
  ): Invoice => {
    const invoicePrefix = config.invoicePrefix || 'FACT-2026';
    const nextInvoiceNum = getNextSequenceNumber(
      invoices.map((i) => i.invoiceNumber),
      invoicePrefix
    );
    const shouldDeduct =
      invoiceInput.deductStock !== undefined
        ? invoiceInput.deductStock
        : config.invoiceDeductStock ?? false;

    const hasExplicitTimbre = invoiceInput.timbreFiscal !== undefined;
    const timbre = hasExplicitTimbre
      ? Number(invoiceInput.timbreFiscal || 0)
      : config.defaultTimbreFiscal !== undefined
      ? Number(config.defaultTimbreFiscal)
      : 1;
    const finalTotalTTC = hasExplicitTimbre
      ? invoiceInput.totalTTC
      : Number((invoiceInput.totalTTC + timbre).toFixed(3));

    const targetDepotId =
      !isSuperAdmin && effectiveLockedDepotId
        ? effectiveLockedDepotId
        : invoiceInput.depotId || config.activeDepotId || depots[0]?.id || 'depot-1';
    const targetDepot = depots.find((d) => d.id === targetDepotId) || activeDepot;

    const invoiceClient = clients.find((c) => c.id === invoiceInput.clientId);
    const resolvedClientMF =
      invoiceInput.clientMF?.trim() || invoiceClient?.matriculeFiscal?.trim() || undefined;

    const snapshottedItems = invoiceInput.items.map((it) =>
      snapshotOrderItemPurchaseFields(it, products, false)
    );

    const resolvedInvoiceDate =
      isSuperAdmin && invoiceInput.date
        ? resolveDateInputToIso(invoiceInput.date)
        : new Date().toISOString();

    const resolvedDueDate =
      isSuperAdmin && invoiceInput.date
        ? new Date(new Date(resolvedInvoiceDate).getTime() + 30 * 24 * 3600 * 1000).toISOString()
        : invoiceInput.dueDate;

    const newInvoice: Invoice = {
      ...invoiceInput,
      items: snapshottedItems,
      id: makeUniqueId('inv'),
      invoiceNumber: nextInvoiceNum,
      clientMF: resolvedClientMF,
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      depotOrderPrefix: targetDepot.orderPrefix,
      driverName: invoiceInput.driverName?.trim() || targetDepot.driverName?.trim() || undefined,
      vehiclePlate:
        invoiceInput.vehiclePlate?.trim().toUpperCase() ||
        targetDepot.vehiclePlate?.trim().toUpperCase() ||
        undefined,
      date: resolvedInvoiceDate,
      dueDate: resolvedDueDate,
      timbreFiscal: timbre,
      totalTTC: finalTotalTTC,
      paidAmount: 0,
      remainingAmount: finalTotalTTC,
      status: 'UNPAID',
      deductStock: shouldDeduct,
      operator: activeOperatorName,
    };

    if (shouldDeduct) {
      batchAdjustStock(
        invoiceInput.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        'OUT',
        'Facturation directe',
        nextInvoiceNum,
        targetDepot.id,
        resolvedInvoiceDate
      );
    }

    if (invoiceClient) {
      const updatedClient: Client = {
        ...invoiceClient,
        balance: Number((invoiceClient.balance + finalTotalTTC).toFixed(3)),
      };
      setClients((prev) => prev.map((c) => (c.id === invoiceClient.id ? updatedClient : c)));
      syncDocToCloud('clients', updatedClient);
    }

    setInvoices((prev) => [newInvoice, ...prev]);
    syncDocToCloud('invoices', newInvoice);
    if (config.soundEnabled) playScanBeep(true);
    return newInvoice;
  };

  // Update existing invoice
  const updateInvoice = (updatedInvoice: Invoice): void => {
    const existing = invoices.find((inv) => inv.id === updatedInvoice.id);
    if (!existing || existing.status === 'CANCELLED') return;

    const invDepotId = existing.depotId || updatedInvoice.depotId || activeDepot.id;
    const linkedOrder = existing.orderId ? orders.find((o) => o.id === existing.orderId) : undefined;
    const shouldSyncStock =
      Boolean(existing.deductStock) ||
      Boolean(linkedOrder && linkedOrder.deductStock !== false && linkedOrder.status !== 'CANCELLED');

    if (shouldSyncStock) {
      const oldQtyMap = new Map<string, number>();
      existing.items.forEach((it) => {
        oldQtyMap.set(it.productId, (oldQtyMap.get(it.productId) || 0) + it.quantity);
      });
      const newQtyMap = new Map<string, number>();
      updatedInvoice.items.forEach((it) => {
        newQtyMap.set(it.productId, (newQtyMap.get(it.productId) || 0) + it.quantity);
      });
      const allIds = new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]);
      const diffItems: { productId: string; quantity: number }[] = [];
      allIds.forEach((pid) => {
        const delta = (newQtyMap.get(pid) || 0) - (oldQtyMap.get(pid) || 0);
        if (delta !== 0) diffItems.push({ productId: pid, quantity: delta });
      });
      if (diffItems.length > 0) {
        batchAdjustStock(
          diffItems,
          'ADJUST',
          'Ajustement modification facture',
          updatedInvoice.invoiceNumber,
          invDepotId
        );
      }
    }

    const diffTTC = Number((updatedInvoice.totalTTC - existing.totalTTC).toFixed(3));
    if (diffTTC !== 0) {
      const targetClient = clients.find((c) => c.id === updatedInvoice.clientId);
      if (targetClient) {
        const updatedClient: Client = {
          ...targetClient,
          balance: Math.max(0, Number((targetClient.balance + diffTTC).toFixed(3))),
        };
        setClients((prev) => prev.map((c) => (c.id === targetClient.id ? updatedClient : c)));
        syncDocToCloud('clients', updatedClient);
      }
    }

    const normalizedInvoice: Invoice = {
      ...updatedInvoice,
      items: updatedInvoice.items.map((it) => snapshotOrderItemPurchaseFields(it, products, false)),
    };
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === updatedInvoice.id ? normalizedInvoice : inv))
    );
    syncDocToCloud('invoices', normalizedInvoice);
    if (config.soundEnabled) playScanBeep(true);
  };

  // Annulation complète d'une facture
  const cancelInvoice = (
    invoiceId: string,
    options?: { reason?: string; restoreStock?: boolean }
  ): Invoice | null => {
    if (!isSuperAdmin && !hasActionAccess('invoices.cancel')) return null;
    const existing = invoices.find((inv) => inv.id === invoiceId);
    if (!existing || existing.status === 'CANCELLED') return null;

    const linkedOrder = existing.orderId ? orders.find((o) => o.id === existing.orderId) : undefined;
    const wasStockDeducted =
      Boolean(existing.deductStock) ||
      Boolean(linkedOrder && linkedOrder.deductStock !== false && linkedOrder.status !== 'CANCELLED');
    const shouldRestoreStock =
      options?.restoreStock !== undefined ? options.restoreStock : wasStockDeducted;
    const targetDepotId = existing.depotId || linkedOrder?.depotId || activeDepot.id;
    const cleanReason = options?.reason?.trim() || 'Annulation facture';

    if (shouldRestoreStock && existing.items.length > 0) {
      batchAdjustStock(
        existing.items.map((it) => ({ productId: it.productId, quantity: -it.quantity })),
        'IN',
        `Restitution annulation facture (${cleanReason}) -`,
        existing.invoiceNumber,
        targetDepotId
      );
    }

    if (linkedOrder && linkedOrder.status !== 'CANCELLED') {
      const updatedOrder: Order = {
        ...linkedOrder,
        status: 'CANCELLED',
        notes: linkedOrder.notes
          ? `${linkedOrder.notes} | Facture ${existing.invoiceNumber} annulée (${cleanReason})`
          : `Facture ${existing.invoiceNumber} annulée (${cleanReason})`,
      };
      setOrders((prev) => prev.map((o) => (o.id === linkedOrder.id ? updatedOrder : o)));
      syncDocToCloud('orders', updatedOrder);
    }

    const existingClient = clients.find((c) => c.id === existing.clientId);
    if (existingClient) {
      const updatedClient: Client = {
        ...existingClient,
        balance: Math.max(0, Number((existingClient.balance - existing.totalTTC).toFixed(3))),
      };
      setClients((prev) => prev.map((c) => (c.id === existingClient.id ? updatedClient : c)));
      syncDocToCloud('clients', updatedClient);
    }

    const cancelledInvoice: Invoice = {
      ...existing,
      status: 'CANCELLED',
      remainingAmount: 0,
      cancelledAt: new Date().toISOString(),
      cancelReason: cleanReason,
      cancelledBy: activeOperatorName,
    };

    setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? cancelledInvoice : inv)));
    syncDocToCloud('invoices', cancelledInvoice);
    if (config.soundEnabled) playScanBeep(true);
    if (config.vibrationEnabled) triggerHaptic(50);
    return cancelledInvoice;
  };

  // Annulation partielle ou totale d'une ligne de facture
  const cancelInvoiceLine = (
    invoiceId: string,
    productId: string,
    qtyToCancel: number,
    options?: { reason?: string; restoreStock?: boolean }
  ): Invoice | null => {
    if (!isSuperAdmin && !hasActionAccess('invoices.cancel')) return null;
    const existing = invoices.find((inv) => inv.id === invoiceId);
    if (!existing || existing.status === 'CANCELLED') return null;

    const targetLine = existing.items.find((it) => it.productId === productId);
    if (!targetLine || qtyToCancel <= 0) return null;

    const safeCancelQty = Math.min(targetLine.quantity, qtyToCancel);
    const isRemovingWholeLine = safeCancelQty >= targetLine.quantity - 0.0001;

    if (existing.items.length === 1 && isRemovingWholeLine) {
      return cancelInvoice(invoiceId, options);
    }

    const linkedOrder = existing.orderId ? orders.find((o) => o.id === existing.orderId) : undefined;
    const wasStockDeducted =
      Boolean(existing.deductStock) ||
      Boolean(linkedOrder && linkedOrder.deductStock !== false && linkedOrder.status !== 'CANCELLED');
    const shouldRestoreStock =
      options?.restoreStock !== undefined ? options.restoreStock : wasStockDeducted;
    const targetDepotId = existing.depotId || linkedOrder?.depotId || activeDepot.id;
    const cleanReason = options?.reason?.trim() || 'Erreur sur ligne article';

    if (shouldRestoreStock) {
      batchAdjustStock(
        [{ productId: targetLine.productId, quantity: -safeCancelQty }],
        'IN',
        `Annulation ligne facture (${cleanReason}) -`,
        existing.invoiceNumber,
        targetDepotId
      );
    }

    const remainingItems = existing.items
      .map((item) => {
        if (item.productId !== productId) return item;
        if (isRemovingWholeLine) return null;
        const prodRef = findProductForOrderItem(products, item);
        const newQty = Number((item.quantity - safeCancelQty).toFixed(3));
        const unitTTC = Number((item.totalTTC / Math.max(1, item.quantity)).toFixed(3));
        const newTotalTTC = Number((unitTTC * newQty).toFixed(3));
        const newTotalHT = Number((newTotalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
        const saleUnit = getItemSaleUnit(item, prodRef);
        const ppc = saleUnit === 'CARTON' ? getPiecesPerCarton(prodRef, item) : 1;
        const nextPackCount =
          saleUnit === 'CARTON'
            ? ppc > 1
              ? Math.max(1, Number((newQty / ppc).toFixed(2)))
              : newQty
            : undefined;
        const nextItemTemp = { ...item, quantity: newQty, packCount: nextPackCount };
        const grossLine = hasLineDiscount ? getOrderItemGrossLineTTC(nextItemTemp, prodRef) : newTotalTTC;
        const newDiscountAmount = hasLineDiscount
          ? Math.max(0, Number((grossLine - newTotalTTC).toFixed(3)))
          : 0;
        return snapshotOrderItemPurchaseFields(
          {
            ...nextItemTemp,
            totalHT: newTotalHT,
            totalTTC: newTotalTTC,
            discountAmount: newDiscountAmount,
          },
          products,
          false
        );
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const taxRate = config.taxRateDefault || 19;
    const preTaxCheck = computeDocumentTaxTotals(remainingItems, 0, taxRate, products);
    const globalDisc = Math.min(preTaxCheck.netGoodsTTC, existing.globalDiscountAmount || 0);
    const {
      totalBrutTTC: newBrutTTC,
      totalBrutHT: newBrutHT,
      totalDiscount: newTotalDiscount,
      netGoodsTTC,
      totalHT: newTotalHT,
      totalVAT: newTotalVAT,
    } = computeDocumentTaxTotals(remainingItems, globalDisc, taxRate, products);
    const timbreVal = existing.timbreFiscal || 0;
    const newTotalTTC = Number((netGoodsTTC + timbreVal).toFixed(3));
    const newRemaining = Math.max(0, Number((newTotalTTC - existing.paidAmount).toFixed(3)));
    const newStatus: InvoiceStatus =
      newRemaining <= 0.005 ? 'PAID' : existing.paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

    const cancelledUnitTTC = targetLine.totalTTC / Math.max(1, targetLine.quantity);
    const cancelledRecord: CancelledInvoiceLine = {
      productId: targetLine.productId,
      productCode: targetLine.productCode,
      productName: targetLine.productName,
      quantity: safeCancelQty,
      unitPriceHT: targetLine.unitPriceHT,
      totalTTC: Number((cancelledUnitTTC * safeCancelQty).toFixed(3)),
      cancelledAt: new Date().toISOString(),
      reason: cleanReason,
      stockRestored: shouldRestoreStock,
    };

    const updatedInvoice: Invoice = {
      ...existing,
      items: remainingItems,
      totalBrutTTC: newBrutTTC,
      totalBrutHT: newBrutHT,
      discountAmount: newTotalDiscount,
      globalDiscountAmount: globalDisc,
      totalHT: newTotalHT,
      totalVAT: newTotalVAT,
      totalTTC: newTotalTTC,
      remainingAmount: newRemaining,
      status: newStatus,
      cancelledLines: [cancelledRecord, ...(existing.cancelledLines || [])],
    };

    if (linkedOrder) {
      const updatedOrder: Order = {
        ...linkedOrder,
        items: remainingItems,
        totalBrutTTC: newBrutTTC,
        totalBrutHT: updatedInvoice.totalBrutHT,
        discountAmount: newTotalDiscount,
        globalDiscountAmount: globalDisc,
        totalHT: newTotalHT,
        totalVAT: newTotalVAT,
        totalTTC: netGoodsTTC,
      };
      setOrders((prev) => prev.map((o) => (o.id === linkedOrder.id ? updatedOrder : o)));
      syncDocToCloud('orders', updatedOrder);
    }

    const diffTTC = Number((newTotalTTC - existing.totalTTC).toFixed(3));
    if (diffTTC !== 0) {
      const existingClient = clients.find((c) => c.id === existing.clientId);
      if (existingClient) {
        const updatedClient: Client = {
          ...existingClient,
          balance: Math.max(0, Number((existingClient.balance + diffTTC).toFixed(3))),
        };
        setClients((prev) => prev.map((c) => (c.id === existingClient.id ? updatedClient : c)));
        syncDocToCloud('clients', updatedClient);
      }
    }

    setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? updatedInvoice : inv)));
    syncDocToCloud('invoices', updatedInvoice);
    if (config.soundEnabled) playScanBeep(true);
    if (config.vibrationEnabled) triggerHaptic(40);
    return updatedInvoice;
  };

  // Mettre à jour les anciennes ventes (factures & commandes) avec les prix d'achat insérés au catalogue
  const refreshSalesPurchasePricesFromCatalog = (
    options?: RefreshSalesPurchasePricesOptions
  ): RefreshSalesPurchasePricesResult => {
    const mode = options?.mode || 'ALL_CATALOG';
    const depotFilter = options?.depotId || 'ALL';
    const snap = latestDataRef.current;
    const catalogProducts = snap.products;

    let updatedInvoicesCount = 0;
    let updatedOrdersCount = 0;
    let updatedInvoiceLinesCount = 0;
    let updatedOrderLinesCount = 0;

    const refreshDocumentItems = (
      items: Order['items']
    ): { nextItems: Order['items']; changedLines: number } => {
      let changedLines = 0;
      const nextItems = items.map((item) => {
        if (options?.productId || options?.productCode) {
          const matchesId = options.productId && item.productId === options.productId;
          const matchesCode = options.productCode && item.productCode === options.productCode;
          if (!matchesId && !matchesCode) return item;
        }

        const prod = findProductForOrderItem(catalogProducts, item);
        if (!prod) return item;
        const catalogPA = Math.max(0, Number(prod.purchasePrice) || 0);
        if (catalogPA <= 0) return item;

        if (mode === 'MISSING_ONLY') {
          const hasValidPA =
            typeof item.purchasePriceHT === 'number' &&
            !isNaN(item.purchasePriceHT) &&
            item.purchasePriceHT > 0;
          const hasValidCost =
            typeof item.purchaseCostHT === 'number' &&
            !isNaN(item.purchaseCostHT) &&
            item.purchaseCostHT > 0;
          if (hasValidPA && hasValidCost) return item;
        }

        const next = snapshotOrderItemPurchaseFields(item, catalogProducts, true);
        const curPA = Number(item.purchasePriceHT);
        const curCost = Number(item.purchaseCostHT);
        const changed =
          !Number.isFinite(curPA) ||
          Math.abs(curPA - Number(next.purchasePriceHT || 0)) > 0.0005 ||
          !Number.isFinite(curCost) ||
          Math.abs(curCost - Number(next.purchaseCostHT || 0)) > 0.0005 ||
          Boolean(item.purchaseHasColisage) !== Boolean(next.purchaseHasColisage) ||
          (Boolean(next.purchaseHasColisage) &&
            item.purchasePiecesPerCarton !== next.purchasePiecesPerCarton);

        if (!changed) return item;
        changedLines += 1;
        return next;
      });
      return { nextItems, changedLines };
    };

    const changedInvoicesToSync: Invoice[] = [];
    const nextInvoices = snap.invoices.map((inv) => {
      if (inv.status === 'CANCELLED') return inv;
      if (depotFilter !== 'ALL' && (inv.depotId || 'depot-1') !== depotFilter) return inv;
      const dateKey = getLocalDateInputValue(inv.date);
      if (options?.dateFrom && dateKey < options.dateFrom) return inv;
      if (options?.dateTo && dateKey > options.dateTo) return inv;

      const { nextItems, changedLines } = refreshDocumentItems(inv.items);
      if (changedLines === 0) return inv;

      updatedInvoicesCount += 1;
      updatedInvoiceLinesCount += changedLines;
      const updatedInv: Invoice = { ...inv, items: nextItems };
      changedInvoicesToSync.push(updatedInv);
      return updatedInv;
    });

    if (changedInvoicesToSync.length > 0) {
      setInvoices(nextInvoices);
      changedInvoicesToSync.forEach((inv) => syncDocToCloud('invoices', inv));
    }

    const changedOrdersToSync: Order[] = [];
    const nextOrders = snap.orders.map((ord) => {
      if (ord.status === 'CANCELLED') return ord;
      if (depotFilter !== 'ALL' && (ord.depotId || 'depot-1') !== depotFilter) return ord;
      const dateKey = getLocalDateInputValue(ord.date);
      if (options?.dateFrom && dateKey < options.dateFrom) return ord;
      if (options?.dateTo && dateKey > options.dateTo) return ord;

      const { nextItems, changedLines } = refreshDocumentItems(ord.items);
      if (changedLines === 0) return ord;

      updatedOrdersCount += 1;
      updatedOrderLinesCount += changedLines;
      const updatedOrd: Order = { ...ord, items: nextItems };
      changedOrdersToSync.push(updatedOrd);
      return updatedOrd;
    });

    if (changedOrdersToSync.length > 0) {
      setOrders(nextOrders);
      changedOrdersToSync.forEach((ord) => syncDocToCloud('orders', ord));
    }

    if (config.soundEnabled && (updatedInvoicesCount > 0 || updatedOrdersCount > 0)) {
      playScanBeep(true);
    }

    return {
      updatedInvoicesCount,
      updatedOrdersCount,
      updatedInvoiceLinesCount,
      updatedOrderLinesCount,
    };
  };

  const getCaisseFloat = (dateKey: string, depotScope?: string): CaisseFloat => {
    const scope = depotScope || (isSuperAdmin ? 'ALL' : lockedDepotId || activeDepot.id);
    const key = sanitizeDocId(`${scope}__${dateKey}`);
    const entry = caisseFloats[key];
    if (!entry) return { billets: 0, monnaie: 0 };
    const billets = Number((Math.floor(Math.max(0, entry.billets || 0) / 5) * 5).toFixed(3));
    const monnaie = Math.max(0, Number((entry.monnaie || 0).toFixed(3)));
    return { billets, monnaie, updatedAt: entry.updatedAt };
  };

  const setCaisseFloat = (
    dateKey: string,
    billets: number,
    monnaie: number,
    depotScope?: string
  ) => {
    const scope = depotScope || (isSuperAdmin ? 'ALL' : lockedDepotId || activeDepot.id);
    const key = sanitizeDocId(`${scope}__${dateKey}`);
    const safeBillets = Number((Math.floor(Math.max(0, billets || 0) / 5) * 5).toFixed(3));
    const safeMonnaie = Math.max(0, Number((monnaie || 0).toFixed(3)));
    const entry: CaisseFloat = {
      billets: safeBillets,
      monnaie: safeMonnaie,
      updatedAt: new Date().toISOString(),
    };
    setCaisseFloats((prev) => ({
      ...prev,
      [key]: entry,
    }));
    syncDocToCloud('caisseFloats', { id: key, ...entry });
  };

  // Precompute unified client financial summaries in O(Clients + Invoices + Payments)
  const clientFinancialSummaryMap = useMemo(() => {
    const map = new Map<string, ClientFinancialSummary>();
    const invoicesByClient = new Map<string, Invoice[]>();
    const paymentsSumByClient = new Map<string, number>();

    for (let i = 0; i < invoices.length; i++) {
      const inv = invoices[i];
      if (inv.status === 'CANCELLED') continue;
      let arr = invoicesByClient.get(inv.clientId);
      if (!arr) {
        arr = [];
        invoicesByClient.set(inv.clientId, arr);
      }
      arr.push(inv);
    }

    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      paymentsSumByClient.set(p.clientId, (paymentsSumByClient.get(p.clientId) || 0) + p.amount);
    }

    const computeFor = (clientId: string, initialBalanceRaw: number): ClientFinancialSummary => {
      const initialBal = Number((initialBalanceRaw || 0).toFixed(3));
      const clientInvoices = invoicesByClient.get(clientId) || [];
      let totalInvoicedRaw = 0;
      const unpaidInvoices: Invoice[] = [];
      let unpaidRemainingRaw = 0;

      for (let i = 0; i < clientInvoices.length; i++) {
        const inv = clientInvoices[i];
        totalInvoicedRaw += inv.totalTTC;
        if (inv.status !== 'PAID' && inv.remainingAmount > 0.005) {
          unpaidInvoices.push(inv);
          unpaidRemainingRaw += inv.remainingAmount;
        }
      }

      if (unpaidInvoices.length > 1) {
        unpaidInvoices.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      }

      const totalInvoiced = Number(totalInvoicedRaw.toFixed(3));
      const totalPaid = Number((paymentsSumByClient.get(clientId) || 0).toFixed(3));
      const totalDebit = Number((initialBal + totalInvoiced).toFixed(3));
      const totalDue = Math.max(0, Number((totalDebit - totalPaid).toFixed(3)));
      const unpaidInvoicesRemaining = Number(unpaidRemainingRaw.toFixed(3));
      const remainingInitialBal = Math.max(0, Number((totalDue - unpaidInvoicesRemaining).toFixed(3)));

      return {
        initialBal,
        totalInvoiced,
        totalPaid,
        totalDue,
        unpaidInvoicesRemaining,
        remainingInitialBal,
        unpaidInvoices,
      };
    };

    for (let i = 0; i < clients.length; i++) {
      const c = clients[i];
      map.set(c.id, computeFor(c.id, c.initialBalance || 0));
    }

    invoicesByClient.forEach((_list, cid) => {
      if (!map.has(cid)) {
        map.set(cid, computeFor(cid, 0));
      }
    });
    paymentsSumByClient.forEach((_sum, cid) => {
      if (!map.has(cid)) {
        map.set(cid, computeFor(cid, 0));
      }
    });

    return map;
  }, [clients, invoices, payments]);

  const EMPTY_FINANCIAL_SUMMARY: ClientFinancialSummary = useMemo(
    () => ({
      initialBal: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      totalDue: 0,
      unpaidInvoicesRemaining: 0,
      remainingInitialBal: 0,
      unpaidInvoices: [],
    }),
    []
  );

  // Unified financial summary (O(1) lookup)
  const getClientFinancialSummary = useCallback(
    (clientId: string): ClientFinancialSummary => {
      return clientFinancialSummaryMap.get(clientId) || EMPTY_FINANCIAL_SUMMARY;
    },
    [clientFinancialSummaryMap, EMPTY_FINANCIAL_SUMMARY]
  );

  // Record payment
  const recordPayment = (paymentInput: {
    invoiceId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    referenceNote?: string;
    receivedCash?: number;
    receivedBilletsAmount?: number;
    receivedMonnaieAmount?: number;
    returnedChange?: number;
    returnedChangeBillets?: number;
    returnedChangeMonnaie?: number;
    cashBilletsAmount?: number;
    cashMonnaieAmount?: number;
  }): Payment | null => {
    const invoice = invoices.find((inv) => inv.id === paymentInput.invoiceId);
    if (!invoice || invoice.status === 'CANCELLED' || paymentInput.amount <= 0) return null;

    const balanceBefore = getClientFinancialSummary(invoice.clientId).totalDue;
    const balanceAfter = Math.max(0, Number((balanceBefore - paymentInput.amount).toFixed(3)));

    const nextPaymentNum = getNextSequenceNumber(
      payments.map((p) => p.paymentNumber),
      'REG-2026'
    );
    const isCash = paymentInput.method === 'CASH';
    const rawBillets = isCash
      ? typeof paymentInput.cashBilletsAmount === 'number'
        ? Number(paymentInput.cashBilletsAmount.toFixed(3))
        : Math.max(0, Number(paymentInput.amount.toFixed(3)))
      : 0;
    const billetsVal = isCash
      ? Number((Math.trunc(rawBillets / 5) * 5).toFixed(3))
      : undefined;
    const monnaieVal = isCash
      ? typeof paymentInput.cashMonnaieAmount === 'number'
        ? Number((paymentInput.cashMonnaieAmount + (rawBillets - (billetsVal || 0))).toFixed(3))
        : Number((paymentInput.amount - (billetsVal || 0)).toFixed(3))
      : undefined;
    const recTotal = isCash
      ? Math.max(0, Number((paymentInput.receivedCash ?? paymentInput.amount).toFixed(3)))
      : 0;
    const recBilletsVal = isCash
      ? typeof paymentInput.receivedBilletsAmount === 'number'
        ? Number((Math.floor(Math.max(0, paymentInput.receivedBilletsAmount) / 5) * 5).toFixed(3))
        : Number((Math.floor(recTotal / 5) * 5).toFixed(3))
      : undefined;
    const recMonnaieVal = isCash
      ? typeof paymentInput.receivedMonnaieAmount === 'number'
        ? Math.max(0, Number(paymentInput.receivedMonnaieAmount.toFixed(3)))
        : Math.max(0, Number((recTotal - (recBilletsVal || 0)).toFixed(3)))
      : undefined;
    const retTotal = isCash ? Math.max(0, Number((paymentInput.returnedChange || 0).toFixed(3))) : 0;
    const retBilletsVal =
      isCash && retTotal > 0
        ? Math.min(
            Number((Math.floor(retTotal / 5) * 5).toFixed(3)),
            Number((Math.floor(Math.max(0, paymentInput.returnedChangeBillets || 0) / 5) * 5).toFixed(3))
          )
        : isCash
        ? 0
        : undefined;
    const retMonnaieVal =
      isCash && retTotal > 0
        ? Math.max(0, Number((retTotal - (retBilletsVal || 0)).toFixed(3)))
        : isCash
        ? 0
        : undefined;

    const invoiceRemainingBefore = Number(invoice.remainingAmount.toFixed(3));
    const invoiceRemainingAfter = Math.max(
      0,
      Number((invoiceRemainingBefore - paymentInput.amount).toFixed(3))
    );

    const newPayment: Payment = {
      id: makeUniqueId('pay'),
      paymentNumber: nextPaymentNum,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      clientId: invoice.clientId,
      clientName: invoice.clientName,
      depotId: invoice.depotId || activeDepot.id,
      date: resolveDateInputToIso(paymentInput.date),
      amount: paymentInput.amount,
      method: paymentInput.method,
      referenceNote: paymentInput.referenceNote,
      receivedCash: paymentInput.receivedCash,
      receivedBilletsAmount: recBilletsVal,
      receivedMonnaieAmount: recMonnaieVal,
      returnedChange: paymentInput.returnedChange,
      returnedChangeBillets: retBilletsVal,
      returnedChangeMonnaie: retMonnaieVal,
      cashBilletsAmount: billetsVal,
      cashMonnaieAmount: monnaieVal,
      balanceBefore,
      balanceAfter,
      settlementScope: 'INVOICE',
      isPartial: invoiceRemainingAfter > 0.005,
      invoiceRemainingBefore,
      invoiceRemainingAfter,
      operator: activeOperatorName,
    };

    const updatedPaid = Number((invoice.paidAmount + paymentInput.amount).toFixed(3));
    const updatedRemaining = Math.max(0, Number((invoice.totalTTC - updatedPaid).toFixed(3)));
    const updatedStatus: InvoiceStatus = updatedRemaining <= 0.005 ? 'PAID' : 'PARTIAL';

    const updatedInvoice: Invoice = {
      ...invoice,
      paidAmount: updatedPaid,
      remainingAmount: updatedRemaining,
      status: updatedStatus,
    };

    setInvoices((prev) => prev.map((inv) => (inv.id === invoice.id ? updatedInvoice : inv)));
    syncDocToCloud('invoices', updatedInvoice);

    const existingClient = clients.find((c) => c.id === invoice.clientId);
    if (existingClient) {
      const updatedClient: Client = {
        ...existingClient,
        balance: Math.max(0, Number((existingClient.balance - paymentInput.amount).toFixed(3))),
      };
      setClients((prev) => prev.map((c) => (c.id === existingClient.id ? updatedClient : c)));
      syncDocToCloud('clients', updatedClient);
    }

    setPayments((prev) => [newPayment, ...prev]);
    syncDocToCloud('payments', newPayment);

    if (config.soundEnabled) playCashChime();
    if (config.vibrationEnabled) triggerHaptic(80);

    return newPayment;
  };

  // Record payment on client global balance / selected invoice / Ancien Solde
  const recordClientPayment = (paymentInput: {
    clientId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    invoiceId?: string;
    settleTarget?: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE';
    referenceNote?: string;
    receivedCash?: number;
    receivedBilletsAmount?: number;
    receivedMonnaieAmount?: number;
    returnedChange?: number;
    returnedChangeBillets?: number;
    returnedChangeMonnaie?: number;
    cashBilletsAmount?: number;
    cashMonnaieAmount?: number;
  }): Payment | null => {
    const client = clients.find((c) => c.id === paymentInput.clientId);
    if (!client || paymentInput.amount <= 0) return null;

    const clientSummaryBefore = getClientFinancialSummary(client.id);
    const balanceBefore = clientSummaryBefore.totalDue;
    const remainingInitialBefore = clientSummaryBefore.remainingInitialBal;
    const balanceAfter = Math.max(0, Number((balanceBefore - paymentInput.amount).toFixed(3)));

    const nextPaymentNum = getNextSequenceNumber(
      payments.map((p) => p.paymentNumber),
      'REG-2026'
    );
    let targetInvoice: Invoice | undefined;

    if (paymentInput.invoiceId && paymentInput.settleTarget !== 'INITIAL_BALANCE') {
      targetInvoice = invoices.find((inv) => inv.id === paymentInput.invoiceId);
    }

    const isInitialBalanceTarget = paymentInput.settleTarget === 'INITIAL_BALANCE' && !targetInvoice;

    const invoiceAllocationAmount = isInitialBalanceTarget
      ? Math.max(0, Number((paymentInput.amount - remainingInitialBefore).toFixed(3)))
      : paymentInput.amount;

    const updatedInvoicesToSync: Invoice[] = [];
    if (invoiceAllocationAmount > 0.0005) {
      let unallocated = invoiceAllocationAmount;
      const toPayInvoices = invoices
        .filter(
          (i) =>
            i.clientId === client.id &&
            i.status !== 'PAID' &&
            i.status !== 'CANCELLED' &&
            i.remainingAmount > 0.005
        )
        .sort((a, b) => {
          if (targetInvoice && a.id === targetInvoice.id) return -1;
          if (targetInvoice && b.id === targetInvoice.id) return 1;
          return new Date(a.date).getTime() - new Date(b.date).getTime();
        });

      const toPayMap = new Map<
        string,
        { newPaid: number; newRem: number; newStat: 'PAID' | 'PARTIAL' | 'UNPAID' }
      >();

      for (const inv of toPayInvoices) {
        if (unallocated <= 0) break;
        const toPay = Math.min(unallocated, inv.remainingAmount);
        const newPaid = Number((inv.paidAmount + toPay).toFixed(3));
        const newRem = Math.max(0, Number((inv.totalTTC - newPaid).toFixed(3)));
        const newStat: 'PAID' | 'PARTIAL' | 'UNPAID' = newRem <= 0.005 ? 'PAID' : 'PARTIAL';
        unallocated -= toPay;
        toPayMap.set(inv.id, { newPaid, newRem, newStat });
      }

      const nextInvoices = invoices.map((inv) => {
        const upd = toPayMap.get(inv.id);
        if (!upd) return inv;
        const nextInv: Invoice = {
          ...inv,
          paidAmount: upd.newPaid,
          remainingAmount: upd.newRem,
          status: upd.newStat,
        };
        updatedInvoicesToSync.push(nextInv);
        return nextInv;
      });

      setInvoices(nextInvoices);
      updatedInvoicesToSync.forEach((inv) => syncDocToCloud('invoices', inv));
    }

    const updatedClient: Client = {
      ...client,
      balance: Math.max(0, Number(((client.balance || 0) - paymentInput.amount).toFixed(3))),
    };
    setClients((prev) => prev.map((c) => (c.id === client.id ? updatedClient : c)));
    syncDocToCloud('clients', updatedClient);

    const isCash = paymentInput.method === 'CASH';
    const rawBillets = isCash
      ? typeof paymentInput.cashBilletsAmount === 'number'
        ? Number(paymentInput.cashBilletsAmount.toFixed(3))
        : Math.max(0, Number(paymentInput.amount.toFixed(3)))
      : 0;
    const billetsVal = isCash
      ? Number((Math.trunc(rawBillets / 5) * 5).toFixed(3))
      : undefined;
    const monnaieVal = isCash
      ? typeof paymentInput.cashMonnaieAmount === 'number'
        ? Number((paymentInput.cashMonnaieAmount + (rawBillets - (billetsVal || 0))).toFixed(3))
        : Number((paymentInput.amount - (billetsVal || 0)).toFixed(3))
      : undefined;
    const recTotal = isCash
      ? Math.max(0, Number((paymentInput.receivedCash ?? paymentInput.amount).toFixed(3)))
      : 0;
    const recBilletsVal = isCash
      ? typeof paymentInput.receivedBilletsAmount === 'number'
        ? Number((Math.floor(Math.max(0, paymentInput.receivedBilletsAmount) / 5) * 5).toFixed(3))
        : Number((Math.floor(recTotal / 5) * 5).toFixed(3))
      : undefined;
    const recMonnaieVal = isCash
      ? typeof paymentInput.receivedMonnaieAmount === 'number'
        ? Math.max(0, Number(paymentInput.receivedMonnaieAmount.toFixed(3)))
        : Math.max(0, Number((recTotal - (recBilletsVal || 0)).toFixed(3)))
      : undefined;
    const retTotal = isCash ? Math.max(0, Number((paymentInput.returnedChange || 0).toFixed(3))) : 0;
    const retBilletsVal =
      isCash && retTotal > 0
        ? Math.min(
            Number((Math.floor(retTotal / 5) * 5).toFixed(3)),
            Number((Math.floor(Math.max(0, paymentInput.returnedChangeBillets || 0) / 5) * 5).toFixed(3))
          )
        : isCash
        ? 0
        : undefined;
    const retMonnaieVal =
      isCash && retTotal > 0
        ? Math.max(0, Number((retTotal - (retBilletsVal || 0)).toFixed(3)))
        : isCash
        ? 0
        : undefined;

    const settlementScope: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE' = targetInvoice
      ? 'INVOICE'
      : isInitialBalanceTarget
      ? 'INITIAL_BALANCE'
      : 'CLIENT_GLOBAL';
    const invoiceRemainingBefore = targetInvoice
      ? Number(targetInvoice.remainingAmount.toFixed(3))
      : isInitialBalanceTarget
      ? remainingInitialBefore
      : undefined;
    const invoiceRemainingAfter =
      (targetInvoice || isInitialBalanceTarget) && typeof invoiceRemainingBefore === 'number'
        ? Math.max(0, Number((invoiceRemainingBefore - paymentInput.amount).toFixed(3)))
        : undefined;
    const isPartialSettlement =
      (settlementScope === 'INVOICE' || settlementScope === 'INITIAL_BALANCE') &&
      typeof invoiceRemainingAfter === 'number'
        ? invoiceRemainingAfter > 0.005
        : balanceAfter > 0.005;

    const newPayment: Payment = {
      id: makeUniqueId('pay'),
      paymentNumber: nextPaymentNum,
      invoiceId: targetInvoice
        ? targetInvoice.id
        : isInitialBalanceTarget
        ? `init-${client.id}`
        : `cli-${client.id}`,
      invoiceNumber: targetInvoice
        ? targetInvoice.invoiceNumber
        : isInitialBalanceTarget
        ? 'RÈGLEMENT ANCIEN SOLDE'
        : 'RÈGLEMENT SOLDE GLOBAL',
      clientId: client.id,
      clientName: client.name,
      depotId: targetInvoice?.depotId || activeDepot.id,
      date: resolveDateInputToIso(paymentInput.date),
      amount: paymentInput.amount,
      method: paymentInput.method,
      referenceNote:
        paymentInput.referenceNote ||
        (targetInvoice
          ? `${isPartialSettlement ? 'Règlement partiel' : 'Règlement'} ${targetInvoice.invoiceNumber}`
          : isInitialBalanceTarget
          ? `${isPartialSettlement ? 'Règlement partiel' : 'Règlement'} sur Ancien Solde ${client.name}`
          : `${isPartialSettlement ? 'Règlement partiel' : 'Règlement'} sur solde global client ${client.name}`),
      receivedCash: paymentInput.receivedCash,
      receivedBilletsAmount: recBilletsVal,
      receivedMonnaieAmount: recMonnaieVal,
      returnedChange: paymentInput.returnedChange,
      returnedChangeBillets: retBilletsVal,
      returnedChangeMonnaie: retMonnaieVal,
      cashBilletsAmount: billetsVal,
      cashMonnaieAmount: monnaieVal,
      balanceBefore,
      balanceAfter,
      settlementScope,
      isPartial: isPartialSettlement,
      invoiceRemainingBefore,
      invoiceRemainingAfter,
      operator: activeOperatorName,
    };

    setPayments((prev) => [newPayment, ...prev]);
    syncDocToCloud('payments', newPayment);

    if (config.soundEnabled) playCashChime();
    if (config.vibrationEnabled) triggerHaptic(80);

    return newPayment;
  };

  // Delete / cancel an erroneous payment (Super Admin or authorized user with payments.cancel) and recalculate client invoices & balance
  const deletePayment = (paymentId: string): boolean => {
    if (!isSuperAdmin && !hasActionAccess('payments.cancel')) return false;
    const targetPayment = payments.find((p) => p.id === paymentId);
    if (!targetPayment) return false;
    if (
      !isSuperAdmin &&
      effectiveLockedDepotId &&
      targetPayment.depotId &&
      targetPayment.depotId !== effectiveLockedDepotId
    ) {
      return false;
    }

    const remainingAllPayments = payments.filter((p) => p.id !== paymentId);
    const clientId = targetPayment.clientId;
    const remainingClientPayments = remainingAllPayments
      .filter((p) => p.clientId === clientId)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const clientObj = clients.find((c) => c.id === clientId);
    let remInit = Math.max(0, Number((clientObj?.initialBalance || 0).toFixed(3)));

    const workingInvoices = invoices
      .filter((inv) => inv.clientId === clientId && inv.status !== 'CANCELLED')
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((inv) => ({
        id: inv.id,
        totalTTC: Math.max(0, Number((inv.totalTTC || 0).toFixed(3))),
        paidAmount: 0,
        remainingAmount: Math.max(0, Number((inv.totalTTC || 0).toFixed(3))),
      }));

    const workingMap = new Map(workingInvoices.map((w) => [w.id, w]));

    for (const p of remainingClientPayments) {
      let amt = Math.max(0, Number((p.amount || 0).toFixed(3)));
      if (amt <= 0.0005) continue;

      const isSpecificInvoice =
        p.settlementScope === 'INVOICE' ||
        (Boolean(p.invoiceId) && !p.invoiceId.startsWith('cli-') && !p.invoiceId.startsWith('init-'));
      const isInitTarget =
        !isSpecificInvoice &&
        (p.settlementScope === 'INITIAL_BALANCE' ||
          (Boolean(p.invoiceId) && p.invoiceId.startsWith('init-')));

      if (isInitTarget) {
        const initUsed = Math.min(amt, remInit);
        remInit = Math.max(0, Number((remInit - initUsed).toFixed(3)));
        amt = Math.max(0, Number((amt - initUsed).toFixed(3)));
      } else if (isSpecificInvoice && p.invoiceId) {
        const targetW = workingMap.get(p.invoiceId);
        if (targetW && targetW.remainingAmount > 0.0005) {
          const paidOnTarget = Math.min(amt, targetW.remainingAmount);
          targetW.paidAmount = Number((targetW.paidAmount + paidOnTarget).toFixed(3));
          targetW.remainingAmount = Math.max(
            0,
            Number((targetW.totalTTC - targetW.paidAmount).toFixed(3))
          );
          amt = Math.max(0, Number((amt - paidOnTarget).toFixed(3)));
        }
      }

      if (amt > 0.0005) {
        for (const w of workingInvoices) {
          if (amt <= 0.0005) break;
          if (w.remainingAmount <= 0.0005) continue;
          const paySlice = Math.min(amt, w.remainingAmount);
          w.paidAmount = Number((w.paidAmount + paySlice).toFixed(3));
          w.remainingAmount = Math.max(0, Number((w.totalTTC - w.paidAmount).toFixed(3)));
          amt = Math.max(0, Number((amt - paySlice).toFixed(3)));
        }
      }
    }

    const updatedInvoicesToSync: Invoice[] = [];
    const nextInvoices = invoices.map((inv) => {
      const w = workingMap.get(inv.id);
      if (!w) return inv;
      const nextStatus: InvoiceStatus =
        w.remainingAmount <= 0.005 ? 'PAID' : w.paidAmount > 0.005 ? 'PARTIAL' : 'UNPAID';
      if (
        Math.abs((inv.paidAmount || 0) - w.paidAmount) > 0.001 ||
        Math.abs((inv.remainingAmount || 0) - w.remainingAmount) > 0.001 ||
        inv.status !== nextStatus
      ) {
        const nextInv: Invoice = {
          ...inv,
          paidAmount: w.paidAmount,
          remainingAmount: w.remainingAmount,
          status: nextStatus,
        };
        updatedInvoicesToSync.push(nextInv);
        return nextInv;
      }
      return inv;
    });

    if (updatedInvoicesToSync.length > 0) {
      setInvoices(nextInvoices);
      updatedInvoicesToSync.forEach((inv) => syncDocToCloud('invoices', inv));
    }

    if (clientObj) {
      const totalInvoiced = Number(
        invoices
          .filter((i) => i.clientId === clientObj.id && i.status !== 'CANCELLED')
          .reduce((s, i) => s + i.totalTTC, 0)
          .toFixed(3)
      );
      const totalPaidRemaining = Number(
        remainingClientPayments.reduce((s, p) => s + p.amount, 0).toFixed(3)
      );
      const nextBalance = Math.max(
        0,
        Number(((clientObj.initialBalance || 0) + totalInvoiced - totalPaidRemaining).toFixed(3))
      );
      const updatedClient: Client = {
        ...clientObj,
        balance: nextBalance,
      };
      setClients((prev) => prev.map((c) => (c.id === clientObj.id ? updatedClient : c)));
      syncDocToCloud('clients', updatedClient);
    }

    setPayments(remainingAllPayments);
    syncDeleteToCloud('payments', paymentId);

    if (config.soundEnabled) playScanBeep(true);
    if (config.vibrationEnabled) triggerHaptic(50);

    return true;
  };

  const findProductByBarcodeOrCode = (codeOrBarcode: string): Product | undefined => {
    const clean = codeOrBarcode.trim().toLowerCase();
    if (!clean) return undefined;
    const strippedZero = clean.length === 13 && clean.startsWith('0') ? clean.slice(1) : clean;
    const found = products.find((p) => {
      const pBar = (p.barcode || '').trim().toLowerCase();
      const pCode = (p.code || '').trim().toLowerCase();
      return (
        pBar === clean ||
        pCode === clean ||
        (strippedZero !== clean && (pBar === strippedZero || pCode === strippedZero))
      );
    });
    if (found && config.soundEnabled) {
      playScanBeep(true);
    }
    return found;
  };

  const updateConfig = (newConfig: Partial<PDAConfig>) => {
    const merged: PDAConfig = { ...config, ...newConfig, currency: 'TND' };
    setConfig(merged);
    if (newConfig.activeDepotId) {
      try {
        localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, newConfig.activeDepotId);
      } catch {
        // Ignore
      }
    }
    if (auth.currentUser && cloudSyncActiveRef.current && isSuperAdmin) {
      void updateWorkspaceConfigDoc(merged, latestDataRef.current.allowedEmails).catch((err) => {
        console.error('Cloud config update failed:', err);
      });
    }
  };

  // Completely wipe database to 0 (Super Admin uniquement)
  const clearAllData = () => {
    if (!isSuperAdmin) return;
    const prevProducts = products;
    const prevClients = clients;
    const prevOrders = orders;
    const prevInvoices = invoices;
    const prevPayments = payments;
    const prevFloats = caisseFloats;
    const prevMovs = stockMovements;
    const prevEntries = stockEntries;

    setProducts([]);
    setClients([]);
    setOrders([]);
    setInvoices([]);
    setPayments([]);
    setCaisseFloats({});
    setStockMovements([]);
    setStockEntries([]);
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'products');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'clients');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'orders');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'invoices');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'payments');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'caisse_floats');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'movements');
    localStorage.removeItem(STORAGE_KEY_PREFIX + 'stock_entries');

    if (auth.currentUser && cloudSyncActiveRef.current) {
      prevProducts.forEach((p) => syncDeleteToCloud('products', p.id));
      prevClients.forEach((c) => syncDeleteToCloud('clients', c.id));
      prevOrders.forEach((o) => syncDeleteToCloud('orders', o.id));
      prevInvoices.forEach((i) => syncDeleteToCloud('invoices', i.id));
      prevPayments.forEach((p) => syncDeleteToCloud('payments', p.id));
      prevMovs.forEach((m) => syncDeleteToCloud('stockMovements', m.id));
      prevEntries.forEach((e) => syncDeleteToCloud('stockEntries', e.id));
      Object.keys(prevFloats).forEach((k) => syncDeleteToCloud('caisseFloats', k));
    }

    if (config.soundEnabled) playScanBeep(true);
  };

  const loadDemoData = () => {
    if (!isSuperAdmin) return;
    const nextProds = demoProducts.map((p) => ({
      ...p,
      depotStock:
        p.depotStock && Object.keys(p.depotStock).length > 0
          ? p.depotStock
          : { 'depot-1': p.stockQty },
    }));
    setProducts(nextProds);
    setClients(demoClients);
    if (auth.currentUser && cloudSyncActiveRef.current) {
      demoClients.forEach((c) => syncDocToCloud('clients', c));
      nextProds.forEach((p) => syncDocToCloud('products', p));
    }
  };

  // Import external JSON (Back Up & Restauration / transfer) - Super Admin uniquement
  // VIDE d'abord toutes les données actuelles puis importe UNIQUEMENT les données du fichier (aucun cumul)
  const importJSONData = (data: {
    config?: Partial<PDAConfig>;
    products?: Product[];
    clients?: Client[];
    orders?: Order[];
    invoices?: Invoice[];
    payments?: Payment[];
    caisseFloats?: Record<string, CaisseFloat>;
    stockMovements?: StockMovement[];
    depots?: Depot[];
    stockEntries?: StockEntry[];
    users?: AppUser[];
  }) => {
    if (!isSuperAdmin) return;

    const nextDepots: Depot[] =
      Array.isArray(data.depots) && data.depots.length > 0
        ? data.depots
        : initialDepots.map((d) => ({ ...d }));
    const defaultDepotId = nextDepots[0]?.id || 'depot-1';

    const rawProducts: Product[] = Array.isArray(data.products) ? data.products : [];
    const nextProducts: Product[] = rawProducts.map((p) => {
      if ((!p.depotStock || Object.keys(p.depotStock).length === 0) && Number(p.stockQty) > 0) {
        return {
          ...p,
          depotStock: { [defaultDepotId]: Number(p.stockQty) },
        };
      }
      if (p.depotStock && Object.keys(p.depotStock).length > 0) {
        const totalSum = Object.values(p.depotStock).reduce((s, q) => s + (Number(q) || 0), 0);
        if (totalSum !== p.stockQty) {
          return { ...p, stockQty: totalSum };
        }
      }
      return p;
    });

    const nextClients: Client[] = Array.isArray(data.clients) ? data.clients : [];

    const nextOrders: Order[] = Array.isArray(data.orders)
      ? data.orders.map((ord) => ({
          ...ord,
          items: Array.isArray(ord.items)
            ? ord.items.map((it) => snapshotOrderItemPurchaseFields(it, nextProducts, false))
            : [],
        }))
      : [];

    const nextInvoices: Invoice[] = Array.isArray(data.invoices)
      ? data.invoices.map((inv) => ({
          ...inv,
          items: Array.isArray(inv.items)
            ? inv.items.map((it) => snapshotOrderItemPurchaseFields(it, nextProducts, false))
            : [],
        }))
      : [];

    const nextPayments: Payment[] = Array.isArray(data.payments) ? data.payments : [];

    const nextFloats: Record<string, CaisseFloat> =
      data.caisseFloats && typeof data.caisseFloats === 'object' && !Array.isArray(data.caisseFloats)
        ? data.caisseFloats
        : {};

    const nextMovs: StockMovement[] = Array.isArray(data.stockMovements) ? data.stockMovements : [];
    const nextEntries: StockEntry[] = Array.isArray(data.stockEntries) ? data.stockEntries : [];
    const nextUsers: AppUser[] = Array.isArray(data.users) ? data.users : [];

    const baseConfig: PDAConfig =
      data.config && typeof data.config === 'object'
        ? { ...initialConfig, ...data.config }
        : { ...initialConfig };
    const resolvedActiveDepotId =
      baseConfig.activeDepotId && nextDepots.some((d) => d.id === baseConfig.activeDepotId)
        ? baseConfig.activeDepotId
        : defaultDepotId;
    const nextConfig: PDAConfig = {
      ...baseConfig,
      currency: 'TND',
      activeDepotId: resolvedActiveDepotId,
    };

    // 1. Vider d'abord toutes les sélections et le stockage local avant d'écrire uniquement les données importées
    setSelectedProductId(null);
    setSelectedOrderId(null);
    setSelectedInvoiceId(null);

    try {
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'products');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'clients');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'orders');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'invoices');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'payments');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'caisse_floats');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'movements');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'depots');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'stock_entries');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'config');
      localStorage.removeItem(STORAGE_KEY_PREFIX + 'users');

      localStorage.setItem(STORAGE_KEY_PREFIX + 'products', JSON.stringify(nextProducts));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'clients', JSON.stringify(nextClients));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'orders', JSON.stringify(nextOrders));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'invoices', JSON.stringify(nextInvoices));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'payments', JSON.stringify(nextPayments));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'caisse_floats', JSON.stringify(nextFloats));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'movements', JSON.stringify(nextMovs));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'depots', JSON.stringify(nextDepots));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'stock_entries', JSON.stringify(nextEntries));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'config', JSON.stringify(nextConfig));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'users', JSON.stringify(nextUsers));
      localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, resolvedActiveDepotId);
      localStorage.setItem(STORAGE_KEY_PREFIX + 'purchase_snapshot_v1', '1');
      localStorage.setItem(PENDING_CLOUD_REPLACE_KEY, '1');
    } catch {
      // Ignore storage error
    }

    // 2. Remplacer complètement l'état en mémoire (sans jamais cumuler l'ancien état)
    latestDataRef.current = {
      config: nextConfig,
      depots: nextDepots,
      users: nextUsers,
      products: nextProducts,
      clients: nextClients,
      orders: nextOrders,
      invoices: nextInvoices,
      payments: nextPayments,
      stockEntries: nextEntries,
      stockMovements: nextMovs,
      caisseFloats: nextFloats,
      allowedEmails: latestDataRef.current.allowedEmails,
    };

    setDepots(nextDepots);
    setConfig(nextConfig);
    setProducts(nextProducts);
    setClients(nextClients);
    setOrders(nextOrders);
    setInvoices(nextInvoices);
    setPayments(nextPayments);
    setCaisseFloats(nextFloats);
    setStockMovements(nextMovs);
    setStockEntries(nextEntries);
    setUsers(nextUsers);

    // 3. Vider le Cloud Firestore puis écrire uniquement les données importées
    const currentUserAuth = auth.currentUser;
    if (currentUserAuth && currentUserAuth.email && cloudSyncActiveRef.current) {
      const uid = currentUserAuth.uid;
      const userEmail = currentUserAuth.email.toLowerCase();
      cloudRestoreInProgressRef.current = true;
      setCloudStatus('connecting');
      setCloudError(null);

      cloudWriteQueueRef.current = cloudWriteQueueRef.current
        .then(async () => {
          await replaceFullDatasetInCloud({
            uid,
            userEmail,
            allowedEmails: latestDataRef.current.allowedEmails,
            config: nextConfig,
            depots: nextDepots,
            users: nextUsers,
            products: nextProducts,
            clients: nextClients,
            orders: nextOrders,
            invoices: nextInvoices,
            payments: nextPayments,
            stockEntries: nextEntries,
            stockMovements: nextMovs,
            caisseFloats: nextFloats,
          });
          try {
            localStorage.removeItem(PENDING_CLOUD_REPLACE_KEY);
            localStorage.setItem(`stockpda_v3_cloud_synced_${WORKSPACE_ID}`, '1');
          } catch {
            // Ignore
          }
          setCloudStatus('synced');
          setCloudError(null);
          setLastCloudSyncAt(new Date().toISOString());
        })
        .catch((err) => {
          console.error('Cloud replace during backup restore failed:', err);
          setCloudStatus('error');
          setCloudError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          cloudRestoreInProgressRef.current = false;
        });
    }

    if (nextConfig.soundEnabled) playScanBeep(true);
  };

  const flushAllDataForSave = async (): Promise<{
    savedLocally: boolean;
    syncedToCloud: boolean;
    cloudPending: boolean;
  }> => {
    const snap = latestDataRef.current;
    let savedLocally = false;
    try {
      localStorage.setItem(STORAGE_KEY_PREFIX + 'products', JSON.stringify(snap.products));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'clients', JSON.stringify(snap.clients));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'orders', JSON.stringify(snap.orders));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'invoices', JSON.stringify(snap.invoices));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'payments', JSON.stringify(snap.payments));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'caisse_floats', JSON.stringify(snap.caisseFloats));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'movements', JSON.stringify(snap.stockMovements));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'depots', JSON.stringify(snap.depots));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'stock_entries', JSON.stringify(snap.stockEntries));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'config', JSON.stringify(snap.config));
      localStorage.setItem(STORAGE_KEY_PREFIX + 'users', JSON.stringify(snap.users));
      if (activeDepot?.id) {
        localStorage.setItem(LOCAL_ACTIVE_DEPOT_KEY, activeDepot.id);
      }
      savedLocally = true;
    } catch {
      savedLocally = false;
    }

    try {
      const nowIso = new Date().toISOString();
      const autoFileName = `zitouni_auto_save_${nowIso.slice(0, 10)}.json`;
      await saveBackupToLocalVault(autoFileName, {
        appName: 'Ste Zitouni Frères - ZitouniPDA',
        version: '2.1.0',
        exportDate: nowIso,
        config: snap.config,
        products: snap.products,
        clients: snap.clients,
        orders: snap.orders,
        invoices: snap.invoices,
        payments: snap.payments,
        caisseFloats: snap.caisseFloats,
        stockMovements: snap.stockMovements,
        depots: snap.depots,
        stockEntries: snap.stockEntries,
        users: snap.users,
      });
    } catch {
      // Non-blocking vault write
    }

    let syncedToCloud = false;
    let cloudPending = false;
    const user = auth.currentUser;
    if (user && cloudSyncActiveRef.current) {
      try {
        const offlineSession: DeviceSession = {
          id: localDeviceId,
          deviceSerial: (snap.config.deviceSerial || 'PDA-01').slice(0, 80),
          deviceLabel: detectDeviceLabel(),
          depotId: activeDepot?.id || 'depot-1',
          depotName: activeDepot?.name || 'Dépôt',
          operatorName: activeOperatorName || 'Opérateur',
          accessRole: 'VERROUILLÉ',
          userEmail: (user.email || '').toLowerCase(),
          platform: (typeof navigator !== 'undefined' ? navigator.platform : 'Web').slice(0, 64),
          isOnline: false,
          lastSeenAt: new Date().toISOString(),
        };
        cloudWriteQueueRef.current = cloudWriteQueueRef.current
          .then(() =>
            upsertSubcollectionDoc('deviceSessions', offlineSession, user.uid, snap.allowedEmails)
          )
          .catch(() => {});

        if (typeof navigator !== 'undefined' && navigator.onLine) {
          const timeoutPromise = new Promise<'timeout'>((resolve) =>
            window.setTimeout(() => resolve('timeout'), 2500)
          );
          const result = await Promise.race([
            cloudWriteQueueRef.current.then(() => 'done' as const),
            timeoutPromise,
          ]);
          if (result === 'done') {
            syncedToCloud = true;
          } else {
            cloudPending = true;
          }
        } else {
          cloudPending = true;
        }
      } catch {
        cloudPending = true;
      }
    }

    return { savedLocally, syncedToCloud, cloudPending };
  };

  const contextValue = useMemo<AppContextType>(
    () => ({
      products,
      clients,
      orders,
      invoices,
      payments,
      stockMovements,
      depots,
      visibleDepots,
      users,
      stockEntries,
      activeDepot,
      config,
      accessRole,
      currentUser,
      lockedDepotId: effectiveLockedDepotId,
      isSuperAdmin,
      hasFormAccess,
      hasActionAccess,
      authenticateWithPassword,
      logoutSession,
      saveUser,
      deleteUser,
      activeTab,
      setActiveTab,
      deviceMode,
      setDeviceMode,
      ruggedBezel,
      setRuggedBezel,
      firebaseUser,
      authReady,
      cloudStatus,
      cloudError,
      lastCloudSyncAt,
      allowedEmails,
      deviceSessions,
      localDeviceId,
      signInWithGoogleCloud,
      signInWithEmailCloud,
      resendCloudVerificationEmail,
      verifyCloudEmailNow,
      sendCloudPasswordReset,
      signOutGoogleCloud,
      pushLocalDatabaseToCloud,
      addAllowedCloudEmail,
      removeAllowedCloudEmail,
      adjustStock,
      saveProduct,
      deleteProduct,
      createStockEntry,
      setActiveDepotId,
      saveDepot,
      deleteDepot,
      saveClient,
      updateClientInitialBalance,
      deleteClient,
      priceCategories,
      addPriceCategory,
      createOrder,
      updateOrder,
      updateOrderStatus,
      convertOrderToInvoice,
      createInvoice,
      updateInvoice,
      cancelInvoice,
      cancelInvoiceLine,
      refreshSalesPurchasePricesFromCatalog,
      recordPayment,
      recordClientPayment,
      deletePayment,
      getClientFinancialSummary,
      getCaisseFloat,
      setCaisseFloat,
      caisseFloats,
      findProductByBarcodeOrCode,
      updateConfig,
      clearAllData,
      loadDemoData,
      flushAllDataForSave,
      importJSONData,
      selectedProductId,
      setSelectedProductId,
      selectedOrderId,
      setSelectedOrderId,
      selectedInvoiceId,
      setSelectedInvoiceId,
    }),
    [
      products,
      clients,
      orders,
      invoices,
      payments,
      stockMovements,
      depots,
      visibleDepots,
      users,
      stockEntries,
      activeDepot,
      config,
      accessRole,
      currentUser,
      effectiveLockedDepotId,
      isSuperAdmin,
      hasFormAccess,
      hasActionAccess,
      activeTab,
      deviceMode,
      ruggedBezel,
      firebaseUser,
      authReady,
      cloudStatus,
      cloudError,
      lastCloudSyncAt,
      allowedEmails,
      deviceSessions,
      localDeviceId,
      priceCategories,
      getClientFinancialSummary,
      caisseFloats,
      selectedProductId,
      selectedOrderId,
      selectedInvoiceId,
    ]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
