import { Client, Invoice, Payment } from '../types';
import { formatLocalDateInputLabel, getLocalDateInputValue } from './formatters';
import { resolvePaymentScope } from './treasury';

export type CreditEntreeScopeMode = 'ALL_PRIOR' | 'INITIAL_AND_GLOBAL' | 'INITIAL_ONLY';

export interface CreditEntreeItem {
  payment: Payment;
  dateKey: string;
  scope: 'INVOICE' | 'CLIENT_GLOBAL' | 'INITIAL_BALANCE';
  entreeAmount: number;
  initialOrSurplusPart: number;
  priorInvoicesPart: number;
  sameDayInvoicesPart: number;
  categoryLabel: string;
  linkedRefs: string;
}

export interface CreditSortieItem {
  invoice: Invoice;
  dateKey: string;
  totalTTC: number;
  paidAmount: number;
  remainingAmount: number;
}

export interface CreditFlowDailyRow {
  dateKey: string;
  dateLabel: string;
  entreeCredit: number;
  entreeInitialPart: number;
  entreePriorInvPart: number;
  entreeCount: number;
  sortieCredit: number;
  sortieCount: number;
  netFlux: number; // entreeCredit - sortieCredit
  cumulativeCreditDelta: number; // running sum of (sortieCredit - entreeCredit)
}

export interface CreditFlowClientRow {
  clientId: string;
  clientName: string;
  clientCode: string;
  clientPhone: string;
  entreeCredit: number;
  entreeCount: number;
  sortieCredit: number;
  sortieCount: number;
  netFlux: number;
  currentInitialRemaining: number;
  currentInvoicesRemaining: number;
  currentTotalDue: number;
}

export interface CreditFlowResult {
  totalEntreeCredit: number;
  entreeInitialBalanceAmount: number;
  entreePriorInvoicesAmount: number;
  entreeCount: number;

  totalSortieCredit: number;
  sortieUnpaidOnlyCount: number;
  sortiePartialCount: number;
  sortieCount: number;

  soldeNetFlux: number; // entree - sortie (> 0 = réduction crédit)
  variationCreditClient: number; // sortie - entree (> 0 = augmentation crédit)

  // Context totals across full client portfolio (for Global reference)
  globalRemainingInitialTotal: number;
  globalUnpaidInvoicesTotal: number;
  globalTotalDue: number;

  entreeItems: CreditEntreeItem[];
  sortieItems: CreditSortieItem[];
  dailyRows: CreditFlowDailyRow[];
  clientRows: CreditFlowClientRow[];
}

const round3 = (n: number): number => Number((n || 0).toFixed(3));

interface ReplayEntry {
  payment: Payment;
  dateKey: string;
  scope: 'INVOICE' | 'CLIENT_GLOBAL' | 'INITIAL_BALANCE';
  invoiceSlices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    invoiceDateKey: string;
    amount: number;
  }>;
  initialOrSurplusSlice: number;
}

function replayAllocations(
  clients: Client[],
  invoices: Invoice[],
  payments: Payment[]
): {
  paymentReplayMap: Map<string, ReplayEntry>;
  invoicePaidByDateMap: Map<string, Map<string, number>>;
} {
  const paymentReplayMap = new Map<string, ReplayEntry>();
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
      const slices: ReplayEntry['invoiceSlices'] = [];
      let initOrSurplus = 0;

      const recordSlice = (
        invId: string,
        invNum: string,
        invDateKey: string,
        sliceAmt: number
      ) => {
        if (sliceAmt <= 0.0005) return;
        const clean = round3(sliceAmt);
        slices.push({
          invoiceId: invId,
          invoiceNumber: invNum,
          invoiceDateKey: invDateKey,
          amount: clean,
        });
        let perDate = invoicePaidByDateMap.get(invId);
        if (!perDate) {
          perDate = new Map<string, number>();
          invoicePaidByDateMap.set(invId, perDate);
        }
        perDate.set(pDateKey, round3((perDate.get(pDateKey) || 0) + clean));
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
          recordSlice(
            target.invoice.id,
            target.invoice.invoiceNumber,
            target.dateKey,
            paidOnTarget
          );
          amt = Math.max(0, round3(amt - paidOnTarget));
        }
      }

      if (amt > 0.0005) {
        for (const w of clientInvs) {
          if (amt <= 0.0005) break;
          if (w.remaining <= 0.0005) continue;
          const slice = Math.min(amt, w.remaining);
          w.remaining = Math.max(0, round3(w.remaining - slice));
          recordSlice(w.invoice.id, w.invoice.invoiceNumber, w.dateKey, slice);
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

export interface ComputeCreditFlowParams {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  depotId: string | 'ALL';
  dateStart?: string; // YYYY-MM-DD inclusive
  dateEnd?: string; // YYYY-MM-DD inclusive
  entreeScopeMode?: CreditEntreeScopeMode;
  useHistoricalUnpaidAtEnd?: boolean;
}

export function computeCreditFlowReport(params: ComputeCreditFlowParams): CreditFlowResult {
  const {
    clients,
    invoices,
    payments,
    depotId,
    dateStart,
    dateEnd,
    entreeScopeMode = 'ALL_PRIOR',
    useHistoricalUnpaidAtEnd = false,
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

  const { paymentReplayMap, invoicePaidByDateMap } = replayAllocations(
    clients,
    scopedInvoices,
    scopedPayments
  );

  // 1. ENTREE CREDIT (Encaissements Anciens Soldes)
  const entreeItems: CreditEntreeItem[] = [];
  let totalEntreeCredit = 0;
  let entreeInitialBalanceAmount = 0;
  let entreePriorInvoicesAmount = 0;

  scopedPayments.forEach((p) => {
    const pDateKey = getLocalDateInputValue(p.date);
    if (!inPeriod(pDateKey)) return;

    const replay = paymentReplayMap.get(p.id);
    const scope = replay?.scope || resolvePaymentScope(p);
    const fullAmt = Math.max(0, round3(p.amount || 0));
    if (fullAmt <= 0.0005) return;

    let initPart = replay ? replay.initialOrSurplusSlice : 0;
    let priorPart = 0;
    let sameDayPart = 0;
    const priorRefs: string[] = [];

    if (replay) {
      replay.invoiceSlices.forEach((sl) => {
        if (sl.invoiceDateKey < pDateKey) {
          priorPart = round3(priorPart + sl.amount);
          if (sl.invoiceNumber && !priorRefs.includes(sl.invoiceNumber)) {
            priorRefs.push(sl.invoiceNumber);
          }
        } else {
          sameDayPart = round3(sameDayPart + sl.amount);
        }
      });
    } else if (scope === 'INITIAL_BALANCE') {
      initPart = fullAmt;
    } else if (scope === 'CLIENT_GLOBAL') {
      priorPart = fullAmt;
    } else {
      sameDayPart = fullAmt;
    }

    let entreeAmount = 0;
    let countedInit = 0;
    let countedPrior = 0;
    let categoryLabel = '';
    let linkedRefs = '';

    if (entreeScopeMode === 'INITIAL_ONLY') {
      if (scope !== 'INITIAL_BALANCE') return;
      entreeAmount = fullAmt;
      countedInit = initPart > 0.0005 ? initPart : fullAmt;
      countedPrior = Math.max(0, round3(fullAmt - countedInit));
      categoryLabel = 'Ancien Solde (Départ)';
      linkedRefs = 'SOLDE DÉPART';
    } else if (entreeScopeMode === 'INITIAL_AND_GLOBAL') {
      if (scope !== 'INITIAL_BALANCE' && scope !== 'CLIENT_GLOBAL') return;
      entreeAmount = fullAmt;
      countedInit = scope === 'INITIAL_BALANCE' ? fullAmt : initPart;
      countedPrior = Math.max(0, round3(fullAmt - countedInit));
      categoryLabel =
        scope === 'INITIAL_BALANCE' ? 'Ancien Solde (Départ)' : 'Règlement Solde Global';
      linkedRefs =
        priorRefs.length > 0
          ? priorRefs.join(', ')
          : scope === 'INITIAL_BALANCE'
          ? 'SOLDE DÉPART'
          : 'SOLDE GLOBAL';
    } else {
      // ALL_PRIOR:
      // Any payment explicitly marked INITIAL_BALANCE OR slices settling initial/surplus OR older invoices (invoiceDateKey < pDateKey)
      if (scope === 'INITIAL_BALANCE') {
        // Explicit "Règlement Ancien Solde"
        entreeAmount = round3(initPart + priorPart);
        if (entreeAmount <= 0.0005) {
          // If replay couldn't match remaining initialBalance (e.g. edited afterwards), respect user's explicit INITIAL_BALANCE intent if no same-day invoice consumed it
          entreeAmount = sameDayPart <= 0.0005 ? fullAmt : 0;
        }
        countedInit = initPart > 0.0005 ? initPart : entreeAmount;
        countedPrior = Math.max(0, round3(entreeAmount - countedInit));
        categoryLabel =
          countedPrior > 0.005
            ? 'Ancien Solde + Fact. Antérieure'
            : 'Ancien Solde (Départ)';
        linkedRefs = priorRefs.length > 0 ? `DÉPART · ${priorRefs.join(', ')}` : 'SOLDE DÉPART';
      } else {
        entreeAmount = round3(initPart + priorPart);
        countedInit = initPart;
        countedPrior = priorPart;
        if (entreeAmount <= 0.005) return;

        if (countedInit > 0.005 && countedPrior > 0.005) {
          categoryLabel = 'Solde Départ + Fact. Antérieure';
        } else if (countedInit > 0.005) {
          categoryLabel = scope === 'CLIENT_GLOBAL' ? 'Ancien Solde / Avance' : 'Surplus / Ancien Solde';
        } else {
          categoryLabel =
            scope === 'CLIENT_GLOBAL'
              ? 'Solde Global (Fact. Ant.)'
              : 'Règlement Facture Antérieure';
        }
        linkedRefs =
          priorRefs.length > 0
            ? priorRefs.join(', ')
            : p.invoiceNumber || 'ANTERIEUR';
      }
    }

    if (entreeAmount <= 0.005) return;

    totalEntreeCredit = round3(totalEntreeCredit + entreeAmount);
    entreeInitialBalanceAmount = round3(entreeInitialBalanceAmount + countedInit);
    entreePriorInvoicesAmount = round3(entreePriorInvoicesAmount + countedPrior);

    entreeItems.push({
      payment: p,
      dateKey: pDateKey,
      scope,
      entreeAmount,
      initialOrSurplusPart: countedInit,
      priorInvoicesPart: countedPrior,
      sameDayInvoicesPart: sameDayPart,
      categoryLabel,
      linkedRefs,
    });
  });

  entreeItems.sort(
    (a, b) => new Date(b.payment.date).getTime() - new Date(a.payment.date).getTime()
  );

  // 2. SORTIE CREDIT (Factures Non Réglées)
  const sortieItems: CreditSortieItem[] = [];
  let totalSortieCredit = 0;
  let sortieUnpaidOnlyCount = 0;
  let sortiePartialCount = 0;

  scopedInvoices.forEach((inv) => {
    const invDateKey = getLocalDateInputValue(inv.date);
    if (!inPeriod(invDateKey)) return;

    let rem = 0;
    let paidAmt = 0;
    if (useHistoricalUnpaidAtEnd) {
      const boundDate = dateEnd || invDateKey;
      const perDate = invoicePaidByDateMap.get(inv.id);
      let paidUpToBound = 0;
      if (perDate) {
        perDate.forEach((amt, pDate) => {
          if (pDate <= boundDate) {
            paidUpToBound = round3(paidUpToBound + amt);
          }
        });
      }
      paidAmt = Math.min(round3(inv.totalTTC || 0), paidUpToBound);
      rem = Math.max(0, round3((inv.totalTTC || 0) - paidAmt));
    } else {
      rem = inv.status === 'PAID' ? 0 : Math.max(0, round3(inv.remainingAmount || 0));
      paidAmt = Math.max(0, round3((inv.totalTTC || 0) - rem));
    }

    if (rem <= 0.005) return;

    totalSortieCredit = round3(totalSortieCredit + rem);
    if (paidAmt > 0.005 || inv.status === 'PARTIAL') {
      sortiePartialCount += 1;
    } else {
      sortieUnpaidOnlyCount += 1;
    }

    sortieItems.push({
      invoice: inv,
      dateKey: invDateKey,
      totalTTC: round3(inv.totalTTC || 0),
      paidAmount: paidAmt,
      remainingAmount: rem,
    });
  });

  sortieItems.sort(
    (a, b) => new Date(b.invoice.date).getTime() - new Date(a.invoice.date).getTime()
  );

  // 3. SOLDE NET
  const soldeNetFlux = round3(totalEntreeCredit - totalSortieCredit);
  const variationCreditClient = round3(totalSortieCredit - totalEntreeCredit);

  // 4. GLOBAL PORTFOLIO CONTEXT TOTALS
  const allValidInvoices = invoices.filter((inv) => inv.status !== 'CANCELLED');
  const unpaidInvoicesAllDepots = allValidInvoices.reduce(
    (s, inv) => s + (inv.status === 'PAID' ? 0 : Math.max(0, inv.remainingAmount || 0)),
    0
  );
  const globalUnpaidInvoicesTotal = round3(
    scopedInvoices.reduce(
      (s, inv) => s + (inv.status === 'PAID' ? 0 : Math.max(0, inv.remainingAmount || 0)),
      0
    )
  );
  const totalClientInitAll = clients.reduce(
    (s, c) => s + Math.max(0, c.initialBalance || 0),
    0
  );
  const totalInvoicedAll = allValidInvoices.reduce((s, inv) => s + (inv.totalTTC || 0), 0);
  const totalPaidAll = payments.reduce((s, p) => s + (p.amount || 0), 0);
  const totalDueAll = Math.max(0, round3(totalClientInitAll + totalInvoicedAll - totalPaidAll));
  const globalRemainingInitialTotal = Math.max(
    0,
    round3(totalDueAll - unpaidInvoicesAllDepots)
  );
  const globalTotalDue =
    depotId === 'ALL'
      ? totalDueAll
      : round3(globalRemainingInitialTotal + globalUnpaidInvoicesTotal);

  // 5. CHRONOLOGICAL DAILY ROWS
  const dayKeys = new Set<string>();
  entreeItems.forEach((e) => dayKeys.add(e.dateKey));
  sortieItems.forEach((s) => dayKeys.add(s.dateKey));

  const sortedAscDays = Array.from(dayKeys).sort((a, b) => a.localeCompare(b));
  let runningDelta = 0;
  const dailyRowsAsc: CreditFlowDailyRow[] = sortedAscDays.map((day) => {
    const dayEntrees = entreeItems.filter((e) => e.dateKey === day);
    const daySorties = sortieItems.filter((s) => s.dateKey === day);

    const entreeCredit = round3(dayEntrees.reduce((s, x) => s + x.entreeAmount, 0));
    const entreeInitialPart = round3(
      dayEntrees.reduce((s, x) => s + x.initialOrSurplusPart, 0)
    );
    const entreePriorInvPart = round3(
      dayEntrees.reduce((s, x) => s + x.priorInvoicesPart, 0)
    );
    const sortieCredit = round3(daySorties.reduce((s, x) => s + x.remainingAmount, 0));
    const netFlux = round3(entreeCredit - sortieCredit);
    runningDelta = round3(runningDelta + (sortieCredit - entreeCredit));

    return {
      dateKey: day,
      dateLabel: formatLocalDateInputLabel(day),
      entreeCredit,
      entreeInitialPart,
      entreePriorInvPart,
      entreeCount: dayEntrees.length,
      sortieCredit,
      sortieCount: daySorties.length,
      netFlux,
      cumulativeCreditDelta: runningDelta,
    };
  });

  const dailyRows = [...dailyRowsAsc].reverse();

  // 6. PER-CLIENT SUMMARY
  const clientRowMap = new Map<string, CreditFlowClientRow>();

  const getOrInitClientRow = (clientId: string, fallbackName: string): CreditFlowClientRow => {
    let row = clientRowMap.get(clientId);
    if (!row) {
      const c = clients.find((x) => x.id === clientId);
      // Compute live client totals
      const cInvs = allValidInvoices.filter((i) => i.clientId === clientId);
      const cPays = payments.filter((p) => p.clientId === clientId);
      const cInit = round3(c?.initialBalance || 0);
      const cInvoiced = round3(cInvs.reduce((s, i) => s + (i.totalTTC || 0), 0));
      const cPaid = round3(cPays.reduce((s, p) => s + (p.amount || 0), 0));
      const cDue = Math.max(0, round3(cInit + cInvoiced - cPaid));
      const cUnpaidInv = round3(
        cInvs.reduce(
          (s, i) => s + (i.status === 'PAID' ? 0 : Math.max(0, i.remainingAmount || 0)),
          0
        )
      );
      const cRemInit = Math.max(0, round3(cDue - cUnpaidInv));

      row = {
        clientId,
        clientName: c?.name || fallbackName || 'Client',
        clientCode: c?.code || '-',
        clientPhone: c?.phone || '',
        entreeCredit: 0,
        entreeCount: 0,
        sortieCredit: 0,
        sortieCount: 0,
        netFlux: 0,
        currentInitialRemaining: cRemInit,
        currentInvoicesRemaining: cUnpaidInv,
        currentTotalDue: cDue,
      };
      clientRowMap.set(clientId, row);
    }
    return row;
  };

  entreeItems.forEach((e) => {
    const r = getOrInitClientRow(e.payment.clientId, e.payment.clientName);
    r.entreeCredit = round3(r.entreeCredit + e.entreeAmount);
    r.entreeCount += 1;
    r.netFlux = round3(r.entreeCredit - r.sortieCredit);
  });

  sortieItems.forEach((s) => {
    const r = getOrInitClientRow(s.invoice.clientId, s.invoice.clientName);
    r.sortieCredit = round3(r.sortieCredit + s.remainingAmount);
    r.sortieCount += 1;
    r.netFlux = round3(r.entreeCredit - r.sortieCredit);
  });

  const clientRows = Array.from(clientRowMap.values()).sort(
    (a, b) =>
      Math.max(b.entreeCredit, b.sortieCredit) - Math.max(a.entreeCredit, a.sortieCredit) ||
      b.currentTotalDue - a.currentTotalDue
  );

  return {
    totalEntreeCredit,
    entreeInitialBalanceAmount,
    entreePriorInvoicesAmount,
    entreeCount: entreeItems.length,
    totalSortieCredit,
    sortieUnpaidOnlyCount,
    sortiePartialCount,
    sortieCount: sortieItems.length,
    soldeNetFlux,
    variationCreditClient,
    globalRemainingInitialTotal,
    globalUnpaidInvoicesTotal,
    globalTotalDue,
    entreeItems,
    sortieItems,
    dailyRows,
    clientRows,
  };
}
