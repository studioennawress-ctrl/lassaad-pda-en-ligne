import React, { useState, useEffect, useMemo } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Invoice, InvoiceStatus, Product, OrderItem, SaleUnitType } from '../types';
import {
  formatCurrency,
  formatDate,
  formatDateShort,
  isToday,
  formatTimeOnly,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
  isSameLocalDate,
  formatLocalDateInputLabel,
  resolveDateInputToIso,
} from '../utils/formatters';
import {
  isProductActive,
  hasProductColisage,
  getPiecesPerCarton,
  getItemSaleUnit,
  getItemDisplayQty,
  formatOrderItemQtyLabel,
  getStockDisplayParts,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getOrderItemCatalogDisplayTTC,
  getOrderItemGrossLineTTC,
  getDefaultProductSaleUnit,
  isProductUnitCarton,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  computeDocumentTaxTotals,
  getResolvedDocumentTaxBreakdown,
  getStockPurchaseValueHT,
  normalizePriceCategoryName,
  getCategoryCartonSellPriceHT,
  getCategoryCartonSellPriceTTC,
  getCategoryPieceSellPriceHT,
  getCategoryPieceSellPriceTTC,
  repriceOrderItemsForCategory,
} from '../utils/packaging';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { ClientIconSelector } from '../components/ClientIconSelector';
import { ProductIconGrid } from '../components/ProductIconGrid';
import {
  Search,
  Plus,
  Receipt,
  CheckCircle2,
  Clock,
  AlertCircle,
  CreditCard,
  Printer,
  X,
  User,
  Trash2,
  Scan,
  Calendar,
  ShieldCheck,
  Edit3,
  Percent,
  Tag,
  Calculator,
  Check,
  RotateCcw,
  Package,
  PackageMinus,
  FileText,
  Warehouse,
  Lock,
  Ban,
  XCircle,
  TrendingUp,
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
  List,
  LayoutGrid,
  Truck,
} from 'lucide-react';

interface InvoicesViewProps {
  onOpenScanner: (onProductFound?: (prod: Product) => void) => void;
  onOpenPaymentForInvoice?: (invoice: Invoice) => void;
  onOpenPrintReceipt: (data: any) => void;
  onOpenDetailedInvoices?: () => void;
  onOpenCreditsModal?: (clientId?: string) => void;
  onOpenMarginReport?: () => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  onOpenScanner,
  onOpenPaymentForInvoice,
  onOpenPrintReceipt,
  onOpenDetailedInvoices,
  onOpenCreditsModal,
  onOpenMarginReport,
}) => {
  const {
    invoices,
    orders,
    clients,
    products,
    createInvoice,
    updateInvoice,
    cancelInvoice,
    cancelInvoiceLine,
    saveClient,
    config,
    priceCategories,
    addPriceCategory,
    depots,
    visibleDepots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const canCreateInvoice = hasActionAccess('invoices.create');
  const canEditInvoice = hasActionAccess('invoices.edit');
  const canChangeInvoicePrice = hasActionAccess('invoices.change_price');
  const canApplyInvoiceDiscount = hasActionAccess('invoices.apply_discount');
  const canToggleDeductStock = hasActionAccess('invoices.toggle_deduct_stock');
  const canCancelInvoice = hasActionAccess('invoices.cancel');
  const canPrintInvoice = hasActionAccess('invoices.print');
  const canUseScannerCamera = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canViewInvoiceStats =
    isSuperAdmin || (hasFormAccess('statistics') && hasActionAccess('statistics.invoices_kpi'));

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [dateScope, setDateScope] = useState<'TODAY' | 'DATE' | 'ALL'>('TODAY');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateInputValue());
  const [isListExpanded, setIsListExpanded] = useState(false);
  const [showFiltersPanel, setShowFiltersPanel] = useState(true);
  const [listViewMode, setListViewMode] = useState<'cards' | 'compact'>('cards');
  const [selectedInvoiceDepotId, setSelectedInvoiceDepotId] = useState<string>(
    lockedDepotId || activeDepot?.id || depots[0]?.id || 'depot-1'
  );

  useEffect(() => {
    if (!isSuperAdmin && lockedDepotId) {
      setSelectedInvoiceDepotId(lockedDepotId);
    } else if (activeDepot?.id) {
      setSelectedInvoiceDepotId(activeDepot.id);
    }
  }, [isSuperAdmin, lockedDepotId, activeDepot?.id]);

  const [displayLimit, setDisplayLimit] = useState(80);

  // Selected Invoice Modal & editing mode
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);
  const [isEditingExistingInvoice, setIsEditingExistingInvoice] = useState(false);
  const [editedInvoiceItems, setEditedInvoiceItems] = useState<OrderItem[]>([]);
  const [editedInvoiceGlobalDiscount, setEditedInvoiceGlobalDiscount] = useState<number>(0);
  const [editedTimbreFiscal, setEditedTimbreFiscal] = useState<number>(config.defaultTimbreFiscal ?? 1);
  const [editedDriverName, setEditedDriverName] = useState<string>('');
  const [editedVehiclePlate, setEditedVehiclePlate] = useState<string>('');
  const [editedInvoiceDate, setEditedInvoiceDate] = useState<string>(() => getLocalDateInputValue());

  // Direct Invoice Creation Modal
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [directClientName, setDirectClientName] = useState('');
  const [directClientMF, setDirectClientMF] = useState('');
  const [directClientPriceCategory, setDirectClientPriceCategory] = useState('');
  const [newInvoiceClientCatInput, setNewInvoiceClientCatInput] = useState('');
  const [invoiceDriverName, setInvoiceDriverName] = useState('');
  const [invoiceVehiclePlate, setInvoiceVehiclePlate] = useState('');
  const [invoiceDate, setInvoiceDate] = useState<string>(() => getLocalDateInputValue());
  const [cartItems, setCartItems] = useState<OrderItem[]>([]);
  const [invoiceGlobalDiscount, setInvoiceGlobalDiscount] = useState<number>(0);
  const [applyTimbre, setApplyTimbre] = useState<boolean>((config.defaultTimbreFiscal ?? 1) > 0);
  const [deductStockOnInvoice, setDeductStockOnInvoice] = useState<boolean>(config.invoiceDeductStock ?? false);
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const activeInvoiceClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || clients[0],
    [clients, selectedClientId]
  );
  const activeInvoicePriceCategory =
    clients.length === 0
      ? normalizePriceCategoryName(directClientPriceCategory)
      : activeInvoiceClient?.priceCategory || '';

  const handleSelectInvoiceClient = (nextClientId: string) => {
    setSelectedClientId(nextClientId);
    const nextClient = clients.find((c) => c.id === nextClientId);
    setCartItems((prev) =>
      prev.length > 0
        ? repriceOrderItemsForCategory(prev, products, nextClient?.priceCategory, config.taxRateDefault || 19)
        : prev
    );
  };

  const handleChangeActiveInvoiceClientCategory = (nextCatRaw: string) => {
    const cleanCat = normalizePriceCategoryName(nextCatRaw) || undefined;
    if (clients.length === 0) {
      setDirectClientPriceCategory(cleanCat || '');
      setCartItems((prev) =>
        prev.length > 0
          ? repriceOrderItemsForCategory(prev, products, cleanCat, config.taxRateDefault || 19)
          : prev
      );
      return;
    }
    if (!activeInvoiceClient) return;
    const updated = saveClient({
      ...activeInvoiceClient,
      priceCategory: cleanCat,
    });
    setCartItems((prev) =>
      prev.length > 0
        ? repriceOrderItemsForCategory(prev, products, updated.priceCategory, config.taxRateDefault || 19)
        : prev
    );
  };

  // Cancellation modals state (full invoice & single line)
  const [cancelInvoiceTarget, setCancelInvoiceTarget] = useState<Invoice | null>(null);
  const [cancelInvoiceReason, setCancelInvoiceReason] = useState('Erreur de facturation');
  const [cancelInvoiceRestoreStock, setCancelInvoiceRestoreStock] = useState(true);

  const [cancelLineTarget, setCancelLineTarget] = useState<{ invoice: Invoice; item: OrderItem } | null>(null);
  const [cancelLineQty, setCancelLineQty] = useState<number>(1);
  const [cancelLineReason, setCancelLineReason] = useState('Erreur sur ligne article');
  const [cancelLineRestoreStock, setCancelLineRestoreStock] = useState(true);

  const doesInvoiceAffectStock = (inv: Invoice): boolean => {
    const linkedOrder = inv.orderId ? orders.find((o) => o.id === inv.orderId) : undefined;
    return (
      Boolean(inv.deductStock) ||
      Boolean(linkedOrder && linkedOrder.deductStock !== false && linkedOrder.status !== 'CANCELLED')
    );
  };

  const openCancelInvoiceModal = (inv: Invoice) => {
    if (!canCancelInvoice) return;
    setCancelInvoiceTarget(inv);
    setCancelInvoiceReason('Erreur de facturation');
    setCancelInvoiceRestoreStock(doesInvoiceAffectStock(inv));
  };

  const openCancelLineModal = (inv: Invoice, item: OrderItem) => {
    if (!canCancelInvoice) return;
    setCancelLineTarget({ invoice: inv, item });
    setCancelLineQty(item.quantity);
    setCancelLineReason('Erreur sur ligne article');
    setCancelLineRestoreStock(doesInvoiceAffectStock(inv));
  };

  const handleConfirmCancelInvoice = () => {
    if (!canCancelInvoice || !cancelInvoiceTarget) return;
    const res = cancelInvoice(cancelInvoiceTarget.id, {
      reason: cancelInvoiceReason,
      restoreStock: cancelInvoiceRestoreStock,
    });
    if (res && viewingInvoice?.id === res.id) {
      setViewingInvoice(res);
      setIsEditingExistingInvoice(false);
    }
    setCancelInvoiceTarget(null);
  };

  const handleConfirmCancelLine = () => {
    if (!canCancelInvoice || !cancelLineTarget) return;
    const res = cancelInvoiceLine(
      cancelLineTarget.invoice.id,
      cancelLineTarget.item.productId,
      cancelLineQty,
      {
        reason: cancelLineReason,
        restoreStock: cancelLineRestoreStock,
      }
    );
    if (res && viewingInvoice?.id === res.id) {
      setViewingInvoice(res);
      setIsEditingExistingInvoice(false);
    }
    setCancelLineTarget(null);
  };

  const effectiveLockedDepotId = !isSuperAdmin ? (lockedDepotId || activeDepot?.id || 'depot-1') : null;
  const targetInvoiceDepotId = isSuperAdmin
    ? selectedInvoiceDepotId || activeDepot?.id || depots[0]?.id || 'depot-1'
    : effectiveLockedDepotId || 'depot-1';

  useEffect(() => {
    if (!isCreatingInvoice) return;
    const d = depots.find((dep) => dep.id === targetInvoiceDepotId) || activeDepot;
    setInvoiceDriverName(d?.driverName || '');
    setInvoiceVehiclePlate(d?.vehiclePlate || '');
  }, [isCreatingInvoice, targetInvoiceDepotId, depots, activeDepot]);

  const scopedInvoices = useMemo(
    () =>
      effectiveLockedDepotId
        ? invoices.filter((inv) => (inv.depotId || 'depot-1') === effectiveLockedDepotId)
        : invoices,
    [invoices, effectiveLockedDepotId]
  );

  const activeProducts = useMemo(() => products.filter(isProductActive), [products]);
  const productCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean)))],
    [activeProducts]
  );

  const filteredCatalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.aisleLocation || '').toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [activeProducts, selectedCategory, productSearch]);

  // Count calculations & date filtering (Conserve tout le stock et l'historique complet)
  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();
  const todayInvoices = useMemo(
    () => scopedInvoices.filter((i) => isToday(i.date)),
    [scopedInvoices]
  );
  const yesterdayInvoices = useMemo(
    () => scopedInvoices.filter((i) => isSameLocalDate(i.date, yesterdayStr)),
    [scopedInvoices, yesterdayStr]
  );
  const activeInvoices = useMemo(
    () =>
      dateScope === 'TODAY'
        ? todayInvoices
        : dateScope === 'DATE'
        ? scopedInvoices.filter((i) => isSameLocalDate(i.date, selectedDate))
        : scopedInvoices,
    [dateScope, todayInvoices, scopedInvoices, selectedDate]
  );
  const activeNonCancelledInvoices = useMemo(
    () => activeInvoices.filter((inv) => inv.status !== 'CANCELLED'),
    [activeInvoices]
  );

  const isSelectedYesterday = dateScope === 'DATE' && selectedDate === yesterdayStr;
  const isSelectedToday = dateScope === 'TODAY' || (dateScope === 'DATE' && selectedDate === todayStr);
  const scopeDateBadge =
    dateScope === 'ALL'
      ? ''
      : isSelectedToday
      ? '(Jour)'
      : isSelectedYesterday
      ? '(Hier)'
      : `(${formatLocalDateInputLabel(selectedDate)})`;
  const printDateLabel =
    dateScope === 'ALL'
      ? 'Historique complet'
      : isSelectedToday
      ? `Du Jour (${formatLocalDateInputLabel(todayStr)})`
      : isSelectedYesterday
      ? `Hier (${formatLocalDateInputLabel(selectedDate)})`
      : formatLocalDateInputLabel(selectedDate);
  const printDateIso =
    dateScope === 'DATE' ? `${selectedDate}T12:00:00.000Z` : new Date().toISOString();

  // Financial KPIs - Exclut les factures annulées
  const { totalInvoicedTTC, totalInvoicedHT, totalPaid, totalRemaining } = useMemo(() => {
    const defaultTax = config.taxRateDefault || 19;
    let sumTTC = 0;
    let sumHT = 0;
    let sumPaid = 0;
    let sumRem = 0;
    for (let i = 0; i < activeNonCancelledInvoices.length; i++) {
      const inv = activeNonCancelledInvoices[i];
      sumTTC += inv.totalTTC;
      sumHT += getResolvedDocumentTaxBreakdown(inv, defaultTax, products).totalHT;
      sumPaid += inv.paidAmount;
      sumRem += inv.remainingAmount;
    }
    return {
      totalInvoicedTTC: Number(sumTTC.toFixed(3)),
      totalInvoicedHT: Number(sumHT.toFixed(3)),
      totalPaid: Number(sumPaid.toFixed(3)),
      totalRemaining: Number(sumRem.toFixed(3)),
    };
  }, [activeNonCancelledInvoices, config.taxRateDefault, products]);

  // Filtered invoices (affiche uniquement les factures du jour par défaut)
  const filteredInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeInvoices.filter((inv) => {
      const matchesSearch =
        q === '' ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        (inv.orderNumber && inv.orderNumber.toLowerCase().includes(q));

      const matchesStatus = filterStatus === 'ALL' || inv.status === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [activeInvoices, searchTerm, filterStatus]);

  useEffect(() => {
    setDisplayLimit(80);
  }, [searchTerm, filterStatus, dateScope, selectedDate, effectiveLockedDepotId]);

  const visibleInvoices = useMemo(
    () => (filteredInvoices.length > displayLimit ? filteredInvoices.slice(0, displayLimit) : filteredInvoices),
    [filteredInvoices, displayLimit]
  );

  const defaultTimbreValue = config.defaultTimbreFiscal !== undefined ? Number(config.defaultTimbreFiscal) : 1;

  // Cart calculations with explicit discount deductions & per-article VAT/HT accuracy
  const {
    totalBrutTTC,
    totalBrutHT,
    totalDiscount,
    netGoodsTTC,
    totalHT,
    totalVAT,
  } = computeDocumentTaxTotals(
    cartItems,
    invoiceGlobalDiscount || 0,
    config.taxRateDefault || 19,
    products
  );
  const timbreFiscal = cartItems.length > 0 && applyTimbre ? defaultTimbreValue : 0;
  const totalTTC = cartItems.length > 0 ? Number((netGoodsTTC + timbreFiscal).toFixed(3)) : 0;

  // Calculations for edited invoice
  const {
    totalBrutTTC: editedTotalBrutTTC,
    totalBrutHT: editedTotalBrutHT,
    totalDiscount: editedTotalDiscount,
    netGoodsTTC: editedNetGoodsTTC,
    totalHT: editedTotalHT,
    totalVAT: editedTotalVAT,
  } = computeDocumentTaxTotals(
    editedInvoiceItems,
    editedInvoiceGlobalDiscount || 0,
    config.taxRateDefault || 19,
    products
  );
  const editedTotalTTC = Number((editedNetGoodsTTC + (editedTimbreFiscal || 0)).toFixed(3));

  const handleAddToCart = (prod: Product, qtyInUnit = 1, unit?: SaleUnitType) => {
    if (!isProductActive(prod)) return;
    const prodColis = hasProductColisage(prod);
    const unitCartonOnly = !prodColis && isProductUnitCarton(prod);
    const ppc = prodColis ? getPiecesPerCarton(prod) : 1;
    const requestedUnit = unit ?? getDefaultProductSaleUnit(prod);
    const effectiveUnit: SaleUnitType =
      requestedUnit === 'CARTON' && (prodColis || unitCartonOnly) ? 'CARTON' : 'PIECE';
    const qtyToAddPieces = effectiveUnit === 'CARTON' && prodColis ? qtyInUnit * ppc : qtyInUnit;

    setCartItems((prev) => {
      const existing = prev.find((item) => item.productId === prod.id);
      const defaultVat = config.taxRateDefault || 19;
      const catalogPieceHT = getCategoryPieceSellPriceHT(prod, activeInvoicePriceCategory, defaultVat);
      const catalogPieceTTC = getCategoryPieceSellPriceTTC(prod, activeInvoicePriceCategory, defaultVat);
      const catalogCartonHT =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceHT(prod, activeInvoicePriceCategory, defaultVat)
          : catalogPieceHT;
      const catalogCartonTTC =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceTTC(prod, activeInvoicePriceCategory, defaultVat)
          : catalogPieceTTC;

      if (existing) {
        const newQty = existing.quantity + qtyToAddPieces;
        const existingUnit = getItemSaleUnit(existing, prod);
        const itemPpc = getPiecesPerCarton(prod, existing);

        let nextSaleUnit: SaleUnitType = existingUnit;
        let nextPackCount: number | undefined = existing.packCount;
        let lineTTC: number;

        if (existingUnit === 'CARTON' && effectiveUnit === 'CARTON') {
          const curCartons = getItemDisplayQty(existing, prod);
          nextPackCount = curCartons + qtyInUnit;
          const unitCartonTTC = Number((existing.totalTTC / Math.max(1, curCartons)).toFixed(3));
          lineTTC = Number((unitCartonTTC * nextPackCount).toFixed(3));
        } else if (existingUnit === 'PIECE' && effectiveUnit === 'PIECE') {
          const unitPieceTTC = existing.totalTTC / Math.max(1, existing.quantity);
          lineTTC = Number((unitPieceTTC * newQty).toFixed(3));
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
        } else if (itemPpc > 1 && newQty % itemPpc === 0) {
          nextSaleUnit = 'CARTON';
          nextPackCount = newQty / itemPpc;
          const catCartonTTC = existing.catalogCartonUnitPriceTTC || catalogCartonTTC;
          lineTTC = Number((catCartonTTC * (1 - (existing.discountPercent || 0) / 100) * nextPackCount).toFixed(3));
        } else {
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
          const catPieceTTC = existing.catalogUnitPriceTTC || catalogPieceTTC;
          lineTTC = Number((catPieceTTC * (1 - (existing.discountPercent || 0) / 100) * newQty).toFixed(3));
        }

        const lineHT = Number((lineTTC / (1 + existing.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((lineTTC / Math.max(1, newQty)) / (1 + existing.vatRate / 100)).toFixed(3));
        const nextItemTemp = {
          ...existing,
          quantity: newQty,
          saleUnit: nextSaleUnit,
          packCount: nextPackCount,
          piecesPerCarton: itemPpc > 1 ? itemPpc : existing.piecesPerCarton,
          catalogPriceHT: existing.catalogPriceHT || catalogPieceHT,
          catalogUnitPriceTTC: existing.catalogUnitPriceTTC || catalogPieceTTC,
          catalogCartonPriceHT: existing.catalogCartonPriceHT || catalogCartonHT,
          catalogCartonUnitPriceTTC: existing.catalogCartonUnitPriceTTC || catalogCartonTTC,
        };
        const hasExistingDiscount = (existing.discountPercent || 0) > 0 || (existing.discountAmount || 0) > 0.005;
        const grossLine = hasExistingDiscount ? getOrderItemGrossLineTTC(nextItemTemp, prod) : lineTTC;
        const rawDiff = hasExistingDiscount ? Math.max(0, Number((grossLine - lineTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return prev.map((item) =>
          item.productId === prod.id
            ? {
                ...nextItemTemp,
                unitPriceHT,
                totalHT: lineHT,
                totalTTC: lineTTC,
                discountAmount,
              }
            : item
        );
      } else {
        const lineTTC =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonTTC).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceTTC).toFixed(3));
        const lineHT =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonHT).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceHT).toFixed(3));
        const unitPriceHT =
          effectiveUnit === 'CARTON'
            ? Number((catalogCartonHT / Math.max(1, ppc)).toFixed(3))
            : catalogPieceHT;
        return [
          ...prev,
          {
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            quantity: qtyToAddPieces,
            saleUnit: effectiveUnit,
            packCount: effectiveUnit === 'CARTON' ? qtyInUnit : undefined,
            piecesPerCarton: prodColis ? ppc : undefined,
            unitPriceHT,
            vatRate: prod.vatRate,
            discountPercent: 0,
            discountAmount: 0,
            totalHT: lineHT,
            totalTTC: lineTTC,
            catalogPriceHT: catalogPieceHT,
            catalogUnitPriceTTC: catalogPieceTTC,
            catalogCartonPriceHT: prodColis || unitCartonOnly ? catalogCartonHT : undefined,
            catalogCartonUnitPriceTTC: prodColis || unitCartonOnly ? catalogCartonTTC : undefined,
            purchasePriceHT: Math.max(0, Number(prod.purchasePrice) || 0),
            purchaseCostHT: getStockPurchaseValueHT(qtyToAddPieces, prod),
            purchaseHasColisage: prodColis,
            purchasePiecesPerCarton: prodColis ? ppc : undefined,
          },
        ];
      }
    });
  };

  const handleChangeItemSaleUnit = (productId: string, targetUnit: SaleUnitType) => {
    const prodRef = products.find((p) => p.id === productId);
    const existing = cartItems.find((i) => i.productId === productId);
    if (!existing) return;
    const ppc = getPiecesPerCarton(prodRef, existing);
    if (ppc <= 1 || getItemSaleUnit(existing) === targetUnit) return;

    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        if (targetUnit === 'CARTON') {
          const desiredCartons = Math.max(1, Math.round(item.quantity / ppc));
          const newQtyPieces = desiredCartons * ppc;
          const defaultVat = config.taxRateDefault || 19;
          const catCartonTTC =
            item.catalogCartonUnitPriceTTC ||
            (prodRef && (hasProductColisage(prodRef) || isProductUnitCarton(prodRef))
              ? getCategoryCartonSellPriceTTC(prodRef, activeInvoicePriceCategory, defaultVat)
              : undefined) ||
            Number(((item.catalogUnitPriceTTC || item.unitPriceHT * (1 + item.vatRate / 100)) * ppc).toFixed(3));
          const catCartonHT =
            item.catalogCartonPriceHT ||
            (prodRef
              ? getCategoryCartonSellPriceHT(prodRef, activeInvoicePriceCategory, defaultVat)
              : Number((catCartonTTC / (1 + item.vatRate / 100)).toFixed(3)));
          const effCartonTTC = Number((catCartonTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effCartonTTC * desiredCartons).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / newQtyPieces) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catCartonTTC * desiredCartons - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            quantity: newQtyPieces,
            saleUnit: 'CARTON',
            packCount: desiredCartons,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogCartonPriceHT: catCartonHT,
            catalogCartonUnitPriceTTC: catCartonTTC,
          };
        } else {
          const defaultVat = config.taxRateDefault || 19;
          const catPieceTTC =
            item.catalogUnitPriceTTC ||
            (prodRef
              ? getCategoryPieceSellPriceTTC(prodRef, activeInvoicePriceCategory, defaultVat)
              : Number((item.unitPriceHT * (1 + item.vatRate / 100)).toFixed(3)));
          const catPieceHT =
            item.catalogPriceHT ||
            (prodRef
              ? getCategoryPieceSellPriceHT(prodRef, activeInvoicePriceCategory, defaultVat)
              : item.unitPriceHT);
          const effPieceTTC = Number((catPieceTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effPieceTTC * item.quantity).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catPieceTTC * item.quantity - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            saleUnit: 'PIECE',
            packCount: undefined,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogPriceHT: catPieceHT,
            catalogUnitPriceTTC: catPieceTTC,
          };
        }
      })
    );
  };

  // Modification directe du montant unitaire TTC (Pièce ou Carton selon l'unité) avec calcul automatique de la remise
  const handleUpdateItemUnitPriceTTC = (productId: string, newUnitPriceTTC: number) => {
    if (!canChangeInvoicePrice) return;
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeUnitPriceTTC = Math.max(0, newUnitPriceTTC);
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        // Remise calculée automatiquement par rapport au prix catalogue (pièce ou carton)
        let discountPercent = 0;
        if (baseCatalogDisplayTTC > 0 && safeUnitPriceTTC < baseCatalogDisplayTTC) {
          discountPercent = Number((((baseCatalogDisplayTTC - safeUnitPriceTTC) / baseCatalogDisplayTTC) * 100).toFixed(2));
        }

        const totalTTC = Number((safeUnitPriceTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  // Modification directe du montant total TTC de la ligne avec calcul automatique de la remise
  const handleUpdateItemTotalTTC = (productId: string, newTotalTTC: number) => {
    if (!canChangeInvoicePrice) return;
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeTotalTTC = Math.max(0, newTotalTTC);
        const prodRef = products.find((p) => p.id === item.productId);
        const safeQty = Math.max(1, item.quantity);
        const unitPieceTTC = safeTotalTTC / safeQty;
        const grossLine = getOrderItemGrossLineTTC(item, prodRef);

        let discountPercent = 0;
        if (grossLine > 0 && safeTotalTTC < grossLine) {
          discountPercent = Number((((grossLine - safeTotalTTC) / grossLine) * 100).toFixed(2));
        }

        const unitPriceHT = Number((unitPieceTTC / (1 + item.vatRate / 100)).toFixed(3));
        const totalHT = Number((safeTotalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((grossLine - safeTotalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC: safeTotalTTC,
        };
      })
    );
  };

  // Modification directe du pourcentage de remise avec recalcul automatique du TTC
  const handleUpdateItemDiscount = (productId: string, discount: number) => {
    if (!canApplyInvoiceDiscount) return;
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeDiscount = Math.max(0, Math.min(100, discount));
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        const unitDisplayTTC = Number((baseCatalogDisplayTTC * (1 - safeDiscount / 100)).toFixed(3));
        const totalTTC = Number((unitDisplayTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = safeDiscount > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          discountPercent: safeDiscount,
          discountAmount,
          unitPriceHT,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  // Modification de la quantité (en pièces ou en cartons selon l'unité choisie)
  const handleUpdateItemQty = (productId: string, displayQty: number) => {
    if (displayQty <= 0) {
      handleRemoveItem(productId);
      return;
    }
    const safeDisplayQty = Math.floor(displayQty);
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const ppc = saleUnit === 'CARTON' ? getPiecesPerCarton(prodRef, item) : 1;
        const safePieces = saleUnit === 'CARTON' ? safeDisplayQty * ppc : safeDisplayQty;
        const prevDisplayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const currentUnitDisplayTTC = Number((item.totalTTC / Math.max(1, prevDisplayQty)).toFixed(3));
        const totalTTC = Number((currentUnitDisplayTTC * safeDisplayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, safePieces)) / (1 + item.vatRate / 100)).toFixed(3));
        const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
        const rawDiff = hasLineDiscount ? Math.max(0, Number((baseCatalogDisplayTTC * safeDisplayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return {
          ...item,
          quantity: safePieces,
          packCount: saleUnit === 'CARTON' ? safeDisplayQty : undefined,
          unitPriceHT,
          totalHT,
          totalTTC,
          discountAmount,
        };
      })
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCartItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  // --- Handlers pour l'édition d'une facture existante (viewingInvoice) ---
  const handleStartEditExistingInvoice = () => {
    if (!viewingInvoice || !canEditInvoice) return;
    const invClientCat = clients.find((c) => c.id === viewingInvoice.clientId)?.priceCategory;
    const defaultVat = config.taxRateDefault || 19;
    const initialized: OrderItem[] = viewingInvoice.items.map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      const catalogPriceHT =
        it.catalogPriceHT ||
        (prod ? getCategoryPieceSellPriceHT(prod, invClientCat, defaultVat) : it.unitPriceHT);
      const catalogUnitPriceTTC =
        it.catalogUnitPriceTTC || Number((catalogPriceHT * (1 + it.vatRate / 100)).toFixed(3));
      const ppc = hasProductColisage(prod) ? getPiecesPerCarton(prod, it) : it.piecesPerCarton;
      const catalogCartonPriceHT =
        it.catalogCartonPriceHT ||
        (prod && hasProductColisage(prod)
          ? getCategoryCartonSellPriceHT(prod, invClientCat, defaultVat)
          : undefined);
      const catalogCartonUnitPriceTTC =
        it.catalogCartonUnitPriceTTC ||
        (prod && hasProductColisage(prod)
          ? getCategoryCartonSellPriceTTC(prod, invClientCat, defaultVat)
          : undefined);
      const nextItem: OrderItem = {
        ...it,
        piecesPerCarton: ppc,
        catalogPriceHT,
        catalogUnitPriceTTC,
        catalogCartonPriceHT,
        catalogCartonUnitPriceTTC,
      };
      const hasLineDiscount = (it.discountPercent || 0) > 0 || (it.discountAmount || 0) > 0.005;
      const grossLine = hasLineDiscount ? getOrderItemGrossLineTTC(nextItem, prod) : it.totalTTC;
      const rawDiscount = hasLineDiscount
        ? (it.discountAmount ?? Math.max(0, Number((grossLine - it.totalTTC).toFixed(3))))
        : 0;
      const discountAmount = rawDiscount > 0.005 ? rawDiscount : 0;
      return {
        ...nextItem,
        discountAmount,
      };
    });
    setEditedInvoiceItems(initialized);
    setEditedInvoiceGlobalDiscount(viewingInvoice.globalDiscountAmount || 0);
    setEditedTimbreFiscal(viewingInvoice.timbreFiscal ?? 0);
    const invDepotObj = depots.find((d) => d.id === viewingInvoice.depotId);
    setEditedDriverName(viewingInvoice.driverName || invDepotObj?.driverName || '');
    setEditedVehiclePlate(viewingInvoice.vehiclePlate || invDepotObj?.vehiclePlate || '');
    setEditedInvoiceDate(getLocalDateInputValue(viewingInvoice.date));
    setIsEditingExistingInvoice(true);
  };

  const handleChangeEditedItemSaleUnit = (productId: string, targetUnit: SaleUnitType) => {
    const prodRef = products.find((p) => p.id === productId);
    const existing = editedInvoiceItems.find((i) => i.productId === productId);
    if (!existing) return;
    const ppc = getPiecesPerCarton(prodRef, existing);
    if (ppc <= 1 || getItemSaleUnit(existing) === targetUnit) return;

    setEditedInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        if (targetUnit === 'CARTON') {
          const desiredCartons = Math.max(1, Math.round(item.quantity / ppc));
          const newQtyPieces = desiredCartons * ppc;
          const invClientCat = clients.find((c) => c.id === viewingInvoice?.clientId)?.priceCategory;
          const defaultVat = config.taxRateDefault || 19;
          const catCartonTTC =
            item.catalogCartonUnitPriceTTC ||
            (prodRef && (hasProductColisage(prodRef) || isProductUnitCarton(prodRef))
              ? getCategoryCartonSellPriceTTC(prodRef, invClientCat, defaultVat)
              : undefined) ||
            Number(((item.catalogUnitPriceTTC || item.unitPriceHT * (1 + item.vatRate / 100)) * ppc).toFixed(3));
          const catCartonHT =
            item.catalogCartonPriceHT ||
            (prodRef
              ? getCategoryCartonSellPriceHT(prodRef, invClientCat, defaultVat)
              : Number((catCartonTTC / (1 + item.vatRate / 100)).toFixed(3)));
          const effCartonTTC = Number((catCartonTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effCartonTTC * desiredCartons).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / newQtyPieces) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catCartonTTC * desiredCartons - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            quantity: newQtyPieces,
            saleUnit: 'CARTON',
            packCount: desiredCartons,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogCartonPriceHT: catCartonHT,
            catalogCartonUnitPriceTTC: catCartonTTC,
          };
        } else {
          const invClientCat = clients.find((c) => c.id === viewingInvoice?.clientId)?.priceCategory;
          const defaultVat = config.taxRateDefault || 19;
          const catPieceTTC =
            item.catalogUnitPriceTTC ||
            (prodRef
              ? getCategoryPieceSellPriceTTC(prodRef, invClientCat, defaultVat)
              : Number((item.unitPriceHT * (1 + item.vatRate / 100)).toFixed(3)));
          const catPieceHT =
            item.catalogPriceHT ||
            (prodRef
              ? getCategoryPieceSellPriceHT(prodRef, invClientCat, defaultVat)
              : item.unitPriceHT);
          const effPieceTTC = Number((catPieceTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effPieceTTC * item.quantity).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catPieceTTC * item.quantity - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            saleUnit: 'PIECE',
            packCount: undefined,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogPriceHT: catPieceHT,
            catalogUnitPriceTTC: catPieceTTC,
          };
        }
      })
    );
  };

  const handleUpdateEditedItemUnitPriceTTC = (productId: string, newUnitPriceTTC: number) => {
    if (!canChangeInvoicePrice) return;
    setEditedInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeUnitPriceTTC = Math.max(0, newUnitPriceTTC);
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        let discountPercent = 0;
        if (baseCatalogDisplayTTC > 0 && safeUnitPriceTTC < baseCatalogDisplayTTC) {
          discountPercent = Number((((baseCatalogDisplayTTC - safeUnitPriceTTC) / baseCatalogDisplayTTC) * 100).toFixed(2));
        }

        const totalTTC = Number((safeUnitPriceTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemTotalTTC = (productId: string, newTotalTTC: number) => {
    if (!canChangeInvoicePrice) return;
    setEditedInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeTotalTTC = Math.max(0, newTotalTTC);
        const prodRef = products.find((p) => p.id === item.productId);
        const safeQty = Math.max(1, item.quantity);
        const unitPieceTTC = safeTotalTTC / safeQty;
        const grossLine = getOrderItemGrossLineTTC(item, prodRef);

        let discountPercent = 0;
        if (grossLine > 0 && safeTotalTTC < grossLine) {
          discountPercent = Number((((grossLine - safeTotalTTC) / grossLine) * 100).toFixed(2));
        }

        const unitPriceHT = Number((unitPieceTTC / (1 + item.vatRate / 100)).toFixed(3));
        const totalHT = Number((safeTotalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((grossLine - safeTotalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC: safeTotalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemDiscount = (productId: string, discount: number) => {
    if (!canApplyInvoiceDiscount) return;
    setEditedInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeDiscount = Math.max(0, Math.min(100, discount));
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        const unitDisplayTTC = Number((baseCatalogDisplayTTC * (1 - safeDiscount / 100)).toFixed(3));
        const totalTTC = Number((unitDisplayTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = safeDiscount > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          discountPercent: safeDiscount,
          discountAmount,
          unitPriceHT,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemQty = (productId: string, displayQty: number) => {
    if (displayQty <= 0) return;
    const safeDisplayQty = Math.floor(displayQty);
    setEditedInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const ppc = saleUnit === 'CARTON' ? getPiecesPerCarton(prodRef, item) : 1;
        const safePieces = saleUnit === 'CARTON' ? safeDisplayQty * ppc : safeDisplayQty;
        const prevDisplayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const currentUnitDisplayTTC = Number((item.totalTTC / Math.max(1, prevDisplayQty)).toFixed(3));
        const totalTTC = Number((currentUnitDisplayTTC * safeDisplayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, safePieces)) / (1 + item.vatRate / 100)).toFixed(3));
        const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
        const rawDiff = hasLineDiscount ? Math.max(0, Number((baseCatalogDisplayTTC * safeDisplayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return {
          ...item,
          quantity: safePieces,
          packCount: saleUnit === 'CARTON' ? safeDisplayQty : undefined,
          unitPriceHT,
          totalHT,
          totalTTC,
          discountAmount,
        };
      })
    );
  };

  const handleSaveEditedInvoice = () => {
    if (!canEditInvoice || !viewingInvoice || editedInvoiceItems.length === 0) return;
    const newRemaining = Math.max(0, Number((editedTotalTTC - viewingInvoice.paidAmount).toFixed(3)));
    const newStatus: InvoiceStatus = newRemaining <= 0.005 ? 'PAID' : (viewingInvoice.paidAmount > 0 ? 'PARTIAL' : 'UNPAID');
    const isDateModifiedBySuperAdmin =
      isSuperAdmin &&
      Boolean(editedInvoiceDate) &&
      getLocalDateInputValue(viewingInvoice.date) !== editedInvoiceDate;
    const nextInvoiceDate = isDateModifiedBySuperAdmin
      ? resolveDateInputToIso(editedInvoiceDate)
      : viewingInvoice.date;
    const nextDueDate = isDateModifiedBySuperAdmin
      ? new Date(new Date(nextInvoiceDate).getTime() + 30 * 24 * 3600 * 1000).toISOString()
      : viewingInvoice.dueDate;

    const updated: Invoice = {
      ...viewingInvoice,
      date: nextInvoiceDate,
      dueDate: nextDueDate,
      items: editedInvoiceItems,
      totalBrutTTC: editedTotalBrutTTC,
      totalBrutHT: editedTotalBrutHT,
      discountAmount: editedTotalDiscount,
      globalDiscountAmount: editedInvoiceGlobalDiscount,
      totalHT: editedTotalHT,
      totalVAT: editedTotalVAT,
      timbreFiscal: editedTimbreFiscal,
      totalTTC: editedTotalTTC,
      remainingAmount: newRemaining,
      status: newStatus,
      driverName: editedDriverName.trim() || undefined,
      vehiclePlate: editedVehiclePlate.trim().toUpperCase() || undefined,
    };

    updateInvoice(updated);
    setViewingInvoice(updated);
    setIsEditingExistingInvoice(false);
  };

  const handleCreateDirectInvoice = () => {
    if (!canCreateInvoice || cartItems.length === 0) return;
    let targetClientId = selectedClientId;
    let targetClientName = '';
    let targetClientMF: string | undefined = undefined;

    if (clients.length === 0 || !targetClientId) {
      const name = directClientName.trim() || 'Client Vente Directe';
      const mfClean = directClientMF.trim() || undefined;
      const cleanCategory = normalizePriceCategoryName(directClientPriceCategory) || undefined;
      const created = saveClient({
        code: `CLI-${Date.now().toString().slice(-4)}`,
        name,
        company: name,
        matriculeFiscal: mfClean,
        phone: '06 00 00 00 00',
        address: 'Magasin',
        city: 'Local',
        priceCategory: cleanCategory,
        creditLimit: 1000,
      });
      targetClientId = created.id;
      targetClientName = created.name;
      targetClientMF = created.matriculeFiscal;
    } else {
      const found = clients.find((c) => c.id === targetClientId);
      targetClientName = found ? found.company || found.name : 'Client';
      targetClientMF = found?.matriculeFiscal?.trim() || undefined;
    }

    const targetDepot = depots.find((d) => d.id === targetInvoiceDepotId) || activeDepot;
    const resolvedDateIso = isSuperAdmin
      ? resolveDateInputToIso(invoiceDate)
      : new Date().toISOString();

    const newInv = createInvoice({
      clientId: targetClientId,
      clientName: targetClientName,
      clientMF: targetClientMF,
      date: isSuperAdmin ? resolvedDateIso : undefined,
      dueDate: new Date(new Date(resolvedDateIso).getTime() + 30 * 24 * 3600 * 1000).toISOString(),
      items: cartItems,
      totalBrutTTC,
      totalBrutHT,
      discountAmount: totalDiscount,
      globalDiscountAmount: invoiceGlobalDiscount,
      totalHT,
      totalVAT,
      timbreFiscal,
      totalTTC,
      deductStock: deductStockOnInvoice,
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      depotOrderPrefix: targetDepot.orderPrefix,
      driverName: invoiceDriverName.trim() || targetDepot.driverName?.trim() || undefined,
      vehiclePlate:
        invoiceVehiclePlate.trim().toUpperCase() ||
        targetDepot.vehiclePlate?.trim().toUpperCase() ||
        undefined,
      notes: invoiceNotes || 'Facturation directe comptoir',
    });

    if (isSuperAdmin && invoiceDate && invoiceDate !== todayStr) {
      setSelectedDate(invoiceDate);
      setDateScope('DATE');
    }

    setIsCreatingInvoice(false);
    setCartItems([]);
    setInvoiceNotes('');
    setInvoiceDate(getLocalDateInputValue());
    setInvoiceGlobalDiscount(0);
    setApplyTimbre((config.defaultTimbreFiscal ?? 1) > 0);
    setDeductStockOnInvoice(config.invoiceDeductStock ?? false);
    setDirectClientName('');
    setDirectClientMF('');
    setDirectClientPriceCategory('');
    setNewInvoiceClientCatInput('');
    setViewingInvoice(newInv);
  };

  const getStatusBadge = (status: InvoiceStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
            <CheckCircle2 size={10} /> Soldée
          </span>
        );
      case 'PARTIAL':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1">
            <Clock size={10} /> Acompte versé
          </span>
        );
      case 'UNPAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 flex items-center gap-1">
            <AlertCircle size={10} /> Non Payée
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-rose-400 border border-rose-800/80 flex items-center gap-1 font-bold">
            <Ban size={10} /> Annulée
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={
        isListExpanded
          ? 'fixed inset-0 z-40 flex flex-col min-h-0 bg-slate-950 text-slate-100'
          : 'flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100'
      }
    >
      {/* Expanded Full-Screen Top Header */}
      {isListExpanded && (
        <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-amber-500/40 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <Receipt size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>Liste Agrandie des Factures</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black">
                  {filteredInvoices.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {printDateLabel} · {!isSuperAdmin ? activeDepot.name : (config.companyName || 'Ste Zitouni Frères')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsListExpanded(false)}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer transition-colors"
            title="Revenir à l'affichage normal"
          >
            <Minimize2 size={14} />
            <span>Réduire</span>
          </button>
        </div>
      )}

      {/* Financial KPIs Banner (full cards when filters open, single compact summary line when collapsed) */}
      {canViewInvoiceStats && (showFiltersPanel ? (
        <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-900 border-b border-slate-800 text-center shrink-0">
          <div className="px-1.5 py-1 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider flex items-center justify-center gap-1 leading-tight">
              <span>Facturé TTC</span>
              {scopeDateBadge && <span className="text-[9px] text-amber-400 font-bold">{scopeDateBadge}</span>}
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-white tabular-nums truncate mt-0.5 leading-tight">
              {formatCurrency(totalInvoicedTTC)}
            </div>
            <div className="text-[9px] text-sky-300 font-mono truncate leading-tight">
              CA HT : {formatCurrency(totalInvoicedHT)}
            </div>
          </div>
          <div className="px-1.5 py-1 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider flex items-center justify-center gap-1 leading-tight">
              <span>Encaissé</span>
              {scopeDateBadge && <span className="text-[9px] text-emerald-400 font-bold">{scopeDateBadge}</span>}
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-emerald-400 tabular-nums truncate mt-0.5 leading-tight">
              {formatCurrency(totalPaid)}
            </div>
          </div>
          <div className="px-1.5 py-1 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider flex items-center justify-center gap-1 leading-tight">
              <span>Reste Dû</span>
              {scopeDateBadge && <span className="text-[9px] text-rose-400 font-bold">{scopeDateBadge}</span>}
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-rose-400 tabular-nums truncate mt-0.5 leading-tight">
              {formatCurrency(totalRemaining)}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-900 border-b border-slate-800 text-[10px] shrink-0 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2.5 shrink-0 font-mono">
            <span className="text-slate-300">
              TTC: <strong className="text-white">{formatCurrency(totalInvoicedTTC)}</strong>
            </span>
            <span className="text-emerald-300">
              Enc.: <strong className="text-emerald-400">{formatCurrency(totalPaid)}</strong>
            </span>
            <span className="text-rose-300">
              Reste: <strong className="text-rose-400">{formatCurrency(totalRemaining)}</strong>
            </span>
          </div>
          <span className="text-amber-400 font-bold shrink-0">
            {filteredInvoices.length} facture(s)
          </span>
        </div>
      ))}

      {/* Toolbar & Filters */}
      <div className="p-1.5 space-y-1.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Recherche n° facture, client..."
              className="w-full bg-slate-950 text-slate-100 pl-8 pr-6 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                title="Effacer la recherche"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {onOpenDetailedInvoices && (
            <button
              onClick={onOpenDetailedInvoices}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-blue-300 border border-blue-500/30 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="Consulter et imprimer l'état détaillé complet de toutes les factures"
            >
              <FileText size={14} className="text-blue-400" />
              <span className="hidden sm:inline">État Détaillé</span>
            </button>
          )}
          {onOpenCreditsModal && (
            <button
              onClick={() => onOpenCreditsModal()}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="Consulter l'état des crédits et créances clients (global ou par client)"
            >
              <CreditCard size={14} className="text-rose-400" />
              <span className="hidden sm:inline">Crédits Clients</span>
            </button>
          )}
          {onOpenMarginReport && (
            <button
              onClick={onOpenMarginReport}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="Consulter l'état de marge par date et par mois"
            >
              <TrendingUp size={14} className="text-emerald-400" />
              <span className="hidden sm:inline">Marge</span>
            </button>
          )}
          {canPrintInvoice && (
            <button
              onClick={() =>
                onOpenPrintReceipt({
                  type: 'INVOICES_JOURNAL',
                  item: {
                    invoices: activeNonCancelledInvoices,
                    date: printDateIso,
                    dateLabel: printDateLabel,
                  },
                })
              }
              disabled={activeNonCancelledInvoices.length === 0}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 border border-amber-500/30 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title={`Imprimer le journal des factures (${printDateLabel}) sur rouleau thermique continu 80mm`}
            >
              <Printer size={14} className="text-amber-400" />
              <span className="hidden sm:inline">Journal 80mm</span>
            </button>
          )}
          {canCreateInvoice && (
            <button
              onClick={() => {
                setCartItems([]);
                setInvoiceNotes('');
                setInvoiceDate(getLocalDateInputValue());
                setApplyTimbre((config.defaultTimbreFiscal ?? 1) > 0);
                setIsCreatingInvoice(true);
              }}
              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span className="hidden xs:inline">Facture Directe</span>
              <span className="xs:hidden">Facture</span>
            </button>
          )}
          {/* List display density toggle (Cartes vs Compact) */}
          <button
            type="button"
            onClick={() => setListViewMode((prev) => (prev === 'cards' ? 'compact' : 'cards'))}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-bold shrink-0 transition-colors cursor-pointer ${
              listViewMode === 'compact'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
            title={
              listViewMode === 'compact'
                ? 'Passer à la vue cartes détaillées'
                : 'Passer à la vue liste compacte (plus de factures visibles)'
            }
          >
            {listViewMode === 'compact' ? <LayoutGrid size={14} /> : <List size={14} />}
          </button>
          {/* Toggle collapse filters/KPIs to enlarge list height */}
          <button
            type="button"
            onClick={() => setShowFiltersPanel((prev) => !prev)}
            className="px-1.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg flex items-center shrink-0 transition-colors cursor-pointer"
            title={showFiltersPanel ? 'Masquer filtres & totaux pour agrandir la liste' : 'Afficher filtres & totaux'}
          >
            {showFiltersPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {/* Expand/Collapse Full-Screen List Button */}
          <button
            type="button"
            onClick={() => setIsListExpanded((prev) => !prev)}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-extrabold shrink-0 transition-colors cursor-pointer shadow-sm ${
              isListExpanded
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/50'
            }`}
            title={isListExpanded ? 'Réduire la liste des factures' : 'Agrandir la liste des factures en plein écran'}
          >
            {isListExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden sm:inline">{isListExpanded ? 'Réduire' : 'Agrandir'}</span>
          </button>
        </div>

        {showFiltersPanel && (
          <>
            {/* Date Scope Selector & Consultation Title */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <Receipt size={13} className="text-amber-400" />
                <span className="text-[11px] font-black text-white uppercase tracking-wider">
                  {isSelectedToday
                    ? 'Factures du Jour'
                    : isSelectedYesterday
                    ? 'Factures Hier'
                    : dateScope === 'DATE'
                    ? `Factures du ${formatLocalDateInputLabel(selectedDate)}`
                    : 'Toutes les Factures'}
                </span>
                <span className="text-[10px] font-mono font-bold text-amber-400 bg-slate-950 px-1.5 py-0.2 rounded border border-slate-800">
                  {filteredInvoices.length}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayStr);
                    setDateScope('TODAY');
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    isSelectedToday
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Aujourd'hui ({todayInvoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(yesterdayStr);
                    setDateScope('DATE');
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    isSelectedYesterday
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Hier ({yesterdayInvoices.length})
                </button>
                <div className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border ${
                  dateScope === 'DATE' && !isSelectedToday && !isSelectedYesterday
                    ? 'bg-amber-500/20 border-amber-500'
                    : 'bg-slate-900 border-slate-700'
                }`}>
                  <Calendar size={11} className="text-amber-400 shrink-0" />
                  <input
                    type="date"
                    value={selectedDate}
                    max={todayStr}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedDate(e.target.value);
                        setDateScope(e.target.value === todayStr ? 'TODAY' : 'DATE');
                      }
                    }}
                    className="bg-transparent text-[11px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                    title="Choisir une date précise"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setDateScope('ALL')}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    dateScope === 'ALL'
                      ? 'bg-slate-700 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Toutes ({scopedInvoices.length})
                </button>
              </div>
            </div>

            {/* Status filters */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs scrollbar-none">
              {['ALL', 'UNPAID', 'PARTIAL', 'PAID', 'CANCELLED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    filterStatus === st
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st === 'ALL'
                    ? 'Tous statuts'
                    : st === 'UNPAID'
                    ? 'Non Payées'
                    : st === 'PARTIAL'
                    ? 'Partiellement Payées'
                    : st === 'PAID'
                    ? 'Soldées'
                    : 'Annulées'}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Invoices List */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto ${
          isListExpanded
            ? listViewMode === 'compact'
              ? 'p-2.5 sm:p-3 space-y-1.5'
              : 'p-2.5 sm:p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 content-start'
            : listViewMode === 'compact'
            ? 'p-1.5 space-y-1.5'
            : 'p-2 space-y-2'
        }`}
      >
        {filteredInvoices.length === 0 ? (
          <div className="col-span-full text-center py-10 px-4 bg-slate-900/60 rounded-xl border border-slate-800/80 m-2">
            <Receipt size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
            <p className="text-sm font-semibold text-slate-200">
              {dateScope === 'TODAY'
                ? "Aucune facture enregistrée aujourd'hui."
                : dateScope === 'DATE'
                ? `Aucune facture enregistrée le ${formatLocalDateInputLabel(selectedDate)}.`
                : 'Aucune facture enregistrée.'}
            </p>
            {dateScope !== 'ALL' && scopedInvoices.length > 0 ? (
              <div className="mt-2 text-xs text-slate-400">
                <p>L'historique complet ({scopedInvoices.length} factures antérieures) reste bien sauvegardé.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={() => setDateScope('ALL')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-lg"
                  >
                    Consulter tout l'historique
                  </button>
                  {canCreateInvoice && (
                    <button
                      onClick={() => {
                        setCartItems([]);
                        setInvoiceNotes('');
                        setInvoiceDate(getLocalDateInputValue());
                        setIsCreatingInvoice(true);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg"
                    >
                      + Facture Directe
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-1">
                Générez des factures depuis les commandes ou avec le bouton "Facture Directe".
              </p>
            )}
          </div>
        ) : listViewMode === 'compact' ? (
          visibleInvoices.map((inv) => (
            <div
              key={inv.id}
              onClick={() => {
                setIsEditingExistingInvoice(false);
                setViewingInvoice(inv);
              }}
              className={`bg-slate-900 border rounded-lg px-2.5 py-2 cursor-pointer transition-all shadow-sm flex items-center justify-between gap-2 ${
                inv.status === 'CANCELLED'
                  ? 'border-rose-900/50 opacity-75'
                  : 'border-slate-800 hover:border-amber-500/40'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`font-mono font-bold text-xs ${inv.status === 'CANCELLED' ? 'text-rose-400 line-through' : 'text-amber-400'}`}>
                    {inv.invoiceNumber}
                  </span>
                  {getStatusBadge(inv.status)}
                  {inv.depotName && (
                    <span className="text-[9px] px-1 py-0.2 rounded bg-slate-950 text-amber-300 font-mono border border-slate-800">
                      {inv.depotName}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-400 font-mono">
                    · {formatDateShort(inv.date)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-white truncate mt-0.5">
                  {inv.clientName}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className={`text-xs sm:text-sm font-black tabular-nums ${inv.status === 'CANCELLED' ? 'text-rose-400 line-through' : 'text-white'}`}>
                    {formatCurrency(inv.totalTTC)}
                  </div>
                  {inv.status !== 'CANCELLED' && (
                    <div className={`text-[10px] font-bold tabular-nums ${inv.remainingAmount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {inv.remainingAmount > 0 ? `Reste: ${formatCurrency(inv.remainingAmount)}` : 'Soldée ✓'}
                    </div>
                  )}
                </div>

                {inv.status !== 'PAID' && inv.status !== 'CANCELLED' && onOpenPaymentForInvoice && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPaymentForInvoice(inv);
                    }}
                    className="px-2 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 shadow-sm active:scale-95 transition-all cursor-pointer"
                    title={`Encaisser ${formatCurrency(inv.remainingAmount)}`}
                  >
                    <CreditCard size={12} />
                    <span className="hidden sm:inline">Encaisser</span>
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          visibleInvoices.map((inv) => (
            <div
              key={inv.id}
              onClick={() => {
                setIsEditingExistingInvoice(false);
                setViewingInvoice(inv);
              }}
              className={`bg-slate-900 border rounded-xl p-2.5 cursor-pointer transition-all shadow-sm space-y-2 ${
                inv.status === 'CANCELLED'
                  ? 'border-rose-900/50 opacity-75'
                  : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`font-mono font-bold text-xs ${inv.status === 'CANCELLED' ? 'text-rose-400 line-through' : 'text-amber-400'}`}>
                      {inv.invoiceNumber}
                    </span>
                    {getStatusBadge(inv.status)}
                    {inv.depotName && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 font-mono border border-slate-800">
                        {inv.depotName}
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs font-semibold text-white mt-1 truncate">
                    {inv.clientName}
                  </h4>
                  <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>Émise le {formatDateShort(inv.date)}</span>
                    {inv.orderNumber && (
                      <span className="font-mono text-amber-300 font-semibold bg-slate-950 px-1 py-0.2 rounded border border-slate-800">
                        Réf. Commande : {inv.orderNumber}
                      </span>
                    )}
                    {inv.cancelledLines && inv.cancelledLines.length > 0 && (
                      <span className="text-[9px] text-rose-300 bg-rose-950/70 px-1.5 py-0.5 rounded border border-rose-800/60">
                        {inv.cancelledLines.length} ligne(s) annulée(s)
                      </span>
                    )}
                  </div>
                </div>

                {/* Primary Financial Display: Facture TTC & Encaissé */}
                <div className="text-right shrink-0 bg-slate-950/80 p-1.5 rounded-lg border border-slate-800 min-w-[120px]">
                  <div className="text-[9px] text-amber-400 font-bold uppercase tracking-wider">
                    {inv.status === 'CANCELLED' ? 'Annulée' : 'Facture TTC'}
                  </div>
                  <div className={`text-sm sm:text-base font-black tabular-nums ${inv.status === 'CANCELLED' ? 'text-rose-400 line-through' : 'text-white'}`}>
                    {formatCurrency(inv.totalTTC)}
                  </div>
                  <div className="mt-0.5 pt-0.5 border-t border-slate-800/80 flex flex-col items-end gap-0.5">
                    <div className="text-[10px] text-emerald-400 font-semibold tabular-nums">
                      Encaissé: {formatCurrency(inv.paidAmount)}
                    </div>
                    {inv.status === 'CANCELLED' ? (
                      <div className="text-[9px] text-rose-400 font-semibold">
                        Stock / Solde annulés
                      </div>
                    ) : inv.remainingAmount > 0 ? (
                      <div className="text-[10px] text-rose-400 font-bold tabular-nums">
                        Reste: {formatCurrency(inv.remainingAmount)}
                      </div>
                    ) : (
                      <div className="text-[9px] text-emerald-400 font-medium">
                        Intégralement réglée
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick settlement action strip */}
              <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-xs gap-2">
                <span className="text-[10px] text-slate-400 truncate">
                  {inv.status === 'CANCELLED'
                    ? `Motif : ${inv.cancelReason || 'Annulée'}`
                    : `Échéance: ${formatDateShort(inv.dueDate)}`}
                </span>
                {inv.status === 'CANCELLED' ? (
                  <span className="text-rose-400 text-xs font-bold flex items-center gap-1 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-800/60">
                    <Ban size={12} /> Facture Annulée
                  </span>
                ) : inv.status !== 'PAID' && onOpenPaymentForInvoice ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPaymentForInvoice(inv);
                    }}
                    className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                  >
                    <CreditCard size={13} />
                    <span>Encaisser {formatCurrency(inv.remainingAmount)}</span>
                  </button>
                ) : inv.status !== 'PAID' ? (
                  <span className="text-amber-400 text-xs font-semibold">
                    Reste : {formatCurrency(inv.remainingAmount)}
                  </span>
                ) : (
                  <span className="text-emerald-400 text-xs font-bold flex items-center gap-1 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/60">
                    <CheckCircle2 size={12} /> Soldée ✓
                  </span>
                )}
              </div>
            </div>
          ))
        )}
        {filteredInvoices.length > visibleInvoices.length && (
          <div className="pt-2 pb-1 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setDisplayLimit((prev) => prev + 80)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Afficher plus ({visibleInvoices.length} / {filteredInvoices.length})
            </button>
            <button
              type="button"
              onClick={() => setDisplayLimit(filteredInvoices.length)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold rounded-xl border border-slate-800 cursor-pointer"
            >
              Tout afficher
            </button>
          </div>
        )}
      </div>

      {/* INVOICE DETAILS MODAL */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <Receipt size={17} className="text-amber-400" />
                <span className="font-mono text-xs font-bold text-white uppercase tracking-wider">
                  Facture {viewingInvoice.invoiceNumber}
                </span>
                {getStatusBadge(viewingInvoice.status)}
              </div>
              <button
                onClick={() => setViewingInvoice(null)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* En-tête officiel de l'entreprise */}
              <div className="p-3 bg-slate-950 rounded-xl border border-amber-500/30 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="text-[10px] text-amber-400 font-bold uppercase tracking-wider">
                    Émetteur de la facture
                  </div>
                  <div className="text-sm font-black text-white mt-0.5 tracking-tight">
                    {config.companyName || 'Ste Zitouni Frères de commerce'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 mt-1">
                    MF : <span className="font-bold text-amber-300">{config.companyMF || '1854487SPM000'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Tél : <span className="text-slate-200 font-medium">{config.companyPhone || '98405183 / 98231795'}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 font-semibold inline-block">
                    Facture Officielle
                  </span>
                  <div className="text-[10px] text-slate-500 font-mono mt-1">
                    Opérateur: {viewingInvoice.operator}
                  </div>
                </div>
              </div>

              {/* Client & Date Block */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 text-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-[10px] text-slate-400">Client Facturé:</div>
                    <div className="font-bold text-white text-sm">{viewingInvoice.clientName}</div>
                    {(() => {
                      const invClient = clients.find((c) => c.id === viewingInvoice.clientId);
                      const resolvedMF = viewingInvoice.clientMF || invClient?.matriculeFiscal;
                      return (
                        <>
                          {resolvedMF && (
                            <div className="text-[11px] font-mono text-amber-300 font-bold mt-0.5">
                              MF : {resolvedMF}
                            </div>
                          )}
                          {invClient?.priceCategory && (
                            <div className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold mt-1">
                              <Tag size={10} />
                              <span>Catégorie Tarif : {invClient.priceCategory}</span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    {viewingInvoice.clientAddress && (
                      <div className="text-slate-400">{viewingInvoice.clientAddress}</div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400">Date d'émission:</div>
                    <div className="font-mono text-slate-200">{formatDate(viewingInvoice.date)}</div>
                    <div className="text-[10px] text-slate-400 mt-1">Échéance de paiement:</div>
                    <div className="font-mono text-amber-400 font-semibold">
                      {formatDateShort(viewingInvoice.dueDate)}
                    </div>
                  </div>
                </div>

                {(() => {
                  const invDepotObj = depots.find((d) => d.id === viewingInvoice.depotId);
                  const resolvedDriver =
                    viewingInvoice.driverName?.trim() || invDepotObj?.driverName?.trim() || '';
                  const resolvedPlate =
                    viewingInvoice.vehiclePlate?.trim() || invDepotObj?.vehiclePlate?.trim() || '';
                  if (
                    !viewingInvoice.depotName &&
                    !viewingInvoice.orderNumber &&
                    !resolvedDriver &&
                    !resolvedPlate
                  ) {
                    return null;
                  }
                  return (
                    <div className="pt-2 mt-2 border-t border-slate-800/80 space-y-1 text-[11px]">
                      {(viewingInvoice.depotName || viewingInvoice.orderNumber) && (
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          {viewingInvoice.depotName && (
                            <div>
                              <span className="text-slate-400">Dépôt d&apos;origine : </span>
                              <strong className="text-amber-300 font-bold">{viewingInvoice.depotName}</strong>
                            </div>
                          )}
                          {viewingInvoice.orderNumber && (
                            <div>
                              <span className="text-slate-400">Réf. Commande : </span>
                              <span className="font-mono text-amber-300 font-bold bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                                {viewingInvoice.orderNumber}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                      {(resolvedDriver || resolvedPlate) && (
                        <div className="flex items-center justify-between flex-wrap gap-2 text-[11px]">
                          {resolvedDriver && (
                            <div className="flex items-center gap-1 text-sky-300">
                              <User size={11} />
                              <span className="text-slate-400">Chauffeur :</span>
                              <strong className="font-bold text-white">{resolvedDriver}</strong>
                            </div>
                          )}
                          {resolvedPlate && (
                            <div className="flex items-center gap-1 text-amber-300 font-mono">
                              <Truck size={11} />
                              <span className="text-slate-400 font-sans">Matricule :</span>
                              <strong className="font-bold text-amber-300">{resolvedPlate}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Bannière si facture annulée */}
              {viewingInvoice.status === 'CANCELLED' && (
                <div className="p-3 bg-rose-950/70 border border-rose-700/80 rounded-xl text-xs space-y-1">
                  <div className="flex items-center justify-between font-black text-rose-300 uppercase">
                    <span className="flex items-center gap-1.5">
                      <Ban size={15} /> FACTURE ANNULÉE
                    </span>
                    {viewingInvoice.cancelledAt && (
                      <span className="text-[10px] font-mono text-rose-200">
                        {formatDate(viewingInvoice.cancelledAt)}
                      </span>
                    )}
                  </div>
                  <div className="text-rose-200 text-[11px]">
                    Motif : <strong>{viewingInvoice.cancelReason || 'Annulation facture'}</strong>
                    {viewingInvoice.cancelledBy && ` · Par : ${viewingInvoice.cancelledBy}`}
                  </div>
                </div>
              )}

              {/* Items Breakdown with optional live TTC and discount editor */}
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
                  <div className="text-xs font-bold text-slate-300">Lignes de Facture</div>
                  {canEditInvoice && viewingInvoice.status !== 'PAID' && viewingInvoice.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingExistingInvoice) {
                          setIsEditingExistingInvoice(false);
                        } else {
                          handleStartEditExistingInvoice();
                        }
                      }}
                      className="text-[11px] font-bold px-2 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 flex items-center gap-1.5 transition-colors"
                    >
                      <Edit3 size={12} />
                      <span>
                        {isEditingExistingInvoice
                          ? 'Fermer édition'
                          : isSuperAdmin
                          ? 'Modifier Facture / Date'
                          : 'Modifier TTC / Remises'}
                      </span>
                    </button>
                  )}
                </div>

                {isEditingExistingInvoice ? (
                  <div className="space-y-2.5 bg-slate-950 p-2.5 rounded-xl border border-amber-500/30">
                    <div className="text-[11px] text-amber-400 font-semibold flex items-center gap-1">
                      <Tag size={12} />
                      <span>Modifiez le montant TTC : la remise se calcule automatiquement</span>
                    </div>

                    {isSuperAdmin && (
                      <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                          <Calendar size={12} className="text-amber-400" />
                          <span>Date de la Facture :</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={editedInvoiceDate}
                            max={todayStr}
                            onChange={(e) => {
                              if (e.target.value) setEditedInvoiceDate(e.target.value);
                            }}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                          />
                          {editedInvoiceDate !== todayStr && (
                            <button
                              type="button"
                              onClick={() => setEditedInvoiceDate(todayStr)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 border border-slate-700 cursor-pointer"
                            >
                              Aujourd&apos;hui
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {editedInvoiceItems.map((item) => {
                      const prodRef = findProductForOrderItem(products, item);
                      const canColisage = hasProductColisage(prodRef) || (item.piecesPerCarton || 0) > 1;
                      const saleUnit = getItemSaleUnit(item, prodRef);
                      const displayQty = getItemDisplayQty(item, prodRef);
                      const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
                      const currentUnitTTC = Number((item.totalTTC / Math.max(1, displayQty)).toFixed(3));
                      const hasDiscount = item.discountPercent > 0;

                      return (
                        <div
                          key={item.productId}
                          className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 space-y-1.5 text-xs"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <div className="font-semibold text-white truncate">{item.productName}</div>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Réf: {item.productCode} · Réf. Catalogue: {formatCurrency(baseCatalogDisplayTTC)} TTC
                                {saleUnit === 'CARTON' ? '/ctn' : ''}
                              </div>
                            </div>
                          </div>

                          {canColisage && (
                            <div className="flex items-center justify-between gap-2 bg-slate-950/80 px-2 py-1 rounded-lg border border-slate-800">
                              <span className="text-[10px] text-sky-300 font-semibold">
                                Unité de vente :
                              </span>
                              <div className="flex bg-slate-900 p-0.5 rounded-md border border-slate-700">
                                <button
                                  type="button"
                                  onClick={() => handleChangeEditedItemSaleUnit(item.productId, 'PIECE')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                    saleUnit === 'PIECE'
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  Pièce
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeEditedItemSaleUnit(item.productId, 'CARTON')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                    saleUnit === 'CARTON'
                                      ? 'bg-sky-500 text-slate-950'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  Carton
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-800/80">
                            <div>
                              <label className="text-[10px] text-slate-400 block mb-0.5">
                                {saleUnit === 'CARTON' ? 'Cartons' : 'Qté'}
                              </label>
                              <div className="flex items-center bg-slate-950 border border-slate-700 rounded overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateEditedItemQty(item.productId, displayQty - 1)}
                                  className="px-2 py-0.5 text-slate-300 hover:bg-slate-800 font-bold"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={displayQty}
                                  onChange={(e) => handleUpdateEditedItemQty(item.productId, parseInt(e.target.value, 10) || 1)}
                                  className="w-full bg-transparent text-center font-bold text-white text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateEditedItemQty(item.productId, displayQty + 1)}
                                  className="px-2 py-0.5 text-slate-300 hover:bg-slate-800 font-bold"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] text-slate-300 font-semibold flex items-center gap-1 mb-0.5">
                                {!canChangeInvoicePrice && <Lock size={9} className="text-rose-400" />}
                                <span>{saleUnit === 'CARTON' ? 'P.U. Ctn TTC' : 'P.U. TTC'}</span>
                              </label>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={currentUnitTTC}
                                disabled={!canChangeInvoicePrice}
                                readOnly={!canChangeInvoicePrice}
                                title={!canChangeInvoicePrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                                onChange={(e) =>
                                  handleUpdateEditedItemUnitPriceTTC(item.productId, parseFloat(e.target.value) || 0)
                                }
                                className={`w-full rounded px-2 py-1 text-xs font-bold font-mono focus:outline-none ${
                                  canChangeInvoicePrice
                                    ? 'bg-slate-950 border border-amber-500/60 focus:border-amber-400 text-white'
                                    : 'bg-slate-950/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                                }`}
                              />
                            </div>

                            <div>
                              <label className="text-[10px] text-slate-300 font-semibold flex items-center gap-1 mb-0.5">
                                {!canApplyInvoiceDiscount && <Lock size={9} className="text-rose-400" />}
                                <span>Remise %</span> {hasDiscount && <span className="text-[9px] text-emerald-400">(Auto)</span>}
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                value={item.discountPercent}
                                disabled={!canApplyInvoiceDiscount}
                                readOnly={!canApplyInvoiceDiscount}
                                title={!canApplyInvoiceDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                                onChange={(e) =>
                                  handleUpdateEditedItemDiscount(item.productId, parseFloat(e.target.value) || 0)
                                }
                                className={`w-full rounded px-2 py-1 text-xs font-mono focus:outline-none ${
                                  !canApplyInvoiceDiscount
                                    ? 'bg-slate-950/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                                    : hasDiscount
                                    ? 'bg-slate-950 border border-emerald-600 text-emerald-300 font-bold focus:border-emerald-400'
                                    : 'bg-slate-950 border border-slate-700 text-slate-400 focus:border-emerald-400'
                                }`}
                              />
                            </div>

                            <div>
                              <label className="text-[10px] text-slate-300 font-semibold flex items-center gap-1 mb-0.5">
                                {!canChangeInvoicePrice && <Lock size={9} className="text-rose-400" />}
                                <span>Total TTC</span>
                              </label>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={item.totalTTC}
                                disabled={!canChangeInvoicePrice}
                                readOnly={!canChangeInvoicePrice}
                                title={!canChangeInvoicePrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                                onChange={(e) =>
                                  handleUpdateEditedItemTotalTTC(item.productId, parseFloat(e.target.value) || 0)
                                }
                                className={`w-full rounded px-2 py-1 text-xs font-black font-mono focus:outline-none ${
                                  canChangeInvoicePrice
                                    ? 'bg-slate-950 border border-amber-400 text-amber-300'
                                    : 'bg-slate-950/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                                }`}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Global discount & recap in edit mode */}
                    <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-2 border-b border-slate-800">
                        <div>
                          <label className="text-[10px] text-sky-300 font-semibold flex items-center gap-1 mb-0.5">
                            <User size={11} />
                            <span>Nom du Chauffeur</span>
                          </label>
                          <input
                            type="text"
                            value={editedDriverName}
                            onChange={(e) => setEditedDriverName(e.target.value)}
                            placeholder="Nom du chauffeur..."
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-amber-300 font-semibold flex items-center gap-1 mb-0.5">
                            <Truck size={11} />
                            <span>Matricule Véhicule</span>
                          </label>
                          <input
                            type="text"
                            value={editedVehiclePlate}
                            onChange={(e) => setEditedVehiclePlate(e.target.value.toUpperCase())}
                            placeholder="Ex: 198 TUN 4521"
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-amber-300 font-mono uppercase focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                        <span className="text-slate-300 flex items-center gap-1 font-semibold">
                          {!canApplyInvoiceDiscount ? (
                            <Lock size={12} className="text-rose-400" />
                          ) : (
                            <Tag size={13} className="text-emerald-400" />
                          )}
                          <span>Remise commerciale globale (DT) :</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.050"
                            min={0}
                            value={editedInvoiceGlobalDiscount || ''}
                            disabled={!canApplyInvoiceDiscount}
                            readOnly={!canApplyInvoiceDiscount}
                            placeholder="0.000"
                            title={!canApplyInvoiceDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                            onChange={(e) => {
                              if (!canApplyInvoiceDiscount) return;
                              setEditedInvoiceGlobalDiscount(Math.max(0, parseFloat(e.target.value) || 0));
                            }}
                            className={`w-24 rounded px-2 py-1 text-right text-xs font-mono font-bold focus:outline-none ${
                              canApplyInvoiceDiscount
                                ? 'bg-slate-950 border border-emerald-500/50 text-emerald-400 focus:border-emerald-400'
                                : 'bg-slate-950/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          />
                          <span className="text-[10px] text-slate-400 font-mono">DT</span>
                        </div>
                      </div>

                      <div className="flex justify-between text-slate-400">
                        <span>Total Brut TTC recalculé :</span>
                        <span className="font-mono text-slate-300">{formatCurrency(editedTotalBrutTTC)}</span>
                      </div>

                      {editedTotalDiscount > 0 ? (
                        <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                          <span className="flex items-center gap-1">
                            <Percent size={12} />
                            <span>Total Remise Déduite :</span>
                          </span>
                          <span className="font-mono text-emerald-300">- {formatCurrency(editedTotalDiscount)}</span>
                        </div>
                      ) : (
                        <div className="flex justify-between text-slate-500 text-[11px]">
                          <span>Remise déduite :</span>
                          <span className="font-mono">0.000 DT</span>
                        </div>
                      )}

                      <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>Total Net HT recalculé :</span>
                        <span className="font-mono text-slate-200">{formatCurrency(editedTotalHT)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>TVA recalculée :</span>
                        <span className="font-mono text-slate-200">{formatCurrency(editedTotalVAT)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-300">
                        <label
                          className={`flex items-center gap-1.5 select-none ${
                            canToggleDeductStock ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={editedTimbreFiscal > 0}
                            disabled={!canToggleDeductStock}
                            onChange={(e) => {
                              if (!canToggleDeductStock) return;
                              setEditedTimbreFiscal(e.target.checked ? (defaultTimbreValue || 1) : 0);
                            }}
                            className="rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-0 disabled:opacity-50"
                          />
                          <span>Timbre Fiscal :</span>
                        </label>
                        <span className="font-mono font-bold text-amber-300">{formatCurrency(editedTimbreFiscal)}</span>
                      </div>
                      <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                        <span className="text-amber-300">Total Net TTC :</span>
                        <span className="font-mono text-amber-400 text-base">{formatCurrency(editedTotalTTC)}</span>
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingExistingInvoice(false)}
                        className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveEditedInvoice}
                        className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm"
                      >
                        <Check size={14} />
                        <span>Enregistrer les modifications</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {viewingInvoice.items.map((it, idx) => {
                      const prodRef = findProductForOrderItem(products, it);
                      const saleUnit = getItemSaleUnit(it, prodRef);
                      const displayQty = getItemDisplayQty(it, prodRef);
                      const unitDisplayTTC = it.totalTTC / Math.max(1, displayQty);
                      return (
                      <div
                        key={idx}
                        className="p-2.5 bg-slate-950 rounded-lg border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-white truncate">{it.productName}</div>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5 flex-wrap">
                            <span>
                              {formatOrderItemQtyLabel(it, true, prodRef)} x {formatCurrency(unitDisplayTTC)} TTC
                              {saleUnit === 'CARTON' ? '/ctn' : ''}
                            </span>
                            {it.discountPercent > 0 && (
                              <span className="text-[9px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-1 rounded font-bold">
                                Remise {it.discountPercent}%
                              </span>
                            )}
                            {(it.discountAmount || 0) > 0.005 && (
                              <span className="text-[9px] text-emerald-400 font-mono">
                                (-{formatCurrency(it.discountAmount || 0)})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono font-bold text-white">
                            <div className="text-amber-400 font-black">{formatCurrency(it.totalTTC)} TTC</div>
                            <div className="text-[9px] text-slate-500">{formatCurrency(it.totalHT)} HT</div>
                          </div>
                          {canCancelInvoice && viewingInvoice.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => openCancelLineModal(viewingInvoice, it)}
                              className="px-2 py-1 bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/70 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                              title="Annuler cette ligne (erreur ou retour) avec restitution du stock"
                            >
                              <XCircle size={12} />
                              <span className="hidden sm:inline">Annuler ligne</span>
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                {/* Historique des lignes annulées sur cette facture */}
                {viewingInvoice.cancelledLines && viewingInvoice.cancelledLines.length > 0 && (
                  <div className="mt-2.5 p-2.5 bg-rose-950/30 rounded-xl border border-rose-900/60 space-y-1.5">
                    <div className="text-[10px] font-black text-rose-300 uppercase tracking-wider flex items-center gap-1">
                      <RotateCcw size={11} />
                      <span>Lignes annulées sur cette facture ({viewingInvoice.cancelledLines.length})</span>
                    </div>
                    {viewingInvoice.cancelledLines.map((cl, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-[10px] text-rose-200/90 border-t border-rose-900/40 pt-1 gap-2"
                      >
                        <div className="min-w-0">
                          <span className="line-through font-semibold">
                            {formatOrderItemQtyLabel(cl, true, findProductForOrderItem(products, cl))} · {cl.productName}
                          </span>
                          <span className="text-rose-300/80 block text-[9px]">
                            Motif : {cl.reason || 'Erreur'} · {cl.stockRestored ? 'Stock restitué au dépôt' : 'Sans mouvement stock'}
                          </span>
                        </div>
                        <span className="font-mono line-through text-rose-300 shrink-0">
                          {formatCurrency(cl.totalTTC)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Totals & Settlement progress */}
              {(() => {
                const docTax = getResolvedDocumentTaxBreakdown(
                  viewingInvoice,
                  config.taxRateDefault || 19,
                  products
                );
                const timbreVal = docTax.timbreFiscal;
                const remise = getEffectiveDocumentDiscount(viewingInvoice);
                const brutTTC =
                  remise > 0.005
                    ? (viewingInvoice.totalBrutTTC || Math.max(0, viewingInvoice.totalTTC - timbreVal) + remise)
                    : Math.max(0, viewingInvoice.totalTTC - timbreVal);
                return (
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1.5">
                    <div className="flex justify-between text-slate-400">
                      <span>Total Brut TTC :</span>
                      <span className="font-mono text-slate-300">{formatCurrency(brutTTC)}</span>
                    </div>

                    {remise > 0.005 ? (
                      <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                        <span className="flex items-center gap-1">
                          <Percent size={12} />
                          <span>Total Remise Déduite :</span>
                        </span>
                        <span className="font-mono text-emerald-300">- {formatCurrency(remise)}</span>
                      </div>
                    ) : (
                      <div className="flex justify-between text-slate-500 text-[11px]">
                        <span>Remise déduite :</span>
                        <span className="font-mono">0.000 DT</span>
                      </div>
                    )}

                    <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                      <span>CA Net HT (Total HT) :</span>
                      <span className="font-mono text-slate-200">{formatCurrency(docTax.totalHT)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Total {docTax.vatLabel} :</span>
                      <span className="font-mono text-slate-200">{formatCurrency(docTax.totalVAT)}</span>
                    </div>
                    {timbreVal > 0 && (
                      <div className="flex justify-between text-amber-300 font-semibold">
                        <span>Timbre Fiscal :</span>
                        <span className="font-mono">+ {formatCurrency(timbreVal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                      <span className="text-amber-300">Total TTC Net à Payer :</span>
                      <span className="font-mono text-amber-400 text-base">{formatCurrency(viewingInvoice.totalTTC)}</span>
                    </div>

                    <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-center">
                      <div className="p-1.5 bg-slate-900 rounded border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Déjà Encaissé</span>
                        <span className="font-mono font-bold text-emerald-400 text-xs">
                          {formatCurrency(viewingInvoice.paidAmount)}
                        </span>
                      </div>
                      <div className="p-1.5 bg-slate-900 rounded border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Reste à Régler</span>
                        <span className={`font-mono font-bold text-xs ${viewingInvoice.remainingAmount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {formatCurrency(viewingInvoice.remainingAmount)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Barcode display */}
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex flex-col items-center">
                <BarcodeDisplay code={viewingInvoice.invoiceNumber} height={36} showText={true} />
              </div>
            </div>

            {/* Modal Actions Footer */}
            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {canPrintInvoice && (
                  <button
                    onClick={() => {
                      const resolvedMF =
                        viewingInvoice.clientMF ||
                        clients.find((c) => c.id === viewingInvoice.clientId)?.matriculeFiscal;
                      const invDepotObj = depots.find((d) => d.id === viewingInvoice.depotId);
                      const resolvedDriver =
                        viewingInvoice.driverName?.trim() || invDepotObj?.driverName?.trim() || undefined;
                      const resolvedPlate =
                        viewingInvoice.vehiclePlate?.trim() ||
                        invDepotObj?.vehiclePlate?.trim().toUpperCase() ||
                        undefined;
                      onOpenPrintReceipt({
                        type: 'INVOICE',
                        item: {
                          ...viewingInvoice,
                          ...(resolvedMF ? { clientMF: resolvedMF } : {}),
                          ...(resolvedDriver ? { driverName: resolvedDriver } : {}),
                          ...(resolvedPlate ? { vehiclePlate: resolvedPlate } : {}),
                        },
                      });
                    }}
                    className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                    title="Imprimer cette facture client sur rouleau thermique continu 80mm"
                  >
                    <Printer size={14} />
                    <span>Imprimer (80mm)</span>
                  </button>
                )}
                {onOpenCreditsModal && (
                  <button
                    onClick={() => {
                      const cId = viewingInvoice.clientId;
                      setViewingInvoice(null);
                      onOpenCreditsModal(cId);
                    }}
                    className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-rose-300 text-xs font-bold rounded-lg border border-rose-500/30 flex items-center gap-1 cursor-pointer transition-colors"
                    title="Consulter le relevé de compte et crédit de ce client"
                  >
                    <CreditCard size={13} />
                    <span>Relevé Crédit</span>
                  </button>
                )}
                {canCancelInvoice && viewingInvoice.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => openCancelInvoiceModal(viewingInvoice)}
                    className="px-2.5 py-1.5 bg-rose-950 hover:bg-rose-900 text-rose-300 text-xs font-bold rounded-lg border border-rose-700/80 flex items-center gap-1 cursor-pointer transition-colors"
                    title="Annuler cette facture complète et restituer le stock"
                  >
                    <Ban size={13} />
                    <span>Annuler Facture</span>
                  </button>
                )}
              </div>

              {viewingInvoice.status === 'CANCELLED' ? (
                <div className="text-xs text-rose-400 font-bold flex items-center gap-1">
                  <Ban size={15} />
                  <span>Facture Annulée</span>
                </div>
              ) : viewingInvoice.status !== 'PAID' && onOpenPaymentForInvoice ? (
                <button
                  onClick={() => {
                    const inv = viewingInvoice;
                    setViewingInvoice(null);
                    onOpenPaymentForInvoice(inv);
                  }}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20"
                >
                  <CreditCard size={14} />
                  <span>Encaisser Règlement ({formatCurrency(viewingInvoice.remainingAmount)})</span>
                </button>
              ) : viewingInvoice.status !== 'PAID' ? (
                <div className="text-xs text-amber-300 font-bold">
                  Reste dû : {formatCurrency(viewingInvoice.remainingAmount)}
                </div>
              ) : (
                <div className="text-xs text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 size={15} />
                  <span>Facture Intégralement Payée</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM CANCEL FULL INVOICE MODAL */}
      {cancelInvoiceTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-rose-800/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 bg-rose-950/70 border-b border-rose-800/70">
              <div className="flex items-center gap-2 text-rose-200">
                <Ban size={18} className="text-rose-400" />
                <span className="text-xs font-black uppercase tracking-wider">
                  Annuler Facture {cancelInvoiceTarget.invoiceNumber}
                </span>
              </div>
              <button
                onClick={() => setCancelInvoiceTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Client :</span>
                  <span className="font-bold text-white">{cancelInvoiceTarget.clientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Montant TTC :</span>
                  <span className="font-mono font-black text-rose-400">
                    {formatCurrency(cancelInvoiceTarget.totalTTC)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Articles :</span>
                  <span className="font-mono text-slate-200">
                    {cancelInvoiceTarget.items.length} ligne(s)
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">
                  Motif d'annulation :
                </label>
                <div className="flex flex-wrap gap-1">
                  {['Erreur de facturation', 'Retour client', 'Doublon', 'Erreur client'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCancelInvoiceReason(r)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                        cancelInvoiceReason === r
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={cancelInvoiceReason}
                  onChange={(e) => setCancelInvoiceReason(e.target.value)}
                  placeholder="Préciser le motif..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
                />
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cancelInvoiceRestoreStock}
                  onChange={(e) => setCancelInvoiceRestoreStock(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-300">
                    Restituer les articles au stock ({cancelInvoiceTarget.depotName || activeDepot.name})
                  </div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    {doesInvoiceAffectStock(cancelInvoiceTarget)
                      ? 'Un déstockage a été effectué sur cette facture (ou sa commande liée). La restitution réintégrera toutes les quantités en stock.'
                      : 'Cette facture directe avait été émise sans déduire le stock. Cochez uniquement si vous souhaitez ajouter ces quantités au stock.'}
                  </div>
                </div>
              </label>
            </div>

            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelInvoiceTarget(null)}
                className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Retour
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelInvoice}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Ban size={14} />
                <span>Confirmer l'Annulation</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM CANCEL INVOICE LINE MODAL */}
      {cancelLineTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-rose-800/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 bg-rose-950/70 border-b border-rose-800/70">
              <div className="flex items-center gap-2 text-rose-200">
                <XCircle size={18} className="text-rose-400" />
                <span className="text-xs font-black uppercase tracking-wider">
                  Annuler Ligne — {cancelLineTarget.invoice.invoiceNumber}
                </span>
              </div>
              <button
                onClick={() => setCancelLineTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="font-bold text-white">{cancelLineTarget.item.productName}</div>
                <div className="text-[10px] text-slate-400 font-mono">
                  Réf : {cancelLineTarget.item.productCode} · Qté facturée :{' '}
                  <strong className="text-amber-300">
                    {formatOrderItemQtyLabel(
                      cancelLineTarget.item,
                      false,
                      findProductForOrderItem(products, cancelLineTarget.item)
                    )}
                  </strong> · Total ligne :{' '}
                  <strong className="text-amber-300">{formatCurrency(cancelLineTarget.item.totalTTC)}</strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">
                    Quantité à annuler (en pièces) :
                  </label>
                  <button
                    type="button"
                    onClick={() => setCancelLineQty(cancelLineTarget.item.quantity)}
                    className="text-[10px] text-amber-400 hover:underline font-semibold cursor-pointer"
                  >
                    Toute la ligne ({cancelLineTarget.item.quantity} pcs)
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCancelLineQty((q) => Math.max(1, q - 1))}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={cancelLineTarget.item.quantity}
                    value={cancelLineQty}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      setCancelLineQty(Math.max(1, Math.min(cancelLineTarget.item.quantity, val)));
                    }}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-center font-mono font-black text-white text-sm focus:outline-none focus:border-rose-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCancelLineQty((q) => Math.min(cancelLineTarget.item.quantity, q + 1))
                    }
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg cursor-pointer"
                  >
                    +
                  </button>
                </div>
                {cancelLineTarget.invoice.items.length === 1 &&
                  cancelLineQty >= cancelLineTarget.item.quantity && (
                    <div className="text-[10px] text-amber-300 bg-amber-950/50 border border-amber-800/60 px-2 py-1 rounded">
                      C'est la dernière ligne de la facture : son annulation annulera la facture complète.
                    </div>
                  )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">
                  Motif d'annulation de la ligne :
                </label>
                <div className="flex flex-wrap gap-1">
                  {['Erreur sur article', 'Erreur quantité', 'Retour client', 'Article défectueux'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCancelLineReason(r)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                        cancelLineReason === r
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={cancelLineReason}
                  onChange={(e) => setCancelLineReason(e.target.value)}
                  placeholder="Préciser le motif..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
                />
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cancelLineRestoreStock}
                  onChange={(e) => setCancelLineRestoreStock(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-300">
                    Restituer +{cancelLineQty} au stock ({cancelLineTarget.invoice.depotName || activeDepot.name})
                  </div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    {doesInvoiceAffectStock(cancelLineTarget.invoice)
                      ? 'La quantité annulée sera réintégrée automatiquement dans le stock physique du dépôt.'
                      : 'Facture sans déstockage initial — cochez uniquement si vous souhaitez ajouter cette quantité au stock.'}
                  </div>
                </div>
              </label>
            </div>

            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelLineTarget(null)}
                className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Retour
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelLine}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>Confirmer l'Annulation Ligne</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE DIRECT INVOICE MODAL */}
      {isCreatingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <Receipt size={17} className="text-amber-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Nouvelle Facture Directe Comptoir
                </h3>
              </div>
              <button
                onClick={() => setIsCreatingInvoice(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {/* En-tête émetteur Ste Zitouni Frères de commerce */}
              <div className="px-3 py-2 bg-slate-950 rounded-xl border border-amber-500/30 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-white text-xs">
                    {config.companyName || 'Ste Zitouni Frères de commerce'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    MF : <span className="text-amber-400 font-semibold">{config.companyMF || '1854487SPM000'}</span> · Tél : {config.companyPhone || '98405183 / 98231795'}
                  </div>
                </div>
                <span className="text-[9px] font-bold text-amber-400 bg-amber-950/80 px-2 py-0.5 rounded border border-amber-800">
                  Émetteur
                </span>
              </div>

              {/* Client Selection */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                  <User size={12} className="text-amber-400" />
                  <span>Client à Facturer *</span>
                </label>
                {clients.length === 0 ? (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      required
                      placeholder="Nom / Raison sociale du client (ex: Client Comptoir, Dupont SARL)..."
                      value={directClientName}
                      onChange={(e) => setDirectClientName(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      placeholder="Matricule Fiscal (MF) (optionnel, ex: 1234567/A/M/000)..."
                      value={directClientMF}
                      onChange={(e) => setDirectClientMF(e.target.value.toUpperCase())}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-amber-400"
                    />
                    <span className="text-[10px] text-slate-400 block">
                      Ce client sera automatiquement créé et sauvegardé dans votre base.
                    </span>
                  </div>
                ) : (
                  <ClientIconSelector
                    clients={clients}
                    selectedClientId={selectedClientId || (clients[0] ? clients[0].id : '')}
                    onSelectClient={handleSelectInvoiceClient}
                  />
                )}

                {/* Catégorie de Prix Client (import automatique des tarifs TTC) */}
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-sky-300 flex items-center gap-1">
                      <Tag size={11} />
                      <span>Catégorie Tarifaire Client</span>
                    </span>
                    <span className="text-[9px] text-slate-400">
                      Applique automatiquement les prix TTC
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <select
                      value={activeInvoicePriceCategory}
                      onChange={(e) => handleChangeActiveInvoiceClientCategory(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-white font-semibold focus:outline-none focus:border-sky-400"
                    >
                      <option value="">Tarif Standard (Catalogue)</option>
                      {priceCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      {activeInvoicePriceCategory &&
                        !priceCategories.some(
                          (c) => c.toLowerCase() === activeInvoicePriceCategory.toLowerCase()
                        ) && (
                          <option value={activeInvoicePriceCategory}>
                            {activeInvoicePriceCategory}
                          </option>
                        )}
                    </select>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newInvoiceClientCatInput}
                        onChange={(e) => setNewInvoiceClientCatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const added = addPriceCategory(newInvoiceClientCatInput);
                            if (added) {
                              handleChangeActiveInvoiceClientCategory(added);
                              setNewInvoiceClientCatInput('');
                            }
                          }
                        }}
                        placeholder="+ Nouvelle catégorie..."
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const added = addPriceCategory(newInvoiceClientCatInput);
                          if (added) {
                            handleChangeActiveInvoiceClientCategory(added);
                            setNewInvoiceClientCatInput('');
                          }
                        }}
                        className="px-2 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[10px] rounded-lg shrink-0"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dépôt émetteur */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <Warehouse size={12} className="text-amber-400" />
                    <span>Dépôt de facturation</span>
                  </label>
                  <span className="text-[10px] font-mono text-amber-300 font-bold">
                    Préfixe: {(depots.find((d) => d.id === targetInvoiceDepotId) || activeDepot).orderPrefix}
                  </span>
                </div>
                {isSuperAdmin ? (
                  <select
                    value={targetInvoiceDepotId}
                    onChange={(e) => setSelectedInvoiceDepotId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-bold focus:outline-none focus:border-amber-400"
                  >
                    {visibleDepots.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.orderPrefix})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex items-center justify-between px-2.5 py-1.5 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-300 font-bold">
                    <span className="flex items-center gap-1.5">
                      <Lock size={12} />
                      {activeDepot.name}
                    </span>
                    <span className="font-mono text-[10px]">{activeDepot.orderPrefix}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="text-[10px] font-semibold text-sky-300 flex items-center gap-1 mb-0.5">
                      <User size={11} />
                      <span>Nom du Chauffeur</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceDriverName}
                      onChange={(e) => setInvoiceDriverName(e.target.value)}
                      placeholder="Nom du chauffeur..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-amber-300 flex items-center gap-1 mb-0.5">
                      <Truck size={11} />
                      <span>Matricule Véhicule</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceVehiclePlate}
                      onChange={(e) => setInvoiceVehiclePlate(e.target.value.toUpperCase())}
                      placeholder="Ex: 198 TUN 4521"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-mono uppercase focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Date de la Facture */}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <Calendar size={12} className="text-amber-400" />
                    <span>Date de la Facture :</span>
                  </label>
                  {isSuperAdmin ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={invoiceDate}
                        max={todayStr}
                        onChange={(e) => {
                          if (e.target.value) setInvoiceDate(e.target.value);
                        }}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                      {invoiceDate !== todayStr && (
                        <button
                          type="button"
                          onClick={() => setInvoiceDate(todayStr)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 border border-slate-700 cursor-pointer"
                          title={`Revenir à aujourd'hui (${formatLocalDateInputLabel(todayStr)})`}
                        >
                          Aujourd&apos;hui
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-mono">
                      Aujourd&apos;hui ({formatLocalDateInputLabel(todayStr)})
                    </span>
                  )}
                </div>
              </div>

              {/* Catalogue visuel des articles */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <Package size={13} className="text-amber-400" />
                      <span>
                        Catalogue des articles ({filteredCatalogProducts.length}/{activeProducts.length})
                      </span>
                    </label>
                    {activeInvoicePriceCategory && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold flex items-center gap-1">
                        <Tag size={10} />
                        Tarif: {activeInvoicePriceCategory}
                      </span>
                    )}
                  </div>
                  {canUseScannerCamera && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenScanner((prod) => {
                          handleAddToCart(prod, 1);
                        })
                      }
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1 shrink-0"
                    >
                      <Scan size={13} />
                      <span>Scan Code-Barres</span>
                    </button>
                  )}
                </div>

                {/* Search filter */}
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filtrer les articles (nom, code, code-barres, allée)..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => setProductSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      title="Effacer le filtre"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Category Filter Tabs */}
                {productCategories.length > 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                    {productCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors shrink-0 ${
                          selectedCategory === cat
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                        }`}
                      >
                        {cat === 'ALL' ? `Tous (${activeProducts.length})` : cat}
                      </button>
                    ))}
                  </div>
                )}

                {/* Visual Product Catalog Grid */}
                <ProductIconGrid
                  products={filteredCatalogProducts}
                  cartItems={cartItems}
                  priceCategory={activeInvoicePriceCategory}
                  getAvailableStock={(p) => getProductStockInDepot(p, targetInvoiceDepotId)}
                  getMaxAllowedQty={(p) =>
                    deductStockOnInvoice ? getProductStockInDepot(p, targetInvoiceDepotId) : 999999
                  }
                  onAddProduct={handleAddToCart}
                  onUpdateQty={handleUpdateItemQty}
                  inCartSuffix="fact."
                  emptyMessage={
                    activeProducts.length === 0
                      ? "Aucun article actif dans le catalogue. Créez des articles dans l'onglet Stock."
                      : 'Aucun article ne correspond à votre filtre.'
                  }
                />
              </div>

              {/* Items in Invoice with editable TTC & auto-calculated remise */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                  <span>Articles Facturés ({cartItems.length})</span>
                  <span className="text-[10px] text-amber-400 font-normal">
                    Pièce / Carton · TTC modifiable · Remise auto
                  </span>
                </div>

                {cartItems.length === 0 ? (
                  <div className="p-4 bg-slate-950 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
                    Aucun article ajouté. Utilisez la recherche ou le scan code-barres ci-dessus.
                  </div>
                ) : (
                  cartItems.map((item) => {
                    const prodRef = findProductForOrderItem(products, item);
                    const canColisage = hasProductColisage(prodRef) || (item.piecesPerCarton || 0) > 1;
                    const saleUnit = getItemSaleUnit(item, prodRef);
                    const displayQty = getItemDisplayQty(item, prodRef);
                    const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
                    const currentUnitTTC = Number((item.totalTTC / Math.max(1, displayQty)).toFixed(3));
                    const hasDiscount = item.discountPercent > 0;

                    return (
                      <div
                        key={item.productId}
                        className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs"
                      >
                        {/* Header: Product name, reference price, remove */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <div className="font-bold text-white text-xs truncate">
                                {item.productName}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5 flex-wrap">
                              <span className="font-mono text-slate-500">Réf: {item.productCode}</span>
                              <span>·</span>
                              <span>TVA: {item.vatRate}%</span>
                              <span>·</span>
                              <span>
                                Réf. Catalogue:{' '}
                                <span className={hasDiscount ? 'line-through text-slate-500' : 'text-slate-300 font-semibold'}>
                                  {formatCurrency(baseCatalogDisplayTTC)} TTC{saleUnit === 'CARTON' ? '/ctn' : ''}
                                </span>
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.productId)}
                            className="p-1 text-slate-500 hover:text-rose-400 rounded transition-colors"
                            title="Supprimer la ligne"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>

                        {canColisage && (
                          <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-1 rounded-lg border border-slate-800">
                            <span className="text-[10px] text-sky-300 font-semibold">
                              Unité de vente :
                            </span>
                            <div className="flex bg-slate-950 p-0.5 rounded-md border border-slate-700">
                              <button
                                type="button"
                                onClick={() => handleChangeItemSaleUnit(item.productId, 'PIECE')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                  saleUnit === 'PIECE'
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Pièce
                              </button>
                              <button
                                type="button"
                                onClick={() => handleChangeItemSaleUnit(item.productId, 'CARTON')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                  saleUnit === 'CARTON'
                                    ? 'bg-sky-500 text-slate-950'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Carton
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Interactive Editor Grid: Quantité | P.U. TTC | Remise % (auto) | Total TTC Ligne */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-900">
                          {/* Quantity with buttons */}
                          <div>
                            <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                              {saleUnit === 'CARTON' ? 'Cartons' : 'Quantité'}
                            </label>
                            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                onClick={() => handleUpdateItemQty(item.productId, displayQty - 1)}
                                className="px-2 py-1 text-slate-300 hover:bg-slate-800 font-bold text-xs"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={displayQty}
                                onChange={(e) => handleUpdateItemQty(item.productId, parseInt(e.target.value, 10) || 1)}
                                className="w-full bg-transparent text-center font-bold text-white text-xs focus:outline-none py-1"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateItemQty(item.productId, displayQty + 1)}
                                className="px-2 py-1 text-slate-300 hover:bg-slate-800 font-bold text-xs"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Unit Price TTC (Editable - user request) */}
                          <div>
                            <label className="text-[10px] text-slate-300 font-semibold flex items-center justify-between mb-1">
                              <span className="flex items-center gap-0.5">
                                {!canChangeInvoicePrice && <Lock size={9} className="text-rose-400" />}
                                <span>{saleUnit === 'CARTON' ? 'P.U. Ctn TTC' : 'P.U. TTC'}</span>
                              </span>
                              <span className="text-[9px] text-amber-400 font-mono">TND</span>
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={currentUnitTTC}
                              disabled={!canChangeInvoicePrice}
                              readOnly={!canChangeInvoicePrice}
                              title={!canChangeInvoicePrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                              onChange={(e) =>
                                handleUpdateItemUnitPriceTTC(item.productId, parseFloat(e.target.value) || 0)
                              }
                              className={`w-full rounded-lg px-2 py-1 text-xs font-bold font-mono focus:outline-none ${
                                canChangeInvoicePrice
                                  ? 'bg-slate-900 border border-amber-500/60 focus:border-amber-400 text-white'
                                  : 'bg-slate-900/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                              }`}
                              placeholder="0.000"
                            />
                          </div>

                          {/* Discount % (Calculé automatiquement & modifiable) */}
                          <div>
                            <label className="text-[10px] text-slate-300 font-semibold flex items-center justify-between mb-1">
                              <span className="flex items-center gap-1">
                                {!canApplyInvoiceDiscount ? (
                                  <Lock size={9} className="text-rose-400" />
                                ) : (
                                  <Percent size={10} className={hasDiscount ? 'text-emerald-400' : 'text-slate-500'} />
                                )}
                                <span>Remise %</span>
                              </span>
                              {hasDiscount && (
                                <span className="text-[9px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-1 rounded font-bold">
                                  Auto
                                </span>
                              )}
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              value={item.discountPercent}
                              disabled={!canApplyInvoiceDiscount}
                              readOnly={!canApplyInvoiceDiscount}
                              title={!canApplyInvoiceDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                              onChange={(e) =>
                                handleUpdateItemDiscount(item.productId, parseFloat(e.target.value) || 0)
                              }
                              className={`w-full rounded-lg px-2 py-1 text-xs font-mono focus:outline-none ${
                                !canApplyInvoiceDiscount
                                  ? 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                                  : hasDiscount
                                  ? 'bg-slate-900 border border-emerald-600/80 text-emerald-300 font-bold focus:border-emerald-400'
                                  : 'bg-slate-900 border border-slate-700 text-slate-400 focus:border-emerald-400'
                              }`}
                              placeholder="0"
                            />
                          </div>

                          {/* Line Total TTC (Editable as well) */}
                          <div>
                            <label className="text-[10px] text-slate-300 font-semibold flex items-center justify-between mb-1">
                              <span className="flex items-center gap-0.5">
                                {!canChangeInvoicePrice && <Lock size={9} className="text-rose-400" />}
                                <span>Total TTC</span>
                              </span>
                              <span className="text-[9px] text-amber-400 font-mono">TND</span>
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={item.totalTTC}
                              disabled={!canChangeInvoicePrice}
                              readOnly={!canChangeInvoicePrice}
                              title={!canChangeInvoicePrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                              onChange={(e) =>
                                handleUpdateItemTotalTTC(item.productId, parseFloat(e.target.value) || 0)
                              }
                              className={`w-full rounded-lg px-2 py-1 text-xs font-black font-mono focus:outline-none shadow-sm ${
                                canChangeInvoicePrice
                                  ? 'bg-slate-900 border border-amber-400 text-amber-300'
                                  : 'bg-slate-900/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                              }`}
                              placeholder="0.000"
                            />
                          </div>
                        </div>

                        {/* Discount economy notice if applicable */}
                        {hasDiscount && (
                          <div className="flex items-center justify-between text-[10px] text-emerald-400 bg-emerald-950/40 px-2 py-1 rounded border border-emerald-900/60">
                            <span>Remise accordée : {item.discountPercent}%</span>
                            <span className="font-semibold">
                              Gain client : {formatCurrency((baseCatalogDisplayTTC * displayQty) - item.totalTTC)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Option Gestion du Stock : Conserver tel quel vs Déduire */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <Package size={14} className="text-amber-400" />
                    <span>Gestion du Stock pour cette Facture :</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      !deductStockOnInvoice
                        ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                        : 'bg-amber-950/80 border-amber-600 text-amber-300'
                    }`}
                  >
                    {!deductStockOnInvoice ? 'Stock reste tel quel (inchangé)' : 'Déstockage actif'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canToggleDeductStock}
                    onClick={() => {
                      if (!canToggleDeductStock) return;
                      setDeductStockOnInvoice(false);
                    }}
                    className={`p-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                      !canToggleDeductStock ? 'opacity-60 cursor-not-allowed ' : ''
                    }${
                      !deductStockOnInvoice
                        ? 'bg-emerald-950 border-emerald-500 text-emerald-300 shadow-md ring-1 ring-emerald-500/40'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <ShieldCheck size={14} className={!deductStockOnInvoice ? 'text-emerald-400' : 'text-slate-500'} />
                    <span>Conserver le stock tel quel</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canToggleDeductStock}
                    onClick={() => {
                      if (!canToggleDeductStock) return;
                      setDeductStockOnInvoice(true);
                    }}
                    className={`p-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                      !canToggleDeductStock ? 'opacity-60 cursor-not-allowed ' : ''
                    }${
                      deductStockOnInvoice
                        ? 'bg-amber-950 border-amber-500 text-amber-300 shadow-md ring-1 ring-amber-500/40'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <PackageMinus size={14} className={deductStockOnInvoice ? 'text-amber-400' : 'text-slate-500'} />
                    <span>Déduire du stock</span>
                  </button>
                </div>

                <div className="text-[11px] text-slate-400 leading-tight">
                  {!deductStockOnInvoice
                    ? '✓ Vos stocks d\'articles restent strictement intacts. Aucune diminution de stock ne sera effectuée.'
                    : '⚠ Les quantités indiquées ci-dessus seront automatiquement sorties du stock physique du magasin.'}
                </div>
              </div>

              {/* Totals */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-2">
                {/* Remise Globale Input */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <span className="text-slate-300 flex items-center gap-1 font-semibold">
                    {!canApplyInvoiceDiscount ? (
                      <Lock size={12} className="text-rose-400" />
                    ) : (
                      <Tag size={13} className="text-emerald-400" />
                    )}
                    <span>Remise commerciale globale (DT) :</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.050"
                      min={0}
                      value={invoiceGlobalDiscount || ''}
                      disabled={!canApplyInvoiceDiscount}
                      readOnly={!canApplyInvoiceDiscount}
                      placeholder="0.000"
                      title={!canApplyInvoiceDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                      onChange={(e) => {
                        if (!canApplyInvoiceDiscount) return;
                        setInvoiceGlobalDiscount(Math.max(0, parseFloat(e.target.value) || 0));
                      }}
                      className={`w-24 rounded px-2 py-1 text-right text-xs font-mono font-bold focus:outline-none ${
                        canApplyInvoiceDiscount
                          ? 'bg-slate-900 border border-emerald-500/50 text-emerald-400 focus:border-emerald-400'
                          : 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    />
                    <span className="text-[10px] text-slate-400 font-mono">DT</span>
                  </div>
                </div>

                <div className="flex justify-between text-slate-400">
                  <span>Total Brut TTC :</span>
                  <span className="font-mono text-slate-300">{formatCurrency(totalBrutTTC)}</span>
                </div>

                {totalDiscount > 0 ? (
                  <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                    <span className="flex items-center gap-1">
                      <Percent size={12} />
                      <span>Total Remise Déduite :</span>
                    </span>
                    <span className="font-mono text-emerald-300">- {formatCurrency(totalDiscount)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between text-slate-500 text-[11px]">
                    <span>Remise déduite :</span>
                    <span className="font-mono">0.000 DT</span>
                  </div>
                )}

                <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                  <span>Total Net HT :</span>
                  <span className="font-mono text-slate-200">{formatCurrency(totalHT)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>TVA ({config.taxRateDefault}%) :</span>
                  <span className="font-mono text-slate-200">{formatCurrency(totalVAT)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <label
                    className={`flex items-center gap-1.5 select-none ${
                      canToggleDeductStock ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={applyTimbre}
                      disabled={!canToggleDeductStock}
                      onChange={(e) => {
                        if (!canToggleDeductStock) return;
                        setApplyTimbre(e.target.checked);
                      }}
                      className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-0 disabled:opacity-50"
                    />
                    <span className="font-semibold">Timbre Fiscal ({formatCurrency(defaultTimbreValue || 1)}) :</span>
                  </label>
                  <span className={`font-mono font-bold ${timbreFiscal > 0 ? 'text-amber-300' : 'text-slate-500'}`}>
                    {timbreFiscal > 0 ? `+ ${formatCurrency(timbreFiscal)}` : '0.000 DT'}
                  </span>
                </div>
                <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                  <span className="text-amber-300">Net TTC à Payer :</span>
                  <span className="font-mono text-amber-400 text-base">{formatCurrency(totalTTC)}</span>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsCreatingInvoice(false)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={cartItems.length === 0}
                onClick={handleCreateDirectInvoice}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition-colors disabled:opacity-40 flex items-center gap-1.5"
              >
                <CheckCircle2 size={15} />
                <span>Créer et Émettre la Facture</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
