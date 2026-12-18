import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  formatCurrency,
  formatDate,
  formatTimeOnly,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
  formatLocalDateInputLabel,
} from '../utils/formatters';
import {
  formatOrderItemQtyLabel,
  getPiecesPerCarton,
  hasProductColisage,
} from '../utils/packaging';
import {
  computeInvoiceMargin,
  groupMarginsByDate,
  groupMarginsByMonth,
  aggregateMarginByProduct,
  computeMarginTotals,
  formatMonthKeyLabel,
  MarginProductSummary,
} from '../utils/margin';
import { printThermalElement } from '../utils/printHelper';
import { saveTextFileCrossPlatform } from '../utils/backupDownload';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  Printer,
  Download,
  X,
  Search,
  Calendar,
  CalendarDays,
  Warehouse,
  Lock,
  ChevronDown,
  ChevronUp,
  Receipt,
  Package,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  LineChart as LineChartIcon,
} from 'lucide-react';

interface EtatMargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

type MarginGroupMode = 'DATE' | 'MONTH';
type DateRangePreset = 'TODAY' | 'YESTERDAY' | 'SINGLE_DATE' | 'CURRENT_MONTH' | 'CUSTOM_RANGE' | 'ALL';
type MarginDetailTab = 'SUMMARY' | 'INVOICES' | 'PRODUCTS';
type ProductDiagnosticFilter = 'ALL' | 'PROBLEMS' | 'LOSS' | 'MISSING_COST';
type ProductSortMode = 'PROBLEMS' | 'MARGIN_ASC' | 'MARGIN_DESC' | 'SALE_DESC' | 'NAME';

export const EtatMargeModal: React.FC<EtatMargeModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const {
    invoices,
    products,
    config,
    depots,
    visibleDepots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasActionAccess,
  } = useApp();

  const canExportPrint = hasActionAccess('reports.export_print');

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();
  const currentMonthStr = todayStr.slice(0, 7);

  const [groupMode, setGroupMode] = useState<MarginGroupMode>('DATE');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('CURRENT_MONTH');
  const [singleDate, setSingleDate] = useState<string>(todayStr);
  const [rangeStart, setRangeStart] = useState<string>(`${currentMonthStr}-01`);
  const [rangeEnd, setRangeEnd] = useState<string>(todayStr);
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('');
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [detailTab, setDetailTab] = useState<MarginDetailTab>('SUMMARY');
  const [productFilter, setProductFilter] = useState<ProductDiagnosticFilter>('ALL');
  const [productSort, setProductSort] = useState<ProductSortMode>('PROBLEMS');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<Record<string, boolean>>({});
  const [expandedProductKeys, setExpandedProductKeys] = useState<Record<string, boolean>>({});
  const [groupSubTabByKey, setGroupSubTabByKey] = useState<Record<string, 'INVOICES' | 'PRODUCTS'>>({});
  const [isChartExpanded, setIsChartExpanded] = useState<boolean>(true);
  const [chartType, setChartType] = useState<'BAR' | 'AREA'>('BAR');
  const [chartMetric, setChartMetric] = useState<'MARGIN' | 'COMPARE' | 'RATE'>('MARGIN');

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : lockedDepotId || activeDepot.id;
  const effectiveDepotObj = depots.find((d) => d.id === effectiveDepotId) || activeDepot;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL' ? 'Tous les Dépôts' : effectiveDepotObj.name;

  // All valid (non-cancelled) invoices scoped to depot
  const depotInvoices = useMemo(() => {
    return invoices.filter(
      (inv) =>
        inv.status !== 'CANCELLED' &&
        (effectiveDepotId === 'ALL' || (inv.depotId || 'depot-1') === effectiveDepotId)
    );
  }, [invoices, effectiveDepotId]);

  // Compute margin row for every valid invoice
  const allMarginRows = useMemo(() => {
    return depotInvoices.map((inv) => computeInvoiceMargin(inv, products));
  }, [depotInvoices, products]);

  // Available years for month view
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    allMarginRows.forEach((r) => years.add(r.dateKey.slice(0, 4)));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [allMarginRows]);

  // Filter rows by search term + date/month selection
  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    return allMarginRows.filter((row) => {
      if (q) {
        const inv = row.invoice;
        const matchesSearch =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.clientName.toLowerCase().includes(q) ||
          inv.items.some(
            (it) =>
              it.productName.toLowerCase().includes(q) ||
              it.productCode.toLowerCase().includes(q)
          );
        if (!matchesSearch) return false;
      }

      if (groupMode === 'MONTH') {
        if (selectedMonthFilter) {
          return row.monthKey === selectedMonthFilter;
        }
        if (selectedYear !== 'ALL') {
          return row.dateKey.startsWith(selectedYear);
        }
        return true;
      }

      // groupMode === 'DATE'
      if (datePreset === 'TODAY') return row.dateKey === todayStr;
      if (datePreset === 'YESTERDAY') return row.dateKey === yesterdayStr;
      if (datePreset === 'SINGLE_DATE') return row.dateKey === singleDate;
      if (datePreset === 'CURRENT_MONTH') return row.monthKey === currentMonthStr;
      if (datePreset === 'CUSTOM_RANGE') {
        if (rangeStart && row.dateKey < rangeStart) return false;
        if (rangeEnd && row.dateKey > rangeEnd) return false;
        return true;
      }
      return true;
    });
  }, [
    allMarginRows,
    searchTerm,
    groupMode,
    selectedMonthFilter,
    selectedYear,
    datePreset,
    todayStr,
    yesterdayStr,
    singleDate,
    currentMonthStr,
    rangeStart,
    rangeEnd,
  ]);

  const dateGroups = useMemo(() => groupMarginsByDate(filteredRows), [filteredRows]);
  const monthGroups = useMemo(() => groupMarginsByMonth(filteredRows), [filteredRows]);
  const productSummaries = useMemo(() => aggregateMarginByProduct(filteredRows), [filteredRows]);
  const totals = useMemo(() => computeMarginTotals(filteredRows), [filteredRows]);

  const productDiagnostics = useMemo(() => {
    let problemCount = 0;
    let lossCount = 0;
    let missingCostCount = 0;
    productSummaries.forEach((p) => {
      if (p.hasProblem) problemCount += 1;
      if (p.isLoss || p.lossLinesCount > 0) lossCount += 1;
      if (p.missingCost) missingCostCount += 1;
    });
    return { problemCount, lossCount, missingCostCount };
  }, [productSummaries]);

  const filteredSortedProducts = useMemo(() => {
    const filtered = productSummaries.filter((p) => {
      if (productFilter === 'PROBLEMS') return p.hasProblem;
      if (productFilter === 'LOSS') return p.isLoss || p.lossLinesCount > 0;
      if (productFilter === 'MISSING_COST') return p.missingCost;
      return true;
    });

    const copy = [...filtered];
    copy.sort((a, b) => {
      if (productSort === 'PROBLEMS') {
        const score = (x: MarginProductSummary) =>
          (x.isLoss ? 100 : 0) +
          (x.missingCost ? 50 : 0) +
          (x.lossLinesCount > 0 ? 20 : 0);
        const diffScore = score(b) - score(a);
        if (diffScore !== 0) return diffScore;
        return a.marginHT - b.marginHT;
      }
      if (productSort === 'MARGIN_ASC') return a.marginHT - b.marginHT;
      if (productSort === 'MARGIN_DESC') return b.marginHT - a.marginHT;
      if (productSort === 'SALE_DESC') return b.caHT - a.caHT;
      return a.productName.localeCompare(b.productName, 'fr');
    });
    return copy;
  }, [productSummaries, productFilter, productSort]);

  const filteredProductTotals = useMemo(() => {
    const caHT = Number(filteredSortedProducts.reduce((s, p) => s + p.caHT, 0).toFixed(3));
    const costHT = Number(filteredSortedProducts.reduce((s, p) => s + p.costHT, 0).toFixed(3));
    const marginHT = Number((caHT - costHT).toFixed(3));
    const marginRate = costHT > 0 ? Number(((marginHT / costHT) * 100).toFixed(2)) : 0;
    const quantityPieces = filteredSortedProducts.reduce((s, p) => s + p.quantityPieces, 0);
    return { caHT, costHT, marginHT, marginRate, quantityPieces };
  }, [filteredSortedProducts]);

  const isSingleDaySelection =
    groupMode === 'DATE' &&
    (datePreset === 'TODAY' || datePreset === 'YESTERDAY' || datePreset === 'SINGLE_DATE');

  const chartMeta = useMemo(() => {
    if (groupMode === 'MONTH' && !selectedMonthFilter) {
      const chronological = [...monthGroups].reverse();
      return {
        granularityLabel: 'Évolution Mensuelle',
        emptyHint: 'Aucune donnée mensuelle sur cette sélection.',
        data: chronological.map((g) => {
          const shortMonth = g.label.split(' ')[0]?.slice(0, 3) || g.key;
          const yr = g.key.slice(2, 4);
          return {
            key: g.key,
            axisLabel: `${shortMonth} ${yr}`,
            fullLabel: g.label,
            subInfo: `${g.invoiceCount} facture${g.invoiceCount > 1 ? 's' : ''} · ${g.totalPieces} pcs`,
            caHT: g.caHT,
            costHT: g.costHT,
            marginHT: g.marginHT,
            marginRate: g.marginRate,
          };
        }),
      };
    }

    if (isSingleDaySelection) {
      const chronologicalInvoices = [...filteredRows].sort(
        (a, b) => new Date(a.invoice.date).getTime() - new Date(b.invoice.date).getTime()
      );
      return {
        granularityLabel: 'Détail par Facture (Date sélectionnée)',
        emptyHint: 'Aucune facture validée pour cette date.',
        data: chronologicalInvoices.map((r) => {
          const invNumShort = r.invoice.invoiceNumber.split('-').slice(-1)[0] || r.invoice.invoiceNumber;
          return {
            key: r.invoice.id,
            axisLabel: `${formatTimeOnly(r.invoice.date)} #${invNumShort}`,
            fullLabel: `${r.invoice.invoiceNumber} — ${r.invoice.clientName}`,
            subInfo: `${formatLocalDateInputLabel(r.dateKey)} à ${formatTimeOnly(r.invoice.date)} · ${r.totalPieces} pcs`,
            caHT: r.caHT,
            costHT: r.costHT,
            marginHT: r.marginHT,
            marginRate: r.marginRate,
          };
        }),
      };
    }

    // Multi-day date evolution (CURRENT_MONTH, CUSTOM_RANGE, ALL, or drilled-down month)
    const chronologicalDates = [...dateGroups].reverse();
    return {
      granularityLabel: 'Évolution Journalière',
      emptyHint: 'Aucune facture validée sur cette plage de dates.',
      data: chronologicalDates.map((g) => {
        const [, mm, dd] = g.key.split('-');
        return {
          key: g.key,
          axisLabel: dd && mm ? `${dd}/${mm}` : g.label,
          fullLabel: g.subLabel ? `${g.subLabel} ${g.label}` : g.label,
          subInfo: `${g.invoiceCount} facture${g.invoiceCount > 1 ? 's' : ''} · ${g.totalPieces} pcs`,
          caHT: g.caHT,
          costHT: g.costHT,
          marginHT: g.marginHT,
          marginRate: g.marginRate,
        };
      }),
    };
  }, [groupMode, selectedMonthFilter, monthGroups, isSingleDaySelection, filteredRows, dateGroups]);

  if (!isOpen) return null;

  const activeGroups = groupMode === 'DATE' ? dateGroups : monthGroups;

  const periodLabel = (() => {
    if (groupMode === 'MONTH') {
      if (selectedMonthFilter) return formatMonthKeyLabel(selectedMonthFilter);
      if (selectedYear !== 'ALL') return `Année ${selectedYear} (Par Mois)`;
      return 'Tous les mois';
    }
    if (datePreset === 'TODAY') return `Aujourd'hui (${formatLocalDateInputLabel(todayStr)})`;
    if (datePreset === 'YESTERDAY') return `Hier (${formatLocalDateInputLabel(yesterdayStr)})`;
    if (datePreset === 'SINGLE_DATE') return `Date du ${formatLocalDateInputLabel(singleDate)}`;
    if (datePreset === 'CURRENT_MONTH') return `${formatMonthKeyLabel(currentMonthStr)} (Par Date)`;
    if (datePreset === 'CUSTOM_RANGE') {
      return `Du ${formatLocalDateInputLabel(rangeStart)} au ${formatLocalDateInputLabel(rangeEnd)}`;
    }
    return 'Historique complet (Par Date)';
  })();

  const toggleGroupExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleInvoiceExpand = (id: string) => {
    setExpandedInvoiceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleProductExpand = (key: string) => {
    setExpandedProductKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDrillDownMonthToDates = (monthKey: string) => {
    const [y, m] = monthKey.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    setRangeStart(`${monthKey}-01`);
    setRangeEnd(`${monthKey}-${String(lastDay).padStart(2, '0')}`);
    setDatePreset('CUSTOM_RANGE');
    setGroupMode('DATE');
    setDetailTab('SUMMARY');
  };

  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    if (onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'MARGIN_REPORT',
        item: {
          mode: groupMode,
          periodLabel,
          depotLabel: effectiveDepotLabel,
          groups: activeGroups,
          totals,
          productsSummary: filteredSortedProducts,
          detailTab,
        },
      });
    } else {
      printThermalElement('etat-marge-printable', `État de Marge (${periodLabel}) - Ste Zitouni Frères`, true);
    }
  };

  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement('etat-marge-printable', `État de Marge (${periodLabel}) - Ste Zitouni Frères`, false);
  };

  const handleExportCSV = () => {
    if (!canExportPrint) return;
    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (detailTab === 'PRODUCTS') {
      headers = [
        'Dépôt',
        'Période',
        'Réf Article',
        'Désignation Article',
        'Statut',
        'Factures',
        'Qté Vendue (Pièces)',
        'PU Vente Net HT (DT)',
        'PU Achat Net HT (DT)',
        'Marge Unitaire HT (DT)',
        'Vente Net HT (DT)',
        'Achat Net HT (DT)',
        'Marge Net HT (DT)',
        'Taux Marge (%)',
      ];
      rows = filteredSortedProducts.map((p) => {
        const status = p.isLoss
          ? 'Marge négative'
          : p.missingCost
          ? 'PA HT = 0'
          : p.lossLinesCount > 0
          ? 'Ligne(s) en perte'
          : 'OK';
        return [
          `"${effectiveDepotLabel}"`,
          `"${periodLabel}"`,
          `"${p.productCode}"`,
          `"${p.productName.replace(/"/g, '""')}"`,
          `"${status}"`,
          p.invoiceCount,
          p.quantityPieces,
          p.avgUnitSaleHT.toFixed(3),
          p.unitCostHT.toFixed(3),
          p.unitMarginHT.toFixed(3),
          p.caHT.toFixed(3),
          p.costHT.toFixed(3),
          p.marginHT.toFixed(3),
          p.marginRate.toFixed(2),
        ];
      });
    } else if (detailTab === 'INVOICES') {
      headers = [
        'Dépôt',
        'Date',
        'N° Facture',
        'Client',
        'Pièces',
        'Vente Net HT (DT)',
        'Achat Net HT (DT)',
        'Marge Net HT (DT)',
        'Taux Marge (%)',
      ];
      rows = filteredRows.map((r) => [
        `"${effectiveDepotLabel}"`,
        `"${formatDate(r.invoice.date)}"`,
        `"${r.invoice.invoiceNumber}"`,
        `"${r.invoice.clientName.replace(/"/g, '""')}"`,
        r.totalPieces,
        r.caHT.toFixed(3),
        r.costHT.toFixed(3),
        r.marginHT.toFixed(3),
        r.marginRate.toFixed(2),
      ]);
    } else {
      headers = [
        'Dépôt',
        groupMode === 'MONTH' ? 'Mois' : 'Date',
        'Détail Période',
        'Nb Factures',
        'Qté (Pièces)',
        'Vente Net HT (DT)',
        'Achat Net HT (DT)',
        'Marge Net HT (DT)',
        'Taux Marge (%)',
      ];
      rows = activeGroups.map((g) => [
        `"${effectiveDepotLabel}"`,
        `"${g.label}"`,
        `"${g.subLabel || ''}"`,
        g.invoiceCount,
        g.totalPieces,
        g.caHT.toFixed(3),
        g.costHT.toFixed(3),
        g.marginHT.toFixed(3),
        g.marginRate.toFixed(2),
      ]);
    }

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `etat_marge_${groupMode === 'MONTH' ? 'par_mois' : 'par_date'}_${todayStr}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'État de Marge Bénéficiaire (CSV)',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95dvh]">
        {reportSwitcher}
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <TrendingUp size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5 flex-wrap">
                <span>État de Marge Bénéficiaire</span>
                <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 font-mono text-[9px] font-black">
                  {groupMode === 'MONTH' ? 'PAR MOIS' : 'PAR DATE'}
                </span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono text-[9px] font-bold">
                  {effectiveDepotLabel}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                {periodLabel} · Calcul uniquement en HT : Marge = Vente Net HT − Achat Net HT · % = Marge / Achat Net HT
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
                  title="Imprimer en format A4"
                >
                  <Printer size={13} className="text-slate-400" />
                  <span className="hidden sm:inline">Page A4</span>
                </button>
                <button
                  onClick={handlePrintThermal}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                  title="Imprimer sur rouleau thermique 80mm / Bluetooth"
                >
                  <Printer size={14} className="stroke-[2.5]" />
                  <span>Rouleau 80mm</span>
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

        {/* Scrollable Upper Section (KPI + Filtres + Données) */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {/* KPI Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 bg-slate-950 border-b border-slate-800 text-center shrink-0">
          <div className="p-2 bg-slate-900/90 rounded-xl border border-slate-800">
            <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Vente Net HT</div>
            <div className="text-sm sm:text-base font-black text-white font-mono mt-0.5 truncate">
              {formatCurrency(totals.caHT)}
            </div>
            <div className="text-[9px] text-slate-400 font-mono mt-0.5 truncate">
              Hors taxes · Net après remises
            </div>
          </div>

          <div className="p-2 bg-slate-900/90 rounded-xl border border-slate-800">
            <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Achat Net HT</div>
            <div className="text-sm sm:text-base font-black text-slate-200 font-mono mt-0.5 truncate">
              {formatCurrency(totals.costHT)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              {totals.invoiceCount} fact. · {totals.totalPieces} pcs
            </div>
          </div>

          <div className="p-2 bg-slate-900/90 rounded-xl border border-emerald-500/30">
            <div className="text-[9px] font-bold text-emerald-400 uppercase tracking-wider">Marge Net HT</div>
            <div
              className={`text-sm sm:text-base font-black font-mono mt-0.5 truncate ${
                totals.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {totals.marginHT >= 0 ? '+' : ''}
              {formatCurrency(totals.marginHT)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              Vente Net HT − Achat Net HT
            </div>
          </div>

          <div className="p-2 bg-slate-900/90 rounded-xl border border-amber-500/30">
            <div className="text-[9px] font-bold text-amber-400 uppercase tracking-wider">Taux de Marge</div>
            <div
              className={`text-sm sm:text-base font-black font-mono mt-0.5 ${
                totals.marginRate >= 0 ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {totals.marginRate.toFixed(2)}%
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              Marge HT / Achat Net HT
            </div>
          </div>
        </div>

        {/* Mode Switcher (Par Date vs Par Mois) + Filters */}
        <div className="p-2.5 bg-slate-900/90 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Primary Mode Toggle: Par Date / Par Mois */}
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 gap-1">
              <button
                type="button"
                onClick={() => {
                  setGroupMode('DATE');
                  setDetailTab('SUMMARY');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                  groupMode === 'DATE'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar size={14} />
                <span>Par Date (Journalier)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroupMode('MONTH');
                  setDetailTab('SUMMARY');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                  groupMode === 'MONTH'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CalendarDays size={14} />
                <span>Par Mois (Mensuel)</span>
              </button>
            </div>

            {/* Depot & Search */}
            <div className="flex flex-wrap items-center gap-1.5">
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

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Facture, client, article..."
                  className="bg-slate-950 text-slate-100 pl-7 pr-6 py-1 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400 w-44"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Sub-filters based on Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {groupMode === 'DATE' ? (
              <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDatePreset('TODAY')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    datePreset === 'TODAY'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Aujourd'hui
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('YESTERDAY')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    datePreset === 'YESTERDAY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Hier
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('CURRENT_MONTH')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    datePreset === 'CURRENT_MONTH'
                      ? 'bg-blue-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Mois en cours
                </button>
                <div
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                    datePreset === 'SINGLE_DATE'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <span className="text-[10px] font-bold">Date:</span>
                  <input
                    type="date"
                    value={singleDate}
                    max={todayStr}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSingleDate(e.target.value);
                        setDatePreset('SINGLE_DATE');
                      }
                    }}
                    className="bg-transparent text-[11px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                  />
                </div>
                <div
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                    datePreset === 'CUSTOM_RANGE'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <span className="text-[10px] font-bold">Du</span>
                  <input
                    type="date"
                    value={rangeStart}
                    onChange={(e) => {
                      setRangeStart(e.target.value);
                      setDatePreset('CUSTOM_RANGE');
                    }}
                    className="bg-transparent text-[10px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                  />
                  <span className="text-[10px] font-bold">au</span>
                  <input
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => {
                      setRangeEnd(e.target.value);
                      setDatePreset('CUSTOM_RANGE');
                    }}
                    className="bg-transparent text-[10px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setDatePreset('ALL')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    datePreset === 'ALL'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tout
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear('ALL');
                    setSelectedMonthFilter('');
                  }}
                  className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                    selectedYear === 'ALL' && !selectedMonthFilter
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Toutes années
                </button>
                {availableYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => {
                      setSelectedYear(yr);
                      setSelectedMonthFilter('');
                    }}
                    className={`px-2.5 py-1 rounded font-bold font-mono cursor-pointer ${
                      selectedYear === yr && !selectedMonthFilter
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
                <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                  <span className="text-[10px] text-slate-400 font-bold">Mois précis :</span>
                  <input
                    type="month"
                    value={selectedMonthFilter}
                    onChange={(e) => setSelectedMonthFilter(e.target.value)}
                    className="bg-transparent text-[11px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                  />
                  {selectedMonthFilter && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonthFilter('')}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Detail Tab Switcher */}
            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setDetailTab('SUMMARY')}
                className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                  detailTab === 'SUMMARY'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {groupMode === 'MONTH' ? `Par Mois (${monthGroups.length})` : `Par Date (${dateGroups.length})`}
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('INVOICES')}
                className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                  detailTab === 'INVOICES'
                    ? 'bg-blue-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Factures ({filteredRows.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('PRODUCTS')}
                className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${
                  detailTab === 'PRODUCTS'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <span>Marge par Article ({productSummaries.length})</span>
                {productDiagnostics.problemCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                      detailTab === 'PRODUCTS'
                        ? 'bg-slate-950 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {productDiagnostics.problemCount} anom.
                  </span>
                )}
              </button>
            </div>
          </div>

          {(totals.missingCostCount > 0 || productDiagnostics.problemCount > 0) && (
            <div className="px-2.5 py-1.5 bg-amber-950/50 border border-amber-500/40 rounded-lg text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                <span>
                  Diagnostic :{' '}
                  {productDiagnostics.lossCount > 0 && (
                    <strong className="text-rose-300">
                      {productDiagnostics.lossCount} article(s) en perte / marge négative
                    </strong>
                  )}
                  {productDiagnostics.lossCount > 0 && totals.missingCostCount > 0 && ' · '}
                  {totals.missingCostCount > 0 && (
                    <span>
                      {totals.missingCostCount} ligne(s) ont un Prix d&apos;Achat HT nul (0,000 DT) ou article supprimé
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailTab('PRODUCTS');
                  setProductFilter('PROBLEMS');
                  setProductSort('PROBLEMS');
                }}
                className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-md text-[10px] flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <span>Voir Marge par Article</span>
                <ArrowRight size={11} />
              </button>
            </div>
          )}
        </div>

        {/* Printable Content */}
        <div id="etat-marge-printable" className="p-2 sm:p-3 space-y-2.5">
          {/* A4 Print Header */}
          <div className="hidden print:block pb-3 mb-2 border-b-2 border-black text-black">
            <div className="text-center">
              <h2 className="text-base font-black uppercase tracking-tight">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </h2>
              <div className="text-xs font-bold mt-0.5">
                Matricule Fiscal: {config.companyMF || '1854487SPM000'} · Tél: {config.companyPhone || '98405183 / 98231795'}
              </div>
              <div className="text-sm font-black uppercase tracking-wider mt-2 pb-1 border-b border-black">
                ÉTAT DE MARGE {groupMode === 'MONTH' ? 'PAR MOIS' : 'PAR DATE'} — {effectiveDepotLabel.toUpperCase()}
              </div>
              <div className="text-xs mt-1 flex justify-between font-mono flex-wrap gap-2">
                <span>Période : {periodLabel}</span>
                <span>
                  Vente Net HT : {formatCurrency(totals.caHT)} · Achat Net HT : {formatCurrency(totals.costHT)}
                </span>
                <span>
                  Marge HT : <strong>{formatCurrency(totals.marginHT)}</strong> ({totals.marginRate.toFixed(2)}%)
                </span>
              </div>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="text-center py-12 px-4 bg-slate-950 rounded-xl border border-slate-800">
              <TrendingUp size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
              <p className="text-xs font-bold text-white">Aucune facture validée sur cette période</p>
              <p className="text-[11px] text-slate-400 mt-1">
                Modifiez le filtre de date, de mois ou de dépôt pour consulter les marges.
              </p>
            </div>
          ) : detailTab === 'SUMMARY' ? (
            /* 1. GROUPED BY DATE OR BY MONTH */
            <div className="space-y-2">
              {activeGroups.map((group) => {
                const isExpanded = expandedKeys[group.key] ?? false;
                const isPositive = group.marginHT >= 0;

                return (
                  <div
                    key={group.key}
                    className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden shadow-sm"
                  >
                    <div
                      onClick={() => toggleGroupExpand(group.key)}
                      className="p-3 bg-slate-900/80 hover:bg-slate-900 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-black text-white">
                            {group.label}
                          </span>
                          {group.subLabel && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                              {group.subLabel}
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800/60 font-mono font-bold">
                            {group.invoiceCount} fact. · {group.totalPieces} pcs
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-1 flex flex-wrap gap-3">
                          <span>Vente Net HT: <strong className="text-slate-200">{formatCurrency(group.caHT)}</strong></span>
                          <span>Achat Net HT: <strong className="text-slate-300">{formatCurrency(group.costHT)}</strong></span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {groupMode === 'MONTH' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDrillDownMonthToDates(group.key);
                            }}
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            title="Voir le détail jour par jour de ce mois"
                          >
                            <span>Jours</span>
                            <ArrowRight size={11} />
                          </button>
                        )}
                        <div className="text-right font-mono">
                          <div className={`text-xs sm:text-sm font-black ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {isPositive ? '+' : ''}
                            {formatCurrency(group.marginHT)}
                          </div>
                          <div className={`text-[10px] font-bold ${isPositive ? 'text-amber-400' : 'text-rose-300'}`}>
                            Taux : {group.marginRate.toFixed(2)}%
                          </div>
                        </div>
                        <span className="text-slate-400 p-1">
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (() => {
                      const subTab = groupSubTabByKey[group.key] || 'INVOICES';
                      const groupProducts =
                        subTab === 'PRODUCTS' ? aggregateMarginByProduct(group.invoices) : [];
                      return (
                        <div className="p-2.5 bg-slate-950 border-t border-slate-800 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[10px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setGroupSubTabByKey((prev) => ({ ...prev, [group.key]: 'INVOICES' }))
                                }
                                className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                                  subTab === 'INVOICES'
                                    ? 'bg-blue-500 text-white'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Factures ({group.invoices.length})
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setGroupSubTabByKey((prev) => ({ ...prev, [group.key]: 'PRODUCTS' }))
                                }
                                className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                                  subTab === 'PRODUCTS'
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Marge par Article
                              </button>
                            </div>
                          </div>

                          {subTab === 'INVOICES' ? (
                            <div className="overflow-x-auto rounded-lg border border-slate-800">
                              <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                  <tr className="bg-slate-900 text-[10px] text-slate-400 font-bold uppercase border-b border-slate-800">
                                    <th className="py-1.5 px-2">Facture</th>
                                    <th className="py-1.5 px-2">Date</th>
                                    <th className="py-1.5 px-2">Client</th>
                                    <th className="py-1.5 px-2 text-right">Vente Net HT</th>
                                    <th className="py-1.5 px-2 text-right">Achat Net HT</th>
                                    <th className="py-1.5 px-2 text-right">Marge HT</th>
                                    <th className="py-1.5 px-2 text-right">%</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/60 font-mono">
                                  {group.invoices.map((r) => (
                                    <tr key={r.invoice.id} className="hover:bg-slate-900/40">
                                      <td className="py-1.5 px-2 text-amber-400 font-bold whitespace-nowrap">
                                        {r.invoice.invoiceNumber}
                                      </td>
                                      <td className="py-1.5 px-2 text-slate-400 whitespace-nowrap">
                                        {formatLocalDateInputLabel(r.dateKey)} {formatTimeOnly(r.invoice.date)}
                                      </td>
                                      <td className="py-1.5 px-2 text-white font-sans font-semibold truncate max-w-[150px]">
                                        {r.invoice.clientName}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                                        {formatCurrency(r.caHT)}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                                        {formatCurrency(r.costHT)}
                                      </td>
                                      <td
                                        className={`py-1.5 px-2 text-right font-black whitespace-nowrap ${
                                          r.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                        }`}
                                      >
                                        {r.marginHT >= 0 ? '+' : ''}
                                        {formatCurrency(r.marginHT)}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-amber-300 font-bold whitespace-nowrap">
                                        {r.marginRate.toFixed(2)}%
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="overflow-x-auto rounded-lg border border-slate-800">
                              <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                  <tr className="bg-slate-900 text-[10px] text-slate-400 font-bold uppercase border-b border-slate-800">
                                    <th className="py-1.5 px-2">Article</th>
                                    <th className="py-1.5 px-2 text-center">Qté (Pcs)</th>
                                    <th className="py-1.5 px-2 text-right">Vente Net HT</th>
                                    <th className="py-1.5 px-2 text-right">Achat Net HT</th>
                                    <th className="py-1.5 px-2 text-right">Marge Unit.</th>
                                    <th className="py-1.5 px-2 text-right">Marge HT</th>
                                    <th className="py-1.5 px-2 text-right">%</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/60 font-mono">
                                  {groupProducts.map((gp) => (
                                    <tr
                                      key={gp.key}
                                      className={
                                        gp.isLoss
                                          ? 'bg-rose-950/30 hover:bg-rose-950/40'
                                          : gp.missingCost
                                          ? 'bg-amber-950/20 hover:bg-amber-950/30'
                                          : 'hover:bg-slate-900/40'
                                      }
                                    >
                                      <td className="py-1.5 px-2 text-white font-sans font-semibold">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span>{gp.productName}</span>
                                          {gp.isLoss && (
                                            <span className="px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[9px] font-black">
                                              PERTE
                                            </span>
                                          )}
                                          {gp.missingCost && (
                                            <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-black">
                                              PA=0
                                            </span>
                                          )}
                                        </div>
                                        <span className="text-[9px] text-slate-500 font-mono">{gp.productCode}</span>
                                      </td>
                                      <td className="py-1.5 px-2 text-center text-slate-200 whitespace-nowrap">
                                        {gp.quantityPieces}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                                        {formatCurrency(gp.caHT)}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                                        {formatCurrency(gp.costHT)}
                                      </td>
                                      <td
                                        className={`py-1.5 px-2 text-right font-semibold whitespace-nowrap ${
                                          gp.unitMarginHT >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                        }`}
                                      >
                                        {gp.unitMarginHT >= 0 ? '+' : ''}
                                        {formatCurrency(gp.unitMarginHT)}
                                      </td>
                                      <td
                                        className={`py-1.5 px-2 text-right font-black whitespace-nowrap ${
                                          gp.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                        }`}
                                      >
                                        {gp.marginHT >= 0 ? '+' : ''}
                                        {formatCurrency(gp.marginHT)}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-amber-300 font-bold whitespace-nowrap">
                                        {gp.marginRate.toFixed(2)}%
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          ) : detailTab === 'INVOICES' ? (
            /* 2. DETAILED BY INVOICE */
            <div className="space-y-2">
              {filteredRows.map((row) => {
                const isExpanded = expandedInvoiceIds[row.invoice.id] ?? false;
                return (
                  <div
                    key={row.invoice.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden"
                  >
                    <div
                      onClick={() => toggleInvoiceExpand(row.invoice.id)}
                      className="p-2.5 bg-slate-900/80 hover:bg-slate-900 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Receipt size={13} className="text-amber-400 shrink-0" />
                          <span className="font-mono text-xs font-black text-amber-400">
                            {row.invoice.invoiceNumber}
                          </span>
                          <span className="text-xs font-bold text-white truncate">
                            {row.invoice.clientName}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {formatDate(row.invoice.date)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex flex-wrap gap-2.5">
                          <span>Vente Net HT: <strong className="text-slate-200">{formatCurrency(row.caHT)}</strong></span>
                          <span>Achat Net HT: <strong className="text-slate-300">{formatCurrency(row.costHT)}</strong></span>
                          {row.globalDiscountHT > 0.005 && (
                            <span className="text-amber-300">Rem. globale HT: -{formatCurrency(row.globalDiscountHT)}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono">
                        <div className="text-right">
                          <div className={`text-xs font-black ${row.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {row.marginHT >= 0 ? '+' : ''}
                            {formatCurrency(row.marginHT)}
                          </div>
                          <div className="text-[10px] text-amber-300 font-bold">
                            {row.marginRate.toFixed(2)}%
                          </div>
                        </div>
                        {isExpanded ? <ChevronUp size={15} className="text-slate-400" /> : <ChevronDown size={15} className="text-slate-400" />}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-2.5 border-t border-slate-800 overflow-x-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-900 text-[10px] text-slate-400 font-bold uppercase border-b border-slate-800">
                              <th className="py-1.5 px-2">Article</th>
                              <th className="py-1.5 px-2 text-center">Qté</th>
                              <th className="py-1.5 px-2 text-right">Vente Net HT</th>
                              <th className="py-1.5 px-2 text-right">Achat Net HT</th>
                              <th className="py-1.5 px-2 text-right">Marge Unit.</th>
                              <th className="py-1.5 px-2 text-right">Marge Totale</th>
                              <th className="py-1.5 px-2 text-right">%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-mono">
                            {row.items.map((it, idx) => (
                              <tr key={idx}>
                                <td className="py-1.5 px-2 text-white font-sans font-semibold">
                                  {it.productName}
                                  <span className="block text-[9px] text-slate-500 font-mono">{it.productCode}</span>
                                </td>
                                <td className="py-1.5 px-2 text-center text-slate-200 whitespace-nowrap">
                                  {formatOrderItemQtyLabel(it.item, true, it.product)}
                                </td>
                                <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                                  <div>{formatCurrency(it.saleHT)}</div>
                                  <div className="text-[9px] text-slate-500">
                                    PUVHT: {formatCurrency(it.unitSaleHT)}/{it.unitLabel}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                                  <div>
                                    {formatCurrency(it.costHT)}
                                    {it.missingCost && <span className="text-amber-400 ml-1" title="PA HT = 0">!</span>}
                                  </div>
                                  <div className="text-[9px] text-slate-500">
                                    PUAHT: {formatCurrency(it.unitCostHT)}/{it.unitLabel}
                                  </div>
                                </td>
                                <td className={`py-1.5 px-2 text-right font-semibold whitespace-nowrap ${it.unitMarginHT >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                  <div>{it.unitMarginHT >= 0 ? '+' : ''}{formatCurrency(it.unitMarginHT)}</div>
                                  <div className="text-[9px] text-slate-500">/{it.unitLabel}</div>
                                </td>
                                <td className={`py-1.5 px-2 text-right font-bold whitespace-nowrap ${it.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {it.marginHT >= 0 ? '+' : ''}
                                  {formatCurrency(it.marginHT)}
                                </td>
                                <td className="py-1.5 px-2 text-right text-amber-300 font-bold whitespace-nowrap">
                                  {it.marginRate.toFixed(2)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* 3. MARGE PAR ARTICLE + DIAGNOSTIC DES PROBLÈMES */
            <div className="space-y-2">
              {/* Diagnostic Filters & Sort Bar */}
              <div className="p-2 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setProductFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      productFilter === 'ALL'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    Tous ({productSummaries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductFilter('PROBLEMS')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      productFilter === 'PROBLEMS'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-amber-300 hover:text-amber-200 border border-amber-500/30'
                    }`}
                  >
                    Anomalies ({productDiagnostics.problemCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductFilter('LOSS')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      productFilter === 'LOSS'
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-900 text-rose-300 hover:text-rose-200 border border-rose-500/30'
                    }`}
                  >
                    Marge négative ({productDiagnostics.lossCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductFilter('MISSING_COST')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      productFilter === 'MISSING_COST'
                        ? 'bg-orange-500 text-slate-950'
                        : 'bg-slate-900 text-orange-300 hover:text-orange-200 border border-orange-500/30'
                    }`}
                  >
                    Achat HT = 0 ({productDiagnostics.missingCostCount})
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-400 font-bold">Tri :</span>
                  <select
                    value={productSort}
                    onChange={(e) => setProductSort(e.target.value as ProductSortMode)}
                    className="bg-slate-900 text-slate-200 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="PROBLEMS">Problèmes d&apos;abord</option>
                    <option value="MARGIN_ASC">Marge la plus faible</option>
                    <option value="MARGIN_DESC">Marge la plus élevée</option>
                    <option value="SALE_DESC">Vente Net HT décroissante</option>
                    <option value="NAME">Nom A → Z</option>
                  </select>
                </div>
              </div>

              {/* Filtered Subset Summary Strip */}
              {filteredSortedProducts.length > 0 && (
                <div className="px-3 py-1.5 bg-slate-900/80 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="text-slate-400 font-sans">
                    Cliquez sur un article pour inspecter ses factures et trouver l&apos;origine du problème ({filteredSortedProducts.length} article{filteredSortedProducts.length > 1 ? 's' : ''} · {filteredProductTotals.quantityPieces} pcs)
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-slate-300">
                      Vente HT: <strong className="text-white">{formatCurrency(filteredProductTotals.caHT)}</strong>
                    </span>
                    <span className="text-slate-300">
                      Achat HT: <strong className="text-slate-200">{formatCurrency(filteredProductTotals.costHT)}</strong>
                    </span>
                    <span className={filteredProductTotals.marginHT >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      Marge HT: {filteredProductTotals.marginHT >= 0 ? '+' : ''}
                      {formatCurrency(filteredProductTotals.marginHT)} ({filteredProductTotals.marginRate.toFixed(2)}%)
                    </span>
                  </div>
                </div>
              )}

              {filteredSortedProducts.length === 0 ? (
                <div className="text-center py-8 px-4 bg-slate-950 rounded-xl border border-slate-800">
                  <Package size={28} className="mx-auto mb-1.5 opacity-30 text-slate-400" />
                  <p className="text-xs font-bold text-white">Aucun article dans ce filtre</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Aucune anomalie détectée sur la période ou sélectionnez « Tous » pour afficher tous les articles.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-[10px] text-slate-300 font-bold uppercase tracking-wider border-b border-slate-800">
                        <th className="py-2 px-3">Article &amp; Diagnostic</th>
                        <th className="py-2 px-2 text-center">Qté (Pcs)</th>
                        <th className="py-2 px-2 text-right">Vente Net HT</th>
                        <th className="py-2 px-2 text-right">Achat Net HT</th>
                        <th className="py-2 px-2 text-right">Marge Unit.</th>
                        <th className="py-2 px-3 text-right">Marge Totale</th>
                        <th className="py-2 px-2 text-right">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                      {filteredSortedProducts.map((p) => {
                        const isExpanded = expandedProductKeys[p.key] ?? false;
                        const hasColis = p.product ? hasProductColisage(p.product) : false;
                        const ppc = p.product && hasColis ? getPiecesPerCarton(p.product) : 1;

                        return (
                          <React.Fragment key={p.key}>
                            <tr
                              onClick={() => toggleProductExpand(p.key)}
                              className={`cursor-pointer transition-colors ${
                                p.isLoss
                                  ? 'bg-rose-950/35 hover:bg-rose-950/50'
                                  : p.missingCost
                                  ? 'bg-amber-950/25 hover:bg-amber-950/40'
                                  : p.lossLinesCount > 0
                                  ? 'bg-orange-950/20 hover:bg-orange-950/35'
                                  : 'hover:bg-slate-900/60'
                              }`}
                            >
                              <td className="py-2 px-3 font-sans">
                                <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                                  <span className="text-slate-400">
                                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                  </span>
                                  <Package size={12} className="text-amber-400 shrink-0" />
                                  <span>{p.productName}</span>
                                  {p.isLoss && (
                                    <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[9px] font-black">
                                      PERTE
                                    </span>
                                  )}
                                  {!p.isLoss && p.lossLinesCount > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-300 border border-orange-500/40 text-[9px] font-black">
                                      {p.lossLinesCount} ligne(s) en perte
                                    </span>
                                  )}
                                  {p.missingCost && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-black">
                                      PA HT = 0
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono flex items-center gap-2 pl-5">
                                  <span>{p.productCode}</span>
                                  {hasColis && ppc > 1 && (
                                    <span className="text-sky-400">Colisage : {ppc} pcs/ctn</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-center whitespace-nowrap">
                                <div className="text-white font-bold">{p.quantityPieces}</div>
                                <div className="text-[9px] text-slate-500">{p.invoiceCount} fact.</div>
                              </td>
                              <td className="py-2 px-2 text-right text-slate-200 whitespace-nowrap">
                                <div>{formatCurrency(p.caHT)}</div>
                                <div className="text-[9px] text-slate-500">PUVHT: {formatCurrency(p.avgUnitSaleHT)}</div>
                              </td>
                              <td className="py-2 px-2 text-right text-slate-300 whitespace-nowrap">
                                <div>
                                  {formatCurrency(p.costHT)}
                                  {p.missingCost && <span className="text-amber-400 ml-1" title="PA HT manquant ou nul">!</span>}
                                </div>
                                <div className="text-[9px] text-slate-500">PUAHT: {formatCurrency(p.unitCostHT)}</div>
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${
                                  p.unitMarginHT >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                <div>{p.unitMarginHT >= 0 ? '+' : ''}{formatCurrency(p.unitMarginHT)}</div>
                                <div className="text-[9px] text-slate-500">PUV−PUA</div>
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-black whitespace-nowrap ${
                                  p.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {p.marginHT >= 0 ? '+' : ''}
                                {formatCurrency(p.marginHT)}
                              </td>
                              <td className="py-2 px-2 text-right text-amber-300 font-bold whitespace-nowrap">
                                {p.marginRate.toFixed(2)}%
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-slate-900/90">
                                <td colSpan={7} className="p-2.5 border-t border-slate-800">
                                  <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-x-auto">
                                    <div className="px-2.5 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[10px] font-sans">
                                      <span className="font-bold text-slate-200">
                                        Détail des {p.entries.length} ligne(s) facturée(s) pour « {p.productName} »
                                      </span>
                                      <span className="text-slate-400 font-mono">
                                        Comparaison PU Vente HT vs PU Achat HT par facture
                                      </span>
                                    </div>
                                    <table className="w-full text-left text-[10px] border-collapse font-mono">
                                      <thead>
                                        <tr className="bg-slate-900/60 text-[9px] text-slate-400 uppercase border-b border-slate-800">
                                          <th className="py-1.5 px-2">Facture</th>
                                          <th className="py-1.5 px-2">Date</th>
                                          <th className="py-1.5 px-2">Client</th>
                                          <th className="py-1.5 px-2 text-center">Qté</th>
                                          <th className="py-1.5 px-2 text-right">PU Vente HT</th>
                                          <th className="py-1.5 px-2 text-right">PU Achat HT</th>
                                          <th className="py-1.5 px-2 text-right">Vente Net HT</th>
                                          <th className="py-1.5 px-2 text-right">Achat Net HT</th>
                                          <th className="py-1.5 px-2 text-right">Marge HT</th>
                                          <th className="py-1.5 px-2 text-right">%</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-800/60">
                                        {p.entries.map((entry, idx) => (
                                          <tr
                                            key={`${entry.invoiceId}-${idx}`}
                                            className={
                                              entry.isLoss
                                                ? 'bg-rose-950/30'
                                                : entry.missingCost
                                                ? 'bg-amber-950/20'
                                                : 'hover:bg-slate-900/40'
                                            }
                                          >
                                            <td className="py-1.5 px-2 text-amber-400 font-bold whitespace-nowrap">
                                              <div>{entry.invoiceNumber}</div>
                                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                                {entry.isLoss && (
                                                  <span className="px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[8px] font-black">
                                                    PERTE
                                                  </span>
                                                )}
                                                {entry.missingCost && (
                                                  <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[8px] font-black">
                                                    PA=0
                                                  </span>
                                                )}
                                                {entry.discountPercent > 0 && (
                                                  <span className="px-1 py-0.2 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[8px] font-bold">
                                                    Rem. -{entry.discountPercent}%
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                            <td className="py-1.5 px-2 text-slate-400 whitespace-nowrap">
                                              {formatLocalDateInputLabel(entry.dateKey)} {formatTimeOnly(entry.date)}
                                            </td>
                                            <td className="py-1.5 px-2 text-white font-sans font-semibold truncate max-w-[130px]">
                                              {entry.clientName}
                                            </td>
                                            <td className="py-1.5 px-2 text-center text-slate-200 whitespace-nowrap">
                                              {entry.qtyLabel}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                                              {formatCurrency(entry.unitSaleHT)}/{entry.unitLabel}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                                              {formatCurrency(entry.unitCostHT)}/{entry.unitLabel}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-slate-200 whitespace-nowrap">
                                              {formatCurrency(entry.saleHT)}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-slate-300 whitespace-nowrap">
                                              {formatCurrency(entry.costHT)}
                                            </td>
                                            <td
                                              className={`py-1.5 px-2 text-right font-black whitespace-nowrap ${
                                                entry.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                              }`}
                                            >
                                              {entry.marginHT >= 0 ? '+' : ''}
                                              {formatCurrency(entry.marginHT)}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-amber-300 font-bold whitespace-nowrap">
                                              {entry.marginRate.toFixed(2)}%
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Global Totals Strip */}
          {filteredRows.length > 0 && (
            <div className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-xs font-black text-white flex flex-wrap items-center justify-between gap-2">
              <span className="uppercase text-amber-400 tracking-wider">
                TOTAL MARGE ({periodLabel}) :
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono text-xs sm:text-sm">
                <span className="text-slate-200">Vente Net HT: {formatCurrency(totals.caHT)}</span>
                <span className="text-slate-300">Achat Net HT: {formatCurrency(totals.costHT)}</span>
                <span className={totals.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  Marge HT: {totals.marginHT >= 0 ? '+' : ''}
                  {formatCurrency(totals.marginHT)} ({totals.marginRate.toFixed(2)}%)
                </span>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Margin Chart Always Visible at Bottom Above Footer */}
        <div className="shrink-0 bg-slate-950 border-t-2 border-emerald-500/40">
          <div
            onClick={() => setIsChartExpanded(!isChartExpanded)}
            className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-900 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <BarChart3 size={14} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-black text-white uppercase tracking-wider">
                    Graphique de Marge
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                    {chartMeta.granularityLabel}
                  </span>
                  <span className="text-[10px] text-amber-300 font-mono font-bold truncate">
                    {periodLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              {isChartExpanded && (
                <>
                  <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setChartMetric('MARGIN')}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                        chartMetric === 'MARGIN'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Marge HT
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('COMPARE')}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                        chartMetric === 'COMPARE'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Vente / Achat / Marge
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('RATE')}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                        chartMetric === 'RATE'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Taux %
                    </button>
                  </div>

                  <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setChartType('BAR')}
                      className={`p-1 rounded cursor-pointer transition-colors ${
                        chartType === 'BAR'
                          ? 'bg-slate-800 text-amber-400'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      title="Histogramme (Barres)"
                    >
                      <BarChart3 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartType('AREA')}
                      className={`p-1 rounded cursor-pointer transition-colors ${
                        chartType === 'AREA'
                          ? 'bg-slate-800 text-amber-400'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      title="Courbe d'évolution"
                    >
                      <LineChartIcon size={13} />
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => setIsChartExpanded(!isChartExpanded)}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                title={isChartExpanded ? 'Réduire le graphique' : 'Afficher le graphique'}
              >
                {isChartExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
            </div>
          </div>

          {isChartExpanded && (
            <div className="p-2 space-y-1.5">
              {chartMeta.data.length === 0 ? (
                <div className="h-[130px] flex flex-col items-center justify-center text-center text-slate-400 text-xs gap-1.5">
                  <BarChart3 size={24} className="opacity-30" />
                  <span>{chartMeta.emptyHint}</span>
                  {groupMode === 'DATE' && datePreset !== 'CURRENT_MONTH' && (
                    <button
                      type="button"
                      onClick={() => setDatePreset('CURRENT_MONTH')}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      Afficher le mois en cours
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="w-full bg-slate-900/60 rounded-xl p-1.5 border border-slate-800/80" style={{ height: 162 }}>
                    <ResponsiveContainer width="100%" height={150} minWidth={200}>
                      {chartType === 'BAR' ? (
                        <BarChart data={chartMeta.data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                          <XAxis
                            dataKey="axisLabel"
                            tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }}
                            axisLine={{ stroke: '#334155' }}
                            tickLine={false}
                          />
                          <YAxis
                            width={48}
                            tick={{ fill: '#64748b', fontSize: 9, fontFamily: 'monospace' }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(val) =>
                              chartMetric === 'RATE' ? `${val}%` : `${val}`
                            }
                          />
                          <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                          <Tooltip
                            cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                            content={({ active, payload }: any) => {
                              if (!active || !payload || !payload.length) return null;
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-xl shadow-2xl text-xs space-y-1 min-w-[200px]">
                                  <div className="font-bold text-white border-b border-slate-800 pb-1">
                                    {d.fullLabel}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">{d.subInfo}</div>
                                  <div className="flex justify-between text-slate-300 pt-0.5">
                                    <span>Vente Net HT :</span>
                                    <span className="font-mono font-bold text-white">
                                      {formatCurrency(d.caHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-slate-300">
                                    <span>Achat Net HT :</span>
                                    <span className="font-mono font-bold text-amber-300">
                                      {formatCurrency(d.costHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between pt-1 border-t border-slate-800">
                                    <span className="font-bold text-slate-200">Marge Net HT :</span>
                                    <span
                                      className={`font-mono font-black ${
                                        d.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                      }`}
                                    >
                                      {d.marginHT >= 0 ? '+' : ''}
                                      {formatCurrency(d.marginHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-sky-300">
                                    <span>Taux de Marge :</span>
                                    <span className="font-mono font-bold">{d.marginRate.toFixed(2)}%</span>
                                  </div>
                                </div>
                              );
                            }}
                          />

                          {chartMetric === 'MARGIN' && (
                            <Bar
                              dataKey="marginHT"
                              name="Marge Net HT"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={38}
                            >
                              {chartMeta.data.map((entry) => (
                                <Cell
                                  key={entry.key}
                                  fill={entry.marginHT >= 0 ? '#10b981' : '#f43f5e'}
                                />
                              ))}
                            </Bar>
                          )}

                          {chartMetric === 'COMPARE' && (
                            <>
                              <Bar
                                dataKey="caHT"
                                name="Vente Net HT"
                                fill="#38bdf8"
                                radius={[4, 4, 0, 0]}
                                maxBarSize={24}
                              />
                              <Bar
                                dataKey="costHT"
                                name="Achat Net HT"
                                fill="#f59e0b"
                                radius={[4, 4, 0, 0]}
                                maxBarSize={24}
                              />
                              <Bar
                                dataKey="marginHT"
                                name="Marge Net HT"
                                fill="#10b981"
                                radius={[4, 4, 0, 0]}
                                maxBarSize={24}
                              />
                            </>
                          )}

                          {chartMetric === 'RATE' && (
                            <Bar
                              dataKey="marginRate"
                              name="Taux de Marge (%)"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={38}
                            >
                              {chartMeta.data.map((entry) => (
                                <Cell
                                  key={entry.key}
                                  fill={entry.marginRate >= 0 ? '#38bdf8' : '#f43f5e'}
                                />
                              ))}
                            </Bar>
                          )}
                        </BarChart>
                      ) : (
                        <AreaChart data={chartMeta.data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                          <defs>
                            <linearGradient id="marginAreaFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                              <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                            </linearGradient>
                            <linearGradient id="caAreaFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                            </linearGradient>
                            <linearGradient id="costAreaFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                          <XAxis
                            dataKey="axisLabel"
                            tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }}
                            axisLine={{ stroke: '#334155' }}
                            tickLine={false}
                          />
                          <YAxis
                            width={48}
                            tick={{ fill: '#64748b', fontSize: 9, fontFamily: 'monospace' }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(val) =>
                              chartMetric === 'RATE' ? `${val}%` : `${val}`
                            }
                          />
                          <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                          <Tooltip
                            content={({ active, payload }: any) => {
                              if (!active || !payload || !payload.length) return null;
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-xl shadow-2xl text-xs space-y-1 min-w-[200px]">
                                  <div className="font-bold text-white border-b border-slate-800 pb-1">
                                    {d.fullLabel}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">{d.subInfo}</div>
                                  <div className="flex justify-between text-slate-300 pt-0.5">
                                    <span>Vente Net HT :</span>
                                    <span className="font-mono font-bold text-white">
                                      {formatCurrency(d.caHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-slate-300">
                                    <span>Achat Net HT :</span>
                                    <span className="font-mono font-bold text-amber-300">
                                      {formatCurrency(d.costHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between pt-1 border-t border-slate-800">
                                    <span className="font-bold text-slate-200">Marge Net HT :</span>
                                    <span
                                      className={`font-mono font-black ${
                                        d.marginHT >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                      }`}
                                    >
                                      {d.marginHT >= 0 ? '+' : ''}
                                      {formatCurrency(d.marginHT, config.currency)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-sky-300">
                                    <span>Taux de Marge :</span>
                                    <span className="font-mono font-bold">{d.marginRate.toFixed(2)}%</span>
                                  </div>
                                </div>
                              );
                            }}
                          />

                          {chartMetric === 'MARGIN' && (
                            <Area
                              type="monotone"
                              dataKey="marginHT"
                              name="Marge Net HT"
                              stroke="#10b981"
                              strokeWidth={2.5}
                              fillOpacity={1}
                              fill="url(#marginAreaFill)"
                              dot={{ fill: '#10b981', r: 4, strokeWidth: 1, stroke: '#020617' }}
                              activeDot={{ r: 5, fill: '#34d399' }}
                            />
                          )}

                          {chartMetric === 'COMPARE' && (
                            <>
                              <Area
                                type="monotone"
                                dataKey="caHT"
                                name="Vente Net HT"
                                stroke="#38bdf8"
                                strokeWidth={2}
                                fillOpacity={1}
                                fill="url(#caAreaFill)"
                                dot={{ fill: '#38bdf8', r: 3 }}
                              />
                              <Area
                                type="monotone"
                                dataKey="costHT"
                                name="Achat Net HT"
                                stroke="#f59e0b"
                                strokeWidth={2}
                                fillOpacity={1}
                                fill="url(#costAreaFill)"
                                dot={{ fill: '#f59e0b', r: 3 }}
                              />
                              <Area
                                type="monotone"
                                dataKey="marginHT"
                                name="Marge Net HT"
                                stroke="#10b981"
                                strokeWidth={2.5}
                                fillOpacity={1}
                                fill="url(#marginAreaFill)"
                                dot={{ fill: '#10b981', r: 3.5 }}
                              />
                            </>
                          )}

                          {chartMetric === 'RATE' && (
                            <Area
                              type="monotone"
                              dataKey="marginRate"
                              name="Taux de Marge (%)"
                              stroke="#38bdf8"
                              strokeWidth={2.5}
                              fillOpacity={1}
                              fill="url(#caAreaFill)"
                              dot={{ fill: '#38bdf8', r: 4, strokeWidth: 1, stroke: '#020617' }}
                              activeDot={{ r: 5, fill: '#7dd3fc' }}
                            />
                          )}
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  {/* Legend strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-400">
                    <div className="flex items-center gap-3 flex-wrap">
                      {chartMetric === 'COMPARE' ? (
                        <>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
                            Vente Net HT
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" />
                            Achat Net HT
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
                            Marge Net HT
                          </span>
                        </>
                      ) : chartMetric === 'RATE' ? (
                        <span className="flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
                          Taux de marge (%) sur Achat Net HT
                        </span>
                      ) : (
                        <>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
                            Marge Positive (HT)
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                            Marge Négative
                          </span>
                        </>
                      )}
                    </div>
                    <span className="font-mono text-slate-500">
                      {chartMeta.data.length} point{chartMeta.data.length > 1 ? 's' : ''} affiché{chartMeta.data.length > 1 ? 's' : ''}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between shrink-0 text-xs text-slate-400">
          <span>
            {totals.invoiceCount} facture(s) · Édité le {new Date().toLocaleDateString('fr-FR')}
          </span>
          <div className="flex items-center gap-2">
            {canExportPrint && (
              <button
                onClick={handlePrintThermal}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Printer size={14} />
                <span>Imprimer 80mm</span>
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
