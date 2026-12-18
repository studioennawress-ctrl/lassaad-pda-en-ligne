import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  formatCurrency,
  formatDate,
  formatLocalDateInputLabel,
  formatTimeOnly,
  getLocalDateInputValue,
  getPaymentCashBreakdown,
  getYesterdayDateInputValue,
} from '../utils/formatters';
import {
  computeTreasuryReport,
  TreasuryGlobalMode,
} from '../utils/treasury';
import { printThermalElement } from '../utils/printHelper';
import { saveTextFileCrossPlatform } from '../utils/backupDownload';
import {
  Landmark,
  X,
  Printer,
  Download,
  Calendar,
  Warehouse,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  Receipt,
  CreditCard,
  Coins,
  Building,
  FileCheck2,
  Calculator,
  FileText,
  SlidersHorizontal,
  ArrowRight,
  Search,
  Lock,
} from 'lucide-react';

interface EtatCaisseTresorerieModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

type DatePreset = 'TODAY' | 'YESTERDAY' | 'SINGLE_DATE' | 'CURRENT_MONTH' | 'CUSTOM_RANGE' | 'ALL';
type DetailTab = 'SYNTHESIS' | 'INVOICES' | 'CAISSE';

export const EtatCaisseTresorerieModal: React.FC<EtatCaisseTresorerieModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const {
    clients,
    invoices,
    payments,
    depots,
    visibleDepots,
    activeDepot,
    config,
    isSuperAdmin,
    lockedDepotId,
    getCaisseFloat,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const canViewTreasury =
    isSuperAdmin || (hasFormAccess('reports') && hasActionAccess('reports.view_treasury'));
  const canExportPrint = isSuperAdmin || hasActionAccess('reports.export_print');

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();
  const currentMonthStr = todayStr.slice(0, 7);

  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [singleDate, setSingleDate] = useState<string>(todayStr);
  const [rangeStart, setRangeStart] = useState<string>(`${currentMonthStr}-01`);
  const [rangeEnd, setRangeEnd] = useState<string>(todayStr);
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');

  const [globalMode, setGlobalMode] = useState<TreasuryGlobalMode>('AUTO_HORS_PERIODE');
  const [manualGlobalInput, setManualGlobalInput] = useState<string>('0');
  const [includeFondInCaisse, setIncludeFondInCaisse] = useState<boolean>(false);
  const [useHistoricalUnpaidAtEnd, setUseHistoricalUnpaidAtEnd] = useState<boolean>(false);

  const [usePhysicalCountedCaisse, setUsePhysicalCountedCaisse] = useState<boolean>(false);
  const [physicalCaisseInput, setPhysicalCaisseInput] = useState<string>('');

  const [detailTab, setDetailTab] = useState<DetailTab>('SYNTHESIS');
  const [onlyUnpaidFilter, setOnlyUnpaidFilter] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showOptionsPanel, setShowOptionsPanel] = useState<boolean>(false);

  const { dateStart, dateEnd, singleDayKey, periodLabel } = useMemo(() => {
    if (datePreset === 'TODAY') {
      return {
        dateStart: todayStr,
        dateEnd: todayStr,
        singleDayKey: todayStr,
        periodLabel: `Aujourd'hui (${formatLocalDateInputLabel(todayStr)})`,
      };
    }
    if (datePreset === 'YESTERDAY') {
      return {
        dateStart: yesterdayStr,
        dateEnd: yesterdayStr,
        singleDayKey: yesterdayStr,
        periodLabel: `Hier (${formatLocalDateInputLabel(yesterdayStr)})`,
      };
    }
    if (datePreset === 'SINGLE_DATE') {
      return {
        dateStart: singleDate,
        dateEnd: singleDate,
        singleDayKey: singleDate,
        periodLabel: `Journée du ${formatLocalDateInputLabel(singleDate)}`,
      };
    }
    if (datePreset === 'CURRENT_MONTH') {
      const [y, m] = currentMonthStr.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      const endStr = `${currentMonthStr}-${String(lastDay).padStart(2, '0')}`;
      return {
        dateStart: `${currentMonthStr}-01`,
        dateEnd: endStr,
        singleDayKey: '',
        periodLabel: `Mois en cours (${currentMonthStr})`,
      };
    }
    if (datePreset === 'CUSTOM_RANGE') {
      return {
        dateStart: rangeStart,
        dateEnd: rangeEnd,
        singleDayKey: rangeStart === rangeEnd ? rangeStart : '',
        periodLabel: `Du ${formatLocalDateInputLabel(rangeStart)} au ${formatLocalDateInputLabel(rangeEnd)}`,
      };
    }
    return {
      dateStart: undefined,
      dateEnd: undefined,
      singleDayKey: '',
      periodLabel: 'Historique Complet (Global)',
    };
  }, [datePreset, todayStr, yesterdayStr, singleDate, currentMonthStr, rangeStart, rangeEnd]);

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : lockedDepotId || activeDepot.id;

  const effectiveDepotLabel = useMemo(() => {
    if (effectiveDepotId === 'ALL') return 'Tous les Dépôts';
    return depots.find((d) => d.id === effectiveDepotId)?.name || activeDepot.name;
  }, [effectiveDepotId, depots, activeDepot]);

  const dayFloat = useMemo(() => {
    if (!singleDayKey) return { billets: 0, monnaie: 0 };
    return getCaisseFloat(singleDayKey, effectiveDepotId === 'ALL' ? 'ALL' : effectiveDepotId);
  }, [singleDayKey, effectiveDepotId, getCaisseFloat]);

  const parsedManualGlobal = Math.max(0, parseFloat(manualGlobalInput) || 0);
  const parsedPhysicalCaisse = Math.max(0, parseFloat(physicalCaisseInput) || 0);

  const report = useMemo(
    () =>
      computeTreasuryReport({
        clients,
        invoices,
        payments,
        depotId: effectiveDepotId,
        dateStart,
        dateEnd,
        taxRateDefault: config.taxRateDefault || 19,
        fondDeCaisse: dayFloat,
        includeFondInCaisse: Boolean(singleDayKey) && includeFondInCaisse,
        globalMode,
        manualGlobalAmount: parsedManualGlobal,
        useHistoricalUnpaidAtEnd,
        usePhysicalCountedCaisse,
        physicalCountedCaisse: parsedPhysicalCaisse,
      }),
    [
      clients,
      invoices,
      payments,
      effectiveDepotId,
      dateStart,
      dateEnd,
      config.taxRateDefault,
      dayFloat,
      singleDayKey,
      includeFondInCaisse,
      globalMode,
      parsedManualGlobal,
      useHistoricalUnpaidAtEnd,
      usePhysicalCountedCaisse,
      parsedPhysicalCaisse,
    ]
  );

  const filteredInvoicesList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const base = onlyUnpaidFilter ? report.unpaidInvoices : report.periodInvoices;
    if (!q) return base;
    return base.filter(
      (item) =>
        item.invoice.invoiceNumber.toLowerCase().includes(q) ||
        item.invoice.clientName.toLowerCase().includes(q)
    );
  }, [onlyUnpaidFilter, report.unpaidInvoices, report.periodInvoices, searchTerm]);

  const filteredPaymentsList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return report.periodPayments;
    return report.periodPayments.filter(
      (item) =>
        item.payment.paymentNumber.toLowerCase().includes(q) ||
        item.payment.clientName.toLowerCase().includes(q) ||
        item.payment.invoiceNumber.toLowerCase().includes(q)
    );
  }, [report.periodPayments, searchTerm]);

  if (!isOpen || !canViewTreasury) return null;

  const isBalanced = Math.abs(report.ecart) <= 0.005;
  const isShortage = report.ecart > 0.005; // Théorique > Caisse => manque en caisse
  const isSurplus = report.ecart < -0.005; // Caisse > Théorique => excédent

  const globalModeLabel =
    globalMode === 'MANUAL'
      ? 'Saisie manuelle Admin'
      : globalMode === 'GLOBAL_SCOPE_ONLY'
      ? 'Règlements Solde Global / Ancien Solde'
      : 'Auto (Hors factures période + Antérieurs)';

  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    if (onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'TREASURY_REPORT',
        item: {
          periodLabel,
          depotLabel: effectiveDepotLabel,
          globalModeLabel,
          usePhysicalCountedCaisse,
          useHistoricalUnpaidAtEnd,
          includeFondInCaisse: Boolean(singleDayKey) && includeFondInCaisse,
          report,
        },
      });
    } else {
      printThermalElement(
        'etat-tresorerie-printable',
        `Etat_Tresorerie_Admin_${todayStr}`,
        true
      );
    }
  };

  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement(
      'etat-tresorerie-printable',
      `Etat_Caisse_Tresorerie_Admin_${todayStr}`,
      false
    );
  };

  const handleExportCSV = () => {
    if (!canExportPrint) return;
    const rows: (string | number)[][] = [
      ['ÉTAT ADMIN CAISSE & TRÉSORERIE', effectiveDepotLabel, periodLabel],
      ['Formule', '(Total Facture + Global) - (Facture Non Réglée + Caisse de Jour)', 'Écart'],
      [],
      ['Total Facture TTC (DT)', report.totalFacture.toFixed(3)],
      ['+ Global (DT)', report.globalAmount.toFixed(3), globalModeLabel],
      ['= Total (Facture + Global) (DT)', report.leftSum.toFixed(3)],
      ['Facture Non Réglée (DT)', report.factureNonReglee.toFixed(3)],
      ['+ Caisse de Jour (DT)', report.caisseDeJour.toFixed(3), usePhysicalCountedCaisse ? 'Comptage réel Admin' : 'Caisse Système'],
      ['= Total (Non Réglée + Caisse) (DT)', report.rightSum.toFixed(3)],
      ['ÉCART DE TRÉSORERIE (DT)', report.ecart.toFixed(3)],
      [],
      ['DÉTAIL CAISSE DE JOUR (SYSTÈME)', 'Montant (DT)'],
      ['Espèces Billets (DT)', report.caisseCashBillets.toFixed(3)],
      ['Espèces Monnaie (DT)', report.caisseCashMonnaie.toFixed(3)],
      ['Total Espèces (DT)', report.caisseCashTotal.toFixed(3)],
      ['Chèques (DT)', report.caisseCheckTotal.toFixed(3)],
      ['Carte Bancaire (DT)', report.caisseCardTotal.toFixed(3)],
      ['Virement (DT)', report.caisseTransferTotal.toFixed(3)],
      ['Fond de Caisse inclus (DT)', report.fondDeCaisseTotal.toFixed(3)],
      ['Total Caisse Système (DT)', report.systemCaisseTotal.toFixed(3)],
    ];

    if (report.dailyRows.length > 0) {
      rows.push([]);
      rows.push([
        'Date',
        'Nb Factures',
        'Total Facture (DT)',
        '+ Global (DT)',
        'Facture Non Réglée (DT)',
        '+ Caisse de Jour (DT)',
        '= Écart (DT)',
      ]);
      report.dailyRows.forEach((d) => {
        rows.push([
          `"${d.dateLabel}"`,
          d.invoiceCount,
          d.totalFacture.toFixed(3),
          d.globalAmount.toFixed(3),
          d.factureNonReglee.toFixed(3),
          d.caisseDeJour.toFixed(3),
          d.ecart.toFixed(3),
        ]);
      });
    }

    const csv = '\uFEFF' + rows.map((r) => r.join(';')).join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `etat_caisse_tresorerie_admin_${todayStr}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'État Caisse Trésorerie Admin (CSV)',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95dvh]">
        {reportSwitcher}

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Landmark size={19} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate">
                État Admin Caisse &amp; Trésorerie
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                {effectiveDepotLabel} · {periodLabel} · Contrôle (Total Facture + Global) − (Facture Non Réglée + Caisse de Jour)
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
                  title="Imprimer au format A4"
                >
                  <FileText size={13} className="text-slate-300" />
                  <span className="hidden sm:inline">Page A4</span>
                </button>
                <button
                  type="button"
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
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {/* Period & Depot Filter Strip */}
          <div className="p-2.5 bg-slate-950/80 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDatePreset('TODAY')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    datePreset === 'TODAY'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Aujourd&apos;hui
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('YESTERDAY')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    datePreset === 'YESTERDAY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Hier
                </button>
                <div
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border ${
                    datePreset === 'SINGLE_DATE'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-950 border-slate-700 text-slate-300'
                  }`}
                >
                  <Calendar size={11} className="text-amber-400 shrink-0" />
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
                <button
                  type="button"
                  onClick={() => setDatePreset('CURRENT_MONTH')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    datePreset === 'CURRENT_MONTH'
                      ? 'bg-blue-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Mois en cours
                </button>
                <div
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border ${
                    datePreset === 'CUSTOM_RANGE'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-950 border-slate-700 text-slate-300'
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
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                    datePreset === 'ALL'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tout (Global)
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {isSuperAdmin ? (
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5">
                    <Warehouse size={13} className="text-amber-400 shrink-0" />
                    <select
                      value={selectedDepotId}
                      onChange={(e) => setSelectedDepotId(e.target.value)}
                      className="bg-transparent text-amber-300 text-xs font-bold focus:outline-none cursor-pointer"
                    >
                      <option value="ALL" className="bg-slate-900 text-slate-200">
                        Tous les Dépôts (Global)
                      </option>
                      {visibleDepots.map((d) => (
                        <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                          {d.name} ({d.orderPrefix})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 bg-emerald-950/70 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-emerald-300 text-xs font-bold">
                    <Lock size={12} />
                    <span>{effectiveDepotLabel}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowOptionsPanel((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showOptionsPanel || globalMode !== 'AUTO_HORS_PERIODE' || usePhysicalCountedCaisse || includeFondInCaisse
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  <SlidersHorizontal size={13} />
                  <span>Paramètres Calcul</span>
                </button>
              </div>
            </div>

            {/* Admin Calculation Parameters Panel (Global Mode / Fond / Physical Count) */}
            {showOptionsPanel && (
              <div className="p-3 bg-slate-900 border border-slate-700 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-amber-300">
                    Mode de calcul du terme « + Global »
                  </label>
                  <select
                    value={globalMode}
                    onChange={(e) => {
                      const next = e.target.value as TreasuryGlobalMode;
                      if (next === 'MANUAL' && manualGlobalInput === '0') {
                        setManualGlobalInput(report.autoGlobalTotal.toFixed(3));
                      }
                      setGlobalMode(next);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="AUTO_HORS_PERIODE">
                      Auto : Règlements Globaux &amp; Antérieurs (hors factures période)
                    </option>
                    <option value="GLOBAL_SCOPE_ONLY">
                      Règlements marqués « Solde Global / Ancien Solde »
                    </option>
                    <option value="MANUAL">
                      Saisie manuelle Admin
                    </option>
                  </select>
                  {globalMode === 'MANUAL' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={manualGlobalInput}
                        onChange={(e) => setManualGlobalInput(e.target.value)}
                        className="w-full bg-slate-950 border border-amber-500/60 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-amber-300 text-right focus:outline-none"
                        placeholder="0.000"
                      />
                      <span className="text-[11px] text-slate-400 font-mono">{config.currency}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-emerald-300">
                    Contrôle « Caisse de Jour »
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={usePhysicalCountedCaisse}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setUsePhysicalCountedCaisse(checked);
                        if (checked && !physicalCaisseInput) {
                          setPhysicalCaisseInput(report.systemCaisseTotal.toFixed(3));
                        }
                      }}
                      className="rounded border-slate-600 bg-slate-950 accent-emerald-500"
                    />
                    <span>Comparer avec Caisse Réelle comptée (tiroir)</span>
                  </label>
                  {usePhysicalCountedCaisse ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={physicalCaisseInput}
                        onChange={(e) => setPhysicalCaisseInput(e.target.value)}
                        className="w-full bg-slate-950 border border-emerald-500/60 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-emerald-300 text-right focus:outline-none"
                        placeholder="Montant compté..."
                      />
                      <span className="text-[11px] text-slate-400 font-mono">{config.currency}</span>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-400">
                      Utilise le total des règlements enregistrés en caisse sur la période ({formatCurrency(report.systemCaisseTotal)}).
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-sky-300">
                    Fond de Caisse &amp; Décalage de Date
                  </label>
                  {singleDayKey ? (
                    <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeFondInCaisse}
                        onChange={(e) => setIncludeFondInCaisse(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-950 accent-amber-500"
                      />
                      <span>
                        Inclure Fond de caisse ({formatCurrency(dayFloat.billets + dayFloat.monnaie)})
                      </span>
                    </label>
                  ) : (
                    <p className="text-[10px] text-slate-500">
                      Le Fond de caisse s&apos;applique en vue Journée unique.
                    </p>
                  )}
                  <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useHistoricalUnpaidAtEnd}
                      onChange={(e) => setUseHistoricalUnpaidAtEnd(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-950 accent-sky-500"
                    />
                    <span>Factures non réglées arrêtées à la fin de période</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Printable Area */}
          <div id="etat-tresorerie-printable" className="p-3 sm:p-4 space-y-3">
            {/* Print-Only Official Company Header */}
            <div className="hidden print:block pb-3 mb-2 border-b-2 border-black text-black text-center">
              <h2 className="text-base font-black uppercase">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </h2>
              <div className="text-xs font-bold mt-0.5">
                MF : {config.companyMF || '1854487SPM000'} · Tél : {config.companyPhone || '98405183 / 98231795'}
              </div>
              <div className="text-sm font-black uppercase mt-2 pb-1 border-b border-black">
                ÉTAT ADMIN CAISSE &amp; TRÉSORERIE — {effectiveDepotLabel.toUpperCase()}
              </div>
              <div className="text-xs mt-1 font-mono">
                Période : {periodLabel} · Édité le {formatDate(new Date().toISOString())}
              </div>
            </div>

            {/* Formula Equation Banner: (Total Facture + Global) - (Facture Non Réglée + Caisse de Jour) = Écart */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Calculator size={15} className="text-amber-400" />
                  <span>Formule de Contrôle Trésorerie Admin</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  (Total Facture + Global) − (Facture Non Réglée + Caisse de Jour) = Écart
                </div>
              </div>

              {/* 4 Formula Cards + Result Ecart */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-stretch">
                {/* 1. Total Facture */}
                <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-sky-300 flex items-center justify-between">
                    <span>Total Facture (TTC)</span>
                    <Receipt size={13} className="text-sky-400" />
                  </div>
                  <div className="text-lg font-black text-white font-mono tabular-nums mt-1">
                    {formatCurrency(report.totalFacture)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    {report.invoiceCount} facture(s) · HT : {formatCurrency(report.totalFactureHT)}
                  </div>
                </div>

                {/* 2. + Global */}
                <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-amber-300 flex items-center justify-between">
                    <span>+ Global</span>
                    <CreditCard size={13} className="text-amber-400" />
                  </div>
                  <div className="text-lg font-black text-amber-300 font-mono tabular-nums mt-1">
                    +{formatCurrency(report.globalAmount)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 truncate" title={globalModeLabel}>
                    {globalModeLabel}
                  </div>
                </div>

                {/* 3. Facture Non Réglée */}
                <div className="p-3 bg-slate-900 border border-rose-900/50 rounded-xl flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-rose-300 flex items-center justify-between">
                    <span>− Facture Non Réglée</span>
                    <AlertTriangle size={13} className="text-rose-400" />
                  </div>
                  <div className="text-lg font-black text-rose-400 font-mono tabular-nums mt-1">
                    {formatCurrency(report.factureNonReglee)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    {report.unpaidInvoices.length} facture(s) impayée(s) / partielle(s)
                  </div>
                </div>

                {/* 4. + Caisse de Jour */}
                <div className="p-3 bg-slate-900 border border-emerald-900/50 rounded-xl flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-emerald-300 flex items-center justify-between">
                    <span>− Caisse de Jour</span>
                    <Banknote size={13} className="text-emerald-400" />
                  </div>
                  <div className="text-lg font-black text-emerald-400 font-mono tabular-nums mt-1">
                    {formatCurrency(report.caisseDeJour)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    {usePhysicalCountedCaisse
                      ? `Comptée (Système : ${formatCurrency(report.systemCaisseTotal)})`
                      : `${report.paymentCount} règlement(s) encaissé(s)`}
                  </div>
                </div>

                {/* 5. = ÉCART */}
                <div
                  className={`p-3 rounded-xl border flex flex-col justify-between ${
                    isBalanced
                      ? 'bg-emerald-950/60 border-emerald-500/60'
                      : isShortage
                      ? 'bg-rose-950/70 border-rose-500/70'
                      : 'bg-amber-950/60 border-amber-500/60'
                  }`}
                >
                  <div className="text-[11px] font-black uppercase tracking-wide flex items-center justify-between">
                    <span
                      className={
                        isBalanced
                          ? 'text-emerald-300'
                          : isShortage
                          ? 'text-rose-300'
                          : 'text-amber-300'
                      }
                    >
                      = Écart Trésorerie
                    </span>
                    {isBalanced ? (
                      <CheckCircle2 size={15} className="text-emerald-400" />
                    ) : (
                      <AlertTriangle
                        size={15}
                        className={isShortage ? 'text-rose-400' : 'text-amber-400'}
                      />
                    )}
                  </div>
                  <div
                    className={`text-xl font-black font-mono tabular-nums mt-1 ${
                      isBalanced
                        ? 'text-emerald-300'
                        : isShortage
                        ? 'text-rose-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {report.ecart > 0.005 ? '+' : ''}
                    {formatCurrency(report.ecart)}
                  </div>
                  <div
                    className={`text-[10px] font-bold mt-1 ${
                      isBalanced
                        ? 'text-emerald-200'
                        : isShortage
                        ? 'text-rose-200'
                        : 'text-amber-200'
                    }`}
                  >
                    {isBalanced
                      ? 'Caisse Équilibrée (Conforme)'
                      : isShortage
                      ? 'Manque en caisse / à justifier'
                      : 'Excédent en caisse'}
                  </div>
                </div>
              </div>

              {/* Explicit Two-Group Verification Line */}
              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap items-center gap-2 text-slate-300">
                  <span>
                    (Factures + Global) ={' '}
                    <strong className="text-white">{formatCurrency(report.leftSum)}</strong>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span>
                    (Non Réglées + Caisse) ={' '}
                    <strong className="text-white">{formatCurrency(report.rightSum)}</strong>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span>
                    Attendu en Caisse ={' '}
                    <strong className="text-sky-300">
                      {formatCurrency(report.theoriqueAttenduEnCaisse)}
                    </strong>
                  </span>
                </div>
                <div
                  className={`font-black ${
                    isBalanced
                      ? 'text-emerald-400'
                      : isShortage
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }`}
                >
                  {formatCurrency(report.leftSum)} − {formatCurrency(report.rightSum)} ={' '}
                  {report.ecart > 0.005 ? '+' : ''}
                  {formatCurrency(report.ecart)}
                </div>
              </div>
            </div>

            {/* Diagnostic notice when invoices of a past period were paid on another date */}
            {report.paidOnPeriodInvoicesOutsidePeriod > 0.005 && !useHistoricalUnpaidAtEnd && (
              <div className="p-2.5 bg-sky-950/60 border border-sky-500/40 rounded-xl text-[11px] text-sky-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={14} className="text-sky-400 shrink-0" />
                  <span>
                    Note de rapprochement :{' '}
                    <strong className="font-mono text-sky-300">
                      {formatCurrency(report.paidOnPeriodInvoicesOutsidePeriod)}
                    </strong>{' '}
                    sur les factures de cette date ont été encaissés un <strong>autre jour</strong>{' '}
                    (donc absents de la caisse de cette journée).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setUseHistoricalUnpaidAtEnd(true)}
                  className="px-2.5 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black rounded-lg text-[10px] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>Calculer non-réglées à fin de journée</span>
                  <ArrowRight size={11} />
                </button>
              </div>
            )}

            {/* Sub-Tabs + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs gap-1">
                <button
                  type="button"
                  onClick={() => setDetailTab('SYNTHESIS')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    detailTab === 'SYNTHESIS'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Synthèse &amp; Ventilation
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('INVOICES')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    detailTab === 'INVOICES'
                      ? 'bg-rose-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Factures Non Réglées ({report.unpaidInvoices.length}/{report.invoiceCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('CAISSE')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    detailTab === 'CAISSE'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Caisse &amp; Global ({report.paymentCount})
                </button>
              </div>

              {detailTab !== 'SYNTHESIS' && (
                <div className="relative">
                  <Search
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    size={13}
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Rechercher N°, client..."
                    className="bg-slate-950 text-slate-100 pl-7 pr-6 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400 w-48"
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

            {/* TAB 1: SYNTHESIS & CAISSE BREAKDOWN */}
            {detailTab === 'SYNTHESIS' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Left: Décomposition Factures + Global */}
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
                    <div className="font-black text-white uppercase tracking-wider text-[11px] pb-1.5 border-b border-slate-800 flex items-center justify-between">
                      <span>1. Origine (Total Facture + Global)</span>
                      <span className="font-mono text-amber-300">{formatCurrency(report.leftSum)}</span>
                    </div>

                    <div className="space-y-1.5 font-mono text-[11px]">
                      <div className="flex justify-between text-slate-300">
                        <span className="font-sans">Total Factures TTC ({report.invoiceCount} fact.) :</span>
                        <strong className="text-white">{formatCurrency(report.totalFacture)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-400 text-[10px] pl-3">
                        <span className="font-sans">• Encaissé sur ces factures (période) :</span>
                        <span>{formatCurrency(report.paidOnPeriodInvoicesInPeriod)}</span>
                      </div>
                      <div className="flex justify-between text-rose-300 text-[10px] pl-3">
                        <span className="font-sans">• Reste non réglé sur ces factures :</span>
                        <span>{formatCurrency(report.factureNonReglee)}</span>
                      </div>

                      <div className="pt-1.5 border-t border-slate-800/80 flex justify-between text-amber-300">
                        <span className="font-sans font-bold">+ Global ({globalMode === 'MANUAL' ? 'Manuel' : 'Auto'}) :</span>
                        <strong>+{formatCurrency(report.globalAmount)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-400 text-[10px] pl-3">
                        <span className="font-sans">• Sur factures antérieures encaissées :</span>
                        <span>{formatCurrency(report.autoGlobalFromOtherInvoices)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400 text-[10px] pl-3">
                        <span className="font-sans">• Sur Anciens Soldes / Avances :</span>
                        <span>{formatCurrency(report.autoGlobalFromInitialOrSurplus)}</span>
                      </div>
                      {report.fondDeCaisseTotal > 0 && (
                        <div className="flex justify-between text-slate-400 text-[10px] pl-3">
                          <span className="font-sans">• Fond de caisse inclus :</span>
                          <span>{formatCurrency(report.fondDeCaisseTotal)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Ventilation Caisse de Jour */}
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
                    <div className="font-black text-white uppercase tracking-wider text-[11px] pb-1.5 border-b border-slate-800 flex items-center justify-between">
                      <span>2. Défalcation Caisse de Jour</span>
                      <span className="font-mono text-emerald-400">
                        {formatCurrency(report.caisseDeJour)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                      <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="text-[10px] text-emerald-300 font-sans flex items-center gap-1">
                          <Coins size={11} />
                          <span>Espèces (Total)</span>
                        </div>
                        <div className="text-sm font-black text-emerald-400 mt-0.5">
                          {formatCurrency(report.caisseCashTotal)}
                        </div>
                        <div className="text-[9px] text-slate-400 mt-0.5">
                          Billets: {formatCurrency(report.caisseCashBillets)} · Monn: {formatCurrency(report.caisseCashMonnaie)}
                        </div>
                      </div>

                      <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="text-[10px] text-amber-300 font-sans flex items-center gap-1">
                          <FileCheck2 size={11} />
                          <span>Chèques</span>
                        </div>
                        <div className="text-sm font-black text-amber-400 mt-0.5">
                          {formatCurrency(report.caisseCheckTotal)}
                        </div>
                      </div>

                      <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="text-[10px] text-blue-300 font-sans flex items-center gap-1">
                          <CreditCard size={11} />
                          <span>Carte Bancaire</span>
                        </div>
                        <div className="text-sm font-black text-blue-400 mt-0.5">
                          {formatCurrency(report.caisseCardTotal)}
                        </div>
                      </div>

                      <div className="p-2 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="text-[10px] text-purple-300 font-sans flex items-center gap-1">
                          <Building size={11} />
                          <span>Virements</span>
                        </div>
                        <div className="text-sm font-black text-purple-400 mt-0.5">
                          {formatCurrency(report.caisseTransferTotal)}
                        </div>
                      </div>
                    </div>

                    {usePhysicalCountedCaisse && (
                      <div className="p-2 bg-slate-900 rounded-lg border border-emerald-500/30 flex justify-between text-[11px] font-mono">
                        <span className="font-sans text-slate-300">
                          Écart Caisse Système vs Comptée :
                        </span>
                        <strong
                          className={
                            Math.abs(report.caisseGapSystemVsCounted) <= 0.005
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }
                        >
                          {report.caisseGapSystemVsCounted > 0 ? '+' : ''}
                          {formatCurrency(report.caisseGapSystemVsCounted)}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Per-Day Summary Table */}
                {report.dailyRows.length > 0 && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
                    <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs">
                      <span className="font-black text-white uppercase tracking-wider text-[11px]">
                        Récapitulatif par Journée ({report.dailyRows.length})
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Cliquez sur une ligne pour ouvrir la journée
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800 text-[10px] uppercase">
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-2 text-right">Total Facture</th>
                            <th className="py-2 px-2 text-right">+ Global</th>
                            <th className="py-2 px-2 text-right">Non Réglée</th>
                            <th className="py-2 px-2 text-right">+ Caisse Jour</th>
                            <th className="py-2 px-3 text-right">= Écart</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                          {report.dailyRows.map((d) => {
                            const ok = Math.abs(d.ecart) <= 0.005;
                            return (
                              <tr
                                key={d.dateKey}
                                onClick={() => {
                                  setSingleDate(d.dateKey);
                                  setDatePreset('SINGLE_DATE');
                                }}
                                className="hover:bg-slate-900/70 cursor-pointer transition-colors"
                              >
                                <td className="py-2 px-3 font-sans">
                                  <div className="font-bold text-white">{d.dateLabel}</div>
                                  <div className="text-[10px] text-slate-400">
                                    {d.invoiceCount} fact. · {d.paymentCount} règl.
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right text-slate-200">
                                  {formatCurrency(d.totalFacture)}
                                </td>
                                <td className="py-2 px-2 text-right text-amber-300">
                                  +{formatCurrency(d.globalAmount)}
                                </td>
                                <td className="py-2 px-2 text-right text-rose-300">
                                  {formatCurrency(d.factureNonReglee)}
                                </td>
                                <td className="py-2 px-2 text-right text-emerald-400">
                                  {formatCurrency(d.caisseDeJour)}
                                </td>
                                <td className="py-2 px-3 text-right font-black">
                                  <span
                                    className={
                                      ok
                                        ? 'text-emerald-400'
                                        : d.ecart > 0
                                        ? 'text-rose-400'
                                        : 'text-amber-300'
                                    }
                                  >
                                    {d.ecart > 0.005 ? '+' : ''}
                                    {formatCurrency(d.ecart)}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: INVOICES & UNPAID INVOICES */}
            {detailTab === 'INVOICES' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOnlyUnpaidFilter(true)}
                      className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                        onlyUnpaidFilter
                          ? 'bg-rose-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Non Réglées seulement ({report.unpaidInvoices.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyUnpaidFilter(false)}
                      className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                        !onlyUnpaidFilter
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Toutes les Factures ({report.invoiceCount})
                    </button>
                  </div>
                  <div className="text-xs font-mono text-slate-300">
                    Total Non Réglé :{' '}
                    <strong className="text-rose-400">{formatCurrency(report.factureNonReglee)}</strong>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 text-[10px] uppercase">
                          <th className="py-2 px-3">Facture / Client</th>
                          <th className="py-2 px-2 text-right">Total Facture</th>
                          <th className="py-2 px-2 text-right">Réglé Période</th>
                          <th className="py-2 px-3 text-right">Non Réglée</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                        {filteredInvoicesList.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-slate-400 font-sans">
                              Aucune facture dans cette vue.
                            </td>
                          </tr>
                        ) : (
                          filteredInvoicesList.map((item) => {
                            const rem = useHistoricalUnpaidAtEnd
                              ? item.unpaidAtPeriodEnd
                              : item.currentRemaining;
                            return (
                              <tr key={item.invoice.id} className="hover:bg-slate-900/60">
                                <td className="py-2 px-3 font-sans">
                                  <div className="font-bold text-white flex items-center gap-2">
                                    <span className="font-mono text-amber-400">
                                      {item.invoice.invoiceNumber}
                                    </span>
                                    <span>{item.invoice.clientName}</span>
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {formatDate(item.invoice.date)} · {item.invoice.depotName || 'Dépôt'}
                                    {item.paidOutsidePeriod > 0.005 && (
                                      <span className="text-sky-300 ml-1">
                                        · Réglé autre date : {formatCurrency(item.paidOutsidePeriod)}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right text-slate-200">
                                  {formatCurrency(item.invoice.totalTTC)}
                                </td>
                                <td className="py-2 px-2 text-right text-emerald-400">
                                  {formatCurrency(item.paidInPeriod)}
                                </td>
                                <td className="py-2 px-3 text-right font-black text-rose-400">
                                  {formatCurrency(rem)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CAISSE & GLOBAL PAYMENTS */}
            {detailTab === 'CAISSE' && (
              <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 text-[10px] uppercase">
                        <th className="py-2 px-3">Reçu / Client</th>
                        <th className="py-2 px-2">Mode</th>
                        <th className="py-2 px-2">Affectation</th>
                        <th className="py-2 px-2 text-right">Part Global</th>
                        <th className="py-2 px-3 text-right">Montant Caisse</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                      {filteredPaymentsList.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400 font-sans">
                            Aucun règlement encaissé sur cette période.
                          </td>
                        </tr>
                      ) : (
                        filteredPaymentsList.map((item) => {
                          const p = item.payment;
                          const split =
                            p.method === 'CASH' ? getPaymentCashBreakdown(p) : null;
                          return (
                            <tr key={p.id} className="hover:bg-slate-900/60">
                              <td className="py-2 px-3 font-sans">
                                <div className="font-bold text-white flex items-center gap-2">
                                  <span className="font-mono text-emerald-400">
                                    {p.paymentNumber}
                                  </span>
                                  <span>{p.clientName}</span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {formatLocalDateInputLabel(item.dateKey)} {formatTimeOnly(p.date)} · Réf : {p.invoiceNumber}
                                </div>
                              </td>
                              <td className="py-2 px-2 font-sans text-[11px] text-slate-300">
                                <div>
                                  {p.method === 'CASH'
                                    ? 'Espèces'
                                    : p.method === 'CHECK'
                                    ? 'Chèque'
                                    : p.method === 'CARD'
                                    ? 'Carte CB'
                                    : 'Virement'}
                                </div>
                                {split && (
                                  <div className="text-[9px] text-slate-500 font-mono">
                                    {formatCurrency(split.billets)} B / {formatCurrency(split.monnaie)} M
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 font-sans text-[11px]">
                                <span
                                  className={
                                    item.globalContribution > 0.005
                                      ? 'text-amber-300 font-semibold'
                                      : 'text-slate-300'
                                  }
                                >
                                  {item.categoryLabel}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right text-amber-300">
                                {item.globalContribution > 0.005
                                  ? `+${formatCurrency(item.globalContribution)}`
                                  : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-black text-emerald-400">
                                {formatCurrency(p.amount)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-300 font-mono">
            Écart :{' '}
            <strong
              className={
                isBalanced
                  ? 'text-emerald-400'
                  : isShortage
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }
            >
              {report.ecart > 0.005 ? '+' : ''}
              {formatCurrency(report.ecart)}
            </strong>{' '}
            · ({formatCurrency(report.totalFacture)} + {formatCurrency(report.globalAmount)}) − (
            {formatCurrency(report.factureNonReglee)} + {formatCurrency(report.caisseDeJour)})
          </div>
          <button
            type="button"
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
