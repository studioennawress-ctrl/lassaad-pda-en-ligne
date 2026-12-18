import { Depot, Product, StockEntry, StockMovement } from '../types';
import { getLocalDateInputValue, formatLocalDateInputLabel } from './formatters';
import {
  isProductActive,
  getStockPurchaseValueHT,
  getStockSaleValueTTC,
  getPieceSellPriceTTC,
} from './packaging';

export interface BonSortieBeItemDetail {
  entryId: string;
  entryNumber: string;
  date: string;
  depotId: string;
  depotName: string;
  supplierName?: string;
  supplierBL?: string;
  qtyPieces: number;
  saleUnit?: 'PIECE' | 'CARTON';
  packCount?: number;
  piecesPerCarton?: number;
  unitPriceHT?: number;
  totalHT?: number;
}

export interface BonSortieProductRow {
  product: Product;
  stockJMinus1: number;
  beQtyToday: number;
  beBreakdown: BonSortieBeItemDetail[];
  otherInToday: number;
  totalJ1PlusBE: number; // Exact sum: Stock restant J-1 + Tous les BE du jour
  totalDisponible: number; // totalJ1PlusBE + otherInToday
  sortiesToday: number;
  sortiesRefs: string[];
  stockEndOfDay: number;
  valAchatHT_J1PlusBE: number;
  valVenteTTC_J1PlusBE: number;
  unitSellTTC: number;
}

export interface BonSortieBeSummary {
  entry: StockEntry;
  dateKey: string;
  itemCount: number;
  totalQtyPieces: number;
  totalValueHT: number;
}

export interface BonSortieReportResult {
  targetDate: string;
  targetDateLabel: string;
  jMinus1Date: string;
  jMinus1DateLabel: string;
  depotId: string | 'ALL';
  dayStockEntries: BonSortieBeSummary[];
  rows: BonSortieProductRow[];
  totalRefAll: number;
  totalRefActiveDay: number;
  totalStockJ1Pieces: number;
  totalBECount: number;
  totalBEQtyPieces: number;
  totalBEValueHT: number;
  totalOtherInPieces: number;
  totalJ1PlusBEPieces: number;
  totalDisponiblePieces: number;
  totalSortiesPieces: number;
  totalStockEndPieces: number;
  totalValAchatHT_J1PlusBE: number;
  totalValVenteTTC_J1PlusBE: number;
}

export function getPreviousLocalDateKey(yyyyMmDd: string): string {
  const parts = yyyyMmDd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalDateInputValue(d);
  }
  const [y, m, day] = parts;
  const d = new Date(y, m - 1, day - 1);
  return getLocalDateInputValue(d);
}

function getSingleDepotCurrentStock(product: Product, depotId: string): number {
  if (product.depotStock && Object.keys(product.depotStock).length > 0) {
    return Number(product.depotStock[depotId] || 0);
  }
  return depotId === 'depot-1' ? Number(product.stockQty || 0) : 0;
}

export function computeBonSortieReport(params: {
  products: Product[];
  stockEntries: StockEntry[];
  stockMovements: StockMovement[];
  depots: Depot[];
  depotId: string | 'ALL';
  targetDate: string; // YYYY-MM-DD
  taxRateDefault?: number;
  includeZeroRows?: boolean;
}): BonSortieReportResult {
  const {
    products,
    stockEntries,
    stockMovements,
    depots,
    depotId,
    targetDate,
    taxRateDefault = 19,
    includeZeroRows = false,
  } = params;

  const jMinus1Date = getPreviousLocalDateKey(targetDate);
  const targetDateLabel = formatLocalDateInputLabel(targetDate);
  const jMinus1DateLabel = formatLocalDateInputLabel(jMinus1Date);

  const matchesDepot = (entityDepotId?: string) =>
    depotId === 'ALL' || (entityDepotId || 'depot-1') === depotId;

  // Determine exact list of depot IDs to reconstruct independently so ALL mode sums clean per-depot chains
  const depotIdsSet = new Set<string>();
  if (depotId === 'ALL') {
    depots.forEach((d) => depotIdsSet.add(d.id));
    products.forEach((p) => {
      if (p.depotStock) {
        Object.keys(p.depotStock).forEach((id) => depotIdsSet.add(id));
      }
    });
    stockMovements.forEach((m) => depotIdsSet.add(m.depotId || 'depot-1'));
    stockEntries.forEach((be) => depotIdsSet.add(be.depotId || 'depot-1'));
    if (depotIdsSet.size === 0) depotIdsSet.add('depot-1');
  } else {
    depotIdsSet.add(depotId);
  }
  const targetDepotIds = Array.from(depotIdsSet);

  // 1. Collect all Bons d'Entrée (BE) for targetDate & depot scope
  const dayEntriesRaw = stockEntries
    .filter(
      (be) =>
        getLocalDateInputValue(be.date) === targetDate &&
        matchesDepot(be.depotId)
    )
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const dayStockEntries: BonSortieBeSummary[] = dayEntriesRaw.map((be) => {
    const totalQtyPieces = be.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    const totalValueHT =
      be.totalValueHT !== undefined
        ? Number(be.totalValueHT)
        : be.items.reduce((s, it) => {
            const mult =
              it.saleUnit === 'CARTON' && it.packCount ? it.packCount : it.quantity;
            return s + (it.totalHT ?? mult * (it.unitPriceHT || 0));
          }, 0);
    return {
      entry: be,
      dateKey: targetDate,
      itemCount: be.items.length,
      totalQtyPieces,
      totalValueHT: Number(totalValueHT.toFixed(3)),
    };
  });

  // Map productId -> list of BE details on targetDate
  const beByProductMap = new Map<string, BonSortieBeItemDetail[]>();
  dayEntriesRaw.forEach((be) => {
    be.items.forEach((it) => {
      if ((Number(it.quantity) || 0) <= 0) return;
      const arr = beByProductMap.get(it.productId) || [];
      arr.push({
        entryId: be.id,
        entryNumber: be.entryNumber,
        date: be.date,
        depotId: be.depotId,
        depotName: be.depotName,
        supplierName: be.supplierName,
        supplierBL: be.supplierBL,
        qtyPieces: Number(it.quantity) || 0,
        saleUnit: it.saleUnit,
        packCount: it.packCount,
        piecesPerCarton: it.piecesPerCarton,
        unitPriceHT: it.unitPriceHT,
        totalHT: it.totalHT,
      });
      beByProductMap.set(it.productId, arr);
    });
  });

  // 2. Group & chronologically sort StockMovements by `${productId}::${depotId}`
  // Note: stockMovements is newest-first in state, so higher index = older action when timestamps tie.
  type IndexedMovement = { mov: StockMovement; dateKey: string; origIdx: number };
  const movsByProdDepot = new Map<string, IndexedMovement[]>();
  stockMovements.forEach((m, idx) => {
    const depId = m.depotId || 'depot-1';
    if (!depotIdsSet.has(depId)) return;
    const key = `${m.productId}::${depId}`;
    const arr = movsByProdDepot.get(key) || [];
    arr.push({ mov: m, dateKey: getLocalDateInputValue(m.date), origIdx: idx });
    movsByProdDepot.set(key, arr);
  });

  movsByProdDepot.forEach((arr) => {
    arr.sort((a, b) => {
      const ta = new Date(a.mov.date).getTime();
      const tb = new Date(b.mov.date).getTime();
      if (ta !== tb) return ta - tb;
      // Same ms: higher origIdx happened earlier (because AppContext prepends newest at index 0)
      return b.origIdx - a.origIdx;
    });
  });

  // 3. Build product rows (active products)
  const activeProducts = products.filter(isProductActive);
  const allRows: BonSortieProductRow[] = [];

  activeProducts.forEach((prod) => {
    let stockJMinus1 = 0;
    let stockEndOfDay = 0;
    let otherInToday = 0;
    let sortiesToday = 0;
    const sortiesRefsSet = new Set<string>();

    targetDepotIds.forEach((depId) => {
      const currentDepQty = getSingleDepotCurrentStock(prod, depId);
      const depMovs = movsByProdDepot.get(`${prod.id}::${depId}`) || [];

      const firstOnOrAfterTarget = depMovs.find((x) => x.dateKey >= targetDate);
      const depJ1 = firstOnOrAfterTarget
        ? Math.max(0, Number(firstOnOrAfterTarget.mov.previousQty || 0))
        : currentDepQty;

      const firstStrictlyAfterTarget = depMovs.find((x) => x.dateKey > targetDate);
      const depEnd = firstStrictlyAfterTarget
        ? Math.max(0, Number(firstStrictlyAfterTarget.mov.previousQty || 0))
        : currentDepQty;

      stockJMinus1 += depJ1;
      stockEndOfDay += depEnd;

      depMovs.forEach(({ mov, dateKey }) => {
        if (dateKey !== targetDate) return;
        const delta = Number(mov.newQty || 0) - Number(mov.previousQty || 0);
        if (delta > 0) {
          if (!mov.stockEntryId) {
            otherInToday += delta;
          }
        } else if (delta < 0) {
          sortiesToday += Math.abs(delta);
          if (mov.referenceDoc) {
            sortiesRefsSet.add(mov.referenceDoc);
          } else if (mov.reason) {
            sortiesRefsSet.add(mov.reason);
          }
        }
      });
    });

    const beBreakdown = beByProductMap.get(prod.id) || [];
    const beQtyToday = beBreakdown.reduce((s, b) => s + b.qtyPieces, 0);
    const totalJ1PlusBE = stockJMinus1 + beQtyToday;
    const totalDisponible = totalJ1PlusBE + otherInToday;

    const hasActivity =
      stockJMinus1 > 0 ||
      beQtyToday > 0 ||
      otherInToday > 0 ||
      sortiesToday > 0 ||
      stockEndOfDay > 0;

    if (!includeZeroRows && !hasActivity) return;

    allRows.push({
      product: prod,
      stockJMinus1,
      beQtyToday,
      beBreakdown,
      otherInToday,
      totalJ1PlusBE,
      totalDisponible,
      sortiesToday,
      sortiesRefs: Array.from(sortiesRefsSet),
      stockEndOfDay,
      valAchatHT_J1PlusBE: getStockPurchaseValueHT(totalJ1PlusBE, prod),
      valVenteTTC_J1PlusBE: getStockSaleValueTTC(totalJ1PlusBE, prod, taxRateDefault),
      unitSellTTC: getPieceSellPriceTTC(prod),
    });
  });

  // Sort rows by name by default
  allRows.sort((a, b) => a.product.name.localeCompare(b.product.name));

  const activeDayRows = allRows.filter(
    (r) =>
      r.stockJMinus1 > 0 ||
      r.beQtyToday > 0 ||
      r.otherInToday > 0 ||
      r.sortiesToday > 0 ||
      r.stockEndOfDay > 0
  );

  return {
    targetDate,
    targetDateLabel,
    jMinus1Date,
    jMinus1DateLabel,
    depotId,
    dayStockEntries,
    rows: allRows,
    totalRefAll: activeProducts.length,
    totalRefActiveDay: activeDayRows.length,
    totalStockJ1Pieces: allRows.reduce((s, r) => s + r.stockJMinus1, 0),
    totalBECount: dayStockEntries.length,
    totalBEQtyPieces: dayStockEntries.reduce((s, be) => s + be.totalQtyPieces, 0),
    totalBEValueHT: Number(
      dayStockEntries.reduce((s, be) => s + be.totalValueHT, 0).toFixed(3)
    ),
    totalOtherInPieces: allRows.reduce((s, r) => s + r.otherInToday, 0),
    totalJ1PlusBEPieces: allRows.reduce((s, r) => s + r.totalJ1PlusBE, 0),
    totalDisponiblePieces: allRows.reduce((s, r) => s + r.totalDisponible, 0),
    totalSortiesPieces: allRows.reduce((s, r) => s + r.sortiesToday, 0),
    totalStockEndPieces: allRows.reduce((s, r) => s + r.stockEndOfDay, 0),
    totalValAchatHT_J1PlusBE: Number(
      allRows.reduce((s, r) => s + r.valAchatHT_J1PlusBE, 0).toFixed(3)
    ),
    totalValVenteTTC_J1PlusBE: Number(
      allRows.reduce((s, r) => s + r.valVenteTTC_J1PlusBE, 0).toFixed(3)
    ),
  };
}
