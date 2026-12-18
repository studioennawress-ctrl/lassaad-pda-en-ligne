import { Client, Invoice, Payment } from '../types';
import {
  formatLocalDateInputLabel,
  getLocalDateInputValue,
  getPaymentCashBreakdown,
} from './formatters';
import { getResolvedDocumentTaxBreakdown } from './packaging';

export type TreasuryGlobalMode = 'AUTO_HORS_PERIODE' | 'GLOBAL_SCOPE_ONLY' | 'MANUAL';

export interface TreasuryInvoiceItem {
  invoice: Invoice;
  dateKey: string;
  paidInPeriod: number;
  paidOutsidePeriod: number;
  unpaidAtPeriodEnd: number;
  currentRemaining: number;
}

export interface TreasuryPaymentItem {
  payment: Payment;
  dateKey: string;
  scope: 'INVOICE' | 'CLIENT_GLOBAL' | 'INITIAL_BALANCE';
  allocatedToPeriodInvoices: number;
  allocatedToOtherInvoices: number;
  allocatedToInitialOrSurplus: number;
  globalContribution: number;
  categoryLabel: string;
}

export interface TreasuryDailyRow {
  dateKey: string;
  dateLabel: string;
  invoiceCount: number;
  unpaidInvoiceCount: number;
  paymentCount: number;
  totalFacture: number;
  globalAmount: number;
  factureNonReglee: number;
  caisseDeJour: number;
  ecart: number;
}

export interface TreasuryComputationResult {
  // Core 4 formula inputs + result
  totalFacture: number;
  globalAmount: number;
  factureNonReglee: number;
  caisseDeJour: number;
  leftSum: number; // totalFacture + globalAmount
  rightSum: number; // factureNonReglee + caisseDeJour
  theoriqueAttenduEnCaisse: number; // totalFacture + globalAmount - factureNonReglee
  ecart: number; // (totalFacture + globalAmount) - (factureNonReglee + caisseDeJour)

  // Breakdown details
  invoiceCount: number;
  totalFactureHT: number;
  totalFactureVAT: number;
  totalFactureTimbre: number;
  paidOnPeriodInvoicesCurrent: number;
  paidOnPeriodInvoicesInPeriod: number;
  paidOnPeriodInvoicesOutsidePeriod: number;
  unpaidInvoiceCount: number;
  partialInvoiceCount: number;
  factureNonRegleeCurrent: number;
  factureNonRegleeAtPeriodEnd: number;

  // Global auto details
  autoGlobalTotal: number;
  autoGlobalFromOtherInvoices: number;
  autoGlobalFromInitialOrSurplus: number;
  scopeGlobalPaymentsTotal: number;
  fondDeCaisseTotal: number;
  fondDeCaisseBillets: number;
  fondDeCaisseMonnaie: number;

  // Caisse details
  paymentCount: number;
  systemCaisseTotal: number;
  systemCaissePaymentsOnly: number;
  caisseCashTotal: number;
  caisseCashBillets: number;
  caisseCashMonnaie: number;
  caisseCheckTotal: number;
  caisseCardTotal: number;
  caisseTransferTotal: number;
  caisseGapSystemVsCounted: number;

  // Lists for drill-down
  periodInvoices: TreasuryInvoiceItem[];
  unpaidInvoices: TreasuryInvoiceItem[];
  periodPayments: TreasuryPaymentItem[];
  dailyRows: TreasuryDailyRow[];
}

const round3 = (n: number): number => Number((n || 0).toFixed(3));

export function resolvePaymentScope(
  p: Pick<Payment, 'settlementScope' | 'invoiceId' | 'invoiceNumber'>
): 'INVOICE' | 'CLIENT_GLOBAL' | 'INITIAL_BALANCE' {
  if (
    p.settlementScope === 'INVOICE' ||
    (Boolean(p.invoiceId) && !p.invoiceId.startsWith('cli-') && !p.invoiceId.startsWith('init-'))
  ) {
    return 'INVOICE';
  }
  if (
    p.settlementScope === 'INITIAL_BALANCE' ||
    (Boolean(p.invoiceId) && p.invoiceId.startsWith('init-')) ||
    p.invoiceNumber === 'RÈGLEMENT ANCIEN SOLDE'
  ) {
    return 'INITIAL_BALANCE';
  }
  return 'CLIENT_GLOBAL';
}

interface AllocationReplayEntry {
  payment: Payment;
  dateKey: string;
  scope: 'INVOICE' | 'CLIENT_GLOBAL' | 'INITIAL_BALANCE';
  invoiceSlices: Array<{ invoiceId: string; invoiceDateKey: string; amount: number }>;
  initialOrSurplusSlice: number;
}

/**
 * Replays all valid client payments chronologically (matching AppContext allocation rules)
 * so every payment knows which invoices (and dates) or initial balance it settled.
 */
function replayClientAllocations(
  clients: Client[],
  invoices: Invoice[],
  payments: Payment[]
): {
  paymentReplayMap: Map<string, AllocationReplayEntry>;
  invoicePaidByDateMap: Map<string, Map<string, number>>;
} {
  const paymentReplayMap = new Map<string, AllocationReplayEntry>();
  const invoicePaidByDateMap = new Map<string, Map<string, number>>();

  const validInvoices = invoices.filter((inv) => inv.status !== 'CANCELLED');
  const invoicesByClient = new Map<string, Invoice[]>();
  validInvoices.forEach((inv) => {
    const arr = invoicesByClient.get(inv.clientId) || [];
    arr.push(inv);
    invoicesByClient.set(inv.clientId, arr);
  });

  const paymentsByClient = new Map<string, Payment[]>();
  payments.forEach((p) => {
    const arr = paymentsByClient.get(p.clientId) || [];
    arr.push(p);
    paymentsByClient.set(p.clientId, arr);
  });

  const clientIds = new Set<string>([
    ...clients.map((c) => c.id),
    ...invoicesByClient.keys(),
    ...paymentsByClient.keys(),
  ]);

  clientIds.forEach((clientId) => {
    const clientObj = clients.find((c) => c.id === clientId);
    let remInit = Math.max(0, round3(clientObj?.initialBalance || 0));

    const clientInvs = [...(invoicesByClient.get(clientId) || [])]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((inv) => ({
        invoice: inv,
        dateKey: getLocalDateInputValue(inv.date),
        remaining: Math.max(0, round3(inv.totalTTC || 0)),
      }));
    const invMap = new Map(clientInvs.map((w) => [w.invoice.id, w]));

    const clientPays = [...(paymentsByClient.get(clientId) || [])].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    clientPays.forEach((p) => {
      const pDateKey = getLocalDateInputValue(p.date);
      const scope = resolvePaymentScope(p);
      let amt = Math.max(0, round3(p.amount || 0));
      const slices: Array<{ invoiceId: string; invoiceDateKey: string; amount: number }> = [];
      let initOrSurplus = 0;

      const recordInvSlice = (invId: string, invDateKey: string, sliceAmt: number) => {
        if (sliceAmt <= 0.0005) return;
        const cleanAmt = round3(sliceAmt);
        slices.push({ invoiceId: invId, invoiceDateKey: invDateKey, amount: cleanAmt });
        let perDate = invoicePaidByDateMap.get(invId);
        if (!perDate) {
          perDate = new Map<string, number>();
          invoicePaidByDateMap.set(invId, perDate);
        }
        perDate.set(pDateKey, round3((perDate.get(pDateKey) || 0) + cleanAmt));
      };

      if (scope === 'INITIAL_BALANCE') {
        const initUsed = Math.min(amt, remInit);
        remInit = Math.max(0, round3(remInit - initUsed));
        initOrSurplus = round3(initOrSurplus + initUsed);
        amt = Math.max(0, round3(amt - initUsed));
      } else if (scope === 'INVOICE' && p.invoiceId) {
        const target = invMap.get(p.invoiceId);
        if (target && target.remaining > 0.0005) {
          const paidOnTarget = Math.min(amt, target.remaining);
          target.remaining = Math.max(0, round3(target.remaining - paidOnTarget));
          recordInvSlice(target.invoice.id, target.dateKey, paidOnTarget);
          amt = Math.max(0, round3(amt - paidOnTarget));
        }
      }

      if (amt > 0.0005) {
        for (const w of clientInvs) {
          if (amt <= 0.0005) break;
          if (w.remaining <= 0.0005) continue;
          const slice = Math.min(amt, w.remaining);
          w.remaining = Math.max(0, round3(w.remaining - slice));
          recordInvSlice(w.invoice.id, w.dateKey, slice);
          amt = Math.max(0, round3(amt - slice));
        }
      }

      if (amt > 0.0005) {
        const extraInit = Math.min(amt, remInit);
        remInit = Math.max(0, round3(remInit - extraInit));
        initOrSurplus = round3(initOrSurplus + amt);
      }

      paymentReplayMap.set(p.id, {
        payment: p,
        dateKey: pDateKey,
        scope,
        invoiceSlices: slices,
        initialOrSurplusSlice: round3(initOrSurplus),
      });
    });
  });

  return { paymentReplayMap, invoicePaidByDateMap };
}

export interface ComputeTreasuryParams {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  depotId: string | 'ALL';
  dateStart?: string; // YYYY-MM-DD (inclusive); undefined = no lower bound
  dateEnd?: string; // YYYY-MM-DD (inclusive); undefined = no upper bound
  taxRateDefault?: number;
  fondDeCaisse?: { billets: number; monnaie: number };
  includeFondInCaisse?: boolean;
  globalMode?: TreasuryGlobalMode;
  manualGlobalAmount?: number;
  useHistoricalUnpaidAtEnd?: boolean;
  usePhysicalCountedCaisse?: boolean;
  physicalCountedCaisse?: number;
}

export function computeTreasuryReport(params: ComputeTreasuryParams): TreasuryComputationResult {
  const {
    clients,
    invoices,
    payments,
    depotId,
    dateStart,
    dateEnd,
    taxRateDefault = 19,
    fondDeCaisse = { billets: 0, monnaie: 0 },
    includeFondInCaisse = false,
    globalMode = 'AUTO_HORS_PERIODE',
    manualGlobalAmount = 0,
    useHistoricalUnpaidAtEnd = false,
    usePhysicalCountedCaisse = false,
    physicalCountedCaisse = 0,
  } = params;

  const matchesDepot = (entityDepotId?: string) =>
    depotId === 'ALL' || (entityDepotId || 'depot-1') === depotId;

  const inPeriod = (dateKey: string) => {
    if (dateStart && dateKey < dateStart) return false;
    if (dateEnd && dateKey > dateEnd) return false;
    return true;
  };

  const scopedInvoices = invoices.filter(
    (inv) => inv.status !== 'CANCELLED' && matchesDepot(inv.depotId)
  );
  const scopedPayments = payments.filter((p) => matchesDepot(p.depotId));

  // Replay across scoped invoices/payments so depot & global reconciliations stay consistent
  const { paymentReplayMap, invoicePaidByDateMap } = replayClientAllocations(
    clients,
    scopedInvoices,
    scopedPayments
  );

  // 1. Period Invoices
  const periodInvoices: TreasuryInvoiceItem[] = [];
  let totalFacture = 0;
  let totalFactureHT = 0;
  let totalFactureVAT = 0;
  let totalFactureTimbre = 0;
  let paidOnPeriodInvoicesCurrent = 0;
  let paidOnPeriodInvoicesInPeriod = 0;
  let paidOnPeriodInvoicesOutsidePeriod = 0;
  let factureNonRegleeCurrent = 0;
  let factureNonRegleeAtPeriodEnd = 0;
  let unpaidInvoiceCount = 0;
  let partialInvoiceCount = 0;

  scopedInvoices.forEach((inv) => {
    const dateKey = getLocalDateInputValue(inv.date);
    if (!inPeriod(dateKey)) return;

    const tax = getResolvedDocumentTaxBreakdown(inv, taxRateDefault);
    totalFacture = round3(totalFacture + (inv.totalTTC || 0));
    totalFactureHT = round3(totalFactureHT + tax.totalHT);
    totalFactureVAT = round3(totalFactureVAT + tax.totalVAT);
    totalFactureTimbre = round3(totalFactureTimbre + tax.timbreFiscal);

    const perDateMap = invoicePaidByDateMap.get(inv.id);
    let paidInPeriod = 0;
    let paidOutsidePeriod = 0;
    if (perDateMap) {
      perDateMap.forEach((amt, pDate) => {
        if (inPeriod(pDate)) {
          paidInPeriod = round3(paidInPeriod + amt);
        } else {
          paidOutsidePeriod = round3(paidOutsidePeriod + amt);
        }
      });
    }

    const currentRem =
      inv.status === 'PAID' ? 0 : Math.max(0, round3(inv.remainingAmount || 0));
    const paidCurrent = Math.max(0, round3((inv.totalTTC || 0) - currentRem));
    const unpaidAtPeriodEnd = Math.max(0, round3((inv.totalTTC || 0) - paidInPeriod));

    paidOnPeriodInvoicesCurrent = round3(paidOnPeriodInvoicesCurrent + paidCurrent);
    paidOnPeriodInvoicesInPeriod = round3(paidOnPeriodInvoicesInPeriod + paidInPeriod);
    paidOnPeriodInvoicesOutsidePeriod = round3(
      paidOnPeriodInvoicesOutsidePeriod + paidOutsidePeriod
    );
    factureNonRegleeCurrent = round3(factureNonRegleeCurrent + currentRem);
    factureNonRegleeAtPeriodEnd = round3(factureNonRegleeAtPeriodEnd + unpaidAtPeriodEnd);

    if (currentRem > 0.005) {
      if (inv.status === 'PARTIAL' || paidCurrent > 0.005) {
        partialInvoiceCount += 1;
      } else {
        unpaidInvoiceCount += 1;
      }
    }

    periodInvoices.push({
      invoice: inv,
      dateKey,
      paidInPeriod,
      paidOutsidePeriod,
      unpaidAtPeriodEnd,
      currentRemaining: currentRem,
    });
  });

  periodInvoices.sort(
    (a, b) => new Date(b.invoice.date).getTime() - new Date(a.invoice.date).getTime()
  );

  const factureNonReglee = useHistoricalUnpaidAtEnd
    ? factureNonRegleeAtPeriodEnd
    : factureNonRegleeCurrent;

  const unpaidInvoices = periodInvoices.filter((item) =>
    useHistoricalUnpaidAtEnd
      ? item.unpaidAtPeriodEnd > 0.005
      : item.currentRemaining > 0.005
  );

  // 2. Period Payments & Caisse de Jour
  const periodPayments: TreasuryPaymentItem[] = [];
  let systemCaissePaymentsOnly = 0;
  let caisseCashTotal = 0;
  let caisseCashBillets = 0;
  let caisseCashMonnaie = 0;
  let caisseCheckTotal = 0;
  let caisseCardTotal = 0;
  let caisseTransferTotal = 0;
  let autoGlobalFromOtherInvoices = 0;
  let autoGlobalFromInitialOrSurplus = 0;
  let scopeGlobalPaymentsTotal = 0;

  scopedPayments.forEach((p) => {
    const pDateKey = getLocalDateInputValue(p.date);
    if (!inPeriod(pDateKey)) return;

    const replay = paymentReplayMap.get(p.id);
    const scope = replay?.scope || resolvePaymentScope(p);
    let allocPeriod = 0;
    let allocOther = 0;
    const allocInit = replay ? replay.initialOrSurplusSlice : 0;

    if (replay) {
      replay.invoiceSlices.forEach((sl) => {
        if (inPeriod(sl.invoiceDateKey)) {
          allocPeriod = round3(allocPeriod + sl.amount);
        } else {
          allocOther = round3(allocOther + sl.amount);
        }
      });
    } else if (scope === 'INVOICE') {
      allocPeriod = round3(p.amount || 0);
    } else {
      allocOther = round3(p.amount || 0);
    }

    const globalContrib = round3(allocOther + allocInit);
    autoGlobalFromOtherInvoices = round3(autoGlobalFromOtherInvoices + allocOther);
    autoGlobalFromInitialOrSurplus = round3(autoGlobalFromInitialOrSurplus + allocInit);

    if (scope === 'CLIENT_GLOBAL' || scope === 'INITIAL_BALANCE') {
      scopeGlobalPaymentsTotal = round3(scopeGlobalPaymentsTotal + (p.amount || 0));
    }

    const amt = Math.max(0, round3(p.amount || 0));
    systemCaissePaymentsOnly = round3(systemCaissePaymentsOnly + amt);

    if (p.method === 'CASH') {
      caisseCashTotal = round3(caisseCashTotal + amt);
      const split = getPaymentCashBreakdown(p);
      caisseCashBillets = round3(caisseCashBillets + split.billets);
      caisseCashMonnaie = round3(caisseCashMonnaie + split.monnaie);
    } else if (p.method === 'CHECK') {
      caisseCheckTotal = round3(caisseCheckTotal + amt);
    } else if (p.method === 'CARD') {
      caisseCardTotal = round3(caisseCardTotal + amt);
    } else if (p.method === 'TRANSFER') {
      caisseTransferTotal = round3(caisseTransferTotal + amt);
    }

    let categoryLabel = 'Facture période';
    if (allocPeriod > 0.005 && globalContrib > 0.005) {
      categoryLabel = 'Mixte (Fact. période + Antérieur/Global)';
    } else if (scope === 'INITIAL_BALANCE') {
      categoryLabel = 'Ancien Solde';
    } else if (allocInit > 0.005 && allocPeriod <= 0.005 && allocOther <= 0.005) {
      categoryLabel = 'Solde Global / Avance';
    } else if (allocOther > 0.005 && allocPeriod <= 0.005) {
      categoryLabel =
        scope === 'CLIENT_GLOBAL' ? 'Solde Global (Fact. ant.)' : 'Facture antérieure';
    } else if (scope === 'CLIENT_GLOBAL') {
      categoryLabel = 'Solde Global (Fact. période)';
    }

    periodPayments.push({
      payment: p,
      dateKey: pDateKey,
      scope,
      allocatedToPeriodInvoices: allocPeriod,
      allocatedToOtherInvoices: allocOther,
      allocatedToInitialOrSurplus: allocInit,
      globalContribution: globalContrib,
      categoryLabel,
    });
  });

  periodPayments.sort(
    (a, b) => new Date(b.payment.date).getTime() - new Date(a.payment.date).getTime()
  );

  const fondDeCaisseBillets = includeFondInCaisse ? Math.max(0, round3(fondDeCaisse.billets || 0)) : 0;
  const fondDeCaisseMonnaie = includeFondInCaisse ? Math.max(0, round3(fondDeCaisse.monnaie || 0)) : 0;
  const fondDeCaisseTotal = round3(fondDeCaisseBillets + fondDeCaisseMonnaie);

  const autoGlobalTotal = round3(
    autoGlobalFromOtherInvoices + autoGlobalFromInitialOrSurplus + fondDeCaisseTotal
  );
  const scopeGlobalPlusFond = round3(scopeGlobalPaymentsTotal + fondDeCaisseTotal);

  const globalAmount =
    globalMode === 'MANUAL'
      ? round3(manualGlobalAmount)
      : globalMode === 'GLOBAL_SCOPE_ONLY'
      ? scopeGlobalPlusFond
      : autoGlobalTotal;

  const systemCaisseTotal = round3(systemCaissePaymentsOnly + fondDeCaisseTotal);
  const caisseDeJour = usePhysicalCountedCaisse
    ? Math.max(0, round3(physicalCountedCaisse))
    : systemCaisseTotal;

  const leftSum = round3(totalFacture + globalAmount);
  const rightSum = round3(factureNonReglee + caisseDeJour);
  const theoriqueAttenduEnCaisse = round3(leftSum - factureNonReglee);
  const ecart = round3(leftSum - rightSum);
  const caisseGapSystemVsCounted = usePhysicalCountedCaisse
    ? round3(systemCaisseTotal - caisseDeJour)
    : 0;

  // 3. Per-day rows inside selected period (useful when viewing a month / range / all)
  const dayKeys = new Set<string>();
  periodInvoices.forEach((i) => dayKeys.add(i.dateKey));
  periodPayments.forEach((p) => dayKeys.add(p.dateKey));

  const dailyRows: TreasuryDailyRow[] = Array.from(dayKeys)
    .sort((a, b) => b.localeCompare(a))
    .map((day) => {
      const dayInvs = periodInvoices.filter((i) => i.dateKey === day);
      const dayPays = periodPayments.filter((p) => p.dateKey === day);
      const dayTotalFacture = round3(
        dayInvs.reduce((s, x) => s + (x.invoice.totalTTC || 0), 0)
      );
      const dayUnpaid = round3(
        dayInvs.reduce(
          (s, x) =>
            s + (useHistoricalUnpaidAtEnd ? x.unpaidAtPeriodEnd : x.currentRemaining),
          0
        )
      );
      const dayUnpaidCount = dayInvs.filter((x) =>
        useHistoricalUnpaidAtEnd ? x.unpaidAtPeriodEnd > 0.005 : x.currentRemaining > 0.005
      ).length;
      const dayCaisse = round3(dayPays.reduce((s, x) => s + (x.payment.amount || 0), 0));

      let dayGlobal = 0;
      if (globalMode === 'GLOBAL_SCOPE_ONLY') {
        dayGlobal = round3(
          dayPays
            .filter((p) => p.scope === 'CLIENT_GLOBAL' || p.scope === 'INITIAL_BALANCE')
            .reduce((s, p) => s + (p.payment.amount || 0), 0)
        );
      } else {
        // For daily row, compute payments received that day for invoices NOT created on `day` + initial/surplus
        dayPays.forEach((pItem) => {
          const replay = paymentReplayMap.get(pItem.payment.id);
          if (!replay) {
            if (pItem.scope !== 'INVOICE') dayGlobal = round3(dayGlobal + pItem.payment.amount);
          } else {
            const otherThanDay = replay.invoiceSlices
              .filter((sl) => sl.invoiceDateKey !== day)
              .reduce((s, sl) => s + sl.amount, 0);
            dayGlobal = round3(dayGlobal + otherThanDay + replay.initialOrSurplusSlice);
          }
        });
      }

      const dayEcart = round3(dayTotalFacture + dayGlobal - (dayUnpaid + dayCaisse));

      return {
        dateKey: day,
        dateLabel: formatLocalDateInputLabel(day),
        invoiceCount: dayInvs.length,
        unpaidInvoiceCount: dayUnpaidCount,
        paymentCount: dayPays.length,
        totalFacture: dayTotalFacture,
        globalAmount: dayGlobal,
        factureNonReglee: dayUnpaid,
        caisseDeJour: dayCaisse,
        ecart: dayEcart,
      };
    });

  return {
    totalFacture,
    globalAmount,
    factureNonReglee,
    caisseDeJour,
    leftSum,
    rightSum,
    theoriqueAttenduEnCaisse,
    ecart,
    invoiceCount: periodInvoices.length,
    totalFactureHT,
    totalFactureVAT,
    totalFactureTimbre,
    paidOnPeriodInvoicesCurrent,
    paidOnPeriodInvoicesInPeriod,
    paidOnPeriodInvoicesOutsidePeriod,
    unpaidInvoiceCount,
    partialInvoiceCount,
    factureNonRegleeCurrent,
    factureNonRegleeAtPeriodEnd,
    autoGlobalTotal,
    autoGlobalFromOtherInvoices,
    autoGlobalFromInitialOrSurplus,
    scopeGlobalPaymentsTotal,
    fondDeCaisseTotal,
    fondDeCaisseBillets,
    fondDeCaisseMonnaie,
    paymentCount: periodPayments.length,
    systemCaisseTotal,
    systemCaissePaymentsOnly,
    caisseCashTotal,
    caisseCashBillets,
    caisseCashMonnaie,
    caisseCheckTotal,
    caisseCardTotal,
    caisseTransferTotal,
    caisseGapSystemVsCounted,
    periodInvoices,
    unpaidInvoices,
    periodPayments,
    dailyRows,
  };
}
