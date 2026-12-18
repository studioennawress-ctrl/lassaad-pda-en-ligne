import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Invoice } from '../types';
import type { PrintableType } from './PrintReceiptModal';
import {
  formatCurrency,
  formatDateShort,
  formatLocalDateInputLabel,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
} from '../utils/formatters';
import { printThermalElement } from '../utils/printHelper';
import {
  computeCreditFlowReport,
  CreditEntreeScopeMode,
} from '../utils/creditFlow';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Calendar,
  Download,
  Printer,
  Search,
  Warehouse,
  Lock,
  X,
  Users,
  FileText,
  CreditCard,
  History,
} from 'lucide-react';

interface EtatEntreeSortieCreditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: { type: PrintableType; item: any }) => void;
  onOpenPaymentForInvoice?: (invoice: Invoice) => void;
  reportSwitcher?: React.ReactNode;
}

type CreditReportViewMode = 'DAILY' | 'GLOBAL';
type GlobalDatePreset = 'ALL_HISTORY' | 'THIS_MONTH' | 'CUSTOM_RANGE';
type DetailTab = 'SYNTHESIS' | 'ENTREE' | 'SORTIE' | 'CLIENTS';

const getPaymentMethodLabel = (method: string): string => {
  switch (method) {
    case 'CASH':
      return 'Espèces';
    case 'CARD':
      return 'Carte CB';
    case 'CHECK':
      return 'Chèque';
    case 'TRANSFER':
      return 'Virement';
    default:
      return method;
  }
};

export const EtatEntreeSortieCreditModal: React.FC<EtatEntreeSortieCreditModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintReceipt,
  onOpenPaymentForInvoice,
  reportSwitcher,
}) => {
  const {
    clients,
    invoices,
    payments,
    depots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasActionAccess,
  } = useApp();

  const canExportPrint = hasActionAccess('reports.export_print');

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;

  // Primary mode: Journalier vs Global
  const [viewMode, setViewMode] = useState<CreditReportViewMode>('DAILY');
  const [dailyDate, setDailyDate] = useState<string>(todayStr);
  const [globalPreset, setGlobalPreset] = useState<GlobalDatePreset>('ALL_HISTORY');
  const [rangeStart, setRangeStart] = useState<string>(monthStartStr);
  const [rangeEnd, setRangeEnd] = useState<string>(todayStr);

  // Depot scope
  const [selectedDepotFilter, setSelectedDepotFilter] = useState<string>(() =>
    !isSuperAdmin ? lockedDepotId || activeDepot.id : 'ALL'
  );
  const effectiveDepotId = !isSuperAdmin
    ? lockedDepotId || activeDepot.id
    : selectedDepotFilter;

  // Entrée classification & Historical unpaid toggle
  const [entreeScopeMode, setEntreeScopeMode] =
    useState<CreditEntreeScopeMode>('ALL_PRIOR');
  const [useHistoricalUnpaidAtEnd, setUseHistoricalUnpaidAtEnd] = useState<boolean>(false);

  // UI tabs & Search
  const [detailTab, setDetailTab] = useState<DetailTab>('SYNTHESIS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const { dateStart, dateEnd, periodLabel } = useMemo(() => {
    if (viewMode === 'DAILY') {
      return {
        dateStart: dailyDate,
        dateEnd: dailyDate,
        periodLabel:
          dailyDate === todayStr
            ? `Journalier · Aujourd'hui (${formatLocalDateInputLabel(dailyDate)})`
            : dailyDate === yesterdayStr
            ? `Journalier · Hier (${formatLocalDateInputLabel(dailyDate)})`
            : `Journalier · ${formatLocalDateInputLabel(dailyDate)}`,
      };
    }

    if (globalPreset === 'THIS_MONTH') {
      return {
        dateStart: monthStartStr,
        dateEnd: todayStr,
        periodLabel: `Global · Mois en cours (${formatLocalDateInputLabel(
          monthStartStr
        )} au ${formatLocalDateInputLabel(todayStr)})`,
      };
    }

    if (globalPreset === 'CUSTOM_RANGE') {
      const s = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
      const e = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
      return {
        dateStart: s,
        dateEnd: e,
        periodLabel: `Global · Du ${formatLocalDateInputLabel(
          s
        )} au ${formatLocalDateInputLabel(e)}`,
      };
    }

    return {
      dateStart: undefined,
      dateEnd: undefined,
      periodLabel: 'Global · Historique Complet',
    };
  }, [
    viewMode,
    dailyDate,
    globalPreset,
    rangeStart,
    rangeEnd,
    todayStr,
    yesterdayStr,
    monthStartStr,
  ]);

  const depotLabel = useMemo(() => {
    if (effectiveDepotId === 'ALL') return 'Tous les Dépôts (Global)';
    return depots.find((d) => d.id === effectiveDepotFilterFallback(effectiveDepotId))?.name || activeDepot.name;
  }, [effectiveDepotId, depots, activeDepot.name]);

  function effectiveDepotFilterFallback(id: string) {
    return id;
  }

  const scopeModeLabel = useMemo(() => {
    if (entreeScopeMode === 'INITIAL_ONLY') return 'Ancien Solde Départ uniquement';
    if (entreeScopeMode === 'INITIAL_AND_GLOBAL') return 'Ancien Solde + Solde Global';
    return 'Ancien Solde Départ + Factures Antérieures';
  }, [entreeScopeMode]);

  const report = useMemo(
    () =>
      computeCreditFlowReport({
        clients,
        invoices,
        payments,
        depotId: effectiveDepotId,
        dateStart,
        dateEnd,
        entreeScopeMode,
        useHistoricalUnpaidAtEnd,
      }),
    [
      clients,
      invoices,
      payments,
      effectiveDepotId,
      dateStart,
      dateEnd,
      entreeScopeMode,
      useHistoricalUnpaidAtEnd,
    ]
  );

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const filteredEntrees = useMemo(() => {
    if (!normalizedSearch) return report.entreeItems;
    return report.entreeItems.filter(
      (e) =>
        e.payment.clientName.toLowerCase().includes(normalizedSearch) ||
        e.payment.paymentNumber.toLowerCase().includes(normalizedSearch) ||
        e.linkedRefs.toLowerCase().includes(normalizedSearch) ||
        e.categoryLabel.toLowerCase().includes(normalizedSearch)
    );
  }, [report.entreeItems, normalizedSearch]);

  const filteredSorties = useMemo(() => {
    if (!normalizedSearch) return report.sortieItems;
    return report.sortieItems.filter(
      (s) =>
        s.invoice.clientName.toLowerCase().includes(normalizedSearch) ||
        s.invoice.invoiceNumber.toLowerCase().includes(normalizedSearch)
    );
  }, [report.sortieItems, normalizedSearch]);

  const filteredClients = useMemo(() => {
    if (!normalizedSearch) return report.clientRows;
    return report.clientRows.filter(
      (c) =>
        c.clientName.toLowerCase().includes(normalizedSearch) ||
        c.clientCode.toLowerCase().includes(normalizedSearch) ||
        c.clientPhone.toLowerCase().includes(normalizedSearch)
    );
  }, [report.clientRows, normalizedSearch]);

  if (!isOpen) return null;

  const isPositiveNet = report.soldeNetFlux > 0.005;
  const isNegativeNet = report.soldeNetFlux < -0.005;

  const handleExportCSV = () => {
    if (!canExportPrint) return;
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;

    const lines: string[] = [
      ['Ste Zitouni Freres de commerce - Etat Entree & Sortie Credit'].map(escapeCsv).join(';'),
      ['Mode / Periode', periodLabel].map(escapeCsv).join(';'),
      ['Depot', depotLabel].map(escapeCsv).join(';'),
      ['Regle Entree Credit', scopeModeLabel].map(escapeCsv).join(';'),
      '',
      ['RESUME SYNTHETIQUE', 'Nombre', 'Montant (TND)'].map(escapeCsv).join(';'),
      [
        'Entree Credit (Encaissements Anciens Soldes)',
        report.entreeCount,
        report.totalEntreeCredit.toFixed(3),
      ]
        .map(escapeCsv)
        .join(';'),
      [
        '  dont Ancien Solde Depart / Avances',
        '-',
        report.entreeInitialBalanceAmount.toFixed(3),
      ]
        .map(escapeCsv)
        .join(';'),
      [
        '  dont Factures Anterieures / Global',
        '-',
        report.entreePriorInvoicesAmount.toFixed(3),
      ]
        .map(escapeCsv)
        .join(';'),
      [
        'Sortie Credit (Factures Non Reglees)',
        report.sortieCount,
        report.totalSortieCredit.toFixed(3),
      ]
        .map(escapeCsv)
        .join(';'),
      [
        'Solde Net (Entree - Sortie)',
        '-',
        report.soldeNetFlux.toFixed(3),
      ]
        .map(escapeCsv)
        .join(';'),
      '',
      ['DETAIL ENTREES CREDIT (ENCAISSEMENTS ANCIENS SOLDES)'].map(escapeCsv).join(';'),
      ['Date', 'N Reglement', 'Client', 'Type', 'Imputation', 'Mode', 'Montant Entree (TND)']
        .map(escapeCsv)
        .join(';'),
      ...report.entreeItems.map((e) =>
        [
          formatDateShort(e.payment.date),
          e.payment.paymentNumber,
          e.payment.clientName,
          e.categoryLabel,
          e.linkedRefs,
          getPaymentMethodLabel(e.payment.method),
          e.entreeAmount.toFixed(3),
        ]
          .map(escapeCsv)
          .join(';')
      ),
      '',
      ['DETAIL SORTIES CREDIT (FACTURES NON REGLEES)'].map(escapeCsv).join(';'),
      ['Date', 'N Facture', 'Client', 'Total TTC', 'Deja Regle', 'Reste Non Regle (TND)']
        .map(escapeCsv)
        .join(';'),
      ...report.sortieItems.map((s) =>
        [
          formatDateShort(s.invoice.date),
          s.invoice.invoiceNumber,
          s.invoice.clientName,
          s.totalTTC.toFixed(3),
          s.paidAmount.toFixed(3),
          s.remainingAmount.toFixed(3),
        ]
          .map(escapeCsv)
          .join(';')
      ),
    ];

    const csvContent = lines.join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Etat_Entree_Sortie_Credit_${viewMode}_${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = (thermal = true) => {
    if (!canExportPrint) return;
    if (thermal && onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'CREDIT_IN_OUT_REPORT',
        item: {
          viewMode,
          periodLabel,
          depotLabel,
          scopeModeLabel,
          useHistoricalUnpaidAtEnd,
          report,
        },
      });
    } else {
      printThermalElement(
        'credit-flow-printable-area',
        `Etat_Entree_Sortie_Credit_${viewMode}_${todayStr}`,
        thermal
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96dvh]">
        {reportSwitcher}

        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-800 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <ArrowLeftRight size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                  État Entrée &amp; Sortie Crédit
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {viewMode === 'DAILY' ? 'Mode Journalier' : 'Mode Global'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Entrée : Encaissements Anciens Soldes · Sortie : Factures Non Réglées · {depotLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter & Controls Toolbar */}
        <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 space-y-2 shrink-0 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Journalier vs Global Switch */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs gap-1">
                <button
                  type="button"
                  onClick={() => setViewMode('DAILY')}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'DAILY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Journalier
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('GLOBAL')}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'GLOBAL'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Global
                </button>
              </div>

              {viewMode === 'DAILY' ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setDailyDate(todayStr)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      dailyDate === todayStr
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    Aujourd&apos;hui
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyDate(yesterdayStr)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      dailyDate === yesterdayStr
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    Hier
                  </button>
                  <div className="relative flex items-center">
                    <Calendar
                      size={13}
                      className="absolute left-2.5 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="date"
                      value={dailyDate}
                      max={todayStr}
                      onChange={(e) => {
                        if (e.target.value) setDailyDate(e.target.value);
                      }}
                      className="bg-slate-900 text-slate-100 pl-7 pr-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setGlobalPreset('ALL_HISTORY')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      globalPreset === 'ALL_HISTORY'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    Tout l&apos;historique
                  </button>
                  <button
                    type="button"
                    onClick={() => setGlobalPreset('THIS_MONTH')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      globalPreset === 'THIS_MONTH'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    Ce mois
                  </button>
                  <button
                    type="button"
                    onClick={() => setGlobalPreset('CUSTOM_RANGE')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      globalPreset === 'CUSTOM_RANGE'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    Plage Du–Au
                  </button>
                  {globalPreset === 'CUSTOM_RANGE' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={rangeStart}
                        max={todayStr}
                        onChange={(e) => e.target.value && setRangeStart(e.target.value)}
                        className="bg-slate-900 text-slate-100 px-2 py-1 text-xs font-mono rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-slate-400 text-xs">au</span>
                      <input
                        type="date"
                        value={rangeEnd}
                        max={todayStr}
                        onChange={(e) => e.target.value && setRangeEnd(e.target.value)}
                        className="bg-slate-900 text-slate-100 px-2 py-1 text-xs font-mono rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Depot & Export Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              {isSuperAdmin ? (
                <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <Warehouse size={13} className="text-amber-400 shrink-0" />
                  <select
                    value={selectedDepotFilter}
                    onChange={(e) => setSelectedDepotFilter(e.target.value)}
                    className="bg-transparent text-xs text-slate-200 font-semibold focus:outline-none cursor-pointer"
                  >
                    <option value="ALL" className="bg-slate-900">
                      Tous les Dépôts
                    </option>
                    {depots.map((d) => (
                      <option key={d.id} value={d.id} className="bg-slate-900">
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-300">
                  <Lock size={12} className="text-amber-400 shrink-0" />
                  <span>{depotLabel}</span>
                </div>
              )}

              {canExportPrint && (
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download size={13} />
                  <span>CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Secondary options row: Entrée Scope & Unpaid calculation mode */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-900 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-slate-400 font-medium">
                Source Entrée Crédit :
              </span>
              <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 gap-0.5">
                <button
                  type="button"
                  onClick={() => setEntreeScopeMode('ALL_PRIOR')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    entreeScopeMode === 'ALL_PRIOR'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Départ + Fact. Antérieures
                </button>
                <button
                  type="button"
                  onClick={() => setEntreeScopeMode('INITIAL_AND_GLOBAL')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    entreeScopeMode === 'INITIAL_AND_GLOBAL'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Ancien Solde + Global
                </button>
                <button
                  type="button"
                  onClick={() => setEntreeScopeMode('INITIAL_ONLY')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    entreeScopeMode === 'INITIAL_ONLY'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Ancien Solde Départ seul
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setUseHistoricalUnpaidAtEnd((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                useHistoricalUnpaidAtEnd
                  ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title="Basculer entre le reste impayé actuel et le reste impayé à la date de clôture de la période"
            >
              <History size={12} />
              <span>
                {useHistoricalUnpaidAtEnd
                  ? 'Sorties : Reste à fin de période'
                  : 'Sorties : Reste impayé actuel'}
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div
          id="credit-flow-printable-area"
          className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-900/50"
        >
          {/* Print Header (hidden on screen) */}
          <div className="hidden print:block border-b-2 border-black pb-2 mb-3 text-black">
            <div className="font-black text-base uppercase">
              Ste Zitouni Frères de commerce — État Entrée &amp; Sortie Crédit
            </div>
            <div className="text-xs">
              {periodLabel} · Dépôt : {depotLabel} · {scopeModeLabel}
            </div>
          </div>

          {/* 3-Column KPI Summary Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* 1. ENTRÉE CRÉDIT */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/35 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-300">
                  Entrée Crédit (Encaissements Anciens Soldes)
                </span>
                <ArrowDownLeft size={16} className="text-emerald-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                +{formatCurrency(report.totalEntreeCredit)}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                <span>
                  {report.entreeCount} encaissement{report.entreeCount > 1 ? 's' : ''}
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  Départ: {formatCurrency(report.entreeInitialBalanceAmount)} · Ant.:{' '}
                  {formatCurrency(report.entreePriorInvoicesAmount)}
                </span>
              </div>
            </div>

            {/* 2. SORTIE CRÉDIT */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-rose-500/35 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-300">
                  Sortie Crédit (Factures Non Réglées)
                </span>
                <ArrowUpRight size={16} className="text-rose-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-400">
                -{formatCurrency(report.totalSortieCredit)}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                <span>
                  {report.sortieCount} facture{report.sortieCount > 1 ? 's' : ''} ouverte
                  {report.sortieCount > 1 ? 's' : ''}
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  Impayées: {report.sortieUnpaidOnlyCount} · Partielles:{' '}
                  {report.sortiePartialCount}
                </span>
              </div>
            </div>

            {/* 3. SOLDE NET / VARIATION */}
            <div
              className={`p-3.5 rounded-xl bg-slate-950 border space-y-1.5 ${
                isPositiveNet
                  ? 'border-emerald-500/40'
                  : isNegativeNet
                  ? 'border-amber-500/40'
                  : 'border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Solde Net (Entrée − Sortie)
                </span>
                <ArrowLeftRight
                  size={16}
                  className={
                    isPositiveNet
                      ? 'text-emerald-400'
                      : isNegativeNet
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }
                />
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums ${
                  isPositiveNet
                    ? 'text-emerald-400'
                    : isNegativeNet
                    ? 'text-amber-300'
                    : 'text-slate-200'
                }`}
              >
                {report.soldeNetFlux > 0.005 ? '+' : ''}
                {formatCurrency(report.soldeNetFlux)}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                <span
                  className={
                    isPositiveNet
                      ? 'text-emerald-300 font-semibold'
                      : isNegativeNet
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-400'
                  }
                >
                  {isPositiveNet
                    ? 'Réduction nette des crédits'
                    : isNegativeNet
                    ? 'Hausse nette des crédits'
                    : 'Flux crédit équilibré'}
                </span>
                <span className="text-slate-400 font-mono tabular-nums">
                  Portefeuille dû : {formatCurrency(report.globalTotalDue)}
                </span>
              </div>
            </div>
          </div>

          {/* Global Portfolio Context Line */}
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-300 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-white">{periodLabel}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">{scopeModeLabel}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
              <span className="text-slate-400">
                Anciens Soldes Départ restants :{' '}
                <strong className="text-amber-300">
                  {formatCurrency(report.globalRemainingInitialTotal)}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                Total Factures Impayées (Global) :{' '}
                <strong className="text-rose-300">
                  {formatCurrency(report.globalUnpaidInvoicesTotal)}
                </strong>
              </span>
            </div>
          </div>

          {/* Sub-Tabs & Search */}
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setDetailTab('SYNTHESIS')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'SYNTHESIS'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText size={13} />
                <span>Synthèse &amp; Journal ({report.dailyRows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('ENTREE')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'ENTREE'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowDownLeft size={13} />
                <span>Entrées Anciens Soldes ({report.entreeItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('SORTIE')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'SORTIE'
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowUpRight size={13} />
                <span>Sorties Fact. Non Réglées ({report.sortieItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('CLIENTS')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'CLIENTS'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users size={13} />
                <span>Par Client ({report.clientRows.length})</span>
              </button>
            </div>

            {detailTab !== 'SYNTHESIS' && (
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Rechercher client, N°..."
                  className="bg-slate-950 text-slate-100 pl-7 pr-7 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400 w-52"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* TAB 1: SYNTHESIS & DAILY TIMELINE */}
          {detailTab === 'SYNTHESIS' && (
            <div className="space-y-3">
              {/* Two-column Entrée vs Sortie Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="font-bold text-emerald-300">
                      Détail Entrée Crédit (Anciens Soldes)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-400">
                      +{formatCurrency(report.totalEntreeCredit)}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Encaissements sur Ancien Solde Départ :</span>
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrency(report.entreeInitialBalanceAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Encaissements sur Factures Antérieures / Global :</span>
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrency(report.entreePriorInvoicesAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-900">
                      <span>Nombre d&apos;opérations d&apos;entrée :</span>
                      <span className="font-mono tabular-nums">{report.entreeCount}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="font-bold text-rose-300">
                      Détail Sortie Crédit (Factures Non Réglées)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-rose-400">
                      -{formatCurrency(report.totalSortieCredit)}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Factures totalement impayées ({report.sortieUnpaidOnlyCount}) :</span>
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrency(
                          report.sortieItems
                            .filter((s) => s.paidAmount <= 0.005)
                            .reduce((sum, s) => sum + s.remainingAmount, 0)
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Factures partiellement réglées ({report.sortiePartialCount}) :</span>
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrency(
                          report.sortieItems
                            .filter((s) => s.paidAmount > 0.005)
                            .reduce((sum, s) => sum + s.remainingAmount, 0)
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-900">
                      <span>Nombre total de factures non soldées :</span>
                      <span className="font-mono tabular-nums">{report.sortieCount}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Chronological Journal Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-white">
                    Journal Quotidien Entrée &amp; Sortie Crédit ({report.dailyRows.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Cliquez sur une journée pour l&apos;ouvrir en mode Journalier
                  </span>
                </div>
                {report.dailyRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Aucun mouvement d&apos;entrée ou de sortie crédit sur cette période.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900/50 text-slate-400 border-b border-slate-800 text-[11px]">
                          <th className="py-2.5 px-3 font-semibold">Date</th>
                          <th className="py-2.5 px-2 text-right font-semibold">
                            Entrée Crédit (+)
                          </th>
                          <th className="py-2.5 px-2 text-right font-semibold">
                            Sortie Crédit (−)
                          </th>
                          <th className="py-2.5 px-2 text-right font-semibold">
                            Solde Net Jour
                          </th>
                          <th className="py-2.5 px-3 text-right font-semibold">
                            Variation Cumulée
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                        {report.dailyRows.map((d) => {
                          const pos = d.netFlux > 0.005;
                          const neg = d.netFlux < -0.005;
                          return (
                            <tr
                              key={d.dateKey}
                              onClick={() => {
                                setDailyDate(d.dateKey);
                                setViewMode('DAILY');
                              }}
                              className="hover:bg-slate-900/70 cursor-pointer transition-colors"
                            >
                              <td className="py-2.5 px-3 font-sans">
                                <div className="font-semibold text-white">{d.dateLabel}</div>
                                <div className="text-[11px] text-slate-400">
                                  {d.entreeCount} entrée{d.entreeCount > 1 ? 's' : ''} ·{' '}
                                  {d.sortieCount} sortie{d.sortieCount > 1 ? 's' : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right text-emerald-400 font-semibold">
                                +{formatCurrency(d.entreeCredit)}
                              </td>
                              <td className="py-2.5 px-2 text-right text-rose-400 font-semibold">
                                -{formatCurrency(d.sortieCredit)}
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-bold ${
                                  pos
                                    ? 'text-emerald-300'
                                    : neg
                                    ? 'text-amber-300'
                                    : 'text-slate-300'
                                }`}
                              >
                                {pos ? '+' : ''}
                                {formatCurrency(d.netFlux)}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right ${
                                  d.cumulativeCreditDelta > 0.005
                                    ? 'text-rose-300'
                                    : d.cumulativeCreditDelta < -0.005
                                    ? 'text-emerald-300'
                                    : 'text-slate-300'
                                }`}
                              >
                                {d.cumulativeCreditDelta > 0.005 ? '+' : ''}
                                {formatCurrency(d.cumulativeCreditDelta)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ENTREE CREDIT LIST */}
          {detailTab === 'ENTREE' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-300">
                  Encaissements Anciens Soldes ({filteredEntrees.length})
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-400">
                  Total Entrée : +{formatCurrency(filteredEntrees.reduce((s, x) => s + x.entreeAmount, 0))}
                </span>
              </div>
              {filteredEntrees.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Aucun encaissement d&apos;ancien solde trouvé pour cette sélection.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-900/50 text-slate-400 border-b border-slate-800 text-[11px]">
                        <th className="py-2.5 px-3 font-semibold">Date &amp; N° Règlement</th>
                        <th className="py-2.5 px-2 font-semibold">Client</th>
                        <th className="py-2.5 px-2 font-semibold">Origine / Imputation</th>
                        <th className="py-2.5 px-2 font-semibold">Mode</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Entrée Crédit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredEntrees.map((e) => (
                        <tr key={e.payment.id} className="hover:bg-slate-900/60 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-mono tabular-nums font-semibold text-white">
                              {e.payment.paymentNumber}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatDateShort(e.payment.date)}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 font-semibold text-slate-100">
                            {e.payment.clientName}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="text-slate-200">{e.categoryLabel}</div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {e.linkedRefs}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-slate-300">
                            {getPaymentMethodLabel(e.payment.method)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-400">
                            +{formatCurrency(e.entreeAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SORTIE CREDIT LIST */}
          {detailTab === 'SORTIE' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-rose-300">
                  Factures Non Réglées ({filteredSorties.length})
                </span>
                <span className="font-mono tabular-nums font-bold text-rose-400">
                  Total Sortie : -{formatCurrency(filteredSorties.reduce((s, x) => s + x.remainingAmount, 0))}
                </span>
              </div>
              {filteredSorties.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Aucune facture non réglée trouvée pour cette sélection.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-900/50 text-slate-400 border-b border-slate-800 text-[11px]">
                        <th className="py-2.5 px-3 font-semibold">Facture &amp; Date</th>
                        <th className="py-2.5 px-2 font-semibold">Client</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Total TTC</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Déjà Réglé</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Reste Non Réglé</th>
                        {onOpenPaymentForInvoice && (
                          <th className="py-2.5 px-3 text-right font-semibold print:hidden">
                            Action
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredSorties.map((s) => (
                        <tr key={s.invoice.id} className="hover:bg-slate-900/60 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-mono tabular-nums font-semibold text-white">
                              {s.invoice.invoiceNumber}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatDateShort(s.invoice.date)} ·{' '}
                              {s.paidAmount > 0.005 ? 'Partielle' : 'Impayée'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 font-semibold text-slate-100">
                            {s.invoice.clientName}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                            {formatCurrency(s.totalTTC)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-400">
                            {formatCurrency(s.paidAmount)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-rose-400">
                            -{formatCurrency(s.remainingAmount)}
                          </td>
                          {onOpenPaymentForInvoice && (
                            <td className="py-2.5 px-3 text-right print:hidden">
                              <button
                                type="button"
                                onClick={() => onOpenPaymentForInvoice(s.invoice)}
                                className="px-2.5 py-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/40 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                              >
                                <CreditCard size={11} />
                                <span>Régler</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PER CLIENT */}
          {detailTab === 'CLIENTS' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-sky-300">
                  Mouvements Entrée &amp; Sortie Crédit par Client ({filteredClients.length})
                </span>
                <span className="text-[11px] text-slate-400">
                  Solde Net = Entrée − Sortie
                </span>
              </div>
              {filteredClients.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Aucun client concerné pour cette période.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-900/50 text-slate-400 border-b border-slate-800 text-[11px]">
                        <th className="py-2.5 px-3 font-semibold">Client</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Entrée Crédit (+)</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Sortie Crédit (−)</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Flux Net</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Solde Dû Actuel</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                      {filteredClients.map((c) => {
                        const pos = c.netFlux > 0.005;
                        const neg = c.netFlux < -0.005;
                        return (
                          <tr key={c.clientId} className="hover:bg-slate-900/60 transition-colors">
                            <td className="py-2.5 px-3 font-sans">
                              <div className="font-semibold text-white">{c.clientName}</div>
                              <div className="text-[11px] text-slate-400">
                                {c.clientCode}
                                {c.clientPhone ? ` · ${c.clientPhone}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right text-emerald-400 font-semibold">
                              +{formatCurrency(c.entreeCredit)}
                            </td>
                            <td className="py-2.5 px-2 text-right text-rose-400 font-semibold">
                              -{formatCurrency(c.sortieCredit)}
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-bold ${
                                pos
                                  ? 'text-emerald-300'
                                  : neg
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                              }`}
                            >
                              {pos ? '+' : ''}
                              {formatCurrency(c.netFlux)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-white">
                              {formatCurrency(c.currentTotalDue)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-colors cursor-pointer"
          >
            Fermer
          </button>

          {canExportPrint && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handlePrint(false)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Imprimer Page A4
              </button>
              <button
                type="button"
                onClick={() => handlePrint(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer size={14} />
                <span>Imprimer Rouleau 80mm</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
