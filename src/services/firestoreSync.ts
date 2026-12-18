import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppUser,
  CaisseFloat,
  CancelledInvoiceLine,
  Client,
  Depot,
  DeviceSession,
  Invoice,
  InvoiceStatus,
  MovementType,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  PDAConfig,
  Product,
  StockEntry,
  StockEntryItem,
  StockMovement,
} from '../types';

export const WORKSPACE_ID = 'zitouni-main';
export const ADMIN_OWNER_EMAIL = 'studioennawress@gmail.com';

export interface WorkspaceDoc {
  id: string;
  name: string;
  ownerUid: string;
  ownerEmail: string;
  allowedEmails: string[];
  config: PDAConfig;
}

export interface WorkspaceDataSnapshot {
  workspace: WorkspaceDoc | null;
  depots: Depot[];
  users: AppUser[];
  products: Product[];
  clients: Client[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  stockEntries: StockEntry[];
  stockMovements: StockMovement[];
  caisseFloats: Record<string, CaisseFloat>;
  deviceSessions: DeviceSession[];
}

interface CachedDocMeta {
  ownerUid: string;
  serverCreatedAt: unknown;
}

const docMetaCache = new Map<string, CachedDocMeta>();

export function sanitizeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  return cleaned || `doc-${Date.now()}`;
}

export function normalizeAllowedEmails(emails: string[] | undefined | null): string[] {
  const set = new Set<string>([ADMIN_OWNER_EMAIL]);
  if (Array.isArray(emails)) {
    for (const email of emails) {
      const clean = String(email || '').trim().toLowerCase().slice(0, 160);
      if (clean && clean.includes('@')) {
        set.add(clean);
      }
      if (set.size >= 20) break;
    }
  }
  return Array.from(set);
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && item !== null)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined && v !== null) {
        if (typeof v === 'number' && !Number.isFinite(v)) continue;
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampStr(val: unknown, maxLen: number): string | undefined {
  if (val === undefined || val === null) return undefined;
  return String(val).slice(0, maxLen);
}

function reqStr(val: unknown, fallback: string, maxLen: number): string {
  const s = val !== undefined && val !== null ? String(val).trim() : '';
  const chosen = s.length > 0 ? s : fallback;
  return chosen.slice(0, maxLen);
}

function optNum(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function reqNum(val: unknown, fallback = 0, min?: number): number {
  const n = Number(val);
  const safe = Number.isFinite(n) ? n : fallback;
  return min !== undefined ? Math.max(min, safe) : safe;
}

function cleanStringList(val: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v) => v !== undefined && v !== null)
    .map((v) => String(v).slice(0, maxLen))
    .filter((s) => s.length > 0)
    .slice(0, maxItems);
}

export function sanitizeConfigForFirestore(cfg: PDAConfig): PDAConfig {
  return stripUndefinedDeep({
    deviceSerial: reqStr(cfg.deviceSerial, 'PDA-CLOUD', 80),
    operatorName: reqStr(cfg.operatorName, 'Opérateur', 120),
    warehouseName: reqStr(cfg.warehouseName, 'Ste Zitouni Frères de commerce', 140),
    companyName: reqStr(cfg.companyName, 'Ste Zitouni Frères de commerce', 140),
    companyMF: reqStr(cfg.companyMF, '1854487SPM000', 64),
    companyPhone: clampStr(cfg.companyPhone, 80) ?? '',
    companyAddress: clampStr(cfg.companyAddress, 260),
    companyEmail: clampStr(cfg.companyEmail, 160),
    soundEnabled: Boolean(cfg.soundEnabled),
    vibrationEnabled: Boolean(cfg.vibrationEnabled),
    currency: reqStr(cfg.currency, 'TND', 16),
    taxRateDefault: reqNum(cfg.taxRateDefault, 19, 0),
    invoiceDeductStock:
      typeof cfg.invoiceDeductStock === 'boolean' ? cfg.invoiceDeductStock : undefined,
    orderDeductStock: typeof cfg.orderDeductStock === 'boolean' ? cfg.orderDeductStock : undefined,
    activeDepotId: cfg.activeDepotId ? sanitizeDocId(cfg.activeDepotId) : undefined,
    bePrefix: clampStr(cfg.bePrefix, 40),
    invoicePrefix: clampStr(cfg.invoicePrefix, 40),
    defaultTimbreFiscal: optNum(cfg.defaultTimbreFiscal),
    superAdminPassword: clampStr(cfg.superAdminPassword, 80),
    priceCategories: Array.isArray(cfg.priceCategories)
      ? cleanStringList(cfg.priceCategories, 30, 60)
      : undefined,
  });
}

export function sanitizeDepotForFirestore(d: Depot): Record<string, unknown> {
  const safeId = sanitizeDocId(d.id);
  return stripUndefinedDeep({
    id: safeId,
    code: reqStr(d.code, 'DEP', 64),
    name: reqStr(d.name, 'Dépôt', 120),
    orderPrefix: reqStr(d.orderPrefix, 'CMD', 40),
    address: clampStr(d.address, 240),
    driverName: clampStr(d.driverName, 120),
    vehiclePlate: clampStr(d.vehiclePlate, 40),
    password: clampStr(d.password, 80),
    allowedForms: Array.isArray(d.allowedForms)
      ? cleanStringList(d.allowedForms, 20, 40)
      : undefined,
    allowedActions: Array.isArray(d.allowedActions)
      ? cleanStringList(d.allowedActions, 120, 64)
      : undefined,
    isDefault: typeof d.isDefault === 'boolean' ? d.isDefault : undefined,
  });
}

export function sanitizeAppUserForFirestore(u: AppUser): Record<string, unknown> {
  const safeId = sanitizeDocId(u.id);
  return stripUndefinedDeep({
    id: safeId,
    name: reqStr(u.name, 'Utilisateur', 120),
    password: reqStr(u.password, '0000', 80),
    depotId: sanitizeDocId(u.depotId || 'depot-1'),
    allowedForms: cleanStringList(u.allowedForms, 20, 40),
    allowedActions: Array.isArray(u.allowedActions)
      ? cleanStringList(u.allowedActions, 120, 64)
      : undefined,
    active: u.active !== false,
    notes: clampStr(u.notes, 300),
    createdAt: reqStr(u.createdAt, new Date().toISOString(), 64),
  });
}

function sanitizeCategoryPriceMap(rawMap: unknown): Record<string, number> | undefined {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
    if (count >= 30) break;
    const cleanKey = String(k || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const n = Number(v);
    if (cleanKey && Number.isFinite(n) && n > 0) {
      out[cleanKey] = Number(n.toFixed(3));
      count++;
    }
  }
  return out;
}

export function sanitizeProductForFirestore(p: Product): Record<string, unknown> {
  const safeId = sanitizeDocId(p.id);
  let cleanDepotStock: Record<string, number> | undefined;
  if (p.depotStock && typeof p.depotStock === 'object' && !Array.isArray(p.depotStock)) {
    const entries = Object.entries(p.depotStock).slice(0, 50);
    cleanDepotStock = {};
    for (const [k, v] of entries) {
      cleanDepotStock[sanitizeDocId(k)] = reqNum(v, 0, 0);
    }
  }
  return stripUndefinedDeep({
    id: safeId,
    code: clampStr(p.code, 80) ?? '',
    barcode: clampStr(p.barcode, 80) ?? '',
    name: reqStr(p.name, 'Article', 180),
    category: clampStr(p.category, 100) ?? 'Général',
    purchasePrice: reqNum(p.purchasePrice, 0, 0),
    sellPriceHT: reqNum(p.sellPriceHT, 0, 0),
    vatRate: reqNum(p.vatRate, 19, 0),
    stockQty: reqNum(p.stockQty, 0, 0),
    depotStock: cleanDepotStock,
    minStockAlert: reqNum(p.minStockAlert, 0, 0),
    unit: reqStr(p.unit, 'U', 24),
    hasColisage: typeof p.hasColisage === 'boolean' ? p.hasColisage : undefined,
    piecesPerCarton: optNum(p.piecesPerCarton),
    pieceSellPriceHT: optNum(p.pieceSellPriceHT),
    categoryPricesTTC: sanitizeCategoryPriceMap(p.categoryPricesTTC),
    pieceCategoryPricesTTC: sanitizeCategoryPriceMap(p.pieceCategoryPricesTTC),
    aisleLocation: clampStr(p.aisleLocation, 64) ?? '',
    description: clampStr(p.description, 400),
    active: typeof p.active === 'boolean' ? p.active : undefined,
    updatedAt: reqStr(p.updatedAt, new Date().toISOString(), 64),
  });
}

export function sanitizeClientForFirestore(c: Client): Record<string, unknown> {
  const safeId = sanitizeDocId(c.id);
  const cleanPriceCat = clampStr((c.priceCategory || '').trim().replace(/\s+/g, ' '), 60) ?? '';
  return stripUndefinedDeep({
    id: safeId,
    code: reqStr(c.code, 'CLI', 64),
    name: reqStr(c.name, 'Client', 160),
    company: clampStr(c.company, 160),
    matriculeFiscal: clampStr(c.matriculeFiscal, 64),
    phone: clampStr(c.phone, 64) ?? '',
    email: clampStr(c.email, 160),
    address: clampStr(c.address, 260) ?? '',
    city: clampStr(c.city, 100) ?? '',
    priceCategory: cleanPriceCat,
    initialBalance: optNum(c.initialBalance),
    balance: reqNum(c.balance, 0, 0),
    creditLimit: reqNum(c.creditLimit, 0, 0),
  });
}

function sanitizeOrderItems(items: OrderItem[] | undefined): OrderItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it && typeof it === 'object')
    .slice(0, 500)
    .map((it) =>
      stripUndefinedDeep({
        productId: sanitizeDocId(it.productId || 'prod'),
        productCode: clampStr(it.productCode, 80) ?? '',
        productName: reqStr(it.productName, 'Article', 180),
        quantity: reqNum(it.quantity, 0, 0),
        saleUnit: it.saleUnit === 'CARTON' || it.saleUnit === 'PIECE' ? it.saleUnit : undefined,
        packCount: optNum(it.packCount),
        piecesPerCarton: optNum(it.piecesPerCarton),
        unitPriceHT: reqNum(it.unitPriceHT, 0),
        vatRate: reqNum(it.vatRate, 0, 0),
        discountPercent: reqNum(it.discountPercent, 0, 0),
        discountAmount: optNum(it.discountAmount),
        totalHT: reqNum(it.totalHT, 0),
        totalTTC: reqNum(it.totalTTC, 0),
        catalogPriceHT: optNum(it.catalogPriceHT),
        catalogUnitPriceTTC: optNum(it.catalogUnitPriceTTC),
        catalogCartonPriceHT: optNum(it.catalogCartonPriceHT),
        catalogCartonUnitPriceTTC: optNum(it.catalogCartonUnitPriceTTC),
        purchasePriceHT: optNum(it.purchasePriceHT),
        purchaseCostHT: optNum(it.purchaseCostHT),
        purchaseHasColisage:
          typeof it.purchaseHasColisage === 'boolean' ? it.purchaseHasColisage : undefined,
        purchasePiecesPerCarton: optNum(it.purchasePiecesPerCarton),
      })
    );
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'DRAFT',
  'CONFIRMED',
  'PREPARING',
  'DELIVERED',
  'INVOICED',
  'CANCELLED',
];

export function sanitizeOrderForFirestore(o: Order): Record<string, unknown> {
  const safeId = sanitizeDocId(o.id);
  const status: OrderStatus = VALID_ORDER_STATUSES.includes(o.status) ? o.status : 'CONFIRMED';
  return stripUndefinedDeep({
    id: safeId,
    orderNumber: reqStr(o.orderNumber, `CMD-${safeId}`, 80),
    date: reqStr(o.date, new Date().toISOString(), 64),
    clientId: sanitizeDocId(o.clientId || 'client-auto'),
    clientName: clampStr(o.clientName, 160) ?? 'Client',
    clientPhone: clampStr(o.clientPhone, 64),
    items: sanitizeOrderItems(o.items),
    totalBrutHT: optNum(o.totalBrutHT),
    totalBrutTTC: optNum(o.totalBrutTTC),
    discountAmount: optNum(o.discountAmount),
    globalDiscountAmount: optNum(o.globalDiscountAmount),
    totalHT: reqNum(o.totalHT, 0),
    totalVAT: reqNum(o.totalVAT, 0),
    totalTTC: reqNum(o.totalTTC, 0),
    status,
    deductStock: typeof o.deductStock === 'boolean' ? o.deductStock : undefined,
    depotId: o.depotId ? sanitizeDocId(o.depotId) : undefined,
    depotName: clampStr(o.depotName, 120),
    depotOrderPrefix: clampStr(o.depotOrderPrefix, 40),
    notes: clampStr(o.notes, 500),
    invoiceId: o.invoiceId ? sanitizeDocId(o.invoiceId) : undefined,
    operator: reqStr(o.operator, 'Opérateur', 120),
  });
}

const VALID_INVOICE_STATUSES: InvoiceStatus[] = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'OVERDUE',
  'CANCELLED',
];

export function sanitizeInvoiceForFirestore(inv: Invoice): Record<string, unknown> {
  const safeId = sanitizeDocId(inv.id);
  const status: InvoiceStatus = VALID_INVOICE_STATUSES.includes(inv.status)
    ? inv.status
    : 'UNPAID';
  const cleanDate = reqStr(inv.date, new Date().toISOString(), 64);
  let cleanCancelledLines: CancelledInvoiceLine[] | undefined;
  if (Array.isArray(inv.cancelledLines)) {
    cleanCancelledLines = inv.cancelledLines
      .filter((cl) => cl && typeof cl === 'object')
      .slice(0, 500)
      .map((cl) =>
        stripUndefinedDeep({
          productId: sanitizeDocId(cl.productId || 'prod'),
          productCode: clampStr(cl.productCode, 80) ?? '',
          productName: reqStr(cl.productName, 'Article', 180),
          quantity: reqNum(cl.quantity, 0, 0),
          unitPriceHT: reqNum(cl.unitPriceHT, 0),
          totalTTC: reqNum(cl.totalTTC, 0),
          cancelledAt: reqStr(cl.cancelledAt, cleanDate, 64),
          reason: clampStr(cl.reason, 300),
          stockRestored: Boolean(cl.stockRestored),
        })
      );
  }
  return stripUndefinedDeep({
    id: safeId,
    invoiceNumber: reqStr(inv.invoiceNumber, `FACT-${safeId}`, 80),
    orderId: inv.orderId ? sanitizeDocId(inv.orderId) : undefined,
    orderNumber: clampStr(inv.orderNumber, 80),
    date: cleanDate,
    dueDate: reqStr(inv.dueDate, cleanDate, 64),
    clientId: sanitizeDocId(inv.clientId || 'client-auto'),
    clientName: clampStr(inv.clientName, 160) ?? 'Client',
    clientMF: clampStr(inv.clientMF, 64),
    clientAddress: clampStr(inv.clientAddress, 300),
    clientPhone: clampStr(inv.clientPhone, 64),
    items: sanitizeOrderItems(inv.items),
    totalBrutHT: optNum(inv.totalBrutHT),
    totalBrutTTC: optNum(inv.totalBrutTTC),
    discountAmount: optNum(inv.discountAmount),
    globalDiscountAmount: optNum(inv.globalDiscountAmount),
    totalHT: reqNum(inv.totalHT, 0),
    totalVAT: reqNum(inv.totalVAT, 0),
    timbreFiscal: optNum(inv.timbreFiscal),
    totalTTC: reqNum(inv.totalTTC, 0),
    paidAmount: reqNum(inv.paidAmount, 0, 0),
    remainingAmount: reqNum(inv.remainingAmount, 0, 0),
    status,
    deductStock: typeof inv.deductStock === 'boolean' ? inv.deductStock : undefined,
    depotId: inv.depotId ? sanitizeDocId(inv.depotId) : undefined,
    depotName: clampStr(inv.depotName, 120),
    depotOrderPrefix: clampStr(inv.depotOrderPrefix, 40),
    driverName: clampStr(inv.driverName, 120),
    vehiclePlate: clampStr(inv.vehiclePlate, 40),
    notes: clampStr(inv.notes, 500),
    operator: reqStr(inv.operator, 'Opérateur', 120),
    cancelledAt: clampStr(inv.cancelledAt, 64),
    cancelReason: clampStr(inv.cancelReason, 300),
    cancelledBy: clampStr(inv.cancelledBy, 120),
    cancelledLines: cleanCancelledLines,
  });
}

const VALID_PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'CARD', 'TRANSFER', 'CHECK'];

export function sanitizePaymentForFirestore(pay: Payment): Record<string, unknown> {
  const safeId = sanitizeDocId(pay.id);
  const method: PaymentMethod = VALID_PAYMENT_METHODS.includes(pay.method) ? pay.method : 'CASH';
  const scope =
    pay.settlementScope === 'CLIENT_GLOBAL' ||
    pay.settlementScope === 'INVOICE' ||
    pay.settlementScope === 'INITIAL_BALANCE'
      ? pay.settlementScope
      : undefined;
  return stripUndefinedDeep({
    id: safeId,
    paymentNumber: reqStr(pay.paymentNumber, `REG-${safeId}`, 80),
    invoiceId: clampStr(pay.invoiceId, 128) ?? '',
    invoiceNumber: clampStr(pay.invoiceNumber, 80) ?? '',
    clientId: sanitizeDocId(pay.clientId || 'client-auto'),
    clientName: clampStr(pay.clientName, 160) ?? 'Client',
    depotId: pay.depotId ? sanitizeDocId(pay.depotId) : undefined,
    date: reqStr(pay.date, new Date().toISOString(), 64),
    amount: Math.max(0.001, reqNum(pay.amount, 0.001)),
    method,
    referenceNote: clampStr(pay.referenceNote, 300),
    receivedCash: optNum(pay.receivedCash),
    receivedBilletsAmount: optNum(pay.receivedBilletsAmount),
    receivedMonnaieAmount: optNum(pay.receivedMonnaieAmount),
    returnedChange: optNum(pay.returnedChange),
    returnedChangeBillets: optNum(pay.returnedChangeBillets),
    returnedChangeMonnaie: optNum(pay.returnedChangeMonnaie),
    cashBilletsAmount: optNum(pay.cashBilletsAmount),
    cashMonnaieAmount: optNum(pay.cashMonnaieAmount),
    balanceBefore: optNum(pay.balanceBefore),
    balanceAfter: optNum(pay.balanceAfter),
    settlementScope: scope,
    isPartial: typeof pay.isPartial === 'boolean' ? pay.isPartial : undefined,
    invoiceRemainingBefore: optNum(pay.invoiceRemainingBefore),
    invoiceRemainingAfter: optNum(pay.invoiceRemainingAfter),
    operator: reqStr(pay.operator, 'Opérateur', 120),
  });
}

export function sanitizeStockEntryForFirestore(be: StockEntry): Record<string, unknown> {
  const safeId = sanitizeDocId(be.id);
  const cleanItems: StockEntryItem[] = Array.isArray(be.items)
    ? be.items
        .filter((it) => it && typeof it === 'object')
        .slice(0, 500)
        .map((it) =>
          stripUndefinedDeep({
            productId: sanitizeDocId(it.productId || 'prod'),
            productCode: clampStr(it.productCode, 80) ?? '',
            productName: reqStr(it.productName, 'Article', 180),
            quantity: reqNum(it.quantity, 0, 0),
            saleUnit: it.saleUnit === 'CARTON' || it.saleUnit === 'PIECE' ? it.saleUnit : undefined,
            packCount: optNum(it.packCount),
            piecesPerCarton: optNum(it.piecesPerCarton),
            unitPriceHT: optNum(it.unitPriceHT),
            totalHT: optNum(it.totalHT),
            notes: clampStr(it.notes, 300),
          })
        )
    : [];
  return stripUndefinedDeep({
    id: safeId,
    entryNumber: reqStr(be.entryNumber, `BE-${safeId}`, 80),
    date: reqStr(be.date, new Date().toISOString(), 64),
    supplierName: clampStr(be.supplierName, 160),
    supplierBL: clampStr(be.supplierBL, 80),
    depotId: sanitizeDocId(be.depotId || 'depot-1'),
    depotName: clampStr(be.depotName, 120) ?? 'Dépôt',
    items: cleanItems,
    totalQty: reqNum(be.totalQty, 0, 0),
    totalValueHT: optNum(be.totalValueHT),
    notes: clampStr(be.notes, 500),
    operator: reqStr(be.operator, 'Opérateur', 120),
  });
}

const VALID_MOVEMENT_TYPES: MovementType[] = ['IN', 'OUT', 'ADJUST', 'ORDER_DEDUCT'];

export function sanitizeStockMovementForFirestore(mov: StockMovement): Record<string, unknown> {
  const safeId = sanitizeDocId(mov.id);
  const mType: MovementType = VALID_MOVEMENT_TYPES.includes(mov.type) ? mov.type : 'ADJUST';
  return stripUndefinedDeep({
    id: safeId,
    productId: sanitizeDocId(mov.productId || 'prod'),
    productName: clampStr(mov.productName, 180) ?? 'Article',
    productCode: clampStr(mov.productCode, 80) ?? '',
    date: reqStr(mov.date, new Date().toISOString(), 64),
    type: mType,
    qty: Math.abs(reqNum(mov.qty, 0)),
    previousQty: reqNum(mov.previousQty, 0),
    newQty: reqNum(mov.newQty, 0),
    reason: reqStr(mov.reason, 'Mouvement stock', 300),
    referenceDoc: clampStr(mov.referenceDoc, 80),
    depotId: mov.depotId ? sanitizeDocId(mov.depotId) : undefined,
    depotName: clampStr(mov.depotName, 120),
    stockEntryId: mov.stockEntryId ? sanitizeDocId(mov.stockEntryId) : undefined,
    operator: reqStr(mov.operator, 'Opérateur', 120),
  });
}

export function sanitizeCaisseFloatForFirestore(
  floatId: string,
  val: CaisseFloat
): Record<string, unknown> {
  return stripUndefinedDeep({
    id: sanitizeDocId(floatId),
    billets: reqNum(val?.billets, 0, 0),
    monnaie: reqNum(val?.monnaie, 0, 0),
    updatedAt: clampStr(val?.updatedAt, 64) || new Date().toISOString(),
  });
}

export function sanitizeDeviceSessionForFirestore(dev: DeviceSession): Record<string, unknown> {
  return stripUndefinedDeep({
    id: sanitizeDocId(dev.id),
    deviceSerial: reqStr(dev.deviceSerial, 'PDA-01', 80),
    deviceLabel: clampStr(dev.deviceLabel, 120),
    depotId: clampStr(dev.depotId, 128) ?? 'depot-1',
    depotName: clampStr(dev.depotName, 120) ?? 'Dépôt',
    operatorName: clampStr(dev.operatorName, 120) ?? 'Opérateur',
    accessRole: clampStr(dev.accessRole, 32) ?? 'USER',
    userEmail: clampStr(dev.userEmail, 160) ?? '',
    platform: clampStr(dev.platform, 64),
    isOnline: Boolean(dev.isOnline),
    lastSeenAt: reqStr(dev.lastSeenAt, new Date().toISOString(), 64),
  });
}

function sanitizeEntityBySubcollection(
  subcollection: string,
  entity: Record<string, unknown>
): Record<string, unknown> {
  switch (subcollection) {
    case 'depots':
      return sanitizeDepotForFirestore(entity as unknown as Depot);
    case 'appUsers':
      return sanitizeAppUserForFirestore(entity as unknown as AppUser);
    case 'products':
      return sanitizeProductForFirestore(entity as unknown as Product);
    case 'clients':
      return sanitizeClientForFirestore(entity as unknown as Client);
    case 'orders':
      return sanitizeOrderForFirestore(entity as unknown as Order);
    case 'invoices':
      return sanitizeInvoiceForFirestore(entity as unknown as Invoice);
    case 'payments':
      return sanitizePaymentForFirestore(entity as unknown as Payment);
    case 'stockEntries':
      return sanitizeStockEntryForFirestore(entity as unknown as StockEntry);
    case 'stockMovements':
      return sanitizeStockMovementForFirestore(entity as unknown as StockMovement);
    case 'caisseFloats':
      return sanitizeCaisseFloatForFirestore(
        String(entity.id || ''),
        entity as unknown as CaisseFloat
      );
    case 'deviceSessions':
      return sanitizeDeviceSessionForFirestore(entity as unknown as DeviceSession);
    default:
      return stripUndefinedDeep(entity);
  }
}

function extractUpdateFieldsForExistingDoc(
  subcollection: string,
  cleanEntity: Record<string, unknown>,
  includeAllowedEmails?: string[]
): Record<string, unknown> {
  const updateFields: Record<string, unknown> = {};

  if (subcollection === 'stockMovements') {
    if (includeAllowedEmails) updateFields.allowedEmails = includeAllowedEmails;
    updateFields.serverUpdatedAt = serverTimestamp();
    return updateFields;
  }

  if (subcollection === 'payments') {
    if (cleanEntity.referenceNote !== undefined) {
      updateFields.referenceNote = cleanEntity.referenceNote;
    }
    if (includeAllowedEmails) updateFields.allowedEmails = includeAllowedEmails;
    updateFields.serverUpdatedAt = serverTimestamp();
    return updateFields;
  }

  if (subcollection === 'stockEntries') {
    if (cleanEntity.supplierName !== undefined) {
      updateFields.supplierName = cleanEntity.supplierName;
    }
    if (cleanEntity.supplierBL !== undefined) {
      updateFields.supplierBL = cleanEntity.supplierBL;
    }
    if (cleanEntity.notes !== undefined) {
      updateFields.notes = cleanEntity.notes;
    }
    if (includeAllowedEmails) updateFields.allowedEmails = includeAllowedEmails;
    updateFields.serverUpdatedAt = serverTimestamp();
    return updateFields;
  }

  Object.assign(updateFields, cleanEntity);
  delete updateFields.id;
  delete updateFields.ownerUid;
  delete updateFields.serverCreatedAt;
  if (includeAllowedEmails) {
    updateFields.allowedEmails = includeAllowedEmails;
  }
  updateFields.serverUpdatedAt = serverTimestamp();
  return updateFields;
}

function extractEntityFromDoc<T>(cacheKey: string, rawData: Record<string, unknown>): T {
  if (typeof rawData.ownerUid === 'string' && rawData.serverCreatedAt !== undefined) {
    docMetaCache.set(cacheKey, {
      ownerUid: rawData.ownerUid,
      serverCreatedAt: rawData.serverCreatedAt,
    });
  }
  const clean: Record<string, unknown> = { ...rawData };
  delete clean.ownerUid;
  delete clean.allowedEmails;
  delete clean.serverCreatedAt;
  delete clean.serverUpdatedAt;
  return clean as T;
}

function getCollectionQuery(subcollection: string, userEmail: string) {
  const colRef = collection(db, 'workspaces', WORKSPACE_ID, subcollection);
  const lowerEmail = userEmail.trim().toLowerCase();
  if (lowerEmail === ADMIN_OWNER_EMAIL) {
    return colRef;
  }
  return query(colRef, where('allowedEmails', 'array-contains', lowerEmail));
}

export async function fetchWorkspaceDocument(userEmail: string): Promise<WorkspaceDoc | null> {
  const path = `workspaces/${WORKSPACE_ID}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', WORKSPACE_ID));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    docMetaCache.set(path, {
      ownerUid: String(raw.ownerUid || ''),
      serverCreatedAt: raw.serverCreatedAt,
    });
    return {
      id: String(raw.id || WORKSPACE_ID),
      name: String(raw.name || 'Ste Zitouni Frères de commerce'),
      ownerUid: String(raw.ownerUid || ''),
      ownerEmail: String(raw.ownerEmail || userEmail.toLowerCase()),
      allowedEmails: normalizeAllowedEmails(raw.allowedEmails as string[]),
      config: raw.config as PDAConfig,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureWorkspaceExists(params: {
  uid: string;
  userEmail: string;
  config: PDAConfig;
  allowedEmails?: string[];
}): Promise<{ workspace: WorkspaceDoc; created: boolean }> {
  const path = `workspaces/${WORKSPACE_ID}`;
  try {
    const existingSnap = await getDoc(doc(db, 'workspaces', WORKSPACE_ID));
    if (existingSnap.exists()) {
      const raw = existingSnap.data() as Record<string, unknown>;
      docMetaCache.set(path, {
        ownerUid: String(raw.ownerUid || params.uid),
        serverCreatedAt: raw.serverCreatedAt,
      });
      return {
        created: false,
        workspace: {
          id: WORKSPACE_ID,
          name: String(raw.name || params.config.companyName || 'Ste Zitouni Frères de commerce'),
          ownerUid: String(raw.ownerUid || params.uid),
          ownerEmail: String(raw.ownerEmail || ADMIN_OWNER_EMAIL),
          allowedEmails: normalizeAllowedEmails(raw.allowedEmails as string[]),
          config: raw.config as PDAConfig,
        },
      };
    }

    const cleanEmails = normalizeAllowedEmails([...(params.allowedEmails || []), params.userEmail]);
    const cleanCfg = sanitizeConfigForFirestore(params.config);
    const payload = {
      id: WORKSPACE_ID,
      name: clampStr(cleanCfg.companyName, 140) || 'Ste Zitouni Frères de commerce',
      ownerUid: params.uid,
      ownerEmail: params.userEmail.trim().toLowerCase(),
      allowedEmails: cleanEmails,
      config: cleanCfg,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID), payload);
    return {
      created: true,
      workspace: {
        id: WORKSPACE_ID,
        name: payload.name,
        ownerUid: payload.ownerUid,
        ownerEmail: payload.ownerEmail,
        allowedEmails: cleanEmails,
        config: cleanCfg,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceConfigDoc(
  config: PDAConfig,
  allowedEmails: string[]
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}`;
  try {
    const cleanCfg = sanitizeConfigForFirestore(config);
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID), {
      name: clampStr(cleanCfg.companyName, 140) || 'Ste Zitouni Frères de commerce',
      config: cleanCfg,
      allowedEmails: normalizeAllowedEmails(allowedEmails),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertSubcollectionDoc<T extends { id: string }>(
  subcollection: string,
  entity: T,
  uid: string,
  allowedEmails: string[]
): Promise<void> {
  const safeId = sanitizeDocId(entity.id);
  const path = `workspaces/${WORKSPACE_ID}/${subcollection}/${safeId}`;
  const cleanEntity = sanitizeEntityBySubcollection(subcollection, {
    ...(entity as unknown as Record<string, unknown>),
    id: safeId,
  });
  const normalizedEmails = normalizeAllowedEmails(allowedEmails);
  const cachedMeta = docMetaCache.get(path);

  try {
    const ref = doc(db, 'workspaces', WORKSPACE_ID, subcollection, safeId);
    if (cachedMeta && cachedMeta.serverCreatedAt) {
      const updatePayload = extractUpdateFieldsForExistingDoc(subcollection, cleanEntity);
      await updateDoc(ref, updatePayload);
    } else {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const raw = existingSnap.data() as Record<string, unknown>;
        docMetaCache.set(path, {
          ownerUid: String(raw.ownerUid || uid),
          serverCreatedAt: raw.serverCreatedAt,
        });
        const updatePayload = extractUpdateFieldsForExistingDoc(subcollection, cleanEntity);
        await updateDoc(ref, updatePayload);
      } else {
        await setDoc(ref, {
          ...cleanEntity,
          ownerUid: uid,
          allowedEmails: normalizedEmails,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSubcollectionDoc(
  subcollection: string,
  docId: string
): Promise<void> {
  const safeId = sanitizeDocId(docId);
  const path = `workspaces/${WORKSPACE_ID}/${subcollection}/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, subcollection, safeId));
    docMetaCache.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function commitInChunks(
  ops: Array<{
    subcollection: string;
    id: string;
    data: Record<string, unknown>;
  }>,
  uid: string,
  allowedEmails: string[]
): Promise<void> {
  const normalizedEmails = normalizeAllowedEmails(allowedEmails);
  const CHUNK_SIZE = 450;

  // Deduplicate by (subcollection, safeId) so repeated IDs in a JSON backup never collide in one batch
  const dedupedMap = new Map<
    string,
    { subcollection: string; id: string; data: Record<string, unknown> }
  >();
  for (const op of ops) {
    const safeId = sanitizeDocId(op.id);
    dedupedMap.set(`${op.subcollection}::${safeId}`, {
      subcollection: op.subcollection,
      id: safeId,
      data: op.data,
    });
  }
  const dedupedOps = Array.from(dedupedMap.values());
  if (dedupedOps.length === 0) return;

  const chunkTasks: Array<Promise<void>> = [];
  for (let i = 0; i < dedupedOps.length; i += CHUNK_SIZE) {
    const chunk = dedupedOps.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    const subSet = new Set<string>();

    for (const op of chunk) {
      subSet.add(op.subcollection);
      const safeId = op.id;
      const path = `workspaces/${WORKSPACE_ID}/${op.subcollection}/${safeId}`;
      const ref = doc(db, 'workspaces', WORKSPACE_ID, op.subcollection, safeId);
      const cleanData = sanitizeEntityBySubcollection(op.subcollection, {
        ...op.data,
        id: safeId,
      });
      const cachedMeta = docMetaCache.get(path);

      if (cachedMeta && cachedMeta.serverCreatedAt) {
        const updateFields = extractUpdateFieldsForExistingDoc(
          op.subcollection,
          cleanData,
          normalizedEmails
        );
        batch.update(ref, updateFields);
      } else {
        batch.set(ref, {
          ...cleanData,
          ownerUid: uid,
          allowedEmails: normalizedEmails,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }
    }

    chunkTasks.push(
      batch.commit().catch((error) => {
        handleFirestoreError(
          error,
          OperationType.WRITE,
          `workspaces/${WORKSPACE_ID}/batch[${Array.from(subSet).join(',')}]`
        );
      })
    );
  }

  await Promise.all(chunkTasks);
}

function clearDocMetaCacheForSubcollection(subcollection: string): void {
  const prefix = `workspaces/${WORKSPACE_ID}/${subcollection}/`;
  for (const key of Array.from(docMetaCache.keys())) {
    if (key.startsWith(prefix)) {
      docMetaCache.delete(key);
    }
  }
}

export async function clearSubcollectionDocs(
  subcollection: string,
  userEmail: string
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/${subcollection}`;
  clearDocMetaCacheForSubcollection(subcollection);

  try {
    const snap = await getDocs(getCollectionQuery(subcollection, userEmail));
    if (snap.empty) return;
    const docs = snap.docs;
    const CHUNK_SIZE = 450;
    const deleteTasks: Array<Promise<void>> = [];
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      docs.slice(i, i + CHUNK_SIZE).forEach((d) => {
        batch.delete(d.ref);
      });
      deleteTasks.push(batch.commit());
    }
    await Promise.all(deleteTasks);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FullDatasetCloudParams {
  uid: string;
  userEmail: string;
  allowedEmails: string[];
  config: PDAConfig;
  depots: Depot[];
  users: AppUser[];
  products: Product[];
  clients: Client[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  stockEntries: StockEntry[];
  stockMovements: StockMovement[];
  caisseFloats: Record<string, CaisseFloat>;
}

function buildDatasetBatchOps(params: FullDatasetCloudParams) {
  // Ensure every referenced depotId in stockEntries/users exists in depots first (Rule integrity)
  const depotIds = new Set(params.depots.map((d) => sanitizeDocId(d.id)));
  const extraDepots: Depot[] = [];
  const ensureDepotExists = (depotId?: string, depotName?: string, orderPrefix?: string) => {
    const safeDid = sanitizeDocId(depotId || 'depot-1');
    if (!depotIds.has(safeDid)) {
      depotIds.add(safeDid);
      extraDepots.push({
        id: safeDid,
        code: safeDid.toUpperCase().slice(0, 64),
        name: (depotName || 'Dépôt').slice(0, 120),
        orderPrefix: (orderPrefix || 'CMD').slice(0, 40),
        isDefault: false,
      });
    }
  };
  params.stockEntries.forEach((be) => ensureDepotExists(be.depotId, be.depotName));
  params.users.forEach((u) => ensureDepotExists(u.depotId, 'Dépôt'));

  // Ensure every referenced clientId in orders/invoices/payments exists in clients first (Rule integrity)
  const clientIds = new Set(params.clients.map((c) => sanitizeDocId(c.id)));
  const extraClients: Client[] = [];
  const ensureClientExists = (clientId: string, clientName: string, phone?: string) => {
    const safeCid = sanitizeDocId(clientId || 'client-auto');
    if (!clientIds.has(safeCid)) {
      clientIds.add(safeCid);
      extraClients.push({
        id: safeCid,
        code: 'CLI-AUTO',
        name: (clientName || 'Client').slice(0, 160),
        phone: (phone || '').slice(0, 64),
        address: '',
        city: '',
        balance: 0,
        creditLimit: 0,
      });
    }
  };
  params.orders.forEach((o) => ensureClientExists(o.clientId, o.clientName, o.clientPhone));
  params.invoices.forEach((i) => ensureClientExists(i.clientId, i.clientName, i.clientPhone));
  params.payments.forEach((p) => ensureClientExists(p.clientId, p.clientName));

  const phase1Ops = [
    ...[...params.depots, ...extraDepots].map((d) => ({
      subcollection: 'depots',
      id: d.id,
      data: d as unknown as Record<string, unknown>,
    })),
    ...[...params.clients, ...extraClients].map((c) => ({
      subcollection: 'clients',
      id: c.id,
      data: c as unknown as Record<string, unknown>,
    })),
    ...params.users.map((u) => ({
      subcollection: 'appUsers',
      id: u.id,
      data: u as unknown as Record<string, unknown>,
    })),
    ...params.products.map((p) => ({
      subcollection: 'products',
      id: p.id,
      data: p as unknown as Record<string, unknown>,
    })),
  ];

  const phase2Ops = [
    ...params.orders.map((o) => ({
      subcollection: 'orders',
      id: o.id,
      data: o as unknown as Record<string, unknown>,
    })),
    ...params.invoices.map((inv) => ({
      subcollection: 'invoices',
      id: inv.id,
      data: inv as unknown as Record<string, unknown>,
    })),
    ...params.payments
      .filter((pay) => Number(pay.amount) > 0)
      .map((pay) => ({
        subcollection: 'payments',
        id: pay.id,
        data: pay as unknown as Record<string, unknown>,
      })),
    ...params.stockEntries.map((be) => ({
      subcollection: 'stockEntries',
      id: be.id,
      data: be as unknown as Record<string, unknown>,
    })),
    ...params.stockMovements.map((mov) => ({
      subcollection: 'stockMovements',
      id: mov.id,
      data: mov as unknown as Record<string, unknown>,
    })),
    ...Object.entries(params.caisseFloats || {}).map(([floatKey, val]) => ({
      subcollection: 'caisseFloats',
      id: floatKey,
      data: sanitizeCaisseFloatForFirestore(floatKey, val),
    })),
  ];

  return { phase1Ops, phase2Ops };
}

export async function pushFullDatasetToCloud(params: FullDatasetCloudParams): Promise<void> {
  const normalizedEmails = normalizeAllowedEmails([...params.allowedEmails, params.userEmail]);
  const { created } = await ensureWorkspaceExists({
    uid: params.uid,
    userEmail: params.userEmail,
    config: params.config,
    allowedEmails: normalizedEmails,
  });
  if (!created) {
    await updateWorkspaceConfigDoc(params.config, normalizedEmails);
  }

  // Refresh metadata cache for existing docs before batching so existing docs use update() preserving serverCreatedAt
  const subsToRefresh = [
    'depots',
    'clients',
    'appUsers',
    'products',
    'orders',
    'invoices',
    'payments',
    'stockEntries',
    'stockMovements',
    'caisseFloats',
  ];
  await Promise.all(
    subsToRefresh.map(async (sub) => {
      try {
        const snap = await getDocs(getCollectionQuery(sub, params.userEmail));
        snap.forEach((d) => {
          const raw = d.data() as Record<string, unknown>;
          docMetaCache.set(`workspaces/${WORKSPACE_ID}/${sub}/${d.id}`, {
            ownerUid: String(raw.ownerUid || params.uid),
            serverCreatedAt: raw.serverCreatedAt,
          });
        });
      } catch {
        // Ignore if collection empty or newly provisioned
      }
    })
  );

  const { phase1Ops, phase2Ops } = buildDatasetBatchOps(params);
  await commitInChunks(phase1Ops, params.uid, normalizedEmails);
  await commitInChunks(phase2Ops, params.uid, normalizedEmails);
}

export async function replaceFullDatasetInCloud(params: FullDatasetCloudParams): Promise<void> {
  const normalizedEmails = normalizeAllowedEmails([...params.allowedEmails, params.userEmail]);
  const { created } = await ensureWorkspaceExists({
    uid: params.uid,
    userEmail: params.userEmail,
    config: params.config,
    allowedEmails: normalizedEmails,
  });
  if (!created) {
    await updateWorkspaceConfigDoc(params.config, normalizedEmails);

    // 1. Delete all transactional/child subcollections in parallel first (respects foreign-key exists() checks in rules)
    await Promise.all(
      [
        'orders',
        'invoices',
        'payments',
        'stockEntries',
        'stockMovements',
        'caisseFloats',
      ].map((sub) => clearSubcollectionDocs(sub, params.userEmail))
    );

    // 2. Delete all parent/reference subcollections in parallel
    await Promise.all(
      ['appUsers', 'products', 'clients', 'depots'].map((sub) =>
        clearSubcollectionDocs(sub, params.userEmail)
      )
    );
  }

  // 3. Re-create ONLY the imported backup documents cleanly
  const { phase1Ops, phase2Ops } = buildDatasetBatchOps(params);
  await commitInChunks(phase1Ops, params.uid, normalizedEmails);
  await commitInChunks(phase2Ops, params.uid, normalizedEmails);
}

export async function propagateAllowedEmails(
  userEmail: string,
  allowedEmails: string[]
): Promise<void> {
  const normalizedEmails = normalizeAllowedEmails(allowedEmails);
  try {
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID), {
      allowedEmails: normalizedEmails,
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${WORKSPACE_ID}`);
  }

  const subcollections = [
    'depots',
    'appUsers',
    'products',
    'clients',
    'orders',
    'invoices',
    'payments',
    'stockEntries',
    'stockMovements',
    'caisseFloats',
    'deviceSessions',
  ];

  for (const sub of subcollections) {
    try {
      const snap = await getDocs(getCollectionQuery(sub, userEmail));
      if (snap.empty) continue;
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 350) {
        const batch = writeBatch(db);
        docs.slice(i, i + 350).forEach((d) => {
          batch.update(d.ref, {
            allowedEmails: normalizedEmails,
            serverUpdatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `workspaces/${WORKSPACE_ID}/${sub}`);
    }
  }
}

export interface RealtimeWorkspaceCallbacks {
  onWorkspace: (ws: WorkspaceDoc | null) => void;
  onDepots: (items: Depot[]) => void;
  onUsers: (items: AppUser[]) => void;
  onProducts: (items: Product[]) => void;
  onClients: (items: Client[]) => void;
  onOrders: (items: Order[]) => void;
  onInvoices: (items: Invoice[]) => void;
  onPayments: (items: Payment[]) => void;
  onStockEntries: (items: StockEntry[]) => void;
  onStockMovements: (items: StockMovement[]) => void;
  onCaisseFloats: (floats: Record<string, CaisseFloat>) => void;
  onDeviceSessions: (sessions: DeviceSession[]) => void;
  onSyncActivity?: (fromCache: boolean) => void;
  onError?: (error: Error) => void;
}

export function subscribeWorkspaceRealtime(
  userEmail: string,
  callbacks: RealtimeWorkspaceCallbacks
): () => void {
  const unsubscribers: Unsubscribe[] = [];

  const reportSnapshotError = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  // 1. Root workspace document
  unsubscribers.push(
    onSnapshot(
      doc(db, 'workspaces', WORKSPACE_ID),
      (snap) => {
        callbacks.onSyncActivity?.(snap.metadata.fromCache);
        if (!snap.exists()) {
          callbacks.onWorkspace(null);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        docMetaCache.set(`workspaces/${WORKSPACE_ID}`, {
          ownerUid: String(raw.ownerUid || ''),
          serverCreatedAt: raw.serverCreatedAt,
        });
        callbacks.onWorkspace({
          id: String(raw.id || WORKSPACE_ID),
          name: String(raw.name || 'Ste Zitouni Frères de commerce'),
          ownerUid: String(raw.ownerUid || ''),
          ownerEmail: String(raw.ownerEmail || ADMIN_OWNER_EMAIL),
          allowedEmails: normalizeAllowedEmails(raw.allowedEmails as string[]),
          config: raw.config as PDAConfig,
        });
      },
      (error) => {
        reportSnapshotError(error, OperationType.GET, `workspaces/${WORKSPACE_ID}`);
      }
    )
  );

  const subscribeCol = <T>(
    subcollection: string,
    handler: (items: T[]) => void,
    sortFn?: (a: T, b: T) => number
  ) => {
    const q = getCollectionQuery(subcollection, userEmail);
    const path = `workspaces/${WORKSPACE_ID}/${subcollection}`;
    unsubscribers.push(
      onSnapshot(
        q,
        (snap) => {
          callbacks.onSyncActivity?.(snap.metadata.fromCache);
          const list: T[] = [];
          snap.forEach((d) => {
            const raw = d.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>;
            list.push(extractEntityFromDoc<T>(`${path}/${d.id}`, raw));
          });
          if (sortFn) list.sort(sortFn);
          handler(list);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path);
        }
      )
    );
  };

  subscribeCol<Depot>('depots', callbacks.onDepots);
  subscribeCol<AppUser>('appUsers', callbacks.onUsers);
  subscribeCol<Product>('products', callbacks.onProducts, (a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || '')
  );
  subscribeCol<Client>('clients', callbacks.onClients, (a, b) =>
    a.name.localeCompare(b.name)
  );
  subscribeCol<Order>('orders', callbacks.onOrders, (a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  subscribeCol<Invoice>('invoices', callbacks.onInvoices, (a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  subscribeCol<Payment>('payments', callbacks.onPayments, (a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  subscribeCol<StockEntry>('stockEntries', callbacks.onStockEntries, (a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  subscribeCol<StockMovement>('stockMovements', callbacks.onStockMovements, (a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  subscribeCol<DeviceSession>('deviceSessions', callbacks.onDeviceSessions, (a, b) =>
    new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );

  // Caisse floats map reconstruction
  const floatsPath = `workspaces/${WORKSPACE_ID}/caisseFloats`;
  unsubscribers.push(
    onSnapshot(
      getCollectionQuery('caisseFloats', userEmail),
      (snap) => {
        const floatsMap: Record<string, CaisseFloat> = {};
        snap.forEach((d) => {
          const raw = d.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>;
          const item = extractEntityFromDoc<{
            id: string;
            billets: number;
            monnaie: number;
            updatedAt?: string;
          }>(`${floatsPath}/${d.id}`, raw);
          floatsMap[item.id || d.id] = {
            billets: Number(item.billets || 0),
            monnaie: Number(item.monnaie || 0),
            updatedAt: item.updatedAt,
          };
        });
        callbacks.onCaisseFloats(floatsMap);
      },
      (error) => {
        reportSnapshotError(error, OperationType.LIST, floatsPath);
      }
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}
