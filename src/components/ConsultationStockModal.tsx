import React, { useState } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  isProductActive,
  getStockDisplayParts,
  hasProductColisage,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getStockSaleValueTTC,
} from '../utils/packaging';
import { BarcodeDisplay } from './BarcodeDisplay';
import {
  Search,
  Scan,
  X,
  Package,
  AlertTriangle,
  MapPin,
  Tag,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Layers,
  Sparkles,
  Printer,
  Warehouse,
  Lock,
} from 'lucide-react';

interface ConsultationStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenScanner: (onProductFound?: (prod: Product) => void) => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

export const ConsultationStockModal: React.FC<ConsultationStockModalProps> = ({
  isOpen,
  onClose,
  onOpenScanner,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const {
    products,
    config,
    depots,
    visibleDepots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const canViewPurchasePrice = hasActionAccess('stock.view_purchase_price');
  const canPrintStock = hasActionAccess('stock.print');
  const canScanCamera = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canViewStockStats =
    isSuperAdmin || (hasFormAccess('statistics') && hasActionAccess('statistics.stock_kpi'));
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');
  const [showZeroInDepot, setShowZeroInDepot] = useState<boolean>(true);
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'DISPO' | 'ALERTE' | 'RUPTURE'>('ALL');
  const [inspectedProduct, setInspectedProduct] = useState<Product | null>(null);

  if (!isOpen) return null;

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : (lockedDepotId || activeDepot.id);
  const effectiveDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : effectiveDepotObj.name;

  const activeProducts = products.filter(isProductActive);
  const categories = Array.from(new Set(activeProducts.map((p) => p.category)));

  // Depot-scoped Stock Stats for Consultation (active articles in stock > 0)
  const scopedProducts = activeProducts.filter((p) => getProductStockInDepot(p, effectiveDepotId) > 0);
  const totalStockUnits = activeProducts.reduce((sum, p) => sum + getProductStockInDepot(p, effectiveDepotId), 0);
  const totalValueTTC = activeProducts.reduce(
    (sum, p) =>
      sum + getStockSaleValueTTC(getProductStockInDepot(p, effectiveDepotId), p, config.taxRateDefault || 19),
    0
  );
  const countDispo = activeProducts.filter((p) => getProductStockInDepot(p, effectiveDepotId) > p.minStockAlert).length;
  const countInAlert = activeProducts.filter((p) => {
    const q = getProductStockInDepot(p, effectiveDepotId);
    return q > 0 && q <= p.minStockAlert;
  }).length;
  const countOutOfStock = activeProducts.filter((p) => getProductStockInDepot(p, effectiveDepotId) === 0).length;

  const filtered = activeProducts.filter((p) => {
    const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.barcode.includes(q) ||
      (p.aisleLocation && p.aisleLocation.toLowerCase().includes(q));

    const matchesCat = selectedCategory === 'ALL' || p.category === selectedCategory;

    let matchesDepotScope = true;
    if (!showZeroInDepot && q === '' && stockStatusFilter !== 'RUPTURE') {
      matchesDepotScope = qtyInScope > 0;
    }

    let matchesStatus = true;
    if (stockStatusFilter === 'DISPO') {
      matchesStatus = qtyInScope > p.minStockAlert;
    } else if (stockStatusFilter === 'ALERTE') {
      matchesStatus = qtyInScope > 0 && qtyInScope <= p.minStockAlert;
    } else if (stockStatusFilter === 'RUPTURE') {
      matchesStatus = qtyInScope === 0;
    }

    return matchesSearch && matchesCat && matchesDepotScope && matchesStatus;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {reportSwitcher}
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Package size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 truncate">
                <span>Consultation Express du Stock</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[9px] font-black">
                  EN DIRECT
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                {effectiveDepotLabel} · {scopedProducts.length} réf. en stock · {totalStockUnits} unités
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

        {/* Top Summary Banner */}
        {canViewStockStats && (
          <div className="grid grid-cols-4 gap-1 p-2 bg-slate-950 border-b border-slate-800 text-center shrink-0">
            <div className="p-1.5 bg-slate-900/80 rounded border border-slate-800">
              <div className="text-[9px] text-slate-400 font-semibold uppercase">Total Pièces</div>
              <div className="text-xs font-bold text-white font-mono mt-0.5">{totalStockUnits}</div>
            </div>
            <div
              onClick={() => setStockStatusFilter(stockStatusFilter === 'ALERTE' ? 'ALL' : 'ALERTE')}
              className={`p-1.5 rounded border cursor-pointer transition-all ${
                stockStatusFilter === 'ALERTE'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-slate-900/80 border-slate-800 text-amber-400'
              }`}
            >
              <div className="text-[9px] text-slate-400 font-semibold uppercase">Stock Bas</div>
              <div className="text-xs font-bold font-mono mt-0.5">{countInAlert}</div>
            </div>
            <div
              onClick={() => setStockStatusFilter(stockStatusFilter === 'RUPTURE' ? 'ALL' : 'RUPTURE')}
              className={`p-1.5 rounded border cursor-pointer transition-all ${
                stockStatusFilter === 'RUPTURE'
                  ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                  : 'bg-slate-900/80 border-slate-800 text-rose-400'
              }`}
            >
              <div className="text-[9px] text-slate-400 font-semibold uppercase">Rupture</div>
              <div className="text-xs font-bold font-mono mt-0.5">{countOutOfStock}</div>
            </div>
            <div className="p-1.5 bg-slate-900/80 rounded border border-slate-800">
              <div className="text-[9px] text-slate-400 font-semibold uppercase">Valeur TTC</div>
              <div className="text-xs font-bold text-emerald-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalValueTTC)}
              </div>
            </div>
          </div>
        )}

        {/* Fast Search & Filters */}
        <div className="p-2.5 bg-slate-900/90 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                autoFocus
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rechercher par article, code-barres, SKU, allée..."
                className="w-full bg-slate-950 text-slate-100 pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {canScanCamera && (
              <button
                onClick={() => {
                  onOpenScanner((prod) => {
                    setSearchTerm(prod.code);
                    setInspectedProduct(prod);
                  });
                }}
                className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1 shrink-0 transition-all cursor-pointer shadow-sm"
                title="Scanner le code-barres"
              >
                <Scan size={14} />
                <span className="hidden xs:inline">Scanner</span>
              </button>
            )}
          </div>

          {/* Quick Filters Horizontal Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs scrollbar-none">
            {isSuperAdmin ? (
              <div className="flex items-center gap-1 shrink-0 bg-slate-950 px-2 py-0.5 rounded border border-slate-700">
                <Warehouse size={11} className="text-amber-400 shrink-0" />
                <select
                  value={selectedDepotId}
                  onChange={(e) => setSelectedDepotId(e.target.value)}
                  className="bg-transparent text-amber-300 text-[11px] font-bold focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-slate-900 text-slate-200">
                    Tous les Dépôts
                  </option>
                  {visibleDepots.map((d) => (
                    <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1 shrink-0 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                <Lock size={10} />
                <span>{effectiveDepotObj.name}</span>
              </div>
            )}
            <button
              onClick={() => setShowZeroInDepot(!showZeroInDepot)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                showZeroInDepot
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
              }`}
            >
              {showZeroInDepot ? 'Catalogue complet' : 'En stock (> 0)'}
            </button>
            <button
              onClick={() => {
                setSelectedCategory('ALL');
                setStockStatusFilter('ALL');
              }}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                selectedCategory === 'ALL' && stockStatusFilter === 'ALL'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              En Stock ({scopedProducts.length})
            </button>
            <button
              onClick={() => setStockStatusFilter(stockStatusFilter === 'DISPO' ? 'ALL' : 'DISPO')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                stockStatusFilter === 'DISPO'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-emerald-400 hover:text-emerald-300'
              }`}
            >
              En Stock ({countDispo})
            </button>
            <button
              onClick={() => setStockStatusFilter(stockStatusFilter === 'ALERTE' ? 'ALL' : 'ALERTE')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                stockStatusFilter === 'ALERTE'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-amber-400 hover:text-amber-300'
              }`}
            >
              Stock Faible ({countInAlert})
            </button>
            <button
              onClick={() => setStockStatusFilter(stockStatusFilter === 'RUPTURE' ? 'ALL' : 'RUPTURE')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                stockStatusFilter === 'RUPTURE'
                  ? 'bg-rose-500 text-slate-950'
                  : 'bg-slate-800 text-rose-400 hover:text-rose-300'
              }`}
            >
              Ruptures ({countOutOfStock})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(selectedCategory === cat ? 'ALL' : cat)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Content Body: Product List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {filtered.length === 0 ? (
            <div className="text-center py-10 px-4 bg-slate-950 rounded-xl border border-slate-800">
              <Package size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
              <p className="text-xs font-bold text-white">Aucun article ne correspond à votre recherche</p>
              <p className="text-[11px] text-slate-400 mt-1">
                {!showZeroInDepot
                  ? `Aucun article avec un stock > 0 trouvé (${effectiveDepotObj.name}).`
                  : "Vérifiez le nom, la référence ou scannez le code-barres de l'article."}
              </p>
              {!showZeroInDepot && (
                <button
                  onClick={() => setShowZeroInDepot(true)}
                  className="mt-3 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold rounded-lg border border-slate-700"
                >
                  Afficher tout le catalogue (avec 0)
                </button>
              )}
            </div>
          ) : (
            filtered.map((prod) => {
              const qtyInScope = getProductStockInDepot(prod, effectiveDepotId);
              const isOut = qtyInScope === 0;
              const isAlert = qtyInScope > 0 && qtyInScope <= prod.minStockAlert;
              const unitTTC = prod.sellPriceHT * (1 + (prod.vatRate || 19) / 100);

              return (
                <div
                  key={prod.id}
                  onClick={() => setInspectedProduct(prod)}
                  className="p-2.5 bg-slate-950 rounded-xl border border-slate-800/90 hover:border-slate-700 transition-all cursor-pointer space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                        <span className="font-bold text-amber-400">{prod.code}</span>
                        <span>·</span>
                        <span className="text-slate-300 flex items-center gap-0.5">
                          <MapPin size={10} className="text-slate-400" />
                          {prod.aisleLocation}
                        </span>
                        <span>·</span>
                        <span className="text-slate-400">{prod.category}</span>
                      </div>
                      <h4 className="text-xs font-bold text-white mt-0.5 truncate leading-snug">
                        {prod.name}
                      </h4>
                      <div className="flex items-center gap-2 mt-1 text-[11px] flex-wrap">
                        {hasProductColisage(prod) ? (
                          <>
                            <span className="text-slate-200 font-extrabold font-mono">
                              Ctn: {formatCurrency(getCartonSellPriceTTC(prod))} <span className="text-[9px] text-amber-400">TTC</span>
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-amber-300 font-bold font-mono text-[10px]">
                              Pcs: {formatCurrency(getPieceSellPriceTTC(prod))} TTC
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-300 font-extrabold font-mono">
                              {formatCurrency(unitTTC)} <span className="text-[9px] text-amber-400">TTC</span>
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-400 text-[10px]">
                              HT: {formatCurrency(prod.sellPriceHT)}
                            </span>
                          </>
                        )}
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400 text-[10px]">TVA {prod.vatRate || 19}%</span>
                      </div>
                    </div>

                    {/* Stock Level Badge */}
                    {(() => {
                      const parts = getStockDisplayParts(qtyInScope, prod);
                      return (
                        <div className="text-right shrink-0">
                          <div
                            className={`px-2.5 py-1 rounded-lg text-xs font-black font-mono flex items-center justify-end gap-1 shadow-sm ${
                              isOut
                                ? 'bg-rose-950/80 text-rose-300 border border-rose-800'
                                : isAlert
                                ? 'bg-amber-950/80 text-amber-300 border border-amber-800'
                                : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                            }`}
                          >
                            {isOut && <AlertTriangle size={12} className="text-rose-400" />}
                            {parts.hasColisage ? (
                              <>
                                <span>{parts.cartons}</span>
                                <span className="text-[10px] font-bold">ctn</span>
                              </>
                            ) : (
                              <>
                                <span>{qtyInScope}</span>
                                <span className="text-[10px] font-normal">{prod.unit || 'U'}</span>
                              </>
                            )}
                          </div>
                          {parts.hasColisage && (
                            <div className="text-[10px] text-sky-300 font-mono font-bold mt-0.5 leading-tight">
                              <div>{parts.totalPieces} pcs</div>
                              {parts.secondaryText && (
                                <div className="text-[9px] text-amber-300">{parts.secondaryText}</div>
                              )}
                            </div>
                          )}
                          <div className="text-[9px] text-slate-500 font-mono mt-0.5">
                            Alerte min: {prod.minStockAlert}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Detailed Sheet Modal for Clicked Article */}
        {inspectedProduct && (
          <div className="absolute inset-0 z-20 bg-slate-900 flex flex-col animate-in fade-in">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2 min-w-0">
                <Tag size={16} className="text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
                  Fiche Article : {inspectedProduct.code}
                </span>
              </div>
              <button
                onClick={() => setInspectedProduct(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
              <div>
                <h4 className="text-sm font-extrabold text-white">{inspectedProduct.name}</h4>
                <div className="flex items-center gap-2 text-slate-400 text-[11px] mt-1">
                  <span>Catégorie: <strong className="text-slate-200">{inspectedProduct.category}</strong></span>
                  <span>·</span>
                  <span className="text-amber-400 font-semibold flex items-center gap-0.5">
                    <MapPin size={11} /> {inspectedProduct.aisleLocation}
                  </span>
                </div>
              </div>

              {/* Barcode Graphic */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col items-center">
                <BarcodeDisplay code={inspectedProduct.barcode} height={40} showText={true} />
              </div>

              {/* Stock KPI Cards */}
              {(() => {
                const inspectedQty = getProductStockInDepot(inspectedProduct, effectiveDepotId);
                const inspectedParts = getStockDisplayParts(inspectedQty, inspectedProduct);
                return (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase font-semibold truncate">
                          {effectiveDepotId === 'ALL' ? 'Stock Global' : effectiveDepotObj.name}
                        </div>
                        <div
                          className={`text-lg font-black font-mono mt-0.5 ${
                            inspectedQty === 0
                              ? 'text-rose-400'
                              : inspectedQty <= inspectedProduct.minStockAlert
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {inspectedParts.hasColisage
                            ? inspectedParts.primaryText
                            : `${inspectedQty} ${inspectedProduct.unit}`}
                        </div>
                        {inspectedParts.hasColisage && (
                          <div className="mt-1 space-y-0.5">
                            <div className="text-xs text-sky-300 font-mono font-black">
                              {inspectedParts.totalPieces} pcs
                            </div>
                            {inspectedParts.secondaryText && (
                              <div className="text-[10px] text-amber-300 font-mono font-bold">
                                {inspectedParts.secondaryText}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">Seuil Alerte</div>
                        <div className="text-lg font-bold text-slate-200 font-mono mt-0.5">
                          {inspectedProduct.minStockAlert} {inspectedProduct.unit}
                        </div>
                      </div>
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">
                          {hasProductColisage(inspectedProduct) ? 'Prix Carton TTC' : 'Prix Vente TTC'}
                        </div>
                        <div className="text-base font-extrabold text-amber-400 font-mono mt-0.5">
                          {formatCurrency(getCartonSellPriceTTC(inspectedProduct))}
                        </div>
                      </div>
                    </div>

                    {/* Répartition Multi-Dépôts pour Super Admin uniquement */}
                    {isSuperAdmin && depots.length > 0 && (
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-amber-500/20 space-y-1.5">
                        <div className="text-[10px] font-bold text-amber-300 uppercase">
                          Stock par Dépôt (Super Admin)
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {depots.map((d) => {
                            const dq = getProductStockInDepot(inspectedProduct, d.id);
                            const dParts = getStockDisplayParts(dq, inspectedProduct);
                            return (
                              <div key={d.id} className="flex items-center justify-between p-1.5 rounded bg-slate-900 border border-slate-800 text-[11px] gap-1">
                                <span className="truncate text-slate-300">{d.name}</span>
                                <div className={`font-mono font-bold shrink-0 text-right leading-tight ${dq > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {dParts.hasColisage ? (
                                    <>
                                      <div>{dParts.cartons} ctn</div>
                                      <div className="text-[10px] text-sky-300">
                                        {dParts.totalPieces} pcs{dParts.remainingPieces > 0 ? ` (+${dParts.remainingPieces}p)` : ''}
                                      </div>
                                    </>
                                  ) : (
                                    dq
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Tarification & Valorisation */}
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5 text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-400">
                          {hasProductColisage(inspectedProduct) ? 'Prix Carton HT :' : 'Prix de vente HT :'}
                        </span>
                        <span className="font-mono font-bold text-white">{formatCurrency(getCartonSellPriceHT(inspectedProduct))}</span>
                      </div>
                      {hasProductColisage(inspectedProduct) && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Prix Pièce HT / TTC :</span>
                          <span className="font-mono font-bold text-amber-300">
                            {formatCurrency(getPieceSellPriceHT(inspectedProduct))} HT · {formatCurrency(getPieceSellPriceTTC(inspectedProduct))} TTC
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-400">Taux de TVA :</span>
                        <span className="font-mono text-slate-200">{inspectedProduct.vatRate || 19}%</span>
                      </div>
                      {canViewPurchasePrice && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Prix d'achat fournisseur HT :</span>
                          <span className="font-mono text-slate-300">{formatCurrency(inspectedProduct.purchasePrice)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1 border-t border-slate-800">
                        <span className="text-slate-400">Valeur totale en stock (TTC) :</span>
                        <span className="font-mono font-extrabold text-emerald-400">
                          {formatCurrency(getStockSaleValueTTC(inspectedQty, inspectedProduct))}
                        </span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="p-3 bg-slate-800 border-t border-slate-700 flex justify-between items-center gap-2">
              {onOpenPrintReceipt && canPrintStock && (
                <button
                  onClick={() =>
                    onOpenPrintReceipt({
                      type: 'STOCK_PRODUCT',
                      item: {
                        ...inspectedProduct,
                        depotId: effectiveDepotId,
                        depotName: effectiveDepotLabel,
                      },
                    })
                  }
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg flex items-center gap-1.5 cursor-pointer shadow-md shadow-amber-500/20"
                  title="Imprimer la fiche de stock de cet article sur papier thermique 80mm"
                >
                  <Printer size={14} />
                  <span>Imprimer Fiche (80mm)</span>
                </button>
              )}
              <button
                onClick={() => setInspectedProduct(null)}
                className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-xs rounded-lg cursor-pointer"
              >
                Retour à la liste
              </button>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-400">
            Affichage de {filtered.length} sur {activeProducts.length} articles actifs
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
