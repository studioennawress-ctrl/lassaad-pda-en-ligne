import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  formatCurrency,
  formatDate,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
} from '../utils/formatters';
import {
  computeBonSortieReport,
  BonSortieProductRow,
} from '../utils/bonSortie';
import { getStockDisplayParts, getProductUnitShort, isProductActive } from '../utils/packaging';
import { printThermalElement } from '../utils/printHelper';
import { saveTextFileCrossPlatform } from '../utils/backupDownload';
import {
  ClipboardList,
  X,
  Printer,
  Download,
  Calendar,
  Warehouse,
  Lock,
  Search,
  Package,
  FileText,
  Truck,
  User,
} from 'lucide-react';

interface EtatBonSortieModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

type SortKey = 'NAME' | 'DISPO_DESC' | 'VAL_DESC';

export const EtatBonSortieModal: React.FC<EtatBonSortieModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const {
    products,
    stockEntries,
    stockMovements,
    depots,
    visibleDepots,
    activeDepot,
    config,
    isSuperAdmin,
    lockedDepotId,
    hasActionAccess,
  } = useApp();

  const canExportPrint = isSuperAdmin || hasActionAccess('reports.export_print');

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');
  const [includeZeroRows, setIncludeZeroRows] = useState<boolean>(false);
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('NAME');

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : lockedDepotId || activeDepot.id;
  const effectiveDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : effectiveDepotObj.name;

  const [driverName, setDriverName] = useState<string>('');
  const [vehiclePlate, setVehiclePlate] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    if (effectiveDepotId === 'ALL') {
      setDriverName('');
      setVehiclePlate('');
    } else {
      const targetDepot = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
      setDriverName(targetDepot?.driverName || '');
      setVehiclePlate(targetDepot?.vehiclePlate || '');
    }
  }, [isOpen, effectiveDepotId, depots, activeDepot]);

  const activeProducts = useMemo(() => products.filter(isProductActive), [products]);
  const categories = useMemo(
    () => Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean))),
    [activeProducts]
  );

  const report = useMemo(
    () =>
      computeBonSortieReport({
        products,
        stockEntries,
        stockMovements,
        depots,
        depotId: effectiveDepotId,
        targetDate: selectedDate,
        taxRateDefault: config.taxRateDefault || 19,
        includeZeroRows,
      }),
    [
      products,
      stockEntries,
      stockMovements,
      depots,
      effectiveDepotId,
      selectedDate,
      config.taxRateDefault,
      includeZeroRows,
    ]
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = report.rows.filter((r) => {
      if (filterCategory !== 'ALL' && r.product.category !== filterCategory) return false;
      if (!q) return true;
      return (
        r.product.name.toLowerCase().includes(q) ||
        r.product.code.toLowerCase().includes(q) ||
        r.product.barcode.toLowerCase().includes(q) ||
        (r.product.aisleLocation || '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'DISPO_DESC') return b.totalJ1PlusBE - a.totalJ1PlusBE;
      if (sortBy === 'VAL_DESC') return b.valVenteTTC_J1PlusBE - a.valVenteTTC_J1PlusBE;
      return a.product.name.localeCompare(b.product.name);
    });
  }, [report.rows, filterCategory, searchTerm, sortBy]);

  const filteredTotals = useMemo(() => {
    return {
      j1: filteredAndSortedRows.reduce((s, r) => s + r.stockJMinus1, 0),
      be: filteredAndSortedRows.reduce((s, r) => s + r.beQtyToday, 0),
      j1PlusBe: filteredAndSortedRows.reduce((s, r) => s + r.totalJ1PlusBE, 0),
      otherIn: filteredAndSortedRows.reduce((s, r) => s + r.otherInToday, 0),
      sorties: filteredAndSortedRows.reduce((s, r) => s + r.sortiesToday, 0),
      end: filteredAndSortedRows.reduce((s, r) => s + r.stockEndOfDay, 0),
      valTTC: Number(
        filteredAndSortedRows.reduce((s, r) => s + r.valVenteTTC_J1PlusBE, 0).toFixed(3)
      ),
      valAchatHT: Number(
        filteredAndSortedRows.reduce((s, r) => s + r.valAchatHT_J1PlusBE, 0).toFixed(3)
      ),
    };
  }, [filteredAndSortedRows]);

  if (!isOpen) return null;

  const resolvedDriverName = driverName.trim();
  const resolvedVehiclePlate = vehiclePlate.trim().toUpperCase();

  const renderQtyBadge = (qtyPieces: number, row: BonSortieProductRow) => {
    const parts = getStockDisplayParts(qtyPieces, row.product);
    const toneClasses =
      qtyPieces > 0
        ? 'text-amber-300 bg-amber-950/80 border-amber-500/70'
        : 'text-slate-500 bg-slate-900 border-slate-800';

    return (
      <div className="inline-flex flex-col items-center">
        <span className={`font-black font-mono text-xs px-2 py-0.5 rounded border ${toneClasses}`}>
          {parts.primaryText}
        </span>
        {parts.hasColisage && qtyPieces > 0 && (
          <div className="mt-0.5 flex flex-col items-center leading-tight">
            <span className="text-[9px] text-sky-300 font-mono font-bold">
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
    );
  };

  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    if (onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'BON_SORTIE_REPORT',
        item: {
          depotId: effectiveDepotId,
          depotLabel: effectiveDepotLabel,
          driverName: resolvedDriverName || undefined,
          vehiclePlate: resolvedVehiclePlate || undefined,
          targetDate: report.targetDate,
          targetDateLabel: report.targetDateLabel,
          jMinus1DateLabel: report.jMinus1DateLabel,
          dayStockEntries: report.dayStockEntries,
          rows: filteredAndSortedRows,
          totals: filteredTotals,
          totalBECount: report.totalBECount,
          totalBEQtyPieces: report.totalBEQtyPieces,
          totalBEValueHT: report.totalBEValueHT,
        },
      });
    } else {
      printThermalElement(
        'etat-bon-sortie-printable',
        `Bon_Sortie_${report.targetDate}_${effectiveDepotLabel}`,
        true
      );
    }
  };

  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement(
      'etat-bon-sortie-printable',
      `Etat_Bon_Sortie_${report.targetDate}_${effectiveDepotLabel}`,
      false
    );
  };

  const handleExportCSV = () => {
    if (!canExportPrint) return;
    const rowsCsv: (string | number)[][] = [
      ['ÉTAT BON DE SORTIE'],
      [
        'Dépôt',
        `"${effectiveDepotLabel}"`,
        'Date',
        report.targetDateLabel,
        'Chauffeur',
        `"${resolvedDriverName.replace(/"/g, '""')}"`,
        'Matricule Véhicule',
        `"${resolvedVehiclePlate.replace(/"/g, '""')}"`,
      ],
      [],
      [
        'Réf SKU',
        'Code-Barres',
        'Article',
        'Quantité',
        'Unité',
        'Quantité (Brut)',
        'Valeur de Stock (DT)',
      ],
    ];

    filteredAndSortedRows.forEach((r) => {
      const totParts = getStockDisplayParts(r.totalJ1PlusBE, r.product);
      const unitShort = getProductUnitShort(r.product);
      rowsCsv.push([
        `"${r.product.code}"`,
        `"${r.product.barcode}"`,
        `"${r.product.name.replace(/"/g, '""')}"`,
        `"${totParts.inlineText}"`,
        `"${unitShort}"`,
        r.totalJ1PlusBE,
        r.valVenteTTC_J1PlusBE.toFixed(3),
      ]);
    });

    rowsCsv.push([
      '"TOTAUX"',
      '""',
      `"${filteredAndSortedRows.length} articles"`,
      '""',
      '"unités"',
      filteredTotals.j1PlusBe,
      filteredTotals.valTTC.toFixed(3),
    ]);

    const csv = '\uFEFF' + rowsCsv.map((r) => r.join(';')).join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `etat_bon_de_sortie_${report.targetDate}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: `État Bon de Sortie (${report.targetDateLabel})`,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95dvh]">
        {reportSwitcher}

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/40 flex items-center justify-center shrink-0">
              <ClipboardList size={19} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>État Bon de Sortie</span>
                <span className="px-1.5 py-0.2 rounded bg-teal-500 text-slate-950 font-mono text-[9px] font-black">
                  {effectiveDepotLabel}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Articles, Quantités &amp; Valeur de Stock · {report.targetDateLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canExportPrint && (
              <>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Exporter vers Excel (CSV)"
                >
                  <Download size={13} className="text-emerald-400" />
                  <span className="hidden sm:inline">Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintA4}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Imprimer le tableau complet en format A4"
                >
                  <FileText size={13} className="text-slate-300" />
                  <span className="hidden sm:inline">Page A4</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintThermal}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                  title="Imprimer sur rouleau thermique 80mm / Bluetooth Zebra"
                >
                  <Printer size={14} className="stroke-[2.5]" />
                  <span>Ticket 80mm</span>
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

        {/* Filter & Date Toolbar */}
        <div className="p-2.5 bg-slate-950/90 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Date presets + Picker */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <div className="flex bg-slate-900 p-0.5 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    selectedDate === todayStr
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Aujourd&apos;hui
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(yesterdayStr)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    selectedDate === yesterdayStr
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Hier
                </button>
              </div>

              <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                <Calendar size={12} className="text-teal-400 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  max={todayStr}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className="bg-transparent text-[11px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* Depot & Scope Controls */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {isSuperAdmin ? (
                <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1">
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
                onClick={() => setIncludeZeroRows((v) => !v)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  includeZeroRows
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                {includeZeroRows ? 'Catalogue complet' : 'Articles en stock'}
              </button>
            </div>
          </div>

          {/* Search, Category & Sort Row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative flex-1 min-w-[180px]">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filtrer par article, réf ou code-barres..."
                className="w-full bg-slate-900 text-slate-100 pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-teal-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="bg-slate-900 text-slate-200 border border-slate-700 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
            >
              <option value="ALL">Toutes Catégories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-slate-900 text-slate-200 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none"
            >
              <option value="NAME">Nom (A-Z)</option>
              <option value="DISPO_DESC">Quantité (Décroissant)</option>
              <option value="VAL_DESC">Valeur Stock (Décroissant)</option>
            </select>
          </div>
        </div>

        {/* Printable & Scrollable Body */}
        <div id="etat-bon-sortie-printable" className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-3">
          {/* Print-only Header */}
          <div className="hidden print:block pb-3 mb-2 border-b-2 border-black text-black text-center">
            <h2 className="text-base font-black uppercase">
              {config.companyName || 'Ste Zitouni Frères de commerce'}
            </h2>
            <div className="text-xs font-bold mt-0.5">
              MF : {config.companyMF || '1854487SPM000'} · Tél : {config.companyPhone || '98405183 / 98231795'}
            </div>
            <div className="text-sm font-black uppercase mt-2 pb-1 border-b border-black">
              ÉTAT BON DE SORTIE — {effectiveDepotLabel.toUpperCase()}
            </div>
            <div className="text-xs mt-1 flex flex-wrap justify-between gap-2 font-mono">
              <span>Date : {report.targetDateLabel}</span>
              {resolvedDriverName && <span>Chauffeur : {resolvedDriverName}</span>}
              {resolvedVehiclePlate && <span>Matricule : {resolvedVehiclePlate}</span>}
              <span>Édité le {formatDate(new Date().toISOString())}</span>
            </div>
          </div>

          {/* Chauffeur & Matricule Véhicule + 3 KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-slate-950 rounded-xl border border-slate-800 print:hidden">
            <div>
              <label className="text-[10px] font-semibold text-sky-300 flex items-center gap-1 mb-1">
                <User size={11} />
                <span>Nom du Chauffeur</span>
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Nom du chauffeur (paramétré dans le dépôt)..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-amber-300 flex items-center gap-1 mb-1">
                <Truck size={11} />
                <span>Matricule Véhicule</span>
              </label>
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                placeholder="Ex: 198 TUN 4521"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-mono uppercase focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* 3 Clean Summary KPI Cards */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
              <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                Articles
              </div>
              <div className="text-sm sm:text-base font-black text-white font-mono mt-0.5">
                {filteredAndSortedRows.length} <span className="text-[10px]">réf.</span>
              </div>
            </div>

            <div className="p-2.5 bg-amber-950/30 rounded-xl border border-amber-500/50">
              <div className="text-[9px] text-amber-300 font-black uppercase tracking-wider">
                Quantité Totale
              </div>
              <div className="text-sm sm:text-base font-black text-amber-400 font-mono mt-0.5">
                {filteredTotals.j1PlusBe} <span className="text-[10px]">unités</span>
              </div>
            </div>

            <div className="p-2.5 bg-emerald-950/30 rounded-xl border border-emerald-500/50">
              <div className="text-[9px] text-emerald-300 font-black uppercase tracking-wider">
                Valeur de Stock
              </div>
              <div className="text-sm sm:text-base font-black text-emerald-400 font-mono mt-0.5 truncate">
                {formatCurrency(filteredTotals.valTTC)}
              </div>
            </div>
          </div>

          {/* Simplified 3-Column Table: Article | Quantité | Valeur de Stock */}
          {filteredAndSortedRows.length === 0 ? (
            <div className="text-center py-10 px-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
              <Package size={36} className="mx-auto opacity-30 text-slate-400" />
              <p className="text-xs font-bold text-white">
                Aucun article disponible pour le {report.targetDateLabel}
              </p>
              <p className="text-[11px] text-slate-400">
                Vérifiez le dépôt, la date sélectionnée ou affichez tout le catalogue.
              </p>
              {!includeZeroRows && (
                <button
                  type="button"
                  onClick={() => setIncludeZeroRows(true)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-lg border border-slate-700 cursor-pointer"
                >
                  Afficher tout le catalogue
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-800/95 text-[10px] text-slate-300 font-bold uppercase tracking-wider border-b border-slate-700">
                    <th className="py-2.5 px-3">Article</th>
                    <th className="py-2.5 px-3 text-center text-amber-300">Quantité</th>
                    <th className="py-2.5 px-3 text-right text-emerald-300">Valeur de Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                  {filteredAndSortedRows.map((r) => (
                    <tr key={r.product.id} className="hover:bg-slate-900/60 transition-colors">
                      <td className="py-2 px-3 min-w-[160px]">
                        <div className="font-bold text-white leading-tight">
                          {r.product.name}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] text-amber-400 font-bold">
                            {r.product.code}
                          </span>
                          {r.product.aisleLocation && (
                            <span className="text-[10px] text-slate-500 font-mono">
                              {r.product.aisleLocation}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        {renderQtyBadge(r.totalJ1PlusBE, r)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                        {formatCurrency(r.valVenteTTC_J1PlusBE)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-xs font-black text-white border-t-2 border-slate-700">
                    <td className="py-2.5 px-3 uppercase tracking-wider text-teal-300">
                      Totaux ({filteredAndSortedRows.length} articles) :
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-amber-400 text-sm">
                      {filteredTotals.j1PlusBe} unités
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-400 text-sm">
                      {formatCurrency(filteredTotals.valTTC)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs text-slate-400">
          <div className="flex items-center gap-2 flex-wrap">
            <Truck size={14} className="text-teal-400 shrink-0" />
            <span>
              Bon de Sortie ({report.targetDateLabel}) :{' '}
              <strong className="text-amber-300 font-mono">{filteredTotals.j1PlusBe} unités</strong>
              {' · '}
              <strong className="text-emerald-400 font-mono">{formatCurrency(filteredTotals.valTTC)}</strong>
            </span>
            {(resolvedDriverName || resolvedVehiclePlate) && (
              <span className="text-[11px] text-sky-300 font-mono">
                · {resolvedDriverName || '—'}
                {resolvedVehiclePlate ? ` [${resolvedVehiclePlate}]` : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canExportPrint && (
              <button
                type="button"
                onClick={handlePrintThermal}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Printer size={14} />
                <span>Imprimer Ticket 80mm</span>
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
