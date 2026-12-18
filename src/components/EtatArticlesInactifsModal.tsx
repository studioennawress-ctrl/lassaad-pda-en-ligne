import React, { useState, useMemo } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product } from '../types';
import { formatCurrency, formatDate } from '../utils/formatters';
import {
  isProductActive,
  getStockDisplayParts,
  hasProductColisage,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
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
  Warehouse,
  Lock,
  Search,
  CheckCircle2,
  Power,
  Check,
} from 'lucide-react';

interface EtatArticlesInactifsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportSwitcher?: React.ReactNode;
}

export const EtatArticlesInactifsModal: React.FC<EtatArticlesInactifsModalProps> = ({
  isOpen,
  onClose,
  reportSwitcher,
}) => {
  const {
    products,
    saveProduct,
    config,
    depots,
    visibleDepots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasActionAccess,
  } = useApp();

  const canToggleActive = hasActionAccess('stock.toggle_active');
  const canViewPurchasePrice = hasActionAccess('stock.view_purchase_price');
  const canExportPrint = hasActionAccess('reports.export_print');

  const [selectedDepotId, setSelectedDepotId] = useState<string>(
    isSuperAdmin ? 'ALL' : lockedDepotId || activeDepot.id
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'WITH_STOCK' | 'ZERO'>('ALL');
  const [sortBy, setSortBy] = useState<'NAME' | 'STOCK_DESC' | 'UPDATED_DESC'>('NAME');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const inactiveProducts = useMemo(
    () => products.filter((p) => !isProductActive(p)),
    [products]
  );

  if (!isOpen) return null;

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : lockedDepotId || activeDepot.id;
  const effectiveDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : effectiveDepotObj.name;

  const categories = Array.from(new Set(inactiveProducts.map((p) => p.category).filter(Boolean)));

  const withStockCount = inactiveProducts.filter(
    (p) => getProductStockInDepot(p, effectiveDepotId) > 0
  ).length;
  const zeroStockCount = inactiveProducts.length - withStockCount;
  const totalUnits = inactiveProducts.reduce(
    (acc, p) => acc + getProductStockInDepot(p, effectiveDepotId),
    0
  );
  const totalValAchatHT = inactiveProducts.reduce(
    (acc, p) => acc + getStockPurchaseValueHT(getProductStockInDepot(p, effectiveDepotId), p),
    0
  );
  const totalValVenteTTC = inactiveProducts.reduce(
    (acc, p) =>
      acc +
      getStockSaleValueTTC(
        getProductStockInDepot(p, effectiveDepotId),
        p,
        config.taxRateDefault || 19
      ),
    0
  );

  const filteredProducts = inactiveProducts.filter((p) => {
    const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      (p.aisleLocation || '').toLowerCase().includes(q);
    const matchesCat = filterCategory === 'ALL' || p.category === filterCategory;
    const matchesStock =
      stockFilter === 'ALL'
        ? true
        : stockFilter === 'WITH_STOCK'
        ? qtyInScope > 0
        : qtyInScope === 0;
    return matchesSearch && matchesCat && matchesStock;
  });

  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortBy === 'NAME') return a.name.localeCompare(b.name);
    if (sortBy === 'STOCK_DESC') {
      return getProductStockInDepot(b, effectiveDepotId) - getProductStockInDepot(a, effectiveDepotId);
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  const checkedInView = sortedProducts.filter((p) => Boolean(selectedIds[p.id]));
  const allViewChecked =
    sortedProducts.length > 0 && checkedInView.length === sortedProducts.length;

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const handleActivateSingle = (prod: Product) => {
    if (!canToggleActive) return;
    saveProduct({ ...prod, active: true });
    setSelectedIds((prev) => {
      if (!prev[prod.id]) return prev;
      const copy = { ...prev };
      delete copy[prod.id];
      return copy;
    });
    showFeedback(`Article "${prod.name}" réactivé avec succès.`);
  };

  const handleActivateSelected = () => {
    if (!canToggleActive) return;
    if (checkedInView.length === 0) return;
    checkedInView.forEach((p) => {
      saveProduct({ ...p, active: true });
    });
    const count = checkedInView.length;
    setSelectedIds({});
    showFeedback(`${count} article${count > 1 ? 's réactivés' : ' réactivé'} avec succès.`);
  };

  const handleToggleSelectAll = () => {
    if (allViewChecked) {
      setSelectedIds((prev) => {
        const next = { ...prev };
        sortedProducts.forEach((p) => {
          delete next[p.id];
        });
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = { ...prev };
        sortedProducts.forEach((p) => {
          next[p.id] = true;
        });
        return next;
      });
    }
  };

  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    printThermalElement(
      'etat-inactifs-printable',
      `État Articles Inactifs (${effectiveDepotLabel}) 80mm - Ste Zitouni Frères`,
      true
    );
  };

  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement(
      'etat-inactifs-printable',
      `État des Articles Inactifs (${effectiveDepotLabel}) - Ste Zitouni Frères`,
      false
    );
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
      'Stock (Pièces)',
      ...(canViewPurchasePrice ? ['Prix Achat HT (DT)'] : []),
      'Prix Vente HT (DT)',
      'Prix Vente TTC (DT)',
      ...(canViewPurchasePrice ? ['Valeur Achat HT (DT)'] : []),
      'Valeur Vente TTC (DT)',
      'Statut',
    ];

    const rows = sortedProducts.map((p) => {
      const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
      const parts = getStockDisplayParts(qtyInScope, p);
      return [
        `"${effectiveDepotLabel}"`,
        `"${p.code}"`,
        `"${p.barcode}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.category}"`,
        `"${p.aisleLocation}"`,
        `"${parts.inlineText}"`,
        qtyInScope,
        ...(canViewPurchasePrice ? [p.purchasePrice.toFixed(3)] : []),
        getPieceSellPriceHT(p).toFixed(3),
        getPieceSellPriceTTC(p).toFixed(3),
        ...(canViewPurchasePrice ? [getStockPurchaseValueHT(qtyInScope, p).toFixed(3)] : []),
        getStockSaleValueTTC(qtyInScope, p, config.taxRateDefault || 19).toFixed(3),
        '"INACTIF"',
      ];
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `etat_articles_inactifs_${new Date().toISOString().slice(0, 10)}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'État des Articles Inactifs (CSV)',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {reportSwitcher}
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5 flex-wrap">
                <span>État des Articles Inactifs</span>
                <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white font-mono text-[10px] font-black">
                  {inactiveProducts.length}
                </span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[9px] font-black">
                  {effectiveDepotLabel}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Consultez les articles désactivés et réactivez-les en un clic en cas de besoin.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canExportPrint && (
              <>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  disabled={sortedProducts.length === 0}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Exporter vers Excel (CSV)"
                >
                  <Download size={13} className="text-emerald-400" />
                  <span className="hidden sm:inline">Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintA4}
                  disabled={sortedProducts.length === 0}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Imprimer le tableau complet en format A4"
                >
                  <Printer size={13} className="text-slate-400" />
                  <span className="hidden sm:inline">Page A4</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2.5 bg-slate-950 border-b border-slate-800 text-center shrink-0">
          <div className="p-2 bg-slate-900/80 rounded-xl border border-rose-500/30">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
              Articles Inactifs
            </div>
            <div className="text-sm sm:text-base font-black text-rose-400 font-mono mt-0.5">
              {inactiveProducts.length}
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              sur {products.length} total
            </div>
          </div>

          <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
              Stock Résiduel
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono mt-0.5 flex items-center justify-center gap-2">
              <span className="text-amber-300">{withStockCount} avec stock</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">{zeroStockCount} à 0</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              {totalUnits} pièces cumulées
            </div>
          </div>

          {canViewPurchasePrice && (
            <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
              <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                Val. Achat HT
              </div>
              <div className="text-sm sm:text-base font-black text-slate-200 font-mono mt-0.5 truncate">
                {formatCurrency(totalValAchatHT)}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">Stock dormant</div>
            </div>
          )}

          <div className="p-2 bg-slate-900/80 rounded-xl border border-slate-800">
            <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
              Val. Vente TTC
            </div>
            <div className="text-sm sm:text-base font-black text-emerald-400 font-mono mt-0.5 truncate">
              {formatCurrency(totalValVenteTTC)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">Potentiel TTC</div>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedbackMsg && (
          <div className="px-4 py-2 bg-emerald-950/90 border-b border-emerald-600/60 text-emerald-200 text-xs font-bold flex items-center gap-2 shrink-0">
            <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {/* Filter & Batch Action Toolbar */}
        <div className="p-2.5 bg-slate-900/90 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap text-xs flex-1 min-w-[200px]">
              {/* Search */}
              <div className="relative flex-1 min-w-[160px] max-w-xs">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Rechercher code, nom, EAN..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-7 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* Depot Filter */}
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

              {/* Stock Filter */}
              <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                {[
                  { id: 'ALL', label: `Tous (${inactiveProducts.length})` },
                  { id: 'WITH_STOCK', label: `Avec stock (${withStockCount})` },
                  { id: 'ZERO', label: `Stock 0 (${zeroStockCount})` },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStockFilter(st.id as 'ALL' | 'WITH_STOCK' | 'ZERO')}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all ${
                      stockFilter === st.id
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* Category */}
              {categories.length > 1 && (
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
              )}
            </div>

            {/* Sort & Batch Activate */}
            <div className="flex items-center gap-2 text-xs">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'NAME' | 'STOCK_DESC' | 'UPDATED_DESC')}
                className="bg-slate-950 text-slate-200 border border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none"
              >
                <option value="NAME">Nom (A-Z)</option>
                <option value="STOCK_DESC">Stock (Décroissant)</option>
                <option value="UPDATED_DESC">Dernière modif.</option>
              </select>

              {canToggleActive && checkedInView.length > 0 && (
                <button
                  type="button"
                  onClick={handleActivateSelected}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer transition-colors"
                >
                  <Check size={14} className="stroke-[2.5]" />
                  <span>Activer sélection ({checkedInView.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Printable & Interactive Table */}
        <div id="etat-inactifs-printable" className="flex-1 overflow-y-auto p-2 sm:p-3">
          {/* Print Header */}
          <div className="hidden print:block pb-4 mb-3 border-b-2 border-black text-black">
            <div className="text-center">
              <h2 className="text-base font-black uppercase tracking-tight">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </h2>
              <div className="text-xs font-bold mt-0.5">
                Matricule Fiscal: {config.companyMF || '1854487SPM000'} · Tél:{' '}
                {config.companyPhone || '98405183 / 98231795'}
              </div>
              <div className="text-sm font-black uppercase tracking-wider mt-2 pb-1 border-b border-black">
                ÉTAT DES ARTICLES INACTIFS — {effectiveDepotLabel.toUpperCase()}
              </div>
              <div className="text-xs mt-1 flex justify-between">
                <span>
                  Date d'édition: {new Date().toLocaleDateString('fr-FR')}{' '}
                  {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span>Articles inactifs: {sortedProducts.length}</span>
                <span>
                  Val. Vente TTC:{' '}
                  <strong>
                    {formatCurrency(
                      sortedProducts.reduce(
                        (s, p) =>
                          s +
                          getStockSaleValueTTC(
                            getProductStockInDepot(p, effectiveDepotId),
                            p,
                            config.taxRateDefault || 19
                          ),
                        0
                      )
                    )}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {sortedProducts.length === 0 ? (
            <div className="text-center py-12 px-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
              <Package size={36} className="mx-auto opacity-30 text-emerald-400" />
              <p className="text-xs font-bold text-white">
                {inactiveProducts.length === 0
                  ? 'Aucun article inactif dans votre base.'
                  : 'Aucun article inactif correspondant aux filtres.'}
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                {inactiveProducts.length === 0
                  ? 'Tous vos articles sont actuellement actifs et utilisables dans les commandes, factures et bons d’entrée.'
                  : 'Modifiez votre recherche ou vos filtres pour retrouver l’article souhaité.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-800/90 text-[10px] text-slate-300 font-bold uppercase tracking-wider border-b border-slate-700">
                    {canToggleActive && (
                      <th className="py-2.5 px-2 text-center print:hidden w-8">
                        <input
                          type="checkbox"
                          checked={allViewChecked}
                          onChange={handleToggleSelectAll}
                          title="Tout cocher / décocher"
                          className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-2.5 px-2.5">Réf / Code</th>
                    <th className="py-2.5 px-3">Désignation</th>
                    <th className="py-2.5 px-2 text-right">P. Vente TTC</th>
                    <th className="py-2.5 px-3 text-center">Stock Résiduel</th>
                    <th className="py-2.5 px-2 text-center hidden sm:table-cell">Modifié le</th>
                    {canToggleActive && <th className="py-2.5 px-3 text-center print:hidden">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                  {sortedProducts.map((p) => {
                    const qtyInScope = getProductStockInDepot(p, effectiveDepotId);
                    const parts = getStockDisplayParts(qtyInScope, p);
                    const hasCol = hasProductColisage(p);
                    const cartonTTC = getCartonSellPriceTTC(p);
                    const pieceTTC = getPieceSellPriceTTC(p);
                    const isChecked = Boolean(selectedIds[p.id]);

                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isChecked ? 'bg-emerald-950/25' : 'hover:bg-slate-900/60'
                        }`}
                      >
                        {canToggleActive && (
                          <td className="py-2 px-2 text-center print:hidden">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedIds((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.checked,
                                }))
                              }
                              className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-0 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-2 px-2.5 font-mono text-[11px] text-amber-400 font-bold whitespace-nowrap">
                          <div>{p.code}</div>
                          <span className="inline-block mt-0.5 px-1 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-800 text-[9px] font-black uppercase">
                            Inactif
                          </span>
                        </td>
                        <td className="py-2 px-3 min-w-[150px]">
                          <div className="font-bold text-slate-200 leading-tight">{p.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {p.barcode} · {p.category} · {p.aisleLocation}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-slate-200 whitespace-nowrap">
                          {hasCol ? (
                            <div className="inline-flex flex-col items-end">
                              <span>
                                {formatCurrency(cartonTTC)}{' '}
                                <span className="text-[9px] text-sky-300">/ctn</span>
                              </span>
                              <span className="text-[10px] text-amber-300">
                                {formatCurrency(pieceTTC)} /pcs
                              </span>
                            </div>
                          ) : (
                            formatCurrency(pieceTTC)
                          )}
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col items-center">
                            <span
                              className={`font-black font-mono text-xs px-2 py-0.5 rounded ${
                                qtyInScope === 0
                                  ? 'text-slate-400 bg-slate-900 border border-slate-800'
                                  : 'text-amber-300 bg-amber-950/60 border border-amber-800/70'
                              }`}
                            >
                              {parts.primaryText}
                            </span>
                            {parts.hasColisage && parts.secondaryText && (
                              <span className="text-[10px] text-sky-300 font-mono font-bold mt-0.5">
                                {parts.secondaryText}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center text-[10px] text-slate-400 font-mono whitespace-nowrap hidden sm:table-cell">
                          {formatDate(p.updatedAt)}
                        </td>
                        {canToggleActive && (
                          <td className="py-2 px-3 text-center whitespace-nowrap print:hidden">
                            <button
                              type="button"
                              onClick={() => handleActivateSingle(p)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-[11px] font-bold rounded-lg inline-flex items-center gap-1 shadow-sm cursor-pointer transition-all"
                              title="Réactiver cet article immédiatement"
                            >
                              <Power size={12} />
                              <span>Activer</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs text-slate-400">
          <span>
            {sortedProducts.length} article{sortedProducts.length > 1 ? 's' : ''} inactif
            {sortedProducts.length > 1 ? 's' : ''} affiché{sortedProducts.length > 1 ? 's' : ''}
          </span>
          <div className="flex items-center gap-2">
            {canExportPrint && sortedProducts.length > 0 && (
              <button
                type="button"
                onClick={handlePrintThermal}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Imprimer sur rouleau thermique 80mm"
              >
                <Printer size={14} />
                <span>Ticket 80mm</span>
              </button>
            )}
            <button
              type="button"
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
