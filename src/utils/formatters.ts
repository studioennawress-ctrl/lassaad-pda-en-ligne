const TND_FORMATTER = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const STD_FORMATTER = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const DT_FULL_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const DT_SHORT_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const DT_TIME_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
});

let cachedTodayY = -1;
let cachedTodayM = -1;
let cachedTodayD = -1;
let cachedTodayExpiresAt = 0;

function getTodayYMD(): { y: number; m: number; d: number } {
  const nowMs = Date.now();
  if (nowMs >= cachedTodayExpiresAt) {
    const now = new Date(nowMs);
    cachedTodayY = now.getFullYear();
    cachedTodayM = now.getMonth();
    cachedTodayD = now.getDate();
    const nextMidnight = new Date(cachedTodayY, cachedTodayM, cachedTodayD + 1).getTime();
    cachedTodayExpiresAt = Math.min(nowMs + 10000, nextMidnight);
  }
  return { y: cachedTodayY, m: cachedTodayM, d: cachedTodayD };
}

export function formatCurrency(amount: number, currency = 'TND'): string {
  if (isNaN(amount) || amount === null || amount === undefined) {
    return `0,000 ${currency}`;
  }
  const isTND = currency === 'TND' || currency === 'DT';
  return (isTND ? TND_FORMATTER : STD_FORMATTER).format(amount) + ` ${currency}`;
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return DT_FULL_FORMATTER.format(d);
  } catch {
    return dateStr;
  }
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return DT_SHORT_FORMATTER.format(d);
  } catch {
    return dateStr;
  }
}

export function getTodayDateString(): string {
  return new Date().toISOString();
}

export function isToday(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    const { y, m, d: day } = getTodayYMD();
    return d.getFullYear() === y && d.getMonth() === m && d.getDate() === day;
  } catch {
    return false;
  }
}

export function isSameDay(dateStr1?: string | null, dateStr2?: string | null): boolean {
  if (!dateStr1 || !dateStr2) return false;
  try {
    const d1 = new Date(dateStr1);
    const d2 = new Date(dateStr2);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return false;
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  } catch {
    return false;
  }
}

export function formatDayOnly(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return DT_SHORT_FORMATTER.format(d);
  } catch {
    return dateStr;
  }
}

export function formatTimeOnly(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return DT_TIME_FORMATTER.format(d);
  } catch {
    return '';
  }
}

export function getLocalDateInputValue(dateInput?: Date | string): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (isNaN(d.getTime())) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayDateInputValue(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateInputValue(d);
}

export function isSameLocalDate(dateStr?: string | null, yyyyMmDd?: string): boolean {
  if (!dateStr || !yyyyMmDd) return false;
  try {
    const parts = yyyyMmDd.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => isNaN(n))) return false;
    const [year, month, day] = parts;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    return (
      d.getFullYear() === year &&
      d.getMonth() + 1 === month &&
      d.getDate() === day
    );
  } catch {
    return false;
  }
}

export function formatLocalDateInputLabel(yyyyMmDd?: string | null): string {
  if (!yyyyMmDd) return '';
  const parts = yyyyMmDd.split('-');
  if (parts.length !== 3) return yyyyMmDd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function resolveDateInputToIso(dateInput?: string | null): string {
  if (!dateInput) return new Date().toISOString();
  const trimmed = dateInput.trim();
  if (!trimmed) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (trimmed === getLocalDateInputValue()) {
      return new Date().toISOString();
    }
    const [y, m, d] = trimmed.split('-').map(Number);
    const now = new Date();
    const local = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());
    return isNaN(local.getTime()) ? new Date().toISOString() : local.toISOString();
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

type ClientLike = { id: string; initialBalance?: number };
type InvoiceLike = { id: string; clientId: string; date: string; totalTTC: number; status?: string };
type PaymentLike = { id: string; clientId: string; date: string; amount: number };

const clientByIdCache = new WeakMap<ClientLike[], Map<string, ClientLike>>();
const invoicesByClientCache = new WeakMap<InvoiceLike[], Map<string, InvoiceLike[]>>();
const paymentsByClientCache = new WeakMap<PaymentLike[], Map<string, PaymentLike[]>>();

function getClientByIdMap(clients: ClientLike[]): Map<string, ClientLike> {
  let map = clientByIdCache.get(clients);
  if (map) return map;
  map = new Map<string, ClientLike>();
  for (let i = 0; i < clients.length; i++) {
    map.set(clients[i].id, clients[i]);
  }
  clientByIdCache.set(clients, map);
  return map;
}

function getInvoicesByClientMap(invoices: InvoiceLike[]): Map<string, InvoiceLike[]> {
  let map = invoicesByClientCache.get(invoices);
  if (map) return map;
  map = new Map<string, InvoiceLike[]>();
  for (let i = 0; i < invoices.length; i++) {
    const inv = invoices[i];
    if (inv.status === 'CANCELLED') continue;
    let arr = map.get(inv.clientId);
    if (!arr) {
      arr = [];
      map.set(inv.clientId, arr);
    }
    arr.push(inv);
  }
  invoicesByClientCache.set(invoices, map);
  return map;
}

function getPaymentsByClientMap(payments: PaymentLike[]): Map<string, PaymentLike[]> {
  let map = paymentsByClientCache.get(payments);
  if (map) return map;
  map = new Map<string, PaymentLike[]>();
  for (let i = 0; i < payments.length; i++) {
    const p = payments[i];
    let arr = map.get(p.clientId);
    if (!arr) {
      arr = [];
      map.set(p.clientId, arr);
    }
    arr.push(p);
  }
  paymentsByClientCache.set(payments, map);
  return map;
}

export function resolvePaymentBalances(params: {
  payment: {
    id: string;
    clientId: string;
    date: string;
    amount: number;
    balanceBefore?: number;
    balanceAfter?: number;
  };
  clients: Array<{ id: string; initialBalance?: number }>;
  invoices: Array<{ id: string; clientId: string; date: string; totalTTC: number; status?: string }>;
  payments: Array<{ id: string; clientId: string; date: string; amount: number }>;
  currentClientTotalDue: number;
}): { soldeTotal: number; montantRestant: number } {
  const { payment, clients, invoices, payments, currentClientTotalDue } = params;

  if (
    typeof payment.balanceBefore === 'number' &&
    !isNaN(payment.balanceBefore) &&
    typeof payment.balanceAfter === 'number' &&
    !isNaN(payment.balanceAfter)
  ) {
    return {
      soldeTotal: Math.max(0, Number(payment.balanceBefore.toFixed(3))),
      montantRestant: Math.max(0, Number(payment.balanceAfter.toFixed(3))),
    };
  }

  const client = getClientByIdMap(clients).get(payment.clientId);
  const initialBal = Number((client?.initialBalance || 0).toFixed(3));
  const clientInvoices = getInvoicesByClientMap(invoices).get(payment.clientId) || [];
  const clientPayments = getPaymentsByClientMap(payments).get(payment.clientId) || [];
  const isInPayments = clientPayments.some((p) => p.id === payment.id);
  const payTime = new Date(payment.date).getTime();

  const hasLaterInvoice = clientInvoices.some((i) => new Date(i.date).getTime() > payTime);
  const hasLaterPayment = clientPayments.some(
    (p) => p.id !== payment.id && new Date(p.date).getTime() > payTime
  );

  if (!hasLaterInvoice && !hasLaterPayment) {
    if (isInPayments) {
      const montantRestant = Math.max(0, Number(currentClientTotalDue.toFixed(3)));
      const soldeTotal = Math.max(0, Number((montantRestant + payment.amount).toFixed(3)));
      return { soldeTotal, montantRestant };
    }
    const soldeTotal = Math.max(0, Number(currentClientTotalDue.toFixed(3)));
    const montantRestant = Math.max(0, Number((soldeTotal - payment.amount).toFixed(3)));
    return { soldeTotal, montantRestant };
  }

  const orderedPayments = [...clientPayments]
    .reverse()
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const payIdx = orderedPayments.findIndex((p) => p.id === payment.id);
  const priorPaymentsSum = (
    payIdx >= 0
      ? orderedPayments.slice(0, payIdx)
      : orderedPayments.filter((p) => new Date(p.date).getTime() < payTime)
  ).reduce((s, p) => s + p.amount, 0);

  const invoicesUpTo = clientInvoices
    .filter((i) => new Date(i.date).getTime() <= payTime)
    .reduce((s, i) => s + i.totalTTC, 0);

  const soldeTotal = Math.max(0, Number((initialBal + invoicesUpTo - priorPaymentsSum).toFixed(3)));
  const montantRestant = Math.max(0, Number((soldeTotal - payment.amount).toFixed(3)));
  return { soldeTotal, montantRestant };
}

export function getPaymentCashBreakdown(payment: {
  method: string;
  amount: number;
  cashBilletsAmount?: number;
  cashMonnaieAmount?: number;
}): { billets: number; monnaie: number } {
  if (payment.method !== 'CASH') {
    return { billets: 0, monnaie: 0 };
  }
  const hasExplicit =
    typeof payment.cashBilletsAmount === 'number' ||
    typeof payment.cashMonnaieAmount === 'number';
  if (hasExplicit) {
    const rawBillets = Number((payment.cashBilletsAmount || 0).toFixed(3));
    const billets = Number((Math.trunc(rawBillets / 5) * 5).toFixed(3));
    const monnaie = Number(
      ((payment.cashMonnaieAmount || 0) + (rawBillets - billets)).toFixed(3)
    );
    return { billets, monnaie };
  }
  // Règlements espèces antérieurs sans ventilation saisie : multiples de 5 DT en billets, reste en monnaie
  const billets = Number((Math.floor(Math.max(0, payment.amount) / 5) * 5).toFixed(3));
  const monnaie = Number((payment.amount - billets).toFixed(3));
  return { billets, monnaie };
}

export function getPaymentReceivedCashBreakdown(payment: {
  receivedCash?: number;
  receivedBilletsAmount?: number;
  receivedMonnaieAmount?: number;
}): { billets: number; monnaie: number } {
  const totalRec = Math.max(0, Number((payment.receivedCash || 0).toFixed(3)));
  if (totalRec <= 0) {
    return { billets: 0, monnaie: 0 };
  }
  const hasExplicit =
    typeof payment.receivedBilletsAmount === 'number' ||
    typeof payment.receivedMonnaieAmount === 'number';
  if (hasExplicit) {
    const rawBillets = Math.max(0, Number((payment.receivedBilletsAmount || 0).toFixed(3)));
    const billets = Number((Math.floor(rawBillets / 5) * 5).toFixed(3));
    const monnaie = Math.max(
      0,
      Number(((payment.receivedMonnaieAmount || 0) + (rawBillets - billets)).toFixed(3))
    );
    return { billets, monnaie };
  }
  const billets = Number((Math.floor(totalRec / 5) * 5).toFixed(3));
  const monnaie = Math.max(0, Number((totalRec - billets).toFixed(3)));
  return { billets, monnaie };
}

export function getPaymentReturnedChangeBreakdown(payment: {
  returnedChange?: number;
  returnedChangeBillets?: number;
  returnedChangeMonnaie?: number;
}): { billets: number; monnaie: number } {
  const totalChange = Math.max(0, Number((payment.returnedChange || 0).toFixed(3)));
  if (totalChange <= 0) {
    return { billets: 0, monnaie: 0 };
  }
  const hasExplicit =
    typeof payment.returnedChangeBillets === 'number' ||
    typeof payment.returnedChangeMonnaie === 'number';
  if (hasExplicit) {
    const rawBillets = Math.max(0, Number((payment.returnedChangeBillets || 0).toFixed(3)));
    const maxBillets = Number((Math.floor(totalChange / 5) * 5).toFixed(3));
    const billets = Math.min(maxBillets, Number((Math.floor(rawBillets / 5) * 5).toFixed(3)));
    const monnaie = Math.max(0, Number((totalChange - billets).toFixed(3)));
    return { billets, monnaie };
  }
  const billets = Number((Math.floor(totalChange / 5) * 5).toFixed(3));
  const monnaie = Math.max(0, Number((totalChange - billets).toFixed(3)));
  return { billets, monnaie };
}

export function resolvePaymentStatusInfo(params: {
  payment: {
    id: string;
    invoiceId: string;
    invoiceNumber: string;
    amount: number;
    settlementScope?: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE';
    isPartial?: boolean;
    invoiceRemainingBefore?: number;
    invoiceRemainingAfter?: number;
  };
  montantRestantClient: number;
}): {
  scope: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE';
  isPartial: boolean;
  invoiceBefore?: number;
  invoiceAfter?: number;
  statusLabel: string;
  shortTag: string;
} {
  const { payment, montantRestantClient } = params;
  const scope: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE' =
    payment.settlementScope ||
    (payment.invoiceId?.startsWith('init-') || payment.invoiceNumber === 'RÈGLEMENT ANCIEN SOLDE'
      ? 'INITIAL_BALANCE'
      : payment.invoiceId &&
        !payment.invoiceId.startsWith('cli-') &&
        payment.invoiceNumber !== 'RÈGLEMENT SOLDE GLOBAL'
      ? 'INVOICE'
      : 'CLIENT_GLOBAL');

  const invoiceBefore =
    typeof payment.invoiceRemainingBefore === 'number'
      ? Math.max(0, Number(payment.invoiceRemainingBefore.toFixed(3)))
      : undefined;
  const invoiceAfter =
    typeof payment.invoiceRemainingAfter === 'number'
      ? Math.max(0, Number(payment.invoiceRemainingAfter.toFixed(3)))
      : undefined;

  const isPartial =
    typeof payment.isPartial === 'boolean'
      ? payment.isPartial
      : (scope === 'INVOICE' || scope === 'INITIAL_BALANCE') && typeof invoiceAfter === 'number'
      ? invoiceAfter > 0.005
      : montantRestantClient > 0.005;

  const statusLabel =
    scope === 'INVOICE'
      ? isPartial
        ? 'RÈGLEMENT PARTIEL FACTURE'
        : 'FACTURE SOLDÉE'
      : scope === 'INITIAL_BALANCE'
      ? isPartial
        ? 'RÈGLEMENT PARTIEL ANCIEN SOLDE'
        : 'ANCIEN SOLDE SOLDÉ'
      : isPartial
      ? 'RÈGLEMENT PARTIEL COMPTE'
      : 'COMPTE CLIENT SOLDÉ';

  const shortTag = isPartial ? 'PARTIEL' : 'SOLDÉ';

  return {
    scope,
    isPartial,
    invoiceBefore,
    invoiceAfter,
    statusLabel,
    shortTag,
  };
}
