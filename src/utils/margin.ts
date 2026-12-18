import { Invoice, OrderItem, Product } from '../types';
import { getLocalDateInputValue, formatLocalDateInputLabel } from './formatters';
import {
  findProductForOrderItem,
  formatOrderItemQtyLabel,
  getItemDisplayQty,
  getItemSaleUnit,
  getPiecesPerCarton,
  getStockPurchaseValueHT,
  hasProductColisage,
} from './packaging';

export interface MarginItemBreakdown {
  productId: string;
  productCode: string;
  productName: string;
  quantityPieces: number;
  displayQty: number;
  unitLabel: string;
  unitSaleHT: number;
  unitCostHT: number;
  unitMarginHT: number;
  saleHT: number;
  saleTTC: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  missingCost: boolean;
  item: OrderItem;
  product?: Product;
}

export interface InvoiceMarginRow {
  invoice: Invoice;
  dateKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  caHT: number;
  caNetGoodsTTC: number;
  totalVAT: number;
  timbreFiscal: number;
  caTTC: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  globalDiscountHT: number;
  totalPieces: number;
  missingCostItemsCount: number;
  items: MarginItemBreakdown[];
}

export interface MarginPeriodGroup {
  key: string; // YYYY-MM-DD (for date) or YYYY-MM (for month)
  label: string;
  subLabel?: string;
  invoiceCount: number;
  totalPieces: number;
  caHT: number;
  caNetGoodsTTC: number;
  totalVAT: number;
  totalTimbre: number;
  caTTC: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  missingCostCount: number;
  invoices: InvoiceMarginRow[];
}

export interface MarginProductInvoiceEntry {
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  dateKey: string;
  clientName: string;
  depotName: string;
  quantityPieces: number;
  qtyLabel: string;
  unitLabel: string;
  unitSaleHT: number;
  unitCostHT: number;
  unitMarginHT: number;
  saleHT: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  missingCost: boolean;
  isLoss: boolean;
  discountPercent: number;
}

export interface MarginProductSummary {
  key: string;
  productId: string;
  productCode: string;
  productName: string;
  quantityPieces: number;
  invoiceCount: number;
  avgUnitSaleHT: number;
  unitCostHT: number;
  unitMarginHT: number;
  caHT: number;
  caTTC: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  missingCost: boolean;
  isLoss: boolean;
  hasProblem: boolean;
  lossLinesCount: number;
  missingCostLinesCount: number;
  entries: MarginProductInvoiceEntry[];
  product?: Product;
}

export interface MarginReportTotals {
  invoiceCount: number;
  totalPieces: number;
  caHT: number;
  caNetGoodsTTC: number;
  totalVAT: number;
  totalTimbre: number;
  caTTC: number;
  costHT: number;
  marginHT: number;
  marginRate: number;
  missingCostCount: number;
}

export function computeMarginRate(marginHT: number, costHT: number): number {
  if (!costHT || costHT <= 0) return 0;
  return Number(((marginHT / costHT) * 100).toFixed(2));
}

export function getOrderItemPurchaseCostHT(
  item: Pick<
    OrderItem,
    | 'productId'
    | 'productCode'
    | 'quantity'
    | 'piecesPerCarton'
    | 'purchasePriceHT'
    | 'purchaseCostHT'
    | 'purchaseHasColisage'
    | 'purchasePiecesPerCarton'
  >,
  products: Product[]
): { costHT: number; unitPurchaseHT: number; missingCost: boolean; product?: Product } {
  const prod = findProductForOrderItem(products, item);
  const safeQty = Math.max(0, Number(item.quantity) || 0);

  // 1. Frozen unit purchase price HT (Achat Net HT) stored on the invoice line
  if (typeof item.purchasePriceHT === 'number' && !isNaN(item.purchasePriceHT) && item.purchasePriceHT > 0) {
    const safePA = Math.max(0, Number(item.purchasePriceHT) || 0);
    const isColis =
      item.purchaseHasColisage !== undefined
        ? Boolean(item.purchaseHasColisage)
        : hasProductColisage(prod);
    const ppc = isColis ? item.purchasePiecesPerCarton || getPiecesPerCarton(prod, item) : 1;
    const costHT =
      isColis && ppc > 1
        ? Number(((safeQty / ppc) * safePA).toFixed(3))
        : Number((safeQty * safePA).toFixed(3));
    const unitPurchaseHT = ppc > 1 ? Number((safePA / ppc).toFixed(3)) : Number(safePA.toFixed(3));
    return {
      costHT,
      unitPurchaseHT,
      missingCost: false,
      product: prod,
    };
  }

  // 2. Frozen total purchase cost HT snapshot if present and > 0
  if (typeof item.purchaseCostHT === 'number' && !isNaN(item.purchaseCostHT) && item.purchaseCostHT > 0) {
    const costHT = Number(Math.max(0, item.purchaseCostHT).toFixed(3));
    return {
      costHT,
      unitPurchaseHT: safeQty > 0 ? Number((costHT / safeQty).toFixed(3)) : 0,
      missingCost: false,
      product: prod,
    };
  }

  // 3. Fallback to current catalog purchase price HT (also covers products whose PA HT was set after invoicing)
  if (!prod) {
    return { costHT: 0, unitPurchaseHT: 0, missingCost: true, product: undefined };
  }
  const purchasePrice = Math.max(0, Number(prod.purchasePrice) || 0);
  const costHT = getStockPurchaseValueHT(safeQty, prod);
  const ppc = hasProductColisage(prod) ? getPiecesPerCarton(prod, item) : 1;
  const unitPurchaseHT = ppc > 1 ? Number((purchasePrice / ppc).toFixed(3)) : purchasePrice;
  return {
    costHT,
    unitPurchaseHT,
    missingCost: purchasePrice <= 0,
    product: prod,
  };
}

export function computeInvoiceMargin(invoice: Invoice, products: Product[]): InvoiceMarginRow {
  const dateKey = getLocalDateInputValue(invoice.date);
  const monthKey = dateKey.slice(0, 7);

  let rawSumLineHT = 0;
  let rawSumLineTTC = 0;
  let totalCostHT = 0;
  let totalPieces = 0;
  let missingCostItemsCount = 0;

  const rawItems = invoice.items.map((it) => {
    const lineSaleTTC = Number((it.totalTTC || 0).toFixed(3));
    const vatRate = typeof it.vatRate === 'number' && !isNaN(it.vatRate) ? it.vatRate : 19;
    const lineSaleHT =
      typeof it.totalHT === 'number' && !isNaN(it.totalHT) && (it.totalHT > 0 || lineSaleTTC <= 0)
        ? Number(it.totalHT.toFixed(3))
        : typeof it.unitPriceHT === 'number' && !isNaN(it.unitPriceHT) && (it.quantity || 0) > 0 && lineSaleTTC <= 0
        ? Number((it.unitPriceHT * it.quantity).toFixed(3))
        : Number((lineSaleTTC / (1 + vatRate / 100)).toFixed(3));
    const { costHT, missingCost, product } = getOrderItemPurchaseCostHT(it, products);

    rawSumLineHT += lineSaleHT;
    rawSumLineTTC += lineSaleTTC;
    totalCostHT += costHT;
    totalPieces += Number(it.quantity) || 0;
    if (missingCost) missingCostItemsCount += 1;

    return {
      it,
      lineSaleHT,
      lineSaleTTC,
      costHT,
      missingCost,
      product,
    };
  });

  // Always compute CA HT directly from selling price HT of each line (minus prorated global discount HT),
  // never distorted by config.taxRateDefault when articles use different VAT rates (0%, 7%, 13%, 19%, 20%).
  const globalDiscTTC = Math.max(0, Number(invoice.globalDiscountAmount || 0));
  let caHT: number;
  if (invoice.items.length === 0) {
    caHT =
      typeof invoice.totalHT === 'number' && !isNaN(invoice.totalHT)
        ? Number(invoice.totalHT.toFixed(3))
        : 0;
  } else if (globalDiscTTC > 0.005 && rawSumLineTTC > 0) {
    const netFactor = Math.max(0, (rawSumLineTTC - globalDiscTTC) / rawSumLineTTC);
    caHT = Number((rawSumLineHT * netFactor).toFixed(3));
  } else {
    caHT = Number(rawSumLineHT.toFixed(3));
  }

  const timbreFiscal = Number((invoice.timbreFiscal || 0).toFixed(3));
  const caTTC = Number((invoice.totalTTC || 0).toFixed(3));
  const caNetGoodsTTC = Math.max(0, Number((caTTC - timbreFiscal).toFixed(3)));
  const totalVAT = Math.max(0, Number((caNetGoodsTTC - caHT).toFixed(3)));
  const costHT = Number(totalCostHT.toFixed(3));
  const marginHT = Number((caHT - costHT).toFixed(3));
  const marginRate = computeMarginRate(marginHT, costHT);
  const globalDiscountHT = Math.max(0, Number((rawSumLineHT - caHT).toFixed(3)));

  // Prorate global discount onto item saleHT so line margins reconcile strictly with invoice marginHT
  const prorateFactor =
    globalDiscountHT > 0.005 && rawSumLineHT > 0 ? caHT / rawSumLineHT : 1;

  const items: MarginItemBreakdown[] = rawItems.map((entry) => {
    const adjustedSaleHT = Number((entry.lineSaleHT * prorateFactor).toFixed(3));
    const lineCostHT = Number(entry.costHT.toFixed(3));
    const itemMarginHT = Number((adjustedSaleHT - lineCostHT).toFixed(3));
    const itemMarginRate = computeMarginRate(itemMarginHT, lineCostHT);

    const saleUnit = getItemSaleUnit(entry.it, entry.product);
    const displayQty =
      saleUnit === 'CARTON'
        ? getItemDisplayQty(entry.it, entry.product)
        : Number(entry.it.quantity) || 0;
    const safeDisplayQty = Math.max(1, displayQty || 1);
    const unitLabel = saleUnit === 'CARTON' ? 'ctn' : 'pcs';
    const unitSaleHT = Number((adjustedSaleHT / safeDisplayQty).toFixed(3));
    const unitCostHT = Number((lineCostHT / safeDisplayQty).toFixed(3));
    const unitMarginHT = Number((unitSaleHT - unitCostHT).toFixed(3));

    return {
      productId: entry.it.productId,
      productCode: entry.it.productCode,
      productName: entry.it.productName,
      quantityPieces: Number(entry.it.quantity) || 0,
      displayQty,
      unitLabel,
      unitSaleHT,
      unitCostHT,
      unitMarginHT,
      saleHT: adjustedSaleHT,
      saleTTC: entry.lineSaleTTC,
      costHT: lineCostHT,
      marginHT: itemMarginHT,
      marginRate: itemMarginRate,
      missingCost: entry.missingCost,
      item: entry.it,
      product: entry.product,
    };
  });

  // Reconcile rounding residual on line saleHT when global discount is prorated
  if (items.length > 0) {
    const sumLinesHT = Number(items.reduce((s, it) => s + it.saleHT, 0).toFixed(3));
    const diff = Number((caHT - sumLinesHT).toFixed(3));
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.02) {
      let maxIdx = 0;
      for (let i = 1; i < items.length; i++) {
        if (items[i].saleHT > items[maxIdx].saleHT) maxIdx = i;
      }
      const target = items[maxIdx];
      const nextSaleHT = Math.max(0, Number((target.saleHT + diff).toFixed(3)));
      const nextMarginHT = Number((nextSaleHT - target.costHT).toFixed(3));
      const safeDisplayQty = Math.max(1, target.displayQty || 1);
      const nextUnitSaleHT = Number((nextSaleHT / safeDisplayQty).toFixed(3));
      items[maxIdx] = {
        ...target,
        saleHT: nextSaleHT,
        marginHT: nextMarginHT,
        unitSaleHT: nextUnitSaleHT,
        unitMarginHT: Number((nextUnitSaleHT - target.unitCostHT).toFixed(3)),
        marginRate: computeMarginRate(nextMarginHT, target.costHT),
      };
    }
  }

  return {
    invoice,
    dateKey,
    monthKey,
    caHT,
    caNetGoodsTTC,
    totalVAT,
    timbreFiscal,
    caTTC,
    costHT,
    marginHT,
    marginRate,
    globalDiscountHT,
    totalPieces,
    missingCostItemsCount,
    items,
  };
}

export function formatMonthKeyLabel(monthKey: string): string {
  const parts = monthKey.split('-').map(Number);
  if (parts.length !== 2 || parts.some(isNaN)) return monthKey;
  const [year, month] = parts;
  const d = new Date(year, month - 1, 1);
  const raw = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(d);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatDateKeyWithWeekday(dateKey: string): { label: string; subLabel: string } {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { label: dateKey, subLabel: '' };
  }
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day);
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(d);
  return {
    label: formatLocalDateInputLabel(dateKey),
    subLabel: weekday.charAt(0).toUpperCase() + weekday.slice(1),
  };
}

export function groupMarginsByDate(rows: InvoiceMarginRow[]): MarginPeriodGroup[] {
  const map = new Map<string, InvoiceMarginRow[]>();
  rows.forEach((r) => {
    const arr = map.get(r.dateKey) || [];
    arr.push(r);
    map.set(r.dateKey, arr);
  });

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0])) // most recent first
    .map(([dateKey, groupRows]) => {
      const caHT = Number(groupRows.reduce((s, r) => s + r.caHT, 0).toFixed(3));
      const caNetGoodsTTC = Number(groupRows.reduce((s, r) => s + r.caNetGoodsTTC, 0).toFixed(3));
      const totalVAT = Number(groupRows.reduce((s, r) => s + r.totalVAT, 0).toFixed(3));
      const totalTimbre = Number(groupRows.reduce((s, r) => s + r.timbreFiscal, 0).toFixed(3));
      const caTTC = Number(groupRows.reduce((s, r) => s + r.caTTC, 0).toFixed(3));
      const costHT = Number(groupRows.reduce((s, r) => s + r.costHT, 0).toFixed(3));
      const marginHT = Number((caHT - costHT).toFixed(3));
      const marginRate = computeMarginRate(marginHT, costHT);
      const totalPieces = groupRows.reduce((s, r) => s + r.totalPieces, 0);
      const missingCostCount = groupRows.reduce((s, r) => s + r.missingCostItemsCount, 0);
      const { label, subLabel } = formatDateKeyWithWeekday(dateKey);

      return {
        key: dateKey,
        label,
        subLabel,
        invoiceCount: groupRows.length,
        totalPieces,
        caHT,
        caNetGoodsTTC,
        totalVAT,
        totalTimbre,
        caTTC,
        costHT,
        marginHT,
        marginRate,
        missingCostCount,
        invoices: groupRows.sort(
          (a, b) => new Date(b.invoice.date).getTime() - new Date(a.invoice.date).getTime()
        ),
      };
    });
}

export function groupMarginsByMonth(rows: InvoiceMarginRow[]): MarginPeriodGroup[] {
  const map = new Map<string, InvoiceMarginRow[]>();
  rows.forEach((r) => {
    const arr = map.get(r.monthKey) || [];
    arr.push(r);
    map.set(r.monthKey, arr);
  });

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0])) // most recent month first
    .map(([monthKey, groupRows]) => {
      const caHT = Number(groupRows.reduce((s, r) => s + r.caHT, 0).toFixed(3));
      const caNetGoodsTTC = Number(groupRows.reduce((s, r) => s + r.caNetGoodsTTC, 0).toFixed(3));
      const totalVAT = Number(groupRows.reduce((s, r) => s + r.totalVAT, 0).toFixed(3));
      const totalTimbre = Number(groupRows.reduce((s, r) => s + r.timbreFiscal, 0).toFixed(3));
      const caTTC = Number(groupRows.reduce((s, r) => s + r.caTTC, 0).toFixed(3));
      const costHT = Number(groupRows.reduce((s, r) => s + r.costHT, 0).toFixed(3));
      const marginHT = Number((caHT - costHT).toFixed(3));
      const marginRate = computeMarginRate(marginHT, costHT);
      const totalPieces = groupRows.reduce((s, r) => s + r.totalPieces, 0);
      const missingCostCount = groupRows.reduce((s, r) => s + r.missingCostItemsCount, 0);
      const uniqueDaysCount = new Set(groupRows.map((r) => r.dateKey)).size;

      return {
        key: monthKey,
        label: formatMonthKeyLabel(monthKey),
        subLabel: `${uniqueDaysCount} jour${uniqueDaysCount > 1 ? 's' : ''} actif${uniqueDaysCount > 1 ? 's' : ''}`,
        invoiceCount: groupRows.length,
        totalPieces,
        caHT,
        caNetGoodsTTC,
        totalVAT,
        totalTimbre,
        caTTC,
        costHT,
        marginHT,
        marginRate,
        missingCostCount,
        invoices: groupRows.sort(
          (a, b) => new Date(b.invoice.date).getTime() - new Date(a.invoice.date).getTime()
        ),
      };
    });
}

export function aggregateMarginByProduct(rows: InvoiceMarginRow[]): MarginProductSummary[] {
  const map = new Map<
    string,
    {
      productId: string;
      productCode: string;
      productName: string;
      quantityPieces: number;
      invoiceIds: Set<string>;
      caHT: number;
      caTTC: number;
      costHT: number;
      missingCost: boolean;
      lossLinesCount: number;
      missingCostLinesCount: number;
      entries: MarginProductInvoiceEntry[];
      product?: Product;
    }
  >();

  rows.forEach((row) => {
    row.items.forEach((it) => {
      const key = it.productId || it.productCode || it.productName;
      const existing = map.get(key) || {
        productId: it.productId,
        productCode: it.productCode,
        productName: it.productName,
        quantityPieces: 0,
        invoiceIds: new Set<string>(),
        caHT: 0,
        caTTC: 0,
        costHT: 0,
        missingCost: false,
        lossLinesCount: 0,
        missingCostLinesCount: 0,
        entries: [],
        product: it.product,
      };
      const isLineLoss = it.marginHT < -0.001;
      existing.quantityPieces += it.quantityPieces;
      existing.invoiceIds.add(row.invoice.id);
      existing.caHT += it.saleHT;
      existing.caTTC += it.saleTTC;
      existing.costHT += it.costHT;
      if (it.missingCost) {
        existing.missingCost = true;
        existing.missingCostLinesCount += 1;
      }
      if (isLineLoss) {
        existing.lossLinesCount += 1;
      }
      if (!existing.product && it.product) existing.product = it.product;
      existing.entries.push({
        invoiceId: row.invoice.id,
        invoiceNumber: row.invoice.invoiceNumber,
        date: row.invoice.date,
        dateKey: row.dateKey,
        clientName: row.invoice.clientName,
        depotName: row.invoice.depotName || 'Dépôt',
        quantityPieces: it.quantityPieces,
        qtyLabel: formatOrderItemQtyLabel(it.item, true, it.product),
        unitLabel: it.unitLabel,
        unitSaleHT: it.unitSaleHT,
        unitCostHT: it.unitCostHT,
        unitMarginHT: it.unitMarginHT,
        saleHT: it.saleHT,
        costHT: it.costHT,
        marginHT: it.marginHT,
        marginRate: it.marginRate,
        missingCost: it.missingCost,
        isLoss: isLineLoss,
        discountPercent: Number(it.item.discountPercent || 0),
      });
      map.set(key, existing);
    });
  });

  return Array.from(map.entries())
    .map(([key, entry]) => {
      const caHT = Number(entry.caHT.toFixed(3));
      const caTTC = Number(entry.caTTC.toFixed(3));
      const costHT = Number(entry.costHT.toFixed(3));
      const marginHT = Number((caHT - costHT).toFixed(3));
      const marginRate = computeMarginRate(marginHT, costHT);
      const safeQty = Math.max(1, entry.quantityPieces || 1);
      const avgUnitSaleHT = Number((caHT / safeQty).toFixed(3));
      const unitCostHT = Number((costHT / safeQty).toFixed(3));
      const unitMarginHT = Number((avgUnitSaleHT - unitCostHT).toFixed(3));
      const isLoss = marginHT < -0.001;
      const hasProblem =
        isLoss || entry.missingCost || entry.lossLinesCount > 0 || entry.missingCostLinesCount > 0;
      const sortedEntries = [...entry.entries].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      return {
        key,
        productId: entry.productId,
        productCode: entry.productCode,
        productName: entry.productName,
        quantityPieces: entry.quantityPieces,
        invoiceCount: entry.invoiceIds.size,
        avgUnitSaleHT,
        unitCostHT,
        unitMarginHT,
        caHT,
        caTTC,
        costHT,
        marginHT,
        marginRate,
        missingCost: entry.missingCost,
        isLoss,
        hasProblem,
        lossLinesCount: entry.lossLinesCount,
        missingCostLinesCount: entry.missingCostLinesCount,
        entries: sortedEntries,
        product: entry.product,
      };
    })
    .sort((a, b) => b.marginHT - a.marginHT);
}

export function computeMarginTotals(rows: InvoiceMarginRow[]): MarginReportTotals {
  const caHT = Number(rows.reduce((s, r) => s + r.caHT, 0).toFixed(3));
  const caNetGoodsTTC = Number(rows.reduce((s, r) => s + r.caNetGoodsTTC, 0).toFixed(3));
  const totalVAT = Number(rows.reduce((s, r) => s + r.totalVAT, 0).toFixed(3));
  const totalTimbre = Number(rows.reduce((s, r) => s + r.timbreFiscal, 0).toFixed(3));
  const caTTC = Number(rows.reduce((s, r) => s + r.caTTC, 0).toFixed(3));
  const costHT = Number(rows.reduce((s, r) => s + r.costHT, 0).toFixed(3));
  const marginHT = Number((caHT - costHT).toFixed(3));
  const marginRate = computeMarginRate(marginHT, costHT);
  const totalPieces = rows.reduce((s, r) => s + r.totalPieces, 0);
  const missingCostCount = rows.reduce((s, r) => s + r.missingCostItemsCount, 0);
  return {
    invoiceCount: rows.length,
    totalPieces,
    caHT,
    caNetGoodsTTC,
    totalVAT,
    totalTimbre,
    caTTC,
    costHT,
    marginHT,
    marginRate,
    missingCostCount,
  };
}

export interface SalesPurchaseRefreshPreview {
  allDiffInvoices: number;
  allDiffLines: number;
  missingDiffInvoices: number;
  missingDiffLines: number;
}

export function computeSalesPurchaseRefreshPreview(
  invoices: Invoice[],
  products: Product[],
  options?: { depotId?: string | 'ALL'; dateFrom?: string; dateTo?: string }
): SalesPurchaseRefreshPreview {
  let allDiffInvoices = 0;
  let allDiffLines = 0;
  let missingDiffInvoices = 0;
  let missingDiffLines = 0;
  const depotFilter = options?.depotId || 'ALL';

  for (const inv of invoices) {
    if (inv.status === 'CANCELLED') continue;
    if (depotFilter !== 'ALL' && (inv.depotId || 'depot-1') !== depotFilter) continue;
    const dateKey = getLocalDateInputValue(inv.date);
    if (options?.dateFrom && dateKey < options.dateFrom) continue;
    if (options?.dateTo && dateKey > options.dateTo) continue;

    let invHasAllDiff = false;
    let invHasMissingDiff = false;

    for (const it of inv.items) {
      const prod = findProductForOrderItem(products, it);
      if (!prod) continue;
      const catalogPA = Math.max(0, Number(prod.purchasePrice) || 0);
      if (catalogPA <= 0) continue;

      const hasColis = hasProductColisage(prod);
      const expectedPPC = hasColis ? getPiecesPerCarton(prod, it) : undefined;
      const expectedCostHT = getStockPurchaseValueHT(it.quantity, prod);

      const curPA = Number(it.purchasePriceHT);
      const curCost = Number(it.purchaseCostHT);
      const isMissing = !(Number.isFinite(curPA) && curPA > 0) || !(Number.isFinite(curCost) && curCost > 0);

      const differs =
        !Number.isFinite(curPA) ||
        Math.abs(curPA - catalogPA) > 0.0005 ||
        !Number.isFinite(curCost) ||
        Math.abs(curCost - expectedCostHT) > 0.0005 ||
        Boolean(it.purchaseHasColisage) !== hasColis ||
        (hasColis && it.purchasePiecesPerCarton !== expectedPPC);

      if (differs) {
        allDiffLines += 1;
        invHasAllDiff = true;
        if (isMissing) {
          missingDiffLines += 1;
          invHasMissingDiff = true;
        }
      }
    }

    if (invHasAllDiff) allDiffInvoices += 1;
    if (invHasMissingDiff) missingDiffInvoices += 1;
  }

  return {
    allDiffInvoices,
    allDiffLines,
    missingDiffInvoices,
    missingDiffLines,
  };
}

