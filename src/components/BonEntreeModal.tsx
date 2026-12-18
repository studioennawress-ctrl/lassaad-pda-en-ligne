import React, { useState } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product, StockEntry, StockEntryItem, SaleUnitType } from '../types';
import {
  formatCurrency,
  formatDate,
  formatLocalDateInputLabel,
  getLocalDateInputValue,
  isSameLocalDate,
  resolveDateInputToIso,
} from '../utils/formatters';
import {
  isProductActive,
  getStockDisplayParts,
  hasProductColisage,
  getPiecesPerCarton,
} from '../utils/packaging';
import {
  FileCheck,
  Plus,
  Search,
  Scan,
  Printer,
  X,
  Check,
  Warehouse,
  History,
  Trash2,
  Calendar,
  Tag,
  Building2,
  PackagePlus,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Truck,
  FileText,
  Lock,
} from 'lucide-react';

interface BonEntreeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenScanner: (onProductFound?: (prod: Product) => void) => void;
  onOpenPrintReceipt: (data: { type: any; item: any }) => void;
}

export const BonEntreeModal: React.FC<BonEntreeModalProps> = ({
  isOpen,
  onClose,
  onOpenScanner,
  onOpenPrintReceipt,
}) => {
  const {
    products,
    depots,
    visibleDepots,
    activeDepot,
    stockEntries,
    createStockEntry,
    config,
    isSuperAdmin,
    lockedDepotId,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const canCreateBE = hasActionAccess('bon_entree.create');
  const canEditBEPrice = hasActionAccess('bon_entree.edit_price');
  const canPrintBE = hasActionAccess('bon_entree.print');
  const canViewPurchasePrice = hasActionAccess('stock.view_purchase_price');
  const canScanCamera = hasFormAccess('scanner') && hasActionAccess('scanner.camera');

  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create');
  const effectiveTab: 'create' | 'history' = canCreateBE ? activeTab : 'history';

  // Form state for creating a new Bon d'Entrée
  const todayStr = getLocalDateInputValue();
  const [entryDate, setEntryDate] = useState<string>(() => getLocalDateInputValue());
  const [selectedDepotId, setSelectedDepotId] = useState<string>(activeDepot?.id || depots[0]?.id || '');
  const [supplierName, setSupplierName] = useState<string>('');
  const [supplierBL, setSupplierBL] = useState<string>('');
  const [entryNotes, setEntryNotes] = useState<string>('');

  // Cart of items to receive
  const [cartItems, setCartItems] = useState<StockEntryItem[]>([]);

  // Item selector state
  const [productSearch, setProductSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Filter history
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyDepotFilter, setHistoryDepotFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [selectedHistoricBE, setSelectedHistoricBE] = useState<StockEntry | null>(null);

  // Success state after creation
  const [lastCreatedBE, setLastCreatedBE] = useState<StockEntry | null>(null);

  if (!isOpen) return null;

  const effectiveSelectedDepotId = isSuperAdmin
    ? (selectedDepotId || activeDepot.id)
    : (lockedDepotId || activeDepot.id);
  const targetDepot = depots.find((d) => d.id === effectiveSelectedDepotId) || activeDepot;
  const effectiveHistoryDepotFilter = isSuperAdmin
    ? historyDepotFilter
    : (lockedDepotId || activeDepot.id);
  const scopedStockEntries = isSuperAdmin
    ? stockEntries
    : stockEntries.filter((be) => be.depotId === (lockedDepotId || activeDepot.id));
  const nextEntryNumber = `${config.bePrefix || 'BE-2026'}-${String(stockEntries.length + 1).padStart(4, '0')}`;

  const activeProducts = products.filter(isProductActive);
  const productCategories = ['ALL', ...Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean)))];

  // Filter products for adding (all active matching products shown directly)
  const searchClean = productSearch.trim().toLowerCase();
  const filteredProducts = activeProducts.filter((p) => {
    const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
    const matchesSearch =
      searchClean === '' ||
      p.name.toLowerCase().includes(searchClean) ||
      p.code.toLowerCase().includes(searchClean) ||
      p.barcode.toLowerCase().includes(searchClean) ||
      (p.category || '').toLowerCase().includes(searchClean);
    return matchesCategory && matchesSearch;
  });

  const handleQuickAddProduct = (prod: Product, qtyToAdd = 1) => {
    if (!canCreateBE || qtyToAdd <= 0 || !isProductActive(prod)) return;
    const canCol = hasProductColisage(prod);
    const ppc = canCol ? getPiecesPerCarton(prod) : 1;

    setCartItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId === prod.id);
      if (existingIdx >= 0) {
        const copy = [...prev];
        const cur = copy[existingIdx];
        const isCarton = cur.saleUnit === 'CARTON' && (cur.piecesPerCarton || ppc) > 1;
        const linePpc = cur.piecesPerCarton || ppc;
        const currentUnitPrice = cur.unitPriceHT ?? prod.purchasePrice ?? 0;
        if (isCarton) {
          const nextPacks = (cur.packCount || Math.max(1, Math.round(cur.quantity / linePpc))) + qtyToAdd;
          const nextPieces = nextPacks * linePpc;
          copy[existingIdx] = {
            ...cur,
            packCount: nextPacks,
            quantity: nextPieces,
            unitPriceHT: currentUnitPrice,
            totalHT: Number((nextPacks * currentUnitPrice).toFixed(3)),
          };
        } else {
          const newQty = cur.quantity + qtyToAdd;
          copy[existingIdx] = {
            ...cur,
            quantity: newQty,
            unitPriceHT: currentUnitPrice,
            totalHT: Number((newQty * currentUnitPrice).toFixed(3)),
          };
        }
        return copy;
      } else {
        const defaultUnit: SaleUnitType = canCol ? 'CARTON' : 'PIECE';
        const unitPrice = prod.purchasePrice || 0;
        const qtyPieces = defaultUnit === 'CARTON' ? qtyToAdd * ppc : qtyToAdd;
        const newItem: StockEntryItem = {
          productId: prod.id,
          productCode: prod.code,
          productName: prod.name,
          quantity: qtyPieces,
          saleUnit: defaultUnit,
          packCount: defaultUnit === 'CARTON' ? qtyToAdd : undefined,
          piecesPerCarton: canCol ? ppc : undefined,
          unitPriceHT: unitPrice,
          totalHT: Number((qtyToAdd * unitPrice).toFixed(3)),
        };
        return [...prev, newItem];
      }
    });
  };

  const handleRemoveCartItem = (productId: string) => {
    setCartItems((prev) => prev.filter((it) => it.productId !== productId));
  };

  const handleUpdateCartItemQty = (productId: string, newDisplayQty: number) => {
    if (newDisplayQty <= 0) {
      handleRemoveCartItem(productId);
      return;
    }
    setCartItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const isCarton = it.saleUnit === 'CARTON' && (it.piecesPerCarton || 1) > 1;
        const ppc = it.piecesPerCarton || 1;
        const qtyPieces = isCarton ? newDisplayQty * ppc : newDisplayQty;
        return {
          ...it,
          packCount: isCarton ? newDisplayQty : undefined,
          quantity: qtyPieces,
          totalHT: Number((newDisplayQty * (it.unitPriceHT || 0)).toFixed(3)),
        };
      })
    );
  };

  const handleChangeCartItemUnit = (productId: string, newUnit: SaleUnitType) => {
    const prod = products.find((p) => p.id === productId);
    const ppc = getPiecesPerCarton(prod);
    if (ppc <= 1) return;

    setCartItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const curUnit = it.saleUnit === 'CARTON' ? 'CARTON' : 'PIECE';
        if (curUnit === newUnit) return it;

        if (newUnit === 'CARTON') {
          const packs = Math.max(1, Math.round(it.quantity / ppc));
          const cartonPA = prod?.purchasePrice ?? Number(((it.unitPriceHT || 0) * ppc).toFixed(3));
          return {
            ...it,
            saleUnit: 'CARTON',
            packCount: packs,
            piecesPerCarton: ppc,
            quantity: packs * ppc,
            unitPriceHT: cartonPA,
            totalHT: Number((packs * cartonPA).toFixed(3)),
          };
        } else {
          const piecePA = Number((((prod?.purchasePrice ?? it.unitPriceHT) || 0) / ppc).toFixed(3));
          return {
            ...it,
            saleUnit: 'PIECE',
            packCount: undefined,
            piecesPerCarton: ppc,
            unitPriceHT: piecePA,
            totalHT: Number((it.quantity * piecePA).toFixed(3)),
          };
        }
      })
    );
  };

  const handleUpdateCartItemPrice = (productId: string, newPriceHT: number) => {
    if (!canEditBEPrice || !canViewPurchasePrice) return;
    const safePrice = Math.max(0, newPriceHT);
    setCartItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const isCarton = it.saleUnit === 'CARTON' && (it.piecesPerCarton || 1) > 1;
        const mult = isCarton ? (it.packCount || Math.max(1, Math.round(it.quantity / (it.piecesPerCarton || 1)))) : it.quantity;
        return {
          ...it,
          unitPriceHT: safePrice,
          totalHT: Number((mult * safePrice).toFixed(3)),
        };
      })
    );
  };

  const totalCartQty = cartItems.reduce((sum, it) => sum + it.quantity, 0);
  const totalCartValueHT = cartItems.reduce((sum, it) => sum + (it.totalHT || 0), 0);

  const handleValidateBonEntree = () => {
    if (!canCreateBE || cartItems.length === 0) return;

    const resolvedDate = isSuperAdmin
      ? resolveDateInputToIso(entryDate)
      : new Date().toISOString();

    const newBE = createStockEntry({
      date: resolvedDate,
      supplierName: supplierName.trim() || undefined,
      supplierBL: supplierBL.trim() || undefined,
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      items: cartItems,
      totalQty: totalCartQty,
      totalValueHT: totalCartValueHT,
      notes: entryNotes.trim() || undefined,
    });

    setLastCreatedBE(newBE);
    setCartItems([]);
    setSupplierName('');
    setSupplierBL('');
    setEntryNotes('');
  };

  // History filtering
  const filteredHistory = scopedStockEntries.filter((be) => {
    const matchesSearch =
      historySearch.trim() === '' ||
      be.entryNumber.toLowerCase().includes(historySearch.toLowerCase()) ||
      (be.supplierName && be.supplierName.toLowerCase().includes(historySearch.toLowerCase())) ||
      (be.supplierBL && be.supplierBL.toLowerCase().includes(historySearch.toLowerCase())) ||
      be.items.some((it) => it.productName.toLowerCase().includes(historySearch.toLowerCase()));

    const matchesDepot =
      effectiveHistoryDepotFilter === 'ALL' || be.depotId === effectiveHistoryDepotFilter;

    const matchesDate =
      !historyDateFilter || isSameLocalDate(be.date, historyDateFilter);

    return matchesSearch && matchesDepot && matchesDate;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <PackagePlus size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white uppercase tracking-wider truncate">
                Gestion des Bons d'Entrée & Réception Stock
              </h3>
              <p className="text-[10px] text-emerald-400 font-semibold truncate">
                Mise à jour du stock par séquence chronologique · Dépôt {targetDepot.name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex bg-slate-950 px-3 pt-2 border-b border-slate-800 gap-2 shrink-0">
          {canCreateBE && (
            <button
              onClick={() => {
                setActiveTab('create');
                setLastCreatedBE(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer ${
                effectiveTab === 'create'
                  ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
              }`}
            >
              <Plus size={14} />
              <span>Nouveau Bon d'Entrée</span>
              <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500/20 text-amber-300 font-mono">
                {nextEntryNumber}
              </span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-t-lg transition-all border-t border-x cursor-pointer ${
              effectiveTab === 'history'
                ? 'bg-slate-900 text-amber-400 border-slate-700 border-b-transparent shadow-sm'
                : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40'
            }`}
          >
            <History size={14} />
            <span>Historique des Bons d'Entrée ({scopedStockEntries.length})</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: NOUVEAU BON D'ENTRÉE */}
          {effectiveTab === 'create' && canCreateBE && (
            <>
              {/* Success Banner if just created */}
              {lastCreatedBE ? (
                <div className="p-4 bg-emerald-950/80 border border-emerald-700 rounded-2xl text-center space-y-3 animate-in zoom-in-95">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 mx-auto flex items-center justify-center">
                    <Check size={28} />
                  </div>
                  <div>
                    <h4 className="text-base font-black text-white">
                      Bon d'Entrée {lastCreatedBE.entryNumber} Validé !
                    </h4>
                    <p className="text-xs text-emerald-300 mt-1">
                      Le stock a été mis à jour avec succès dans le {lastCreatedBE.depotName}.
                    </p>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Total reçu : <strong>{lastCreatedBE.totalQty} articles</strong>
                      {canViewPurchasePrice && (
                        <> · Valeur HT : <strong>{formatCurrency(lastCreatedBE.totalValueHT || 0)}</strong></>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    {canPrintBE && (
                      <button
                        onClick={() =>
                          onOpenPrintReceipt({
                            type: 'STOCK_ENTRY',
                            item: lastCreatedBE,
                          })
                        }
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer transition-all active:scale-95"
                      >
                        <Printer size={15} />
                        <span>Imprimer Bon d'Entrée (Rouleau 80mm)</span>
                      </button>
                    )}
                    <button
                      onClick={() => setLastCreatedBE(null)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl cursor-pointer transition-all"
                    >
                      + Saisir une autre entrée
                    </button>
                    <button
                      onClick={() => setActiveTab('history')}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs rounded-xl cursor-pointer transition-all"
                    >
                      Voir dans l'historique
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Sequence & Target Depot Header Card */}
                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                      <div className="flex items-center gap-2">
                        <Tag size={15} className="text-amber-400" />
                        <span className="text-xs font-black text-white">
                          Séquence Chronologique :
                        </span>
                        <span className="font-mono text-sm font-black text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded border border-amber-500/30">
                          {nextEntryNumber}
                        </span>
                      </div>
                      {isSuperAdmin ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                            <Calendar size={12} className="text-amber-400" />
                            <span>Date BE :</span>
                          </label>
                          <input
                            type="date"
                            value={entryDate}
                            max={todayStr}
                            onChange={(e) => {
                              if (e.target.value) setEntryDate(e.target.value);
                            }}
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                          />
                          {entryDate !== todayStr && (
                            <button
                              type="button"
                              onClick={() => setEntryDate(todayStr)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 border border-slate-700 cursor-pointer"
                              title={`Revenir à aujourd'hui (${formatLocalDateInputLabel(todayStr)})`}
                            >
                              Aujourd&apos;hui
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400 font-mono">
                          Date : {new Date().toLocaleDateString('fr-FR')} {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      {/* Destination Depot */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                          <Warehouse size={12} className="text-amber-400" />
                          <span>Dépôt de Destination *</span>
                        </label>
                        {isSuperAdmin ? (
                          <select
                            value={effectiveSelectedDepotId}
                            onChange={(e) => setSelectedDepotId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                          >
                            {visibleDepots.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.orderPrefix})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="w-full bg-emerald-950/60 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                            <Lock size={11} className="shrink-0" />
                            <span className="truncate">
                              {targetDepot.name} ({targetDepot.orderPrefix})
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Supplier Name */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                          <Truck size={12} className="text-slate-400" />
                          <span>Nom du Fournisseur</span>
                        </label>
                        <input
                          type="text"
                          value={supplierName}
                          onChange={(e) => setSupplierName(e.target.value)}
                          placeholder="Ex: Tunisie Câbles, Quincaillerie..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      {/* Supplier BL / Invoice */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                          <FileText size={12} className="text-slate-400" />
                          <span>N° BL / Facture Fournisseur</span>
                        </label>
                        <input
                          type="text"
                          value={supplierBL}
                          onChange={(e) => setSupplierBL(e.target.value)}
                          placeholder="Ex: BL-4892, FACT-003..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Full Catalog List (Tous les articles) + Scanner */}
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
                    <div className="text-xs font-bold text-slate-200 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <PackagePlus size={14} className="text-emerald-400" />
                        <span>
                          Catalogue des articles ({filteredProducts.length}/{activeProducts.length})
                        </span>
                      </span>
                      {canScanCamera && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenScanner((prod) => {
                              handleQuickAddProduct(prod, 1);
                            })
                          }
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] rounded-lg flex items-center gap-1 cursor-pointer transition-colors shadow-sm shrink-0"
                          title="Flasher le code-barres de l'article"
                        >
                          <Scan size={13} />
                          <span>Scanner Code-Barres</span>
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                      <input
                        type="text"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Filtrer les articles (nom, référence SKU, code-barres)..."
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

                    {/* Complete Scrollable List of ALL Articles */}
                    <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1 border-t border-slate-800/80 pt-2">
                      {filteredProducts.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-500">
                          Aucun article trouvé pour ce filtre.
                        </div>
                      ) : (
                        filteredProducts.map((prod) => {
                          const depotQty = getProductStockInDepot(prod, targetDepot.id);
                          const stockParts = getStockDisplayParts(depotQty, prod);
                          const inCart = cartItems.find((it) => it.productId === prod.id);
                          const isInCartCarton = Boolean(inCart && inCart.saleUnit === 'CARTON' && (inCart.piecesPerCarton || 1) > 1);
                          const inCartDisplayQty = inCart
                            ? isInCartCarton
                              ? inCart.packCount || Math.max(1, Math.round(inCart.quantity / (inCart.piecesPerCarton || 1)))
                              : inCart.quantity
                            : 0;
                          return (
                            <div
                              key={prod.id}
                              className={`p-2 rounded-xl border transition-all flex items-center justify-between gap-2 text-xs ${
                                inCart
                                  ? 'bg-emerald-500/10 border-emerald-500/50'
                                  : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-white truncate">{prod.name}</span>
                                  {inCart && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-extrabold">
                                      +{isInCartCarton ? `${inCartDisplayQty} ctn (${inCart.quantity} pcs)` : `${inCart.quantity} pcs`} reçu
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2 flex-wrap mt-0.5">
                                  <span>{prod.code}</span>
                                  <span>·</span>
                                  <span>
                                    Stock ({targetDepot.orderPrefix}):{' '}
                                    <span className={depotQty <= 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                                      {stockParts.inlineText}
                                    </span>
                                  </span>
                                  {canViewPurchasePrice && (
                                    <>
                                      <span>·</span>
                                      <span className="text-amber-300 font-bold">
                                        {hasProductColisage(prod) ? 'PA Ctn' : 'PA'}: {formatCurrency(prod.purchasePrice)} HT
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="shrink-0 flex items-center gap-1.5">
                                {inCart ? (
                                  <div className="flex items-center border border-emerald-500/60 rounded-lg overflow-hidden bg-slate-950">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateCartItemQty(prod.id, inCartDisplayQty - 1)}
                                      className="w-7 h-7 flex items-center justify-center text-slate-200 hover:bg-slate-800 font-bold"
                                      title="Diminuer la quantité"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min={1}
                                      value={inCartDisplayQty}
                                      onChange={(e) => {
                                        const val = parseInt(e.target.value, 10);
                                        if (!Number.isNaN(val) && val > 0) {
                                          handleUpdateCartItemQty(prod.id, val);
                                        }
                                      }}
                                      className="w-12 bg-transparent text-center font-mono font-bold text-emerald-300 text-xs focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleQuickAddProduct(prod, 1)}
                                      className="w-7 h-7 flex items-center justify-center text-slate-200 hover:bg-slate-800 font-bold"
                                      title="Ajouter 1"
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAddProduct(prod, 1)}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg flex items-center gap-1 text-[11px] shadow-sm transition-colors"
                                  >
                                    <Plus size={13} />
                                    <span>Ajouter</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Cart Table of Received Items */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>Articles dans ce Bon d'Entrée ({cartItems.length})</span>
                      {cartItems.length > 0 && (
                        <button
                          onClick={() => setCartItems([])}
                          className="text-[10px] text-rose-400 hover:underline"
                        >
                          Vider la liste
                        </button>
                      )}
                    </div>

                    {cartItems.length === 0 ? (
                      <div className="p-6 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 text-center text-slate-400 text-xs">
                        Aucun article ajouté pour le moment.
                        <div className="text-[11px] text-slate-500 mt-1">
                          Ajoutez un article depuis la liste ci-dessus ou scannez son code-barres pour l'ajouter à la réception.
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {cartItems.map((item, idx) => {
                          const prodRef = products.find((p) => p.id === item.productId);
                          const canCol = hasProductColisage(prodRef) || (item.piecesPerCarton || 0) > 1;
                          const ppc = canCol ? getPiecesPerCarton(prodRef, item) : 1;
                          const isCarton = item.saleUnit === 'CARTON' && ppc > 1;
                          const displayQty = isCarton
                            ? item.packCount || Math.max(1, Math.round(item.quantity / ppc))
                            : item.quantity;

                          return (
                            <div
                              key={item.productId}
                              className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-[10px] text-amber-400 font-bold">
                                      {idx + 1}. {item.productCode}
                                    </span>
                                    {isCarton && (
                                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-700/70 font-mono font-bold">
                                        = {item.quantity} pcs
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-white font-semibold truncate mt-0.5">
                                    {item.productName}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCartItem(item.productId)}
                                  className="p-1 text-slate-400 hover:text-rose-400 rounded shrink-0"
                                  title="Retirer cet article"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>

                              {canCol && (
                                <div className="flex items-center justify-between gap-2 bg-slate-900/80 px-2 py-1 rounded-lg border border-slate-800">
                                  <span className="text-[10px] text-sky-300 font-semibold">
                                    Unité réception ({ppc} pcs/ctn) :
                                  </span>
                                  <div className="flex bg-slate-950 p-0.5 rounded border border-slate-700">
                                    <button
                                      type="button"
                                      onClick={() => handleChangeCartItemUnit(item.productId, 'PIECE')}
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                        !isCarton ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      Pièce
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleChangeCartItemUnit(item.productId, 'CARTON')}
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                        isCarton ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      Carton ({ppc})
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-slate-800/80">
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-slate-400">
                                    {isCarton ? 'Ctn:' : 'Qté:'}
                                  </span>
                                  <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateCartItemQty(item.productId, displayQty - 1)}
                                      className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min={1}
                                      value={displayQty}
                                      onChange={(e) => {
                                        const val = parseInt(e.target.value, 10);
                                        if (!Number.isNaN(val) && val > 0) {
                                          handleUpdateCartItemQty(item.productId, val);
                                        }
                                      }}
                                      className="w-12 bg-transparent text-center font-mono font-bold text-amber-300 text-xs focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateCartItemQty(item.productId, displayQty + 1)}
                                      className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>

                                {canViewPurchasePrice && (
                                  <>
                                    <div className="flex items-center gap-1">
                                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                                        <span>{isCarton ? 'PA Ctn HT:' : 'PA HT:'}</span>
                                        {!canEditBEPrice && <Lock size={10} className="text-slate-400" />}
                                      </span>
                                      <input
                                        type="number"
                                        step="0.001"
                                        min={0}
                                        disabled={!canEditBEPrice}
                                        value={item.unitPriceHT ?? 0}
                                        onChange={(e) =>
                                          handleUpdateCartItemPrice(item.productId, parseFloat(e.target.value) || 0)
                                        }
                                        className="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-center text-xs font-mono font-bold text-white focus:outline-none focus:border-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                                      />
                                    </div>

                                    <div className="text-right min-w-[70px] ml-auto">
                                      <div className="text-xs font-mono font-bold text-emerald-400">
                                        {formatCurrency(item.totalHT || 0)}
                                      </div>
                                      <div className="text-[9px] text-slate-500">HT total</div>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Notes / Observation */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Observations / Réceptionnaire
                    </label>
                    <input
                      type="text"
                      value={entryNotes}
                      onChange={(e) => setEntryNotes(e.target.value)}
                      placeholder="Ex: Réception palettes conforme, signature magasinier..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* Summary & Submit Action Footer */}
                  <div className="p-3 bg-gradient-to-r from-slate-950 to-slate-900 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                        Récapitulatif Bon d'Entrée
                      </div>
                      <div className="flex items-center gap-3 mt-0.5 text-xs">
                        <span>
                          Articles : <strong className="text-white">{cartItems.length}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          Quantité totale : <strong className="text-amber-400">{totalCartQty} unités</strong>
                        </span>
                        {canViewPurchasePrice && (
                          <>
                            <span>·</span>
                            <span>
                              Total HT : <strong className="text-emerald-400 font-mono">{formatCurrency(totalCartValueHT)}</strong>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={cartItems.length === 0}
                      onClick={handleValidateBonEntree}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:pointer-events-none text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <CheckCircle2 size={16} />
                      <span>Valider & Mettre à Jour le Stock</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: HISTORIQUE DES BONS D'ENTRÉE */}
          {effectiveTab === 'history' && (
            <div className="space-y-3">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Recherche N° BE, fournisseur, article..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-2 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      value={historyDateFilter}
                      max={todayStr}
                      onChange={(e) => setHistoryDateFilter(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-400"
                      title="Filtrer l'historique par date"
                    />
                    {historyDateFilter && (
                      <button
                        type="button"
                        onClick={() => setHistoryDateFilter('')}
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700 cursor-pointer"
                        title="Afficher toutes les dates"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  {isSuperAdmin ? (
                    <select
                      value={historyDepotFilter}
                      onChange={(e) => setHistoryDepotFilter(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:outline-none"
                    >
                      <option value="ALL">Tous les Dépôts</option>
                      {visibleDepots.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="px-2.5 py-1.5 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs font-bold text-emerald-300 flex items-center gap-1">
                      <Lock size={11} />
                      <span>{targetDepot.name}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* BE List */}
              {filteredHistory.length === 0 ? (
                <div className="p-8 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 text-center text-slate-400 text-xs">
                  Aucun Bon d'Entrée enregistré.
                  <div className="mt-2">
                    <button
                      onClick={() => setActiveTab('create')}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      + Créer le premier Bon d'Entrée
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredHistory.map((be) => (
                    <div
                      key={be.id}
                      className="p-3 bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-xl space-y-2 transition-all shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-black text-amber-400">
                              {be.entryNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 font-semibold border border-slate-700">
                              Dépôt : {be.depotName}
                            </span>
                            {be.supplierName && (
                              <span className="text-[11px] text-slate-300 font-medium">
                                Fournisseur : <strong className="text-white">{be.supplierName}</strong>
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-2">
                            <span>{formatDate(be.date)}</span>
                            {be.supplierBL && (
                              <>
                                <span>·</span>
                                <span>Réf BL : <strong className="text-slate-300">{be.supplierBL}</strong></span>
                              </>
                            )}
                            <span>·</span>
                            <span>Opérateur : {be.operator}</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {canPrintBE && (
                            <button
                              onClick={() =>
                                onOpenPrintReceipt({
                                  type: 'STOCK_ENTRY',
                                  item: be,
                                })
                              }
                              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg flex items-center gap-1 shadow-sm active:scale-95 transition-all cursor-pointer"
                              title="Imprimer ce Bon d'Entrée sur ticket thermique 80mm"
                            >
                              <Printer size={13} />
                              <span>Ticket 80mm</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Items details toggle */}
                      <div className="pt-2 border-t border-slate-800/80 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                          <span>
                            Contenu : <strong>{be.items.length} références</strong> ({be.totalQty} pièces reçues)
                          </span>
                          {canViewPurchasePrice && (
                            <span className="font-mono font-bold text-emerald-400">
                              Total : {formatCurrency(be.totalValueHT || 0)} HT
                            </span>
                          )}
                        </div>

                        <div className="bg-slate-900/60 rounded-lg p-2 space-y-1 text-[11px]">
                          {be.items.map((it, idx) => (
                            <div key={idx} className="flex justify-between text-slate-300">
                              <span className="truncate pr-2">
                                {idx + 1}. {it.productName} ({it.productCode})
                              </span>
                              <span className="font-mono font-bold text-amber-300 shrink-0">
                                +{it.saleUnit === 'CARTON' && it.packCount ? `${it.packCount} ctn (${it.quantity} pcs)` : it.quantity}{' '}
                                {canViewPurchasePrice && it.unitPriceHT ? `x ${formatCurrency(it.unitPriceHT)}` : ''}
                              </span>
                            </div>
                          ))}
                        </div>

                        {be.notes && (
                          <div className="text-[10px] text-slate-400 italic mt-1.5">
                            Note : {be.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
