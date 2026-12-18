import React, { useState } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product } from '../types';
import { formatCurrency, formatDate } from '../utils/formatters';
import {
  isProductActive,
  getStockDisplayParts,
  getProductUnitShort,
  hasProductColisage,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getStockSaleValueHT,
  getStockSaleValueTTC,
  getStockPurchaseValueHT,
} from '../utils/packaging';
import { printThermalElement } from '../utils/printHelper';
import { saveTextFileCrossPlatform } from '../utils/backupDownload';
import {
  FileText,
  Printer,
  Download,
  X,
  Package,
  Layers,
  ArrowUpDown,
  Filter,
  Warehouse,
  Lock,
} from 'lucide-react';

interface EtatStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

export const EtatStockModal: React.FC<EtatStockModalProps> = ({
  isOpen,
  onClose,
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
    hasActionAccess,
  } = useApp();
  const canViewPurchasePrice = hasActionAccess('stock.view_purchase_price');
  const canExportPrint = hasActionAccess('reports.export_print');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');
  const [showZeroInDepot, setShowZeroInDepot] = useState<boolean>(false);
  const [filterState, setFilterState] = useState<'ALL' | 'DISPO' | 'ALERTE' | 'RUPTURE'>('ALL');
  const [sortBy, setSortBy] = useState<'NAME' | 'STOCK_ASC' | 'STOCK_DESC' | 'VAL_DESC'>('NAME');

  if (!isOpen) return null;

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : (lockedDepotId || activeDepot.id);
  const effectiveDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : effectiveDepotObj.name;

  const activeProducts = products.filter(isProductActive);
  const categories = Array.from(new Set(activeProducts.map((p) => p.category)));

  // Aggregate stats scoped to effectiveDepotId (active articles in stock > 0)
  const totalRef = activeProducts.filter((p) => getProductStockInDepot(p, effectiveDepotId) > 0).length;
  const totalUnits = activeProducts.reduce((acc, p) => acc + getProductStockInDepot(p, effectiveDepotId), 0);
  const totalValAchatHT = activeProducts.reduce(
    (acc, p) => acc + getStockPurchaseValueHT(getProductStockInDepot(p, effectiveDepotId), p),
    0
  );
  const totalValVenteHT = activeProducts.reduce(
    (acc, p) => acc + getStockSaleValueHT(getProductStockInDepot(p, effectiveDepotId), p),
    0
  );
  const totalValVenteTTC = activeProducts.reduce(
    (acc, p) =>
      acc + getStockSaleValueTTC(getProductStockInDepot(p, effectiveDepotId), p, config.taxRateDefault || 19),
    0
  );
  const totalMargePotentielleHT = totalValVenteHT - totalValAchatHT;
  const totalAlertes = activeProducts.filter((p) => {
    const q = getProductStockInDepot(p, effectiveDepotId);
    return q > 0 && q <= p.minStockAlert;
  }).length;
  const totalRuptures = activeProducts.filter((p) => getProductStockInDepot(p, effectiveDepotId) === 0).length;

  // Filtered list
  const filteredProducts = activeProducts.filter((p) => {
    const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
    const matchesCat = filterCategory === 'ALL' || p.category === filterCategory;
    let matchesDepotScope = true;
    if (!showZeroInDepot && filterState !== 'RUPTURE') {
      matchesDepotScope = qtyInScope > 0;
    }
    let matchesState = true;
    if (filterState === 'DISPO') {
      matchesState = qtyInScope > p.minStockAlert;
    } else if (filterState === 'ALERTE') {
      matchesState = qtyInScope > 0 && qtyInScope <= p.minStockAlert;
    } else if (filterState === 'RUPTURE') {
      matchesState = qtyInScope === 0;
    }
    return matchesCat && matchesDepotScope && matchesState;
  });

  // Sorted list
  const sortedProducts = [...filteredProducts].sort((a, b) => {
    const qtyA = getProductStockInDepot(a, effectiveDepotId);
    const qtyB = getProductStockInDepot(b, effectiveDepotId);
    if (sortBy === 'NAME') return a.name.localeCompare(b.name);
    if (sortBy === 'STOCK_ASC') return qtyA - qtyB;
    if (sortBy === 'STOCK_DESC') return qtyB - qtyA;
    if (sortBy === 'VAL_DESC') {
      const valA = getStockSaleValueTTC(qtyA, a);
      const valB = getStockSaleValueTTC(qtyB, b);
      return valB - valA;
    }
    return 0;
  });

  // Print Thermal 80mm
  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    if (onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'STOCK_REPORT',
        item: {
          products: sortedProducts,
          filterCategory,
          filterState,
          depotId: effectiveDepotId,
          depotName: effectiveDepotLabel,
        },
      });
    } else {
      printThermalElement('etat-stock-printable', `État de Stock ${effectiveDepotLabel} 80mm - Ste Zitouni Frères`, true);
    }
  };

  // Print A4 Document
  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement('etat-stock-printable', `État de Stock Valorisé (${effectiveDepotLabel}) - Ste Zitouni Frères`, false);
  };

  const handleExportCSV = () => {
    if (!canExportPrint) return;
    const headers = [
      'Dépôt',
      'Référence SKU',
      'Code-Barres EAN',
      'Désignation Article',
      'Catégorie',
      'Emplacement',
      'Stock (Cartons / Pièces)',
      'Stock Actuel (Pièces)',
      'Seuil Alerte',
      'Unité',
      ...(canViewPurchasePrice ? ['Prix Achat HT (DT)'] : []),
      'Prix Vente HT (DT)',
      'TVA %',
      'Prix Vente TTC (DT)',
      ...(canViewPurchasePrice ? ['Valeur Achat HT (DT)'] : []),
      'Valeur Vente TTC (DT)',
      'État Stock',
    ];

    const rows = sortedProducts.map((p) => {
      const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
      const parts = getStockDisplayParts(qtyInScope, p);
      const defaultVat = config.taxRateDefault || 19;
      const unitTTC = getPieceSellPriceTTC(p, defaultVat);
      const valAchat = getStockPurchaseValueHT(qtyInScope, p);
      const valTTC = getStockSaleValueTTC(qtyInScope, p, defaultVat);
      const etat = qtyInScope === 0 ? 'RUPTURE' : qtyInScope <= p.minStockAlert ? 'ALERTE MIN' : 'DISPONIBLE';

      return [
        `"${effectiveDepotLabel}"`,
        `"${p.code}"`,
        `"${p.barcode}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.category}"`,
        `"${p.aisleLocation}"`,
        `"${parts.inlineText}"`,
        qtyInScope,
        p.minStockAlert,
        `"${p.unit}"`,
        ...(canViewPurchasePrice ? [p.purchasePrice.toFixed(3)] : []),
        getPieceSellPriceHT(p).toFixed(3),
        p.vatRate,
        unitTTC.toFixed(3),
        ...(canViewPurchasePrice ? [valAchat.toFixed(3)] : []),
        valTTC.toFixed(3),
        `"${etat}"`,
      ];
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `etat_de_stock_${new Date().toISOString().slice(0, 10)}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'État de Stock Valorisé (CSV)',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {reportSwitcher}
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>État de Stock &amp; Inventaire</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[9px] font-black">
                  {effectiveDepotLabel}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                {config.companyName || 'Ste Zitouni Frères de commerce'} · MF: {config.companyMF || '1854487SPM000'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {canExportPrint && (
              <>
                <button
                  onClick={handleExportCSV}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Exporter vers Excel (CSV)"
                >
                  <Download size={13} className="text-emerald-400" />
                  <span className="hidden sm:inline">Excel</span>
                </button>
                <button
                  onClick={handlePrintA4}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Imprimer le tableau complet en format A4"
                >
                  <Printer size={13} className="text-slate-400" />
                  <span className="hidden sm:inline">Page A4</span>
                </button>
                <button
                  onClick={handlePrintThermal}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors shadow-md shadow-amber-500/20"
                  title="Imprimer directement sur papier thermique 80mm pour terminal PDA"
                >
                  <Printer size={14} className="stroke-[2.5]" />
                  <span>Ticket 80mm</span>
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Global Stock Valuation Grid */}
        <div className={`grid grid-cols-2 ${canViewPurchasePrice ? 'sm:grid-cols-5' : 'sm:grid-cols-3'} gap-1.5 p-2.5 bg-slate-950 border-b border-slate-800 text-center shrink-0`}>
          <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Références</div>
            <div className="text-sm sm:text-base font-black text-white font-mono mt-0.5">{totalRef}</div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">{totalUnits} unités</div>
          </div>

          {canViewPurchasePrice && (
            <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
              <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Val. Achat HT</div>
              <div className="text-sm sm:text-base font-black text-slate-200 font-mono mt-0.5 truncate">
                {formatCurrency(totalValAchatHT)}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">Coût d'achat</div>
            </div>
          )}

          <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Val. Vente TTC</div>
            <div className="text-sm sm:text-base font-black text-emerald-400 font-mono mt-0.5 truncate">
              {formatCurrency(totalValVenteTTC)}
            </div>
            <div className="text-[10px] text-emerald-300/80 font-mono mt-0.5">Prix public TTC</div>
          </div>

          {canViewPurchasePrice && (
            <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
              <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Marge Potentielle</div>
              <div className="text-sm sm:text-base font-black text-amber-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalMargePotentielleHT)}
              </div>
              <div className="text-[10px] text-amber-300/80 font-mono mt-0.5">
                Marge HT ({totalValAchatHT > 0 ? ((totalMargePotentielleHT / totalValAchatHT) * 100).toFixed(2) : '0.00'}%)
              </div>
            </div>
          )}

          <div className="col-span-2 sm:col-span-1 p-2 bg-slate-900/80 rounded-xl border border-slate-800">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Alertes / Ruptures</div>
            <div className="text-xs sm:text-sm font-bold font-mono mt-0.5 flex items-center justify-center gap-2">
              <span className="text-amber-400">{totalAlertes} bas</span>
              <span className="text-slate-600">·</span>
              <span className="text-rose-400">{totalRuptures} rupt.</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              {totalRef - (totalAlertes + totalRuptures)} ok
            </div>
          </div>
        </div>

        {/* Filter and Sorting Toolbar */}
        <div className="p-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {/* Depot Filter (Super Admin only) or Locked Badge */}
            {isSuperAdmin ? (
              <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1">
                <Warehouse size={12} className="text-amber-400 shrink-0" />
                <select
                  value={selectedDepotId}
                  onChange={(e) => setSelectedDepotId(e.target.value)}
                  className="bg-transparent text-amber-300 text-xs font-bold focus:outline-none cursor-pointer"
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
              <div className="flex items-center gap-1.5 bg-emerald-950/70 border border-emerald-500/40 rounded-lg px-2.5 py-1 text-emerald-300 text-xs font-bold">
                <Lock size={11} />
                <span>{effectiveDepotLabel}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowZeroInDepot(!showZeroInDepot)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                showZeroInDepot
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-950 text-slate-300 border-slate-700 hover:text-white'
              }`}
            >
              {showZeroInDepot ? 'Catalogue complet' : 'En stock (> 0)'}
            </button>

            {/* Status Filter */}
            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              {[
                { id: 'ALL', label: `Tous (${totalRef})` },
                { id: 'DISPO', label: `Disponible` },
                { id: 'ALERTE', label: `Stock Bas (${totalAlertes})` },
                { id: 'RUPTURE', label: `Rupture (${totalRuptures})` },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setFilterState(st.id as any)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all ${
                    filterState === st.id
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Category Dropdown */}
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="bg-slate-950 text-slate-200 border border-slate-700 rounded-lg px-2 py-1 text-xs focus:outline-none"
            >
              <option value="ALL">Toutes Catégories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Sorting */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-400 text-[11px] hidden sm:inline">Trier par :</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-slate-950 text-slate-200 border border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none"
            >
              <option value="NAME">Nom (A-Z)</option>
              <option value="STOCK_ASC">Quantité (Croissant)</option>
              <option value="STOCK_DESC">Quantité (Décroissant)</option>
              <option value="VAL_DESC">Valeur TTC (Plus élevée)</option>
            </select>
          </div>
        </div>

        {/* Printable & Visible Stock Table */}
        <div id="etat-stock-printable" className="flex-1 overflow-y-auto p-2 sm:p-3">
          {/* Printable Header (Visible when printed in A4 or standalone) */}
          <div className="hidden print:block pb-4 mb-3 border-b-2 border-black text-black">
            <div className="text-center">
              <h2 className="text-base font-black uppercase tracking-tight">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </h2>
              <div className="text-xs font-bold mt-0.5">
                Matricule Fiscal: {config.companyMF || '1854487SPM000'} · Tél: {config.companyPhone || '98405183 / 98231795'}
              </div>
              <div className="text-sm font-black uppercase tracking-wider mt-2 pb-1 border-b border-black">
                ÉTAT DE STOCK &amp; INVENTAIRE VALORISÉ — {effectiveDepotLabel.toUpperCase()}
              </div>
              <div className="text-xs mt-1 flex justify-between">
                <span>Date d'édition: {new Date().toLocaleDateString('fr-FR')} {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>Sélection: {sortedProducts.length} articles · {sortedProducts.reduce((s, p) => s + getProductStockInDepot(p, effectiveDepotId), 0)} unités</span>
                <span>Valeur Totale TTC: <strong>{formatCurrency(sortedProducts.reduce((s, p) => s + getStockSaleValueTTC(getProductStockInDepot(p, effectiveDepotId), p, config.taxRateDefault || 19), 0))}</strong></span>
              </div>
            </div>
          </div>

          {sortedProducts.length === 0 ? (
            <div className="text-center py-12 px-4 bg-slate-950 rounded-xl border border-slate-800">
              <Package size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
              <p className="text-xs font-bold text-white">Aucun article dans cette sélection ({effectiveDepotLabel})</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-800/90 text-[10px] text-slate-300 font-bold uppercase tracking-wider border-b border-slate-700">
                    <th className="py-2.5 px-3">Réf / Code</th>
                    <th className="py-2.5 px-3">Désignation</th>
                    <th className="py-2.5 px-3 text-center">Quantité</th>
                    <th className="py-2.5 px-2 text-center">Allée</th>
                    {canViewPurchasePrice && <th className="py-2.5 px-3 text-right">P. Achat HT</th>}
                    <th className="py-2.5 px-3 text-right">P. Vente TTC</th>
                    <th className="py-2.5 px-3 text-right">Val. Stock TTC</th>
                    <th className="py-2.5 px-2 text-center">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                  {sortedProducts.map((p) => {
                    const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
                    const hasCol = hasProductColisage(p);
                    const defaultVat = config.taxRateDefault || 19;
                    const cartonTTC = getCartonSellPriceTTC(p, defaultVat);
                    const pieceTTC = getPieceSellPriceTTC(p, defaultVat);
                    const valTTC = getStockSaleValueTTC(qtyInScope, p, defaultVat);
                    const unitShort = getProductUnitShort(p);
                    const isOut = qtyInScope === 0;
                    const isAlert = qtyInScope > 0 && qtyInScope <= p.minStockAlert;
                    const parts = getStockDisplayParts(qtyInScope, p);

                    return (
                      <tr key={p.id} className="hover:bg-slate-900/60 transition-colors">
                        <td className="py-2 px-3 font-mono text-[11px] text-amber-400 font-bold whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="py-2 px-3 min-w-[140px]">
                          <div className="font-bold text-white leading-tight">{p.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {p.barcode} · {p.category}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col items-center">
                            <span
                              className={`font-black font-mono text-xs px-2 py-0.5 rounded ${
                                isOut
                                  ? 'text-rose-400 bg-rose-950/80 border border-rose-800'
                                  : isAlert
                                  ? 'text-amber-300 bg-amber-950/80 border border-amber-800'
                                  : 'text-emerald-300 bg-emerald-950/60'
                              }`}
                            >
                              {parts.primaryText}
                            </span>
                            {parts.hasColisage && (
                              <div className="mt-0.5 flex flex-col items-center leading-tight">
                                <span className="text-[10px] text-sky-300 font-mono font-bold">
                                  {parts.totalPieces} pcs
                                </span>
                                {parts.secondaryText && (
                                  <span className="text-[9px] text-amber-300 font-mono font-bold">
                                    {parts.secondaryText}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center text-slate-400 text-[10px] font-mono whitespace-nowrap">
                          {p.aisleLocation}
                        </td>
                        {canViewPurchasePrice && (
                          <td className="py-2 px-3 text-right font-mono text-slate-300 whitespace-nowrap">
                            {formatCurrency(p.purchasePrice)}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-100 whitespace-nowrap">
                          {hasCol ? (
                            <div className="inline-flex flex-col items-end">
                              <span>{formatCurrency(cartonTTC)} <span className="text-[9px] text-sky-300">/ctn</span></span>
                              <span className="text-[10px] text-amber-300">{formatCurrency(pieceTTC)} /pcs</span>
                            </div>
                          ) : (
                            <span>
                              {formatCurrency(pieceTTC)}{' '}
                              <span className="text-[9px] text-slate-400">/{unitShort}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-extrabold text-emerald-400 whitespace-nowrap">
                          {formatCurrency(valTTC)}
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          {isOut ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 font-bold">
                              Rupture
                            </span>
                          ) : isAlert ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-bold">
                              Min {p.minStockAlert}
                            </span>
                          ) : (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
                              Normal
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-xs font-black text-white border-t-2 border-slate-700">
                    <td colSpan={2} className="py-2.5 px-3 uppercase tracking-wider text-amber-400">
                      Totaux ({effectiveDepotLabel} · {sortedProducts.length} articles) :
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-amber-300">
                      {sortedProducts.reduce((sum, p) => sum + getProductStockInDepot(p, effectiveDepotId), 0)} unités
                    </td>
                    <td colSpan={canViewPurchasePrice ? 3 : 2}></td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-400 text-sm">
                      {formatCurrency(
                        sortedProducts.reduce(
                          (sum, p) => sum + getStockSaleValueTTC(getProductStockInDepot(p, effectiveDepotId), p, config.taxRateDefault || 19),
                          0
                        )
                      )}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs text-slate-400">
          <span>
            Édité le {new Date().toLocaleDateString('fr-FR')} à {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <div className="flex items-center gap-2">
            {canExportPrint && (
              <button
                onClick={handlePrintThermal}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Imprimer directement sur rouleau thermique 80mm"
              >
                <Printer size={14} />
                <span>Imprimer Ticket 80mm</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-white font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
