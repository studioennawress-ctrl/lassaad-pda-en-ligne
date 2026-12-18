import React, { useState, useMemo, useEffect } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product, MovementType, StockMovement, SaleUnitType } from '../types';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { EtatStockModal } from '../components/EtatStockModal';
import { formatCurrency, formatDate, isToday, formatTimeOnly } from '../utils/formatters';
import {
  isProductActive,
  getStockDisplayParts,
  hasProductColisage,
  getPiecesPerCarton,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getCalculatedPieceSellPriceHT,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getStockPurchaseValueHT,
  getMergedPriceCategories,
  findPriceCategoryKey,
  normalizePriceCategoryName,
  hasProductCategoryPrice,
  getCategoryCartonSellPriceTTC,
  getCategoryPieceSellPriceTTC,
} from '../utils/packaging';
import {
  Search,
  Plus,
  AlertTriangle,
  MinusCircle,
  PlusCircle,
  ArrowUpDown,
  Tag,
  MapPin,
  Barcode,
  History,
  X,
  Check,
  Edit2,
  Trash2,
  Scan,
  Calendar,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  FileText,
  Printer,
  Warehouse,
  PackagePlus,
  Lock,
  Power,
  Maximize2,
  Minimize2,
  List,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  Package,
  ClipboardList,
} from 'lucide-react';
import { DailySalesChart } from '../components/DailySalesChart';

interface StockViewProps {
  onOpenScanner: (onProductFound?: (prod: Product) => void) => void;
  onOpenPrintReceipt?: (data: any) => void;
  onNavigateToInvoices?: () => void;
  onOpenBonEntree?: () => void;
  onOpenBonSortie?: () => void;
  onOpenInactiveProducts?: () => void;
}

export const StockView: React.FC<StockViewProps> = ({
  onOpenScanner,
  onOpenPrintReceipt,
  onNavigateToInvoices,
  onOpenBonEntree,
  onOpenBonSortie,
  onOpenInactiveProducts,
}) => {
  const {
    products,
    stockMovements,
    adjustStock,
    saveProduct,
    deleteProduct,
    selectedProductId,
    setSelectedProductId,
    config,
    depots,
    visibleDepots,
    activeDepot,
    setActiveDepotId,
    stockEntries,
    isSuperAdmin,
    lockedDepotId,
    hasFormAccess,
    hasActionAccess,
    priceCategories,
    addPriceCategory,
  } = useApp();

  const canCreateProduct = hasActionAccess('stock.create_product');
  const canEditProduct = hasActionAccess('stock.edit_product');
  const canEditPrices = hasActionAccess('stock.edit_prices');
  const canViewPurchasePrice = hasActionAccess('stock.view_purchase_price');
  const canAdjustQty = hasActionAccess('stock.adjust_qty');
  const canToggleActive = hasActionAccess('stock.toggle_active');
  const canPrintStock = hasActionAccess('stock.print');
  const canScanCamera = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canViewStockReport = hasFormAccess('reports') && hasActionAccess('reports.view_stock_report');
  const canCreateBonEntree = hasFormAccess('bon_entree') && hasActionAccess('bon_entree.create');
  const canViewStockStats =
    isSuperAdmin || (hasFormAccess('statistics') && hasActionAccess('statistics.stock_kpi'));
  const canViewSalesChart =
    isSuperAdmin || (hasFormAccess('statistics') && hasActionAccess('statistics.sales_chart'));

  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterDepot, setFilterDepot] = useState<string>('ALL');
  const [showAllCatalogInDepot, setShowAllCatalogInDepot] = useState<boolean>(true);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ALERT' | 'OUT'>('ALL');
  const [filterActive, setFilterActive] = useState<'ACTIVE' | 'INACTIVE' | 'ALL'>('ACTIVE');
  const [isListExpanded, setIsListExpanded] = useState(false);
  const [listViewMode, setListViewMode] = useState<'cards' | 'compact'>('cards');
  const [showTopSummary, setShowTopSummary] = useState(true);
  const [displayLimit, setDisplayLimit] = useState(80);
  
  // Modals state
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [originalProductForEdit, setOriginalProductForEdit] = useState<Product | null>(null);
  const [convertExistingStockToCartons, setConvertExistingStockToCartons] = useState<boolean>(false);
  const [initialCartons, setInitialCartons] = useState<number>(0);
  const [initialExtraPieces, setInitialExtraPieces] = useState<number>(0);
  const [colisagePriceError, setColisagePriceError] = useState<string | null>(null);
  const [newPriceCategoryName, setNewPriceCategoryName] = useState<string>('');
  const [priceCategoryFeedback, setPriceCategoryFeedback] = useState<string | null>(null);
  
  // Quick stock adjust modal
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustUnit, setAdjustUnit] = useState<SaleUnitType>('PIECE');
  const [adjustType, setAdjustType] = useState<MovementType>('IN');
  const [adjustReason, setAdjustReason] = useState<string>('');

  // Stock Journal modal & history display filters
  const [isJournalOpen, setIsJournalOpen] = useState(false);
  const [journalScope, setJournalScope] = useState<'TODAY' | 'ALL'>('TODAY');
  const [journalTypeFilter, setJournalTypeFilter] = useState<'ALL' | MovementType>('ALL');
  const [productHistoryScope, setProductHistoryScope] = useState<'TODAY' | 'ALL'>('TODAY');

  // État de stock global modal
  const [isEtatStockOpen, setIsEtatStockOpen] = useState(false);

  // Effective depot scope: Super Admin can inspect ALL or any depot; Depot user is strictly locked
  const effectiveDepotId = isSuperAdmin ? filterDepot : (lockedDepotId || activeDepot.id);
  const selectedDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;

  const matchesMovementDepot = (m: StockMovement): boolean => {
    if (effectiveDepotId === 'ALL') return true;
    return m.depotId ? m.depotId === effectiveDepotId : effectiveDepotId === 'depot-1';
  };

  // Stock entries count scoped to active view
  const scopedEntriesCount = useMemo(
    () =>
      effectiveDepotId === 'ALL'
        ? stockEntries.length
        : stockEntries.filter((be) => be.depotId === effectiveDepotId).length,
    [stockEntries, effectiveDepotId]
  );

  // Active vs Inactive product partitions
  const activeProductsList = useMemo(() => products.filter(isProductActive), [products]);
  const inactiveProductsList = useMemo(
    () => products.filter((p) => !isProductActive(p)),
    [products]
  );

  // Extract unique categories
  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))),
    [products]
  );

  // KPIs STRICTLY scoped to effectiveDepotId (active products only so disabled items do not trigger false alerts)
  const { totalItems, alertItems, outOfStockItems, totalStockValueHT } = useMemo(() => {
    let total = 0;
    let alerts = 0;
    let out = 0;
    let valueHT = 0;
    for (let i = 0; i < activeProductsList.length; i++) {
      const p = activeProductsList[i];
      const qty = getProductStockInDepot(p, effectiveDepotId);
      if (qty > 0) {
        total += 1;
        if (qty <= p.minStockAlert) alerts += 1;
      } else {
        out += 1;
      }
      valueHT += getStockPurchaseValueHT(qty, p);
    }
    return { totalItems: total, alertItems: alerts, outOfStockItems: out, totalStockValueHT: valueHT };
  }, [activeProductsList, effectiveDepotId]);

  // Stock movements scoped to effectiveDepotId
  const scopedMovements = useMemo(
    () =>
      effectiveDepotId === 'ALL'
        ? stockMovements
        : stockMovements.filter((m) => (m.depotId ? m.depotId === effectiveDepotId : effectiveDepotId === 'depot-1')),
    [stockMovements, effectiveDepotId]
  );
  const todayMovements = useMemo(
    () => scopedMovements.filter((m) => isToday(m.date)),
    [scopedMovements]
  );

  // Specific to active product in detail view (also scoped to effectiveDepotId)
  const productAllMovements = useMemo(
    () => (activeProduct ? scopedMovements.filter((m) => m.productId === activeProduct.id) : []),
    [activeProduct, scopedMovements]
  );
  const productTodayMovements = useMemo(
    () => productAllMovements.filter((m) => isToday(m.date)),
    [productAllMovements]
  );
  const displayedProductMovements =
    productHistoryScope === 'TODAY' ? productTodayMovements : productAllMovements;

  // Specific to global stock journal modal
  const journalMovementsBase = journalScope === 'TODAY' ? todayMovements : scopedMovements;
  const filteredJournalMovements = useMemo(
    () =>
      journalMovementsBase.filter(
        (m) => journalTypeFilter === 'ALL' || m.type === journalTypeFilter
      ),
    [journalMovementsBase, journalTypeFilter]
  );
  const { journalInQty, journalOutQty, journalNetQty } = useMemo(() => {
    let inQty = 0;
    let outQty = 0;
    for (let i = 0; i < journalMovementsBase.length; i++) {
      const m = journalMovementsBase[i];
      if (m.type === 'IN') inQty += m.qty;
      else if (m.type === 'OUT' || m.type === 'ORDER_DEDUCT') outQty += m.qty;
    }
    return { journalInQty: inQty, journalOutQty: outQty, journalNetQty: inQty - outQty };
  }, [journalMovementsBase]);

  // Filtered products using per-depot stock
  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const qRaw = searchTerm.trim();
    return products.filter((p) => {
      const qtyInScope = getProductStockInDepot(p, effectiveDepotId);

      const matchesSearch =
        q === '' ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.includes(qRaw) ||
        p.aisleLocation.toLowerCase().includes(q);

      const matchesCategory = filterCategory === 'ALL' || p.category === filterCategory;

      let matchesDepotScope = true;
      if (!showAllCatalogInDepot && q === '' && filterStatus !== 'OUT' && filterActive !== 'INACTIVE') {
        matchesDepotScope = qtyInScope > 0;
      }

      const prodActive = isProductActive(p);
      const matchesActive =
        filterActive === 'ALL' ? true : filterActive === 'ACTIVE' ? prodActive : !prodActive;

      let matchesStatus = true;
      if (filterStatus === 'ALERT') {
        matchesStatus = qtyInScope <= p.minStockAlert && qtyInScope > 0;
      } else if (filterStatus === 'OUT') {
        matchesStatus = qtyInScope === 0;
      }

      return matchesSearch && matchesCategory && matchesDepotScope && matchesActive && matchesStatus;
    });
  }, [products, effectiveDepotId, searchTerm, filterCategory, showAllCatalogInDepot, filterStatus, filterActive]);

  useEffect(() => {
    setDisplayLimit(80);
  }, [searchTerm, filterCategory, effectiveDepotId, showAllCatalogInDepot, filterStatus, filterActive]);

  const visibleProducts = useMemo(
    () => (filteredProducts.length > displayLimit ? filteredProducts.slice(0, displayLimit) : filteredProducts),
    [filteredProducts, displayLimit]
  );

  const handleOpenDetail = (prod: Product) => {
    setActiveProduct(prod);
    setIsDetailOpen(true);
  };

  const handleOpenCreate = () => {
    if (!canCreateProduct) return;
    setColisagePriceError(null);
    setNewPriceCategoryName('');
    setPriceCategoryFeedback(null);
    setOriginalProductForEdit(null);
    setConvertExistingStockToCartons(false);
    setInitialCartons(0);
    setInitialExtraPieces(0);
    setEditingProduct({
      code: `ART-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: `3760${Math.floor(100000000 + Math.random() * 900000000)}`,
      name: '',
      category: categories[0] || 'Général',
      purchasePrice: 0,
      sellPriceHT: 0,
      vatRate: config.taxRateDefault || 19,
      stockQty: 0,
      minStockAlert: 5,
      unit: 'U',
      hasColisage: false,
      piecesPerCarton: 12,
      pieceSellPriceHT: 0,
      categoryPricesTTC: {},
      pieceCategoryPricesTTC: {},
      aisleLocation: 'Allée A-01',
      description: '',
      active: true,
    });
    setIsEditModalOpen(true);
  };

  const handleOpenEdit = (prod: Product) => {
    if (!canEditProduct && !canEditPrices && !canToggleActive) return;
    setColisagePriceError(null);
    setNewPriceCategoryName('');
    setPriceCategoryFeedback(null);
    setOriginalProductForEdit(prod);
    setConvertExistingStockToCartons(false);
    setInitialCartons(0);
    setInitialExtraPieces(0);
    const hasCol = Boolean(prod.hasColisage);
    const ppc = prod.piecesPerCarton && prod.piecesPerCarton >= 2 ? prod.piecesPerCarton : 12;
    const calcPieceHT = hasCol ? Number(((Number(prod.sellPriceHT) || 0) / ppc).toFixed(3)) : undefined;
    const pieceSellPriceHT = hasCol
      ? prod.pieceSellPriceHT !== undefined
        ? Math.max(calcPieceHT || 0, Number(prod.pieceSellPriceHT))
        : calcPieceHT
      : undefined;

    setEditingProduct({
      ...prod,
      active: isProductActive(prod),
      hasColisage: hasCol,
      piecesPerCarton: ppc,
      pieceSellPriceHT,
      categoryPricesTTC: prod.categoryPricesTTC ? { ...prod.categoryPricesTTC } : {},
      pieceCategoryPricesTTC: prod.pieceCategoryPricesTTC ? { ...prod.pieceCategoryPricesTTC } : {},
    });
    setIsEditModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.name || !editingProduct.code) return;
    if (!editingProduct.id && !canCreateProduct) return;
    if (editingProduct.id && !canEditProduct && !canEditPrices && !canToggleActive) return;

    const isEditingExisting = Boolean(editingProduct.id && originalProductForEdit);
    const effectiveHasColisage =
      isEditingExisting && !canEditProduct && originalProductForEdit
        ? Boolean(originalProductForEdit.hasColisage)
        : Boolean(editingProduct.hasColisage);
    const effectiveCartonSellPriceHT =
      isEditingExisting && !canEditPrices && originalProductForEdit
        ? Number(originalProductForEdit.sellPriceHT) || 0
        : Number(editingProduct.sellPriceHT) || 0;
    const effectivePurchasePrice =
      isEditingExisting && (!canEditPrices || !canViewPurchasePrice) && originalProductForEdit
        ? Number(originalProductForEdit.purchasePrice) || 0
        : Number(editingProduct.purchasePrice) || 0;
    const effectiveVatRate =
      isEditingExisting && !canEditPrices && originalProductForEdit
        ? originalProductForEdit.vatRate
        : editingProduct.vatRate !== undefined
        ? Number(editingProduct.vatRate)
        : config.taxRateDefault || 19;

    const hasColisage = effectiveHasColisage;
    const cartonSellPriceHT = effectiveCartonSellPriceHT;
    const piecesPerCarton = hasColisage
      ? isEditingExisting && !canEditProduct && originalProductForEdit
        ? Math.max(2, Math.floor(Number(originalProductForEdit.piecesPerCarton) || 2))
        : Math.max(2, Math.floor(Number(editingProduct.piecesPerCarton) || 2))
      : undefined;

    let pieceSellPriceHT: number | undefined = undefined;
    if (hasColisage && piecesPerCarton) {
      if (isEditingExisting && !canEditPrices && originalProductForEdit) {
        pieceSellPriceHT = originalProductForEdit.pieceSellPriceHT;
      } else {
        const calcMinPieceHT = Number((cartonSellPriceHT / piecesPerCarton).toFixed(3));
        const enteredPieceHT =
          editingProduct.pieceSellPriceHT !== undefined
            ? Number(Number(editingProduct.pieceSellPriceHT).toFixed(3))
            : calcMinPieceHT;

        if (enteredPieceHT < calcMinPieceHT) {
          setColisagePriceError(
            `Le prix de la pièce (${formatCurrency(enteredPieceHT)} HT) doit être supérieur ou égal au prix calculé (${formatCurrency(calcMinPieceHT)} HT = Carton ÷ ${piecesPerCarton}).`
          );
          return;
        }
        pieceSellPriceHT = enteredPieceHT;
      }
    }

    let finalStockQty = Number(editingProduct.stockQty) || 0;
    let finalDepotStock: Record<string, number> | undefined = editingProduct.depotStock;

    if (!editingProduct.id) {
      if (hasColisage && piecesPerCarton) {
        finalStockQty = Math.max(0, Math.floor(initialCartons)) * piecesPerCarton + Math.max(0, Math.floor(initialExtraPieces));
      }
    } else if (
      hasColisage &&
      piecesPerCarton &&
      convertExistingStockToCartons &&
      originalProductForEdit
    ) {
      const origDepots = originalProductForEdit.depotStock || {};
      const depotKeys = Object.keys(origDepots);
      if (depotKeys.length > 0) {
        const scaled: Record<string, number> = {};
        depotKeys.forEach((dId) => {
          scaled[dId] = Math.max(0, Math.round((Number(origDepots[dId]) || 0) * piecesPerCarton));
        });
        finalDepotStock = scaled;
        finalStockQty = Object.values(scaled).reduce((s, q) => s + q, 0);
      } else {
        const scaledQty = Math.max(0, Math.round((Number(originalProductForEdit.stockQty) || 0) * piecesPerCarton));
        const targetDepotId = effectiveDepotId !== 'ALL' ? effectiveDepotId : activeDepot.id;
        finalDepotStock = scaledQty > 0 ? { [targetDepotId]: scaledQty } : {};
        finalStockQty = scaledQty;
      }
    }

    setColisagePriceError(null);
    const saved = saveProduct({
      id: editingProduct.id,
      code:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.code
          : editingProduct.code.trim().toUpperCase(),
      barcode:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.barcode
          : editingProduct.barcode || `3760${Date.now().toString().slice(-9)}`,
      name:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.name
          : editingProduct.name.trim(),
      category:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.category
          : editingProduct.category || 'Général',
      purchasePrice: effectivePurchasePrice,
      sellPriceHT: cartonSellPriceHT,
      vatRate: effectiveVatRate,
      stockQty:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.stockQty
          : finalStockQty,
      depotStock:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.depotStock
          : finalDepotStock,
      minStockAlert:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.minStockAlert
          : Number(editingProduct.minStockAlert) || 0,
      unit:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.unit
          : editingProduct.unit || 'U',
      hasColisage,
      piecesPerCarton,
      pieceSellPriceHT,
      categoryPricesTTC:
        isEditingExisting && !canEditPrices && originalProductForEdit
          ? originalProductForEdit.categoryPricesTTC
          : editingProduct.categoryPricesTTC,
      pieceCategoryPricesTTC:
        isEditingExisting && !canEditPrices && originalProductForEdit
          ? originalProductForEdit.pieceCategoryPricesTTC
          : hasColisage
          ? editingProduct.pieceCategoryPricesTTC
          : undefined,
      aisleLocation:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.aisleLocation
          : editingProduct.aisleLocation || 'Stock',
      description:
        isEditingExisting && !canEditProduct && originalProductForEdit
          ? originalProductForEdit.description
          : editingProduct.description || '',
      active:
        isEditingExisting && !canToggleActive && originalProductForEdit
          ? isProductActive(originalProductForEdit)
          : editingProduct.active !== false,
    });

    setIsEditModalOpen(false);
    if (activeProduct && activeProduct.id === saved.id) {
      setActiveProduct(saved);
    }
  };

  const handleOpenAdjust = (prod: Product, defaultType: MovementType = 'OUT') => {
    if (defaultType === 'IN') {
      if (onOpenBonEntree) {
        onOpenBonEntree();
        return;
      }
    }
    if (!canAdjustQty) return;
    setActiveProduct(prod);
    setAdjustType('OUT');
    setAdjustQty(1);
    setAdjustUnit('PIECE');
    setAdjustReason('Démarque / Casse');
    setIsAdjustModalOpen(true);
  };

  const submitAdjust = () => {
    if (!canAdjustQty || !activeProduct) return;
    const targetDepotId = effectiveDepotId !== 'ALL' ? effectiveDepotId : activeDepot.id;
    const ppc = hasProductColisage(activeProduct) ? getPiecesPerCarton(activeProduct) : 1;
    const qtyPieces = adjustUnit === 'CARTON' ? Math.abs(adjustQty) * ppc : Math.abs(adjustQty);
    const qtyDelta = -qtyPieces;
    const unitNote =
      adjustUnit === 'CARTON' ? ` (${Math.abs(adjustQty)} ctn = ${qtyPieces} pcs)` : '';
    adjustStock(
      activeProduct.id,
      qtyDelta,
      'OUT',
      `${adjustReason || 'Sortie stock / Démarque'}${unitNote}`,
      'INV-MANUEL',
      targetDepotId
    );
    
    // Update activeProduct local state cleanly
    const currentDepotQty = getProductStockInDepot(activeProduct, targetDepotId);
    const nextDepotQty = Math.max(0, currentDepotQty + qtyDelta);
    const nextDepotStock = {
      ...(activeProduct.depotStock || {}),
      [targetDepotId]: nextDepotQty,
    };
    const nextGlobalQty = Object.values(nextDepotStock).reduce((s, v) => s + (Number(v) || 0), 0);
    setActiveProduct({
      ...activeProduct,
      depotStock: nextDepotStock,
      stockQty: nextGlobalQty,
    });
    setIsAdjustModalOpen(false);
  };

  return (
    <div
      className={
        isListExpanded
          ? 'fixed inset-0 z-40 flex flex-col min-h-0 bg-slate-950 text-slate-100'
          : 'flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100'
      }
    >
      {/* Expanded Full-Screen Header */}
      {isListExpanded && (
        <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-amber-500/40 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <Package size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>Liste Agrandie des Articles en Stock</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black">
                  {filteredProducts.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : selectedDepotObj.name} ·{' '}
                {showAllCatalogInDepot ? 'Catalogue complet' : 'Articles en stock (> 0)'}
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

      {/* KPI Stats Strip & 7-Day Chart (Collapsible) */}
      {(canViewStockStats || canViewSalesChart) && (showTopSummary ? (
        <>
          {canViewStockStats && (
            <div className="grid grid-cols-4 gap-1 p-1.5 sm:p-2 bg-slate-900 border-b border-slate-800 text-center shrink-0">
              <div className="p-1 sm:p-1.5 bg-slate-950/60 rounded border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-medium">Articles</div>
                <div className="text-sm font-bold text-slate-200 tabular-nums">{totalItems}</div>
              </div>
              <div
                onClick={() => setFilterStatus(filterStatus === 'ALERT' ? 'ALL' : 'ALERT')}
                className={`p-1 sm:p-1.5 rounded border cursor-pointer transition-colors ${
                  filterStatus === 'ALERT'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-slate-950/60 border-slate-800/80 text-amber-400'
                }`}
              >
                <div className="text-[10px] text-slate-400 font-medium">Alerte Min</div>
                <div className="text-sm font-bold tabular-nums">{alertItems}</div>
              </div>
              <div
                onClick={() => setFilterStatus(filterStatus === 'OUT' ? 'ALL' : 'OUT')}
                className={`p-1 sm:p-1.5 rounded border cursor-pointer transition-colors ${
                  filterStatus === 'OUT'
                    ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                    : 'bg-slate-950/60 border-slate-800/80 text-rose-400'
                }`}
              >
                <div className="text-[10px] text-slate-400 font-medium">Ruptures</div>
                <div className="text-sm font-bold tabular-nums">{outOfStockItems}</div>
              </div>
              <div className="p-1 sm:p-1.5 bg-slate-950/60 rounded border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-medium">Valeur HT</div>
                {canViewPurchasePrice ? (
                  <div className="text-xs font-bold text-emerald-400 tabular-nums truncate">
                    {formatCurrency(totalStockValueHT)}
                  </div>
                ) : (
                  <div
                    className="text-[11px] font-bold text-slate-500 tabular-nums flex items-center justify-center gap-1 mt-0.5"
                    title="Prix d'achat masqué par vos autorisations"
                  >
                    <Lock size={10} />
                    <span>Masqué</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Visualisation Recharts : Ventes quotidiennes des 7 derniers jours (replié par défaut pour laisser un maximum de place à la liste des articles) */}
          {canViewSalesChart && !isListExpanded && (
            <div className="shrink-0">
              <DailySalesChart onNavigateToInvoices={onNavigateToInvoices} defaultExpanded={false} />
            </div>
          )}
        </>
      ) : (
        canViewStockStats && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-900 border-b border-slate-800 text-[10px] font-mono shrink-0 overflow-x-auto scrollbar-none">
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-slate-300">
                En stock: <strong className="text-white">{totalItems}</strong>
              </span>
              {alertItems > 0 && (
                <span className="text-amber-300">
                  Alerte: <strong className="text-amber-400">{alertItems}</strong>
                </span>
              )}
              {outOfStockItems > 0 && (
                <span className="text-rose-300">
                  Rupture: <strong className="text-rose-400">{outOfStockItems}</strong>
                </span>
              )}
              {canViewPurchasePrice && (
                <span className="text-emerald-300">
                  Val: <strong className="text-emerald-400">{formatCurrency(totalStockValueHT)}</strong>
                </span>
              )}
            </div>
            <span className="text-amber-400 font-bold shrink-0">
              {filteredProducts.length} réf.
            </span>
          </div>
        )
      ))}

      {/* Title & Consultation Header */}
      <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Tag size={13} className="text-amber-400 shrink-0" />
          <span className="text-xs font-black text-white uppercase tracking-wider truncate">
            {effectiveDepotId === 'ALL'
              ? 'Consultation Stock (Global)'
              : `Stock : ${selectedDepotObj.name}`}
          </span>
          <span className="text-[10px] text-slate-400 shrink-0">
            ({filteredProducts.length} réf.)
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAllCatalogInDepot(!showAllCatalogInDepot)}
            className={`text-[10px] px-2 py-0.5 rounded font-bold border transition-colors cursor-pointer ${
              showAllCatalogInDepot
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
            }`}
            title="Afficher uniquement les articles existants en stock (> 0) ou tout le catalogue"
          >
            {showAllCatalogInDepot ? 'Catalogue complet' : 'En stock (> 0)'}
          </button>
          {filterStatus !== 'ALL' && (
            <button
              onClick={() => setFilterStatus('ALL')}
              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold cursor-pointer"
            >
              Tout ✕
            </button>
          )}
        </div>
      </div>

      {/* Action / Search Toolbar */}
      <div className="p-2 space-y-2 bg-slate-900/90 border-b border-slate-800 shrink-0">
        <div className="flex flex-wrap gap-1.5">
          <div className="relative flex-1 min-w-[140px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Recherche nom, EAN, réf, allée..."
              className="w-full bg-slate-950 text-slate-100 pl-8 pr-6 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {canScanCamera && (
            <button
              onClick={() =>
                onOpenScanner((prod) => {
                  handleOpenDetail(prod);
                })
              }
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 rounded-lg flex items-center gap-1 text-xs font-medium shrink-0"
              title="Scanner pour trouver l'article"
            >
              <Scan size={14} />
              <span className="hidden xs:inline">Scan</span>
            </button>
          )}
          <button
            onClick={() => {
              setJournalScope('TODAY');
              setIsJournalOpen(true);
            }}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
            title="Journal des mouvements de stock (Affichage du jour par défaut)"
          >
            <History size={14} className="text-amber-400" />
            <span className="hidden xs:inline">Journal</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
              {todayMovements.length}
            </span>
          </button>
          {canViewStockReport && (
            <button
              onClick={() => setIsEtatStockOpen(true)}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 transition-colors shadow-sm"
              title="Consulter et imprimer l'état de stock valorisé"
            >
              <FileText size={14} className="text-amber-400" />
              <span className="hidden xs:inline">État Stock</span>
            </button>
          )}
          {onOpenBonSortie && (
            <button
              type="button"
              onClick={onOpenBonSortie}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-teal-300 border border-teal-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="État Bon de Sortie (Stock restant J-1 + tous les BE du jour)"
            >
              <ClipboardList size={14} className="text-teal-400" />
              <span className="hidden xs:inline">Bon Sortie</span>
            </button>
          )}
          {onOpenInactiveProducts && (
            <button
              type="button"
              onClick={onOpenInactiveProducts}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="Consulter l'état des articles inactifs et les réactiver en cas de besoin"
            >
              <Power size={14} className="text-rose-400" />
              <span className="hidden xs:inline">Inactifs</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-200 border border-rose-500/30 font-mono">
                {inactiveProductsList.length}
              </span>
            </button>
          )}
          {onOpenBonEntree && (
            <button
              onClick={onOpenBonEntree}
              className="px-2.5 py-1.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white rounded-lg flex items-center gap-1.5 text-xs font-black shrink-0 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              title="Créer un Bon d'Entrée en stock avec séquence chronologique ou consulter l'historique"
            >
              <PackagePlus size={14} className="stroke-[2.5]" />
              <span className="hidden xs:inline">{canCreateBonEntree ? "+ Bon d'Entrée" : "Bons d'Entrée"}</span>
              <span className="xs:hidden">{canCreateBonEntree ? '+ BE' : 'BE'}</span>
              {scopedEntriesCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-950 text-emerald-200 border border-emerald-400/40 font-mono">
                  {scopedEntriesCount}
                </span>
              )}
            </button>
          )}
          {canCreateProduct && (
            <button
              onClick={handleOpenCreate}
              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span>Nouveau</span>
            </button>
          )}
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
                : 'Passer à la vue liste compacte (plus d’articles visibles)'
            }
          >
            {listViewMode === 'compact' ? <LayoutGrid size={14} /> : <List size={14} />}
          </button>
          {(canViewStockStats || canViewSalesChart) && (
            <button
              type="button"
              onClick={() => setShowTopSummary((prev) => !prev)}
              className="px-1.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg flex items-center shrink-0 transition-colors cursor-pointer"
              title={showTopSummary ? 'Masquer KPI & graphique pour agrandir la liste' : 'Afficher KPI & graphique'}
            >
              {showTopSummary ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsListExpanded((prev) => !prev)}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-extrabold shrink-0 transition-colors cursor-pointer shadow-sm ${
              isListExpanded
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/50'
            }`}
            title={isListExpanded ? 'Réduire la liste des articles' : 'Agrandir la liste des articles en plein écran'}
          >
            {isListExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden sm:inline">{isListExpanded ? 'Réduire' : 'Agrandir'}</span>
          </button>
        </div>

        {/* Multi-Depot & Category Horizontal Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs scrollbar-none">
          {/* Depot Selector (Super Admin) ou Dépôt Verrouillé (Accès Dépôt) */}
          {isSuperAdmin ? (
            <div className="flex items-center gap-1 shrink-0 bg-slate-950 px-2 py-1 rounded-md border border-slate-700">
              <Warehouse size={12} className="text-amber-400 shrink-0" />
              <select
                value={filterDepot}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterDepot(val);
                  if (val !== 'ALL') {
                    setActiveDepotId(val);
                  }
                }}
                className="bg-transparent text-slate-200 text-[11px] font-bold focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-slate-900 text-slate-200">
                  Tous les Dépôts
                </option>
                {visibleDepots.map((d) => (
                  <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                    {d.name} ({d.orderPrefix})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0 bg-emerald-950/70 px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
              <Lock size={11} className="text-emerald-400 shrink-0" />
              <span>{selectedDepotObj.name} ({selectedDepotObj.orderPrefix})</span>
            </div>
          )}

          {/* Filtre Actifs / Désactivés / Tous */}
          <div className="flex items-center bg-slate-950 p-0.5 rounded-md border border-slate-700 shrink-0">
            <button
              type="button"
              onClick={() => setFilterActive('ACTIVE')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                filterActive === 'ACTIVE'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Actifs ({activeProductsList.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterActive('INACTIVE')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                filterActive === 'INACTIVE'
                  ? 'bg-rose-600 text-white'
                  : inactiveProductsList.length > 0
                  ? 'text-rose-300 hover:text-white'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              Désactivés ({inactiveProductsList.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterActive('ALL')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                filterActive === 'ALL'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Tous
            </button>
          </div>

          <button
            onClick={() => setFilterCategory('ALL')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
              filterCategory === 'ALL'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            Toutes Catégories
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                filterCategory === cat
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product List */}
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
        {products.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400 mb-3 shadow-lg">
              <Barcode size={32} />
            </div>
            <h3 className="text-base font-bold text-white">
              Votre base de stock est vide
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mt-1 mb-5">
              Vous avez une base propre prête à être remplie. Ajoutez vos propres articles un par un ou importez un catalogue existant.
            </p>

            {canCreateProduct ? (
              <div className="flex flex-col sm:flex-row gap-2 w-full max-w-xs">
                <button
                  onClick={handleOpenCreate}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all"
                >
                  <Plus size={16} />
                  <span>Ajouter mon premier article</span>
                </button>

                <label className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer transition-all">
                  <ArrowUpDown size={15} className="text-amber-400" />
                  <span>Importer CSV / JSON</span>
                  <input
                    type="file"
                    accept=".csv,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        try {
                          const content = event.target?.result as string;
                          if (file.name.endsWith('.json')) {
                            const parsed = JSON.parse(content);
                            if (Array.isArray(parsed)) {
                              parsed.forEach((p) => saveProduct(p));
                            } else if (parsed.products && Array.isArray(parsed.products)) {
                              parsed.products.forEach((p: Product) => saveProduct(p));
                            }
                          } else {
                            // Simple CSV parser
                            const lines = content.split(/\r?\n/).filter(Boolean);
                            const header = lines[0].toLowerCase();
                            const separator = header.includes(';') ? ';' : ',';
                            for (let i = 1; i < lines.length; i++) {
                              const cols = lines[i].split(separator).map((c) => c.replace(/^"|"$/g, '').trim());
                              if (cols.length >= 3 && cols[0]) {
                                saveProduct({
                                  code: cols[0] || `SKU-${Date.now()}-${i}`,
                                  barcode: cols[1] || `${Date.now()}${i}`,
                                  name: cols[2] || 'Article importé',
                                  category: cols[3] || 'Général',
                                  purchasePrice: parseFloat(cols[4]) || 0,
                                  sellPriceHT: parseFloat(cols[5]) || 10,
                                  vatRate: parseFloat(cols[6]) || 20,
                                  stockQty: parseInt(cols[7]) || 1,
                                  minStockAlert: parseInt(cols[8]) || 5,
                                  unit: cols[9] || 'U',
                                  aisleLocation: cols[10] || 'Allée A-01',
                                });
                              }
                            }
                          }
                        } catch (err) {
                          alert('Erreur lors de la lecture du fichier : format non reconnu.');
                        }
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 flex items-center gap-1.5">
                <Lock size={12} className="text-amber-400" />
                <span>Création d'articles non autorisée pour ce profil.</span>
              </div>
            )}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="col-span-full text-center py-10 px-4 text-slate-400 bg-slate-900/50 rounded-2xl border border-slate-800/80 m-1">
            <Warehouse size={36} className="mx-auto mb-2 opacity-30 text-amber-400" />
            <p className="text-sm font-bold text-slate-200">
              {filterActive === 'INACTIVE' && inactiveProductsList.length === 0
                ? 'Aucun article désactivé'
                : !showAllCatalogInDepot && searchTerm.trim() === ''
                ? effectiveDepotId === 'ALL'
                  ? 'Aucun article existant en stock'
                  : `Aucun article en stock dans ${selectedDepotObj.name}`
                : 'Aucun article correspondant à la recherche'}
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              {filterActive === 'INACTIVE' && inactiveProductsList.length === 0
                ? 'Tous les articles sont actuellement actifs.'
                : !showAllCatalogInDepot && searchTerm.trim() === ''
                ? "Seuls les articles existants en stock (> 0) sont affichés. Réceptionnez des articles par Bon d'Entrée ou affichez tout le catalogue."
                : 'Modifiez votre recherche ou utilisez le bouton scan laser.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {filterActive !== 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => setFilterActive('ACTIVE')}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Voir articles actifs ({activeProductsList.length})
                </button>
              )}
              {filterActive === 'ACTIVE' && inactiveProductsList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterActive('INACTIVE')}
                  className="px-3 py-1.5 bg-rose-950 hover:bg-rose-900 text-rose-200 text-xs font-bold rounded-lg border border-rose-700/70 cursor-pointer"
                >
                  Voir articles désactivés ({inactiveProductsList.length})
                </button>
              )}
              {!showAllCatalogInDepot && products.length > 0 && (
                <>
                  {onOpenBonEntree && canCreateBonEntree && (
                    <button
                      type="button"
                      onClick={onOpenBonEntree}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <PackagePlus size={14} />
                      <span>
                        {effectiveDepotId === 'ALL' ? "+ Bon d'Entrée" : `+ Bon d'Entrée (${selectedDepotObj.name})`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAllCatalogInDepot(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-lg border border-slate-700 cursor-pointer"
                  >
                    Afficher tout le catalogue ({products.length})
                  </button>
                </>
              )}
            </div>
          </div>
        ) : listViewMode === 'compact' ? (
          visibleProducts.map((prod) => {
            const qtyInScope = getProductStockInDepot(prod, effectiveDepotId);
            const isOutOfStock = qtyInScope === 0;
            const isLowStock = qtyInScope > 0 && qtyInScope <= prod.minStockAlert;
            const prodActive = isProductActive(prod);
            const stockParts = getStockDisplayParts(qtyInScope, prod);

            return (
              <div
                key={prod.id}
                onClick={() => handleOpenDetail(prod)}
                className={`bg-slate-900 rounded-lg px-2.5 py-2 cursor-pointer transition-all shadow-sm border flex items-center justify-between gap-2 ${
                  prodActive
                    ? 'border-slate-800 hover:border-amber-500/40'
                    : 'border-rose-800/60 opacity-75'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span className="font-bold text-amber-400">{prod.code}</span>
                    {!prodActive && (
                      <span className="px-1 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700/80 text-[9px] font-black uppercase">
                        Désactivé
                      </span>
                    )}
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400 truncate">{prod.aisleLocation}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-300 font-semibold tabular-nums">
                      {hasProductColisage(prod)
                        ? `Ctn ${formatCurrency(getCartonSellPriceHT(prod))} / Pcs ${formatCurrency(getPieceSellPriceHT(prod))} HT`
                        : `${formatCurrency(prod.sellPriceHT)} HT`}
                    </span>
                  </div>
                  <div
                    className={`text-xs font-semibold truncate mt-0.5 ${
                      prodActive ? 'text-white' : 'text-slate-300 line-through'
                    }`}
                  >
                    {prod.name}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div
                    className={`px-2 py-0.5 rounded text-xs font-bold tabular-nums flex items-center gap-1 ${
                      isOutOfStock
                        ? 'bg-rose-950/80 text-rose-300 border border-rose-800'
                        : isLowStock
                        ? 'bg-amber-950/80 text-amber-300 border border-amber-800'
                        : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                    }`}
                  >
                    {isOutOfStock && <AlertTriangle size={11} />}
                    <span>{stockParts.primaryText}</span>
                    {stockParts.hasColisage && (
                      <span className="text-[10px] text-sky-300 font-mono">
                        ({stockParts.totalPieces}p)
                      </span>
                    )}
                  </div>
                  {prodActive && onOpenBonEntree && canCreateBonEntree && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenBonEntree();
                      }}
                      className="h-7 px-2 rounded bg-emerald-950/90 hover:bg-emerald-800 text-emerald-300 text-[10px] font-black flex items-center gap-1 border border-emerald-700/60 cursor-pointer"
                      title="Entrée en stock par Bon d'Entrée"
                    >
                      <PackagePlus size={12} />
                      <span className="hidden xs:inline">+BE</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          visibleProducts.map((prod) => {
            const qtyInScope = getProductStockInDepot(prod, effectiveDepotId);
            const isOutOfStock = qtyInScope === 0;
            const isLowStock = qtyInScope > 0 && qtyInScope <= prod.minStockAlert;
            const prodActive = isProductActive(prod);

            return (
              <div
                key={prod.id}
                className={`bg-slate-900 rounded-xl p-2.5 transition-all shadow-sm border ${
                  prodActive
                    ? 'border-slate-800 hover:border-slate-700'
                    : 'border-rose-800/60 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {/* Info Column */}
                  <div
                    onClick={() => handleOpenDetail(prod)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono flex-wrap">
                      <span className="font-bold text-amber-400/90">{prod.code}</span>
                      {!prodActive && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700/80 text-[9px] font-black uppercase">
                          Désactivé
                        </span>
                      )}
                      <span>·</span>
                      <span className="flex items-center gap-0.5 text-slate-300">
                        <MapPin size={10} className="text-slate-400" />
                        {prod.aisleLocation}
                      </span>
                    </div>
                    <h4 className={`text-xs font-semibold mt-0.5 leading-snug line-clamp-1 ${prodActive ? 'text-white' : 'text-slate-300 line-through'}`}>
                      {prod.name}
                    </h4>
                    <div className="flex items-center gap-2 mt-1 text-[11px] flex-wrap">
                      {hasProductColisage(prod) ? (
                        <>
                          <span className="text-slate-200 font-bold tabular-nums">
                            Ctn: {formatCurrency(getCartonSellPriceHT(prod))} <span className="text-[9px] font-normal text-slate-400">HT</span>
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-amber-300 font-bold tabular-nums">
                            Pcs: {formatCurrency(getPieceSellPriceHT(prod))} <span className="text-[9px] font-normal text-slate-400">HT</span>
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-950/80 text-sky-300 border border-sky-700/60 font-bold font-mono">
                            Colis: {prod.piecesPerCarton} pcs/ctn
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-300 font-bold tabular-nums">
                            {formatCurrency(prod.sellPriceHT)} <span className="text-[9px] font-normal text-slate-400">HT</span>
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 text-[10px]">
                            TTC: {formatCurrency(prod.sellPriceHT * (1 + prod.vatRate / 100))}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Stock Quantity Badge & Quick Controls */}
                  {(() => {
                    const stockParts = getStockDisplayParts(qtyInScope, prod);
                    return (
                      <div className="flex flex-col items-end shrink-0 gap-1">
                        <div
                          onClick={() => handleOpenDetail(prod)}
                          className={`px-2 py-0.5 rounded text-xs font-bold tabular-nums cursor-pointer flex items-center gap-1 ${
                            isOutOfStock
                              ? 'bg-rose-950/80 text-rose-300 border border-rose-800'
                              : isLowStock
                              ? 'bg-amber-950/80 text-amber-300 border border-amber-800'
                              : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                          }`}
                        >
                          {isOutOfStock && <AlertTriangle size={11} />}
                          {stockParts.hasColisage ? (
                            <>
                              <span className="font-black">{stockParts.cartons}</span>
                              <span className="text-[10px] font-bold">ctn</span>
                            </>
                          ) : (
                            <>
                              <span>{qtyInScope}</span>
                              <span className="text-[10px] font-normal">{prod.unit}</span>
                            </>
                          )}
                        </div>

                        {stockParts.hasColisage && (
                          <div className="text-[10px] text-sky-300 font-mono font-bold bg-sky-950/60 px-1.5 rounded border border-sky-800/60 text-right leading-tight py-0.5">
                            <div>{stockParts.totalPieces} pcs</div>
                            {stockParts.secondaryText && (
                              <div className="text-[9px] text-amber-300">{stockParts.secondaryText}</div>
                            )}
                          </div>
                        )}

                        {effectiveDepotId !== 'ALL' ? (
                          <div className="text-[9px] text-amber-300 font-mono font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30 text-right leading-tight">
                            <div>{selectedDepotObj.orderPrefix}: {stockParts.primaryText}</div>
                            {stockParts.hasColisage && (
                              <div className="text-[9px] text-sky-300">
                                {stockParts.totalPieces} pcs{stockParts.remainingPieces > 0 ? ` · Reste ${stockParts.remainingPieces} pcs` : ''}
                              </div>
                            )}
                          </div>
                        ) : isSuperAdmin && depots.length > 1 ? (
                          <div className="text-[9px] text-slate-400 font-mono">
                            Total {depots.length} dépôts
                          </div>
                        ) : null}

                    {/* Contrôles de stock : Activer si désactivé, sinon Sortie/Casse et + Bon d'Entrée */}
                    {!prodActive ? (
                      canToggleActive && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            saveProduct({ ...prod, active: true });
                          }}
                          className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95 text-[10px] font-black flex items-center gap-1 shadow-sm cursor-pointer transition-all"
                          title="Réactiver cet article immédiatement"
                        >
                          <Power size={12} />
                          <span>Activer</span>
                        </button>
                      )
                    ) : (
                      <div className="flex items-center gap-1">
                        {canAdjustQty && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (qtyInScope > 0) {
                                handleOpenAdjust(prod, 'OUT');
                              }
                            }}
                            disabled={qtyInScope <= 0}
                            className="w-7 h-7 rounded bg-slate-800 hover:bg-rose-900/50 hover:text-rose-300 active:scale-90 text-slate-400 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center border border-slate-700 transition-colors"
                            title="Sortie / Casse / Démarque"
                          >
                            <MinusCircle size={15} />
                          </button>
                        )}
                        {onOpenBonEntree && canCreateBonEntree && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenBonEntree();
                            }}
                            className="h-7 px-2 rounded bg-emerald-950/90 hover:bg-emerald-800 text-emerald-300 active:scale-95 text-[10px] font-black flex items-center gap-1 border border-emerald-700/60 transition-colors cursor-pointer shadow-sm"
                            title="Entrée en stock uniquement par Bon d'Entrée chronologique"
                          >
                            <PackagePlus size={13} className="shrink-0 stroke-[2.5]" />
                            <span>+ BE</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                    );
                  })()}
                </div>
              </div>
            );
          })
        )}
        {filteredProducts.length > visibleProducts.length && (
          <div className="pt-2 pb-1 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setDisplayLimit((prev) => prev + 80)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Afficher plus ({visibleProducts.length} / {filteredProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setDisplayLimit(filteredProducts.length)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold rounded-xl border border-slate-800 cursor-pointer"
            >
              Tout afficher
            </button>
          </div>
        )}
      </div>

      {/* Product Detail Modal */}
      {isDetailOpen && activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2 min-w-0">
                <Tag size={16} className="text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
                  Fiche Article: {activeProduct.code}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {onOpenPrintReceipt && canPrintStock && (
                  <button
                    onClick={() =>
                      onOpenPrintReceipt({
                        type: 'STOCK_PRODUCT',
                        item: {
                          ...activeProduct,
                          depotId: effectiveDepotId,
                          depotName:
                            effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : selectedDepotObj.name,
                        },
                      })
                    }
                    className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                    title="Imprimer la fiche de stock sur rouleau thermique 80mm"
                  >
                    <Printer size={13} />
                    <span>Ticket 80mm</span>
                  </button>
                )}
                <button
                  onClick={() => setIsDetailOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Activer / Désactiver l'article directement dans sa Fiche Article */}
              <label
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 select-none transition-colors ${
                  !canToggleActive
                    ? 'opacity-70 cursor-not-allowed'
                    : 'cursor-pointer'
                } ${
                  isProductActive(activeProduct)
                    ? 'bg-emerald-950/30 border-emerald-700/50 hover:border-emerald-500/70'
                    : 'bg-rose-950/40 border-rose-700/60 hover:border-rose-500/80'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    disabled={!canToggleActive}
                    checked={isProductActive(activeProduct)}
                    onChange={(e) => {
                      if (!canToggleActive) return;
                      const nextActive = e.target.checked;
                      const updated = saveProduct({
                        ...activeProduct,
                        active: nextActive,
                      });
                      setActiveProduct(updated);
                    }}
                    className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold flex items-center gap-1.5 ${
                        isProductActive(activeProduct) ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      <span>
                        {isProductActive(activeProduct)
                          ? 'Article actif (utilisable)'
                          : 'Article désactivé (non utilisé)'}
                      </span>
                      {!canToggleActive && <Lock size={11} className="text-slate-400 shrink-0" />}
                    </div>
                    <div className="text-[10px] text-slate-400 leading-tight">
                      {!canToggleActive
                        ? 'Modification du statut non autorisée pour ce compte.'
                        : isProductActive(activeProduct)
                        ? "Décochez pour désactiver et masquer cet article des commandes, factures et bons d'entrée."
                        : "Masqué des commandes, factures et bons d'entrée. Cochez pour le réactiver."}
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase shrink-0 border ${
                    isProductActive(activeProduct)
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {isProductActive(activeProduct) ? 'Actif' : 'Désactivé'}
                </span>
              </label>

              <div>
                <h3 className="text-base font-bold text-white leading-tight">
                  {activeProduct.name}
                </h3>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-400">
                  <span>Catégorie: <strong className="text-slate-200">{activeProduct.category}</strong></span>
                  <span>·</span>
                  <span className="flex items-center gap-1 text-amber-400 font-medium">
                    <MapPin size={12} />
                    {activeProduct.aisleLocation}
                  </span>
                </div>
              </div>

              {/* Barcode Graphic */}
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex flex-col items-center">
                <BarcodeDisplay code={activeProduct.barcode} height={42} showText={true} />
              </div>

              {/* Stock status indicator scoped to effectiveDepotId */}
              {(() => {
                const detailQty = getProductStockInDepot(activeProduct, effectiveDepotId);
                const detailParts = getStockDisplayParts(detailQty, activeProduct);
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-center">
                        <div className="text-[10px] text-slate-400">
                          {effectiveDepotId === 'ALL' ? 'Stock Global' : selectedDepotObj.name}
                        </div>
                        <div className={`text-lg font-black tabular-nums mt-0.5 ${
                          detailQty === 0
                            ? 'text-rose-400'
                            : detailQty <= activeProduct.minStockAlert
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}>
                          {detailParts.hasColisage ? (
                            <>
                              {detailParts.cartons} <span className="text-xs font-bold">ctn</span>
                            </>
                          ) : (
                            <>
                              {detailQty} <span className="text-xs font-normal text-slate-400">{activeProduct.unit}</span>
                            </>
                          )}
                        </div>
                        {detailParts.hasColisage && (
                          <div className="mt-1 space-y-0.5">
                            <div className="text-xs text-sky-300 font-mono font-black">
                              {detailParts.totalPieces} pcs
                            </div>
                            {detailParts.secondaryText && (
                              <div className="text-[10px] text-amber-300 font-mono font-bold">
                                {detailParts.secondaryText}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-center">
                        <div className="text-[10px] text-slate-400">Alerte Minimum</div>
                        <div className="text-lg font-bold text-slate-300 tabular-nums mt-0.5">
                          {activeProduct.minStockAlert} <span className="text-xs font-normal text-slate-400">{activeProduct.unit}</span>
                        </div>
                      </div>
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-center">
                        <div className="text-[10px] text-slate-400">
                          {hasProductColisage(activeProduct) ? 'Prix Carton HT' : 'Prix Vente HT'}
                        </div>
                        <div className="text-base font-bold text-amber-400 tabular-nums mt-0.5">
                          {formatCurrency(getCartonSellPriceHT(activeProduct))}
                        </div>
                      </div>
                    </div>
                    {hasProductColisage(activeProduct) && (
                      <div className="p-2.5 bg-sky-950/50 rounded-xl border border-sky-700/50 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sky-300 font-bold">
                            Colisage : {activeProduct.piecesPerCarton} pcs/ctn
                          </span>
                          <span className="text-slate-400 font-mono text-[10px]">
                            (Calculé : {formatCurrency(getCalculatedPieceSellPriceHT(activeProduct))} HT/pcs)
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[11px] flex-wrap">
                          <span className="font-bold text-amber-300">
                            Pièce : {formatCurrency(getPieceSellPriceHT(activeProduct))} HT ({formatCurrency(getPieceSellPriceTTC(activeProduct))} TTC)
                          </span>
                          <span className="font-black text-white">
                            Carton : {formatCurrency(getCartonSellPriceTTC(activeProduct))} TTC
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Breakdown by depot (Super Admin only) */}
              {isSuperAdmin && depots.length > 0 && (
                <div className="p-2.5 bg-slate-950/70 rounded-xl border border-amber-500/20 space-y-1.5">
                  <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                    <Warehouse size={12} />
                    <span>Répartition par Dépôt (Super Admin)</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {depots.map((d) => {
                      const dQty = getProductStockInDepot(activeProduct, d.id);
                      const dParts = getStockDisplayParts(dQty, activeProduct);
                      return (
                        <div
                          key={d.id}
                          className={`p-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-1 ${
                            effectiveDepotId === d.id
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="truncate font-semibold">{d.name}</span>
                          <div className={`font-mono font-bold shrink-0 text-right leading-tight ${dQty > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {dParts.hasColisage ? (
                              <>
                                <div>{dParts.cartons} ctn</div>
                                <div className="text-[10px] text-sky-300">
                                  {dParts.totalPieces} pcs{dParts.remainingPieces > 0 ? ` (+${dParts.remainingPieces}p)` : ''}
                                </div>
                              </>
                            ) : (
                              dQty
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pricing & Margin info (Marge calculée entre Prix Achat HT et Prix Vente HT) */}
              {(() => {
                const hasCol = hasProductColisage(activeProduct);
                const ppc = getPiecesPerCarton(activeProduct);
                const paCartonHT = Number(activeProduct.purchasePrice) || 0;
                const pvCartonHT = Number(activeProduct.sellPriceHT) || 0;
                const paPieceHT = hasCol ? Number((paCartonHT / ppc).toFixed(3)) : paCartonHT;
                const pvPieceHT = hasCol ? getPieceSellPriceHT(activeProduct) : pvCartonHT;
                const marginCartonHT = Number((pvCartonHT - paCartonHT).toFixed(3));
                const marginCartonRate = paCartonHT > 0 ? Number(((marginCartonHT / paCartonHT) * 100).toFixed(2)) : 0;
                const marginPieceHT = Number((pvPieceHT - paPieceHT).toFixed(3));
                const marginPieceRate = paPieceHT > 0 ? Number(((marginPieceHT / paPieceHT) * 100).toFixed(2)) : 0;

                return (
                  <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-xs space-y-1">
                    {canViewPurchasePrice && (
                      <div className="flex justify-between text-slate-400">
                        <span>{hasCol ? "Prix d'Achat Carton HT :" : "Prix d'Achat HT :"}</span>
                        <span className="text-slate-200 font-mono">{formatCurrency(paCartonHT)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-400">
                      <span>{hasCol ? 'Prix de Vente Carton HT :' : 'Prix de Vente HT :'}</span>
                      <span className="text-white font-bold font-mono">{formatCurrency(pvCartonHT)}</span>
                    </div>
                    {hasCol && (
                      <>
                        {canViewPurchasePrice && (
                          <div className="flex justify-between text-slate-400">
                            <span>Prix d&apos;Achat Pièce HT (÷{ppc}) :</span>
                            <span className="text-slate-300 font-mono">{formatCurrency(paPieceHT)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-400">
                          <span>Prix de Vente Pièce HT :</span>
                          <span className="text-sky-300 font-bold font-mono">{formatCurrency(pvPieceHT)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-slate-400">
                      <span>Taux TVA :</span>
                      <span className="text-slate-200 font-mono">{activeProduct.vatRate}%</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>{hasCol ? 'Prix Carton TTC :' : 'Prix Public TTC :'}</span>
                      <span className="text-slate-100 font-bold font-mono">
                        {formatCurrency(pvCartonHT * (1 + activeProduct.vatRate / 100))}
                      </span>
                    </div>
                    {(() => {
                      const catsWithPrices = priceCategories.filter((cat) =>
                        hasProductCategoryPrice(activeProduct, cat)
                      );
                      if (catsWithPrices.length === 0) return null;
                      return (
                        <div className="pt-1.5 mt-1 border-t border-slate-800/80 space-y-1">
                          <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                            <Tag size={11} />
                            <span>Prix de vente TTC par catégorie :</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {catsWithPrices.map((cat) => {
                              const catCartonTTC = getCategoryCartonSellPriceTTC(activeProduct, cat);
                              const catPieceTTC = getCategoryPieceSellPriceTTC(activeProduct, cat);
                              return (
                                <div
                                  key={cat}
                                  className="px-2 py-1 rounded-lg bg-slate-900 border border-amber-500/30 flex items-center justify-between text-[11px]"
                                >
                                  <span className="font-bold text-amber-200">{cat}</span>
                                  <span className="font-mono font-bold text-white">
                                    {hasCol
                                      ? `Ctn ${formatCurrency(catCartonTTC)} · Pcs ${formatCurrency(catPieceTTC)}`
                                      : `${formatCurrency(catCartonTTC)} TTC`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                    {canViewPurchasePrice && (
                      <div className="pt-1 border-t border-slate-800 space-y-1">
                        <div className="flex justify-between text-slate-400">
                          <span>{hasCol ? 'Marge Carton HT (PV HT - PA HT) :' : 'Marge Brute HT (PV HT - PA HT) :'}</span>
                          <span className={`font-bold font-mono ${marginCartonHT >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {marginCartonHT >= 0 ? '+' : ''}
                            {formatCurrency(marginCartonHT)} ({marginCartonRate.toFixed(2)}%)
                          </span>
                        </div>
                        {hasCol && (
                          <div className="flex justify-between text-slate-400">
                            <span>Marge Pièce HT (PV HT - PA HT) :</span>
                            <span className={`font-bold font-mono ${marginPieceHT >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {marginPieceHT >= 0 ? '+' : ''}
                              {formatCurrency(marginPieceHT)} ({marginPieceRate.toFixed(2)}%)
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Stock Movements on this product (Affichage du jour par défaut, historique complet conservé) */}
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-slate-300 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <History size={14} className="text-amber-400" />
                    <span>Mouvements Stock</span>
                  </div>
                  {/* Scope filter: Aujourd'hui (par défaut) vs Tout l'historique */}
                  <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setProductHistoryScope('TODAY')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        productHistoryScope === 'TODAY'
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Aujourd'hui ({productTodayMovements.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductHistoryScope('ALL')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        productHistoryScope === 'ALL'
                          ? 'bg-slate-700 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Tout ({productAllMovements.length})
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {displayedProductMovements.map((m) => (
                    <div
                      key={m.id}
                      className="p-2 bg-slate-950 rounded-lg border border-slate-800/80 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="text-slate-200 font-medium">{m.reason}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {isToday(m.date) ? `Aujourd'hui à ${formatTimeOnly(m.date)}` : formatDate(m.date)} · {m.operator}
                        </div>
                      </div>
                      <div className={`font-bold font-mono text-right ${
                        m.type === 'IN' ? 'text-emerald-400' : 'text-rose-400'
                      }`}>
                        <div>{m.type === 'IN' ? `+${m.qty}` : `-${m.qty}`} {activeProduct.unit}</div>
                        <div className="text-[9px] text-slate-500 font-normal">
                          {m.previousQty} → {m.newQty}
                        </div>
                      </div>
                    </div>
                  ))}

                  {productHistoryScope === 'TODAY' && productTodayMovements.length === 0 && (
                    <div className="p-2.5 bg-slate-950/70 border border-slate-800/80 rounded-lg text-center">
                      <p className="text-[11px] text-slate-400 font-medium">
                        Aucun mouvement enregistré aujourd'hui.
                      </p>
                      {productAllMovements.length > 0 ? (
                        <p className="text-[10px] text-slate-500 mt-1">
                          L'historique complet ({productAllMovements.length} mouvement{productAllMovements.length > 1 ? 's' : ''} antérieur{productAllMovements.length > 1 ? 's' : ''}) reste bien sauvegardé.{' '}
                          <button
                            type="button"
                            onClick={() => setProductHistoryScope('ALL')}
                            className="text-amber-400 underline font-semibold hover:text-amber-300 ml-1 inline"
                          >
                            Voir tout l'historique
                          </button>
                        </p>
                      ) : (
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Aucun mouvement enregistré pour cet article.
                        </p>
                      )}
                    </div>
                  )}

                  {productHistoryScope === 'ALL' && productAllMovements.length === 0 && (
                    <div className="text-[11px] text-slate-500 italic py-2 text-center">
                      Aucun mouvement enregistré pour le moment.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Actions Footer */}
            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {onOpenBonEntree && canCreateBonEntree && (
                  <button
                    onClick={() => {
                      setIsDetailOpen(false);
                      onOpenBonEntree();
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                    title="Entrée en stock exclusivement par Bon d'Entrée chronologique avec traçabilité fournisseur et dépôt"
                  >
                    <PackagePlus size={14} className="stroke-[2.5]" />
                    <span>+ Bon d'Entrée</span>
                  </button>
                )}
                {canAdjustQty && (
                  <button
                    onClick={() => handleOpenAdjust(activeProduct, 'OUT')}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1"
                  >
                    <MinusCircle size={14} />
                    <span>Sortie / Perte</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {onOpenPrintReceipt && canPrintStock && (
                  <button
                    onClick={() => {
                      onOpenPrintReceipt({
                        type: 'STOCK_PRODUCT',
                        item: {
                          ...activeProduct,
                          depotId: effectiveDepotId,
                          depotName:
                            effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : selectedDepotObj.name,
                        },
                      });
                    }}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg transition-colors flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                    title="Imprimer la fiche de stock de cet article sur papier thermique 80mm"
                  >
                    <Printer size={14} />
                    <span>Imprimer Fiche (80mm)</span>
                  </button>
                )}
                {(canEditProduct || canEditPrices || canToggleActive) && (
                  <button
                    onClick={() => {
                      setIsDetailOpen(false);
                      handleOpenEdit(activeProduct);
                    }}
                    className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Edit2 size={13} />
                    <span>Modifier</span>
                  </button>
                )}
                {canEditProduct && (
                  <button
                    onClick={() => {
                      if (window.confirm(`Supprimer définitivement l'article ${activeProduct.name} ?`)) {
                        deleteProduct(activeProduct.id);
                        setIsDetailOpen(false);
                      }
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-700 rounded-lg"
                    title="Supprimer article"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Adjust Stock Modal - Démarque / Casse / Sortie uniquement */}
      {isAdjustModalOpen && activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <MinusCircle size={14} className="text-rose-400" />
                <span>Sortie de Stock / Casse / Démarque</span>
              </h4>
              <button onClick={() => setIsAdjustModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="text-xs text-slate-300">
              Article: <strong className="text-white">{activeProduct.name}</strong>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Stock ({effectiveDepotId === 'ALL' ? activeDepot.name : selectedDepotObj.name}):{' '}
                <span className="font-bold text-amber-400">
                  {getStockDisplayParts(
                    getProductStockInDepot(activeProduct, effectiveDepotId !== 'ALL' ? effectiveDepotId : activeDepot.id),
                    activeProduct
                  ).inlineText}
                </span>
              </div>
            </div>

            {/* Strict Company Rule Banner */}
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold text-[11px]">
                <ShieldCheck size={13} className="shrink-0" />
                <span>Règle d'entreprise : Entrée via Bon d'Entrée seul</span>
              </div>
              <p className="text-[10px] text-slate-300 leading-relaxed">
                Aucune entrée directe n'est permise ici. Pour ajouter du stock, créez un Bon d'Entrée chronologique avec fournisseur et dépôt.
              </p>
              {onOpenBonEntree && (
                <button
                  type="button"
                  onClick={() => {
                    setIsAdjustModalOpen(false);
                    setIsDetailOpen(false);
                    onOpenBonEntree();
                  }}
                  className="w-full mt-1 py-1 px-2 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <PackagePlus size={13} />
                  <span>Créer un Bon d'Entrée (BE)</span>
                </button>
              )}
            </div>

            {/* Quantity to remove */}
            {(() => {
              const maxAdjustPieces = getProductStockInDepot(
                activeProduct,
                effectiveDepotId !== 'ALL' ? effectiveDepotId : activeDepot.id
              );
              const canCol = hasProductColisage(activeProduct);
              const ppc = canCol ? getPiecesPerCarton(activeProduct) : 1;
              const maxCartons = Math.floor(maxAdjustPieces / ppc);
              const maxInputQty = adjustUnit === 'CARTON' ? Math.max(0, maxCartons) : maxAdjustPieces;
              const deductPieces = adjustUnit === 'CARTON' ? adjustQty * ppc : adjustQty;

              return (
                <>
                  {canCol && (
                    <div className="flex items-center justify-between gap-2 bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800">
                      <span className="text-[11px] font-semibold text-sky-300">
                        Unité de sortie ({ppc} pcs/ctn) :
                      </span>
                      <div className="flex bg-slate-900 p-0.5 rounded-md border border-slate-700">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustUnit('PIECE');
                            setAdjustQty(1);
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                            adjustUnit === 'PIECE' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Pièce
                        </button>
                        <button
                          type="button"
                          disabled={maxCartons < 1}
                          onClick={() => {
                            setAdjustUnit('CARTON');
                            setAdjustQty(1);
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors disabled:opacity-30 ${
                            adjustUnit === 'CARTON' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Carton ({ppc})
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Quantité à déduire ({adjustUnit === 'CARTON' ? 'Cartons' : activeProduct.unit})
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAdjustQty((q) => Math.max(1, q - 1))}
                        className="w-10 h-10 rounded-lg bg-slate-800 text-slate-200 font-bold hover:bg-slate-700 cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, maxInputQty)}
                        value={adjustQty}
                        onChange={(e) =>
                          setAdjustQty(Math.min(Math.max(1, maxInputQty), Math.max(1, parseInt(e.target.value) || 1)))
                        }
                        className="flex-1 bg-slate-950 border border-slate-700 rounded-lg py-2 text-center text-sm font-bold text-white focus:outline-none focus:border-amber-400 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setAdjustQty((q) => Math.min(Math.max(1, maxInputQty), q + 1))}
                        className="w-10 h-10 rounded-lg bg-slate-800 text-slate-200 font-bold hover:bg-slate-700 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    {canCol && adjustUnit === 'CARTON' && (
                      <div className="text-[10px] text-sky-300 font-mono mt-1 text-center">
                        Déduit {deductPieces} pcs du stock ({adjustQty} ctn × {ppc})
                      </div>
                    )}
                  </div>

                  {/* Reasons for exit */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Motif obligatoire de la sortie
                    </label>
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Ex: Démarque / Casse, Produit périmé, Perte..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['Démarque / Casse', 'Produit endommagé', 'Périmé / Rebut', 'Perte / Écart inventaire'].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setAdjustReason(m)}
                          className="text-[10px] px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 cursor-pointer"
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAdjustModalOpen(false)}
                      className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={submitAdjust}
                      disabled={maxAdjustPieces <= 0 || deductPieces > maxAdjustPieces}
                      className="flex-1 py-2 text-xs font-bold rounded-lg transition-colors bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Confirmer -{adjustUnit === 'CARTON' ? `${adjustQty} ctn (${deductPieces} pcs)` : `${adjustQty} ${activeProduct.unit}`}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {isEditModalOpen && editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                {editingProduct.id ? 'Modifier Article' : 'Nouvel Article en Stock'}
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="flex-1 overflow-y-auto p-4 space-y-3">
              {(() => {
                const lockMetaFields = Boolean(editingProduct.id) && !canEditProduct;
                const lockPriceFields = Boolean(editingProduct.id) && !canEditPrices;
                return (
                  <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Désignation / Nom de l'article *
                </label>
                <input
                  type="text"
                  required
                  disabled={lockMetaFields}
                  value={editingProduct.name || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  placeholder="Ex: Disqueuse 125mm, Boîte de vis 5x60..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Référence SKU *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={lockMetaFields}
                    value={editingProduct.code || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, code: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Code-Barres EAN (13 chiffres)
                  </label>
                  <input
                    type="text"
                    disabled={lockMetaFields}
                    value={editingProduct.barcode || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, barcode: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Catégorie
                  </label>
                  <input
                    type="text"
                    disabled={lockMetaFields}
                    value={editingProduct.category || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                    placeholder="Quincaillerie, Outillage, etc."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Emplacement Magasin (Allée)
                  </label>
                  <input
                    type="text"
                    disabled={lockMetaFields}
                    value={editingProduct.aisleLocation || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, aisleLocation: e.target.value })}
                    placeholder="Allée A-03, Rayon 2..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                    <span>
                      {editingProduct.hasColisage
                        ? `PA Carton HT (${config.currency})`
                        : `Prix Achat HT (${config.currency})`}
                    </span>
                    {(!canViewPurchasePrice || lockPriceFields) && <Lock size={10} className="text-slate-400" />}
                  </label>
                  {canViewPurchasePrice ? (
                    <input
                      type="number"
                      step="0.001"
                      disabled={lockPriceFields}
                      value={editingProduct.purchasePrice ?? ''}
                      onChange={(e) => setEditingProduct({ ...editingProduct, purchasePrice: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  ) : (
                    <div className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-500 font-mono flex items-center gap-1">
                      <Lock size={11} />
                      <span>Masqué</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                    <span>
                      {editingProduct.hasColisage
                        ? `Prix Carton HT (${config.currency}) *`
                        : `Prix Vente HT (${config.currency}) *`}
                    </span>
                    {lockPriceFields && <Lock size={10} className="text-slate-400" />}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    disabled={lockPriceFields}
                    value={editingProduct.sellPriceHT ?? ''}
                    onChange={(e) => {
                      if (lockPriceFields) return;
                      const nextCartonHT = parseFloat(e.target.value) || 0;
                      setColisagePriceError(null);
                      if (editingProduct.hasColisage) {
                        const ppc = Math.max(2, Number(editingProduct.piecesPerCarton) || 2);
                        const prevCartonHT = Number(editingProduct.sellPriceHT) || 0;
                        const prevCalcPiece = Number((prevCartonHT / ppc).toFixed(3));
                        const nextCalcPiece = Number((nextCartonHT / ppc).toFixed(3));
                        const currentPiece =
                          editingProduct.pieceSellPriceHT !== undefined
                            ? Number(editingProduct.pieceSellPriceHT)
                            : prevCalcPiece;
                        const nextPiece =
                          currentPiece < nextCalcPiece || Math.abs(currentPiece - prevCalcPiece) < 0.001
                            ? nextCalcPiece
                            : currentPiece;
                        setEditingProduct({
                          ...editingProduct,
                          sellPriceHT: nextCartonHT,
                          pieceSellPriceHT: nextPiece,
                        });
                      } else {
                        setEditingProduct({ ...editingProduct, sellPriceHT: nextCartonHT });
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                    <span>TVA (%)</span>
                    {lockPriceFields && <Lock size={10} className="text-slate-400" />}
                  </label>
                  <input
                    type="number"
                    disabled={lockPriceFields}
                    value={editingProduct.vatRate ?? config.taxRateDefault ?? 19}
                    onChange={(e) => {
                      if (lockPriceFields) return;
                      setEditingProduct({ ...editingProduct, vatRate: parseFloat(e.target.value) || 0 });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  {editingProduct.id ? (
                    (() => {
                      const ppcVal = Math.max(2, Number(editingProduct.piecesPerCarton) || 2);
                      const rawQty = Number(editingProduct.stockQty || 0);
                      const effectiveQty =
                        editingProduct.hasColisage && convertExistingStockToCartons && originalProductForEdit
                          ? Math.round((originalProductForEdit.stockQty || 0) * ppcVal)
                          : rawQty;
                      const previewParts = getStockDisplayParts(effectiveQty, {
                        hasColisage: Boolean(editingProduct.hasColisage),
                        piecesPerCarton: ppcVal,
                        unit: editingProduct.unit,
                      });
                      return (
                        <>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Stock Actuel (Verrouillé)
                          </label>
                          {editingProduct.hasColisage ? (
                            <div className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-amber-300 opacity-90">
                              <div>
                                {previewParts.cartons} ctn
                                {previewParts.remainingPieces > 0 ? ` + ${previewParts.remainingPieces} pcs` : ''}
                              </div>
                              <div className="text-[10px] text-sky-300 font-normal">
                                = {effectiveQty} pcs
                              </div>
                            </div>
                          ) : (
                            <input
                              type="number"
                              disabled
                              value={editingProduct.stockQty ?? 0}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-amber-300 opacity-60 cursor-not-allowed"
                            />
                          )}
                          <p className="text-[9px] text-amber-400/90 mt-0.5 leading-tight">
                            Mise à jour exclusivement par Bon d'Entrée.
                          </p>
                        </>
                      );
                    })()
                  ) : editingProduct.hasColisage ? (
                    (() => {
                      const ppcVal = Math.max(2, Number(editingProduct.piecesPerCarton) || 2);
                      const totalInitPcs = Math.max(0, initialCartons) * ppcVal + Math.max(0, initialExtraPieces);
                      return (
                        <>
                          <label className="block text-[11px] font-semibold text-sky-300 mb-1">
                            Stock Initial (Ctn / Pcs)
                          </label>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min={0}
                              value={initialCartons}
                              onChange={(e) => setInitialCartons(Math.max(0, parseInt(e.target.value, 10) || 0))}
                              className="w-1/2 bg-slate-950 border border-sky-600/70 rounded-lg px-1.5 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-sky-400"
                              title="Cartons"
                              placeholder="Ctn"
                            />
                            <input
                              type="number"
                              min={0}
                              value={initialExtraPieces}
                              onChange={(e) => setInitialExtraPieces(Math.max(0, parseInt(e.target.value, 10) || 0))}
                              className="w-1/2 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-400"
                              title="Pièces en plus"
                              placeholder="+Pcs"
                            />
                          </div>
                          <p className="text-[9px] text-sky-300 font-mono mt-0.5 leading-tight">
                            {initialCartons} ctn{initialExtraPieces > 0 ? ` + ${initialExtraPieces} pcs` : ''} = {totalInitPcs} pcs
                          </p>
                        </>
                      );
                    })()
                  ) : (
                    <>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Stock Initial
                      </label>
                      <input
                        type="number"
                        value={editingProduct.stockQty ?? 0}
                        onChange={(e) => setEditingProduct({ ...editingProduct, stockQty: parseInt(e.target.value) || 0 })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                    </>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Seuil Alerte {editingProduct.hasColisage ? '(pcs)' : ''}
                  </label>
                  <input
                    type="number"
                    disabled={lockMetaFields}
                    value={editingProduct.minStockAlert ?? 5}
                    onChange={(e) => setEditingProduct({ ...editingProduct, minStockAlert: parseInt(e.target.value) || 0 })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Unité
                  </label>
                  <select
                    disabled={lockMetaFields}
                    value={editingProduct.unit || 'U'}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="U">Unité (U)</option>
                    <option value="BOÎTE">Boîte</option>
                    <option value="CARTON">Carton</option>
                    <option value="LOT">Lot</option>
                    <option value="COURONNE">Couronne</option>
                    <option value="FÛT">Fût</option>
                    <option value="M">Mètre</option>
                    <option value="KG">Kilogramme</option>
                    <option value="L">Litre</option>
                  </select>
                </div>
              </div>

              {/* Colisage (Vente en Pièce ou Carton) */}
              <div className="p-2.5 bg-slate-950 rounded-xl border border-sky-800/60 space-y-2.5">
                <label className={`flex items-center gap-2.5 select-none ${lockMetaFields ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={lockMetaFields}
                    checked={Boolean(editingProduct.hasColisage)}
                    onChange={(e) => {
                      if (lockMetaFields) return;
                      const checked = e.target.checked;
                      const ppc =
                        editingProduct.piecesPerCarton && editingProduct.piecesPerCarton >= 2
                          ? editingProduct.piecesPerCarton
                          : 12;
                      const cartonHT = Number(editingProduct.sellPriceHT) || 0;
                      const calcPieceHT = Number((cartonHT / ppc).toFixed(3));
                      setColisagePriceError(null);
                      if (checked) {
                        if (
                          editingProduct.id &&
                          originalProductForEdit &&
                          !originalProductForEdit.hasColisage &&
                          (originalProductForEdit.stockQty || 0) > 0
                        ) {
                          setConvertExistingStockToCartons(true);
                        } else if (!editingProduct.id) {
                          setInitialCartons(Math.max(0, Number(editingProduct.stockQty) || 0));
                          setInitialExtraPieces(0);
                        }
                      } else {
                        setConvertExistingStockToCartons(false);
                        if (!editingProduct.id) {
                          setEditingProduct({
                            ...editingProduct,
                            hasColisage: false,
                            piecesPerCarton: ppc,
                            pieceSellPriceHT: undefined,
                            stockQty: initialCartons,
                          });
                          return;
                        }
                      }
                      setEditingProduct({
                        ...editingProduct,
                        hasColisage: checked,
                        piecesPerCarton: ppc,
                        pieceSellPriceHT: checked ? calcPieceHT : undefined,
                      });
                    }}
                    className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-bold text-sky-300">
                      Activer le Colisage (Vente en Pièce / Carton)
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Divise le prix carton par le colisage pour calculer le prix pièce (modifiable ≥ prix calculé, sans toucher au prix carton)
                    </div>
                  </div>
                </label>

                {editingProduct.hasColisage && (() => {
                  const ppc = Math.max(2, Number(editingProduct.piecesPerCarton) || 2);
                  const cartonHT = Number(editingProduct.sellPriceHT) || 0;
                  const vat = Number(editingProduct.vatRate ?? config.taxRateDefault ?? 19);
                  const cartonTTC = Number((cartonHT * (1 + vat / 100)).toFixed(3));
                  const calcPieceHT = Number((cartonHT / ppc).toFixed(3));
                  const calcPieceTTC = Number((calcPieceHT * (1 + vat / 100)).toFixed(3));
                  const pieceHT =
                    editingProduct.pieceSellPriceHT !== undefined
                      ? Number(editingProduct.pieceSellPriceHT)
                      : calcPieceHT;
                  const pieceTTC = Number((pieceHT * (1 + vat / 100)).toFixed(3));
                  const isBelowMin = pieceHT < calcPieceHT;

                  return (
                    <div className="pt-2 border-t border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                        <div>
                          <label className="block text-[11px] font-semibold text-sky-300 mb-1">
                            Nombre de pièces par carton *
                          </label>
                          <input
                            type="number"
                            min={2}
                            step={1}
                            required
                            disabled={lockMetaFields}
                            value={editingProduct.piecesPerCarton ?? ''}
                            onChange={(e) => {
                              if (lockMetaFields) return;
                              const raw = e.target.value;
                              setColisagePriceError(null);
                              if (raw === '') {
                                setEditingProduct({
                                  ...editingProduct,
                                  piecesPerCarton: undefined,
                                });
                                return;
                              }
                              const parsed = parseInt(raw, 10);
                              if (Number.isNaN(parsed)) return;
                              if (parsed >= 2) {
                                const nextCalcPieceHT = Number((cartonHT / parsed).toFixed(3));
                                setEditingProduct({
                                  ...editingProduct,
                                  piecesPerCarton: parsed,
                                  pieceSellPriceHT: lockPriceFields ? editingProduct.pieceSellPriceHT : nextCalcPieceHT,
                                });
                              } else {
                                setEditingProduct({
                                  ...editingProduct,
                                  piecesPerCarton: parsed,
                                });
                              }
                            }}
                            onBlur={() => {
                              if (lockMetaFields) return;
                              const safePpc = Math.max(2, Number(editingProduct.piecesPerCarton) || 2);
                              if (editingProduct.piecesPerCarton !== safePpc) {
                                const nextCalcPieceHT = Number((cartonHT / safePpc).toFixed(3));
                                setEditingProduct({
                                  ...editingProduct,
                                  piecesPerCarton: safePpc,
                                  pieceSellPriceHT: lockPriceFields ? editingProduct.pieceSellPriceHT : nextCalcPieceHT,
                                });
                              }
                            }}
                            placeholder="Ex: 12, 24..."
                            className="w-full bg-slate-900 border border-sky-600/70 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-sky-400 disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                        </div>

                        <div className="p-2 bg-slate-900/90 rounded-lg border border-slate-800 text-[10px] space-y-0.5 font-mono">
                          <div className="text-slate-400 flex items-center justify-between gap-1">
                            <span>Prix Carton (inchangé) :</span>
                            <span className="text-white font-bold">
                              {formatCurrency(cartonHT)} HT
                            </span>
                          </div>
                          <div className="text-slate-400 flex items-center justify-between gap-1">
                            <span>Carton TTC :</span>
                            <span className="text-slate-200 font-semibold">
                              {formatCurrency(cartonTTC)}
                            </span>
                          </div>
                          <div className="text-sky-300 flex items-center justify-between gap-1 pt-0.5 border-t border-slate-800">
                            <span>Division (÷ {ppc}) :</span>
                            <span className="font-bold text-amber-300">
                              {formatCurrency(calcPieceHT)} HT
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Conservation du stock réel en cartons lors de l'activation ou correction */}
                      {editingProduct.id && originalProductForEdit && originalProductForEdit.stockQty > 0 && (() => {
                        const origQty = originalProductForEdit.stockQty;
                        const wasColisage = Boolean(originalProductForEdit.hasColisage);
                        const currentParts = getStockDisplayParts(origQty, {
                          hasColisage: true,
                          piecesPerCarton: ppc,
                          unit: editingProduct.unit,
                        });
                        const needsAttention = !wasColisage || currentParts.cartons === 0;

                        return (
                          <div
                            className={`p-2.5 rounded-lg border space-y-1.5 ${
                              convertExistingStockToCartons
                                ? 'bg-emerald-950/50 border-emerald-600/70'
                                : needsAttention
                                ? 'bg-amber-950/40 border-amber-600/70'
                                : 'bg-slate-900/80 border-slate-700'
                            }`}
                          >
                            <label className={`flex items-start gap-2 select-none ${lockMetaFields ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                              <input
                                type="checkbox"
                                disabled={lockMetaFields}
                                checked={convertExistingStockToCartons}
                                onChange={(e) => {
                                  if (lockMetaFields) return;
                                  setConvertExistingStockToCartons(e.target.checked);
                                }}
                                className="w-4 h-4 mt-0.5 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0 shrink-0"
                              />
                              <div className="text-[11px] leading-snug">
                                <div className="font-bold text-emerald-300">
                                  {wasColisage
                                    ? `Corriger le stock : ces ${origQty} unités sont des cartons`
                                    : `Conserver le stock réel en cartons (${origQty} cartons)`}
                                </div>
                                <div className="text-[10px] text-slate-300 mt-0.5 font-mono">
                                  {convertExistingStockToCartons ? (
                                    <span className="text-emerald-200 font-bold">
                                      ✓ Stock conservé : {origQty} ctn ({origQty * ppc} pcs)
                                    </span>
                                  ) : (
                                    <span className="text-amber-300">
                                      Lecture actuelle en pièces : {currentParts.inlineText}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>
                            {!convertExistingStockToCartons && currentParts.cartons === 0 && (
                              <div className="text-[10px] text-amber-200/90 pl-6 leading-tight">
                                Ces {origQty} unités étaient lues comme {origQty} pièce(s) (0 carton). Cochez ci-dessus pour conserver {origQty} cartons ({origQty * ppc} pcs).
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Prix Pièce calculé & modifiable (>= Prix calculé, sans toucher au prix carton) */}
                      <div className="p-2.5 bg-slate-900/80 rounded-lg border border-amber-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                            <span>Paramétrage Prix Pièce (min calculé : {formatCurrency(calcPieceHT)} HT)</span>
                            {lockPriceFields && <Lock size={10} className="text-slate-400" />}
                          </span>
                          {pieceHT > calcPieceHT && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-mono font-bold">
                              +{formatCurrency(pieceHT - calcPieceHT)} HT/pcs
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                              Prix Pièce HT ({config.currency}) *
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min={calcPieceHT}
                              required
                              disabled={lockPriceFields}
                              value={editingProduct.pieceSellPriceHT ?? ''}
                              onChange={(e) => {
                                if (lockPriceFields) return;
                                const val = e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0);
                                setColisagePriceError(null);
                                setEditingProduct({
                                  ...editingProduct,
                                  pieceSellPriceHT: val,
                                });
                              }}
                              className={`w-full bg-slate-950 border rounded-lg px-2.5 py-1.5 text-xs text-white font-mono font-bold focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                                isBelowMin
                                  ? 'border-rose-500 focus:border-rose-400'
                                  : 'border-amber-500/60 focus:border-amber-400'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                              Prix Pièce TTC ({config.currency})
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min={calcPieceTTC}
                              disabled={lockPriceFields}
                              value={pieceTTC}
                              onChange={(e) => {
                                if (lockPriceFields) return;
                                const ttcVal = Math.max(0, parseFloat(e.target.value) || 0);
                                const htVal = Number((ttcVal / (1 + vat / 100)).toFixed(3));
                                setColisagePriceError(null);
                                setEditingProduct({
                                  ...editingProduct,
                                  pieceSellPriceHT: htVal,
                                });
                              }}
                              className={`w-full bg-slate-950 border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                                isBelowMin
                                  ? 'border-rose-500 text-rose-300 focus:border-rose-400'
                                  : 'border-slate-700 text-amber-300 focus:border-amber-400'
                              }`}
                            />
                          </div>
                        </div>

                        {isBelowMin && !lockPriceFields && (
                          <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-rose-950/70 border border-rose-700 text-[10px] text-rose-200">
                            <span>
                              Le prix pièce doit être ≥ {formatCurrency(calcPieceHT)} HT ({formatCurrency(calcPieceTTC)} TTC).
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setColisagePriceError(null);
                                setEditingProduct({
                                  ...editingProduct,
                                  pieceSellPriceHT: calcPieceHT,
                                });
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold shrink-0 cursor-pointer"
                            >
                              Appliquer min
                            </button>
                          </div>
                        )}

                        {colisagePriceError && (
                          <div className="p-2 rounded-lg bg-rose-950/80 border border-rose-600 text-[10px] text-rose-200 font-semibold">
                            {colisagePriceError}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Prix de vente TTC par Catégorie (Gros, Gros1 + ajout personnalisé) */}
              {(() => {
                const vat = Number(editingProduct.vatRate ?? config.taxRateDefault ?? 19);
                const baseCatCartonHT = Number(editingProduct.sellPriceHT) || 0;
                const baseCatCartonTTC = Number((baseCatCartonHT * (1 + vat / 100)).toFixed(3));
                const isCol = Boolean(editingProduct.hasColisage);
                const ppcVal = isCol ? Math.max(2, Number(editingProduct.piecesPerCarton) || 2) : 1;
                const mergedCats = getMergedPriceCategories(
                  [
                    ...priceCategories,
                    ...Object.keys(editingProduct.categoryPricesTTC || {}),
                    ...Object.keys(editingProduct.pieceCategoryPricesTTC || {}),
                  ]
                );

                const handleAddCategoryInline = () => {
                  if (lockPriceFields) return;
                  const clean = normalizePriceCategoryName(newPriceCategoryName);
                  if (!clean) return;
                  const added = addPriceCategory(clean);
                  if (added) {
                    setNewPriceCategoryName('');
                    setPriceCategoryFeedback(`Catégorie "${added}" prête.`);
                    setTimeout(() => setPriceCategoryFeedback(null), 2500);
                  }
                };

                const setCatPrice = (cat: string, field: 'carton' | 'piece', rawVal: string) => {
                  if (lockPriceFields) return;
                  const mapName = field === 'carton' ? 'categoryPricesTTC' : 'pieceCategoryPricesTTC';
                  const currentMap = { ...(editingProduct[mapName] || {}) };
                  const existingKey = findPriceCategoryKey(currentMap, cat);
                  if (existingKey && existingKey !== cat) {
                    delete currentMap[existingKey];
                  }
                  if (rawVal.trim() === '') {
                    delete currentMap[cat];
                  } else {
                    const num = Math.max(0, parseFloat(rawVal) || 0);
                    if (num > 0) {
                      currentMap[cat] = num;
                    } else {
                      delete currentMap[cat];
                    }
                  }
                  setEditingProduct({
                    ...editingProduct,
                    [mapName]: currentMap,
                  });
                };

                return (
                  <div className="p-2.5 bg-slate-950 rounded-xl border border-amber-500/35 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Tag size={13} className="text-amber-400" />
                        <span className="text-xs font-bold text-amber-300">
                          Prix de Vente TTC par Catégorie
                        </span>
                        {lockPriceFields && <Lock size={10} className="text-slate-400" />}
                      </div>
                      <span className="text-[9px] text-slate-400 font-mono">
                        Standard TTC: {formatCurrency(baseCatCartonTTC)}
                      </span>
                    </div>

                    {/* Ajouter une nouvelle catégorie tarifaire */}
                    {!lockPriceFields && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newPriceCategoryName}
                          onChange={(e) => setNewPriceCategoryName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCategoryInline();
                            }
                          }}
                          placeholder="Nouvelle catégorie (ex: Super Gros, Détail, VIP)..."
                          className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={handleAddCategoryInline}
                          disabled={!newPriceCategoryName.trim()}
                          className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-[11px] font-black rounded-lg flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>Ajouter</span>
                        </button>
                      </div>
                    )}

                    {priceCategoryFeedback && (
                      <div className="text-[10px] text-emerald-400 font-semibold">
                        {priceCategoryFeedback}
                      </div>
                    )}

                    {/* Liste des catégories (Gros, Gros1, etc.) */}
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {mergedCats.map((cat) => {
                        const cKey = findPriceCategoryKey(editingProduct.categoryPricesTTC, cat);
                        const pKey = findPriceCategoryKey(editingProduct.pieceCategoryPricesTTC, cat);
                        const cartonTTCVal =
                          cKey && editingProduct.categoryPricesTTC?.[cKey] !== undefined
                            ? editingProduct.categoryPricesTTC[cKey]
                            : undefined;
                        const pieceTTCVal =
                          pKey && editingProduct.pieceCategoryPricesTTC?.[pKey] !== undefined
                            ? editingProduct.pieceCategoryPricesTTC[pKey]
                            : undefined;
                        const autoPieceTTC =
                          cartonTTCVal && cartonTTCVal > 0
                            ? Number((cartonTTCVal / ppcVal).toFixed(3))
                            : undefined;
                        const cartonHTEquiv =
                          cartonTTCVal && cartonTTCVal > 0
                            ? Number((cartonTTCVal / (1 + vat / 100)).toFixed(3))
                            : undefined;

                        return (
                          <div
                            key={cat}
                            className={`p-2 rounded-lg border space-y-1.5 ${
                              (cartonTTCVal && cartonTTCVal > 0) || (pieceTTCVal && pieceTTCVal > 0)
                                ? 'bg-amber-500/10 border-amber-500/40'
                                : 'bg-slate-900/70 border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black text-white flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-300 text-[10px]">
                                  {cat}
                                </span>
                                {cartonHTEquiv !== undefined && (
                                  <span className="text-[10px] text-slate-400 font-mono font-normal">
                                    (HT: {formatCurrency(cartonHTEquiv)})
                                  </span>
                                )}
                              </span>
                              {!lockPriceFields && ((cartonTTCVal && cartonTTCVal > 0) || (pieceTTCVal && pieceTTCVal > 0)) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextC = { ...(editingProduct.categoryPricesTTC || {}) };
                                    const nextP = { ...(editingProduct.pieceCategoryPricesTTC || {}) };
                                    if (cKey) delete nextC[cKey];
                                    delete nextC[cat];
                                    if (pKey) delete nextP[pKey];
                                    delete nextP[cat];
                                    setEditingProduct({
                                      ...editingProduct,
                                      categoryPricesTTC: nextC,
                                      pieceCategoryPricesTTC: nextP,
                                    });
                                  }}
                                  className="text-[10px] text-slate-400 hover:text-rose-400 flex items-center gap-0.5 cursor-pointer"
                                  title="Réinitialiser au tarif standard"
                                >
                                  <X size={11} />
                                  <span>Effacer</span>
                                </button>
                              )}
                            </div>

                            <div className={`grid gap-2 ${isCol ? 'grid-cols-2' : 'grid-cols-1'}`}>
                              <div>
                                <label className="block text-[10px] text-slate-400 mb-0.5">
                                  {isCol
                                    ? `Prix Carton TTC (${config.currency})`
                                    : `Prix Vente TTC (${config.currency})`}
                                </label>
                                <input
                                  type="number"
                                  step="0.001"
                                  min="0"
                                  disabled={lockPriceFields}
                                  value={cartonTTCVal ?? ''}
                                  onChange={(e) => setCatPrice(cat, 'carton', e.target.value)}
                                  placeholder={`${baseCatCartonTTC.toFixed(3)} (std)`}
                                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-400 disabled:opacity-50"
                                />
                              </div>
                              {isCol && (
                                <div>
                                  <label className="block text-[10px] text-slate-400 mb-0.5">
                                    Prix Pièce TTC ({config.currency})
                                  </label>
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    disabled={lockPriceFields}
                                    value={pieceTTCVal ?? ''}
                                    onChange={(e) => setCatPrice(cat, 'piece', e.target.value)}
                                    placeholder={
                                      autoPieceTTC !== undefined
                                        ? `${autoPieceTTC.toFixed(3)} (÷${ppcVal})`
                                        : `Auto (÷${ppcVal})`
                                    }
                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-sky-300 font-mono font-bold focus:outline-none focus:border-sky-400 disabled:opacity-50"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Statut Article Actif / Désactivé */}
              <div
                className={`p-2.5 rounded-xl border transition-colors ${
                  !canToggleActive ? 'opacity-65' : ''
                } ${
                  editingProduct.active !== false
                    ? 'bg-emerald-950/25 border-emerald-700/50'
                    : 'bg-rose-950/35 border-rose-700/60'
                }`}
              >
                <label className={`flex items-center gap-2.5 select-none ${!canToggleActive ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={!canToggleActive}
                    checked={editingProduct.active !== false}
                    onChange={(e) => {
                      if (!canToggleActive) return;
                      setEditingProduct({
                        ...editingProduct,
                        active: e.target.checked,
                      });
                    }}
                    className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div>
                    <div
                      className={`text-xs font-bold flex items-center gap-1.5 ${
                        editingProduct.active !== false ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      <span>
                        {editingProduct.active !== false
                          ? 'Article actif (disponible à la vente et en entrée)'
                          : 'Article désactivé (non utilisé)'}
                      </span>
                      {!canToggleActive && <Lock size={11} className="text-slate-400" />}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {!canToggleActive
                        ? 'Modification du statut non autorisée pour ce compte.'
                        : "Décochez pour désactiver un article non utilisé : il reste archivé avec son historique mais n'apparaît plus dans les commandes, factures ni bons d'entrée."}
                    </div>
                  </div>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Description / Caractéristiques
                </label>
                <textarea
                  rows={2}
                  disabled={lockMetaFields}
                  value={editingProduct.description || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                  placeholder="Spécifications techniques..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 resize-none disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Enregistrer l'Article</span>
                </button>
              </div>
                  </>
                );
              })()}
            </form>
          </div>
        </div>
      )}
      {/* GLOBAL STOCK JOURNAL MODAL */}
      {isJournalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <History size={18} className="text-amber-400" />
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Journal des Mouvements de Stock
                  </h3>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <ShieldCheck size={12} className="text-emerald-400" />
                    <span>Stock actuel & historique complet conservés en base</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setIsJournalOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scope Selector: Aujourd'hui (Default) vs Tout l'historique */}
            <div className="p-3 bg-slate-950 border-b border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                  <Calendar size={14} className="text-amber-400" />
                  <span>Période d'affichage :</span>
                </div>
                <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setJournalScope('TODAY')}
                    className={`px-3 py-1 rounded-md font-bold transition-all ${
                      journalScope === 'TODAY'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Aujourd'hui ({todayMovements.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalScope('ALL')}
                    className={`px-3 py-1 rounded-md font-bold transition-all ${
                      journalScope === 'ALL'
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Tout l'historique ({scopedMovements.length})
                  </button>
                </div>
              </div>

              {/* Mini KPI metrics for the active scope */}
              {canViewStockStats && (
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="p-1.5 bg-slate-900/90 rounded-lg border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Entrées (+)</div>
                    <div className="text-sm font-bold text-emerald-400 font-mono">
                      +{journalInQty}
                    </div>
                  </div>
                  <div className="p-1.5 bg-slate-900/90 rounded-lg border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Sorties (-)</div>
                    <div className="text-sm font-bold text-rose-400 font-mono">
                      -{journalOutQty}
                    </div>
                  </div>
                  <div className="p-1.5 bg-slate-900/90 rounded-lg border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Solde Net</div>
                    <div className={`text-sm font-bold font-mono ${journalNetQty >= 0 ? 'text-amber-400' : 'text-rose-400'}`}>
                      {journalNetQty >= 0 ? `+${journalNetQty}` : journalNetQty}
                    </div>
                  </div>
                </div>
              )}

              {/* Type filter tags */}
              <div className="flex items-center gap-1 overflow-x-auto text-xs scrollbar-none pt-0.5">
                {[
                  { id: 'ALL', label: `Tous (${journalMovementsBase.length})` },
                  { id: 'IN', label: 'Entrées (+)' },
                  { id: 'OUT', label: 'Sorties (-)' },
                  { id: 'ORDER_DEDUCT', label: 'Ventes Commandes' },
                  { id: 'ADJUST', label: 'Ajustements' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setJournalTypeFilter(f.id as any)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors ${
                      journalTypeFilter === f.id
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Movements List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredJournalMovements.length === 0 ? (
                <div className="text-center py-10 px-4 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <History size={32} className="mx-auto mb-2 text-slate-600" />
                  <p className="text-xs font-semibold text-slate-300">
                    {journalScope === 'TODAY'
                      ? "Aucun mouvement de stock enregistré aujourd'hui."
                      : "Aucun mouvement trouvé dans l'historique."}
                  </p>
                </div>
              ) : (
                filteredJournalMovements.map((m) => {
                  const isEntry = m.type === 'IN';
                  return (
                    <div
                      key={m.id}
                      className="p-2.5 bg-slate-950 rounded-xl border border-slate-800/90 hover:border-slate-700 transition-all space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase font-mono ${
                                m.type === 'IN'
                                  ? 'bg-emerald-950 border border-emerald-700/60 text-emerald-300'
                                  : m.type === 'ORDER_DEDUCT'
                                  ? 'bg-blue-950 border border-blue-700/60 text-blue-300'
                                  : m.type === 'ADJUST'
                                  ? 'bg-amber-950 border border-amber-700/60 text-amber-300'
                                  : 'bg-rose-950 border border-rose-700/60 text-rose-300'
                              }`}
                            >
                              {m.type === 'IN'
                                ? 'ENTRÉE'
                                : m.type === 'ORDER_DEDUCT'
                                ? 'VENTE'
                                : m.type === 'ADJUST'
                                ? 'AJUSTEMENT'
                                : 'SORTIE'}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {isToday(m.date) ? `Aujourd'hui à ${formatTimeOnly(m.date)}` : formatDate(m.date)}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-white mt-1 truncate">
                            {m.productName}
                          </h4>
                          <div className="text-[10px] text-slate-400 font-mono">
                            Réf: {m.productCode}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-sm font-black font-mono ${
                              isEntry ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isEntry ? `+${m.qty}` : `-${m.qty}`}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            Stock: {m.previousQty} → {m.newQty}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-900">
                        <span className="truncate">Motif: {m.reason}</span>
                        <span className="shrink-0 text-slate-500">Par: {m.operator}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex justify-between items-center gap-2">
              <span className="text-[11px] text-slate-400">
                {journalScope === 'TODAY'
                  ? `${todayMovements.length} mouvement(s) aujourd'hui`
                  : `${scopedMovements.length} mouvement(s) au total`}
              </span>
              <button
                type="button"
                onClick={() => setIsJournalOpen(false)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ÉTAT DE STOCK MODAL */}
      {isEtatStockOpen && (
        <EtatStockModal
          isOpen
          onClose={() => setIsEtatStockOpen(false)}
          onOpenPrintReceipt={onOpenPrintReceipt}
        />
      )}
    </div>
  );
};
