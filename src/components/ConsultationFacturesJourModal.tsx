import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Invoice, InvoiceStatus } from '../types';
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
} from '../utils/formatters';
import {
  formatOrderItemQtyLabel,
  getItemDisplayQty,
  getItemSaleUnit,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  getResolvedDocumentTaxBreakdown,
} from '../utils/packaging';
import {
  Calendar,
  Receipt,
  X,
  CreditCard,
  Printer,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Filter,
  TrendingUp,
  ArrowRight,
  ShieldCheck,
  Building,
  Ban,
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

interface ConsultationFacturesJourModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPaymentForInvoice?: (invoice: Invoice) => void;
  onOpenPrintReceipt: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

export const ConsultationFacturesJourModal: React.FC<ConsultationFacturesJourModalProps> = ({
  isOpen,
  onClose,
  onOpenPaymentForInvoice,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const { invoices, clients, products, config, isSuperAdmin, lockedDepotId, activeDepot, hasFormAccess, hasActionAccess } = useApp();
  const canExportPrint = hasActionAccess('reports.export_print');
  const canPrintInvoice = hasActionAccess('invoices.print');
  const canCreatePayment = hasFormAccess('payments') && hasActionAccess('payments.create');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateScope, setDateScope] = useState<'TODAY' | 'DATE' | 'ALL'>('TODAY');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateInputValue());
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showFilters, setShowFilters] = useState(true);

  if (!isOpen) return null;

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();

  const scopedInvoices = !isSuperAdmin
    ? invoices.filter((inv) => (inv.depotId || 'depot-1') === (lockedDepotId || activeDepot.id))
    : invoices;

  // Filter invoices by chosen date scope
  const targetInvoices =
    dateScope === 'TODAY'
      ? scopedInvoices.filter((inv) => isToday(inv.date))
      : dateScope === 'DATE'
      ? scopedInvoices.filter((inv) => isSameLocalDate(inv.date, selectedDate))
      : scopedInvoices;

  const activeTargetInvoices = targetInvoices.filter((inv) => inv.status !== 'CANCELLED');

  const isSelectedYesterday = dateScope === 'DATE' && selectedDate === yesterdayStr;
  const isSelectedToday = dateScope === 'TODAY' || (dateScope === 'DATE' && selectedDate === todayStr);
  const scopeBadgeText =
    dateScope === 'ALL'
      ? 'HISTORIQUE'
      : isSelectedToday
      ? "AUJOURD'HUI"
      : isSelectedYesterday
      ? `HIER (${formatLocalDateInputLabel(selectedDate)})`
      : formatLocalDateInputLabel(selectedDate);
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

  // Financial KPIs for selected date's Invoices (excluding cancelled)
  const totalJourTTC = Number(activeTargetInvoices.reduce((sum, inv) => sum + inv.totalTTC, 0).toFixed(3));
  const totalJourHT = Number(
    activeTargetInvoices
      .reduce(
        (sum, inv) =>
          sum + getResolvedDocumentTaxBreakdown(inv, config.taxRateDefault || 19, products).totalHT,
        0
      )
      .toFixed(3)
  );
  const totalJourEncaisse = Number(activeTargetInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0).toFixed(3));
  const totalJourReste = Number(activeTargetInvoices.reduce((sum, inv) => sum + inv.remainingAmount, 0).toFixed(3));
  const totalJourRemises = Number(activeTargetInvoices.reduce((sum, inv) => sum + getEffectiveDocumentDiscount(inv), 0).toFixed(3));
  const countSoldes = activeTargetInvoices.filter((i) => i.status === 'PAID').length;
  const countPartiels = activeTargetInvoices.filter((i) => i.status === 'PARTIAL').length;
  const countNonPayes = activeTargetInvoices.filter((i) => i.status === 'UNPAID').length;
  const countAnnulees = targetInvoices.filter((i) => i.status === 'CANCELLED').length;
  const countToday = scopedInvoices.filter((inv) => isToday(inv.date)).length;
  const countYesterday = scopedInvoices.filter((inv) => isSameLocalDate(inv.date, yesterdayStr)).length;

  const filtered = targetInvoices.filter((inv) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.clientName.toLowerCase().includes(q) ||
      (inv.orderNumber && inv.orderNumber.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status: InvoiceStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1 font-bold">
            <CheckCircle2 size={11} /> Soldée
          </span>
        );
      case 'PARTIAL':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1 font-bold">
            <Clock size={11} /> Partiel
          </span>
        );
      case 'UNPAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 flex items-center gap-1 font-bold">
            <AlertCircle size={11} /> Non Payée
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600 flex items-center gap-1 font-bold">
            <Ban size={11} /> Annulée
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm animate-in fade-in ${isExpanded ? 'p-0' : 'p-1.5 sm:p-3'}`}>
      <div
        className={
          isExpanded
            ? 'relative w-full h-[100dvh] bg-slate-900 overflow-hidden flex flex-col'
            : 'relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[95dvh] max-h-[96dvh]'
        }
      >
        {reportSwitcher}
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Calendar size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 truncate">
                <span>Consultation Factures</span>
                <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 font-mono text-[9px] font-black">
                  {scopeBadgeText}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                {targetInvoices.length} facture(s) · {!isSuperAdmin ? activeDepot.name : (config.companyName || 'Ste Zitouni Frères')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {canExportPrint && activeTargetInvoices.length > 0 && (
              <>
                <button
                  onClick={() =>
                    onOpenPrintReceipt({
                      type: 'INVOICES_DETAILED_REPORT',
                      item: {
                        invoices: activeTargetInvoices,
                        title: `FACTURES DÉTAILLÉES (${printDateLabel.toUpperCase()})`,
                        scope: dateScope,
                        date: printDateIso,
                        dateLabel: printDateLabel,
                      },
                    })
                  }
                  className="px-2 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black rounded-lg flex items-center gap-1 shadow-md shadow-blue-600/20 cursor-pointer transition-colors"
                  title="Imprimer la liste détaillée des factures pour cette date sur rouleau 80mm"
                >
                  <Printer size={13} />
                  <span className="hidden sm:inline">Détaillée 80mm</span>
                </button>
                <button
                  onClick={() =>
                    onOpenPrintReceipt({
                      type: 'INVOICES_JOURNAL',
                      item: {
                        invoices: activeTargetInvoices,
                        date: printDateIso,
                        dateLabel: printDateLabel,
                      },
                    })
                  }
                  className="px-2 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                  title="Imprimer le journal synthétique des factures pour cette date sur rouleau 80mm"
                >
                  <Printer size={13} />
                  <span className="hidden sm:inline">Journal 80mm</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowFilters((prev) => !prev)}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
              title={showFilters ? 'Masquer filtres & totaux pour agrandir la liste' : 'Afficher filtres & totaux'}
            >
              {showFilters ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className={`px-2 py-1.5 rounded-lg flex items-center gap-1 text-xs font-bold border transition-colors cursor-pointer ${
                isExpanded
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
              }`}
              title={isExpanded ? 'Réduire la fenêtre' : 'Agrandir en plein écran'}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{isExpanded ? 'Réduire' : 'Agrandir'}</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Financial KPI Banner */}
        {showFilters ? (
          <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-slate-950 border-b border-slate-800 text-center shrink-0">
            <div className="p-1.5 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider truncate">
                Facturé TTC ({isSelectedToday ? 'Jour' : isSelectedYesterday ? 'Hier' : dateScope === 'ALL' ? 'Total' : formatLocalDateInputLabel(selectedDate)})
              </div>
              <div className="text-sm sm:text-base font-black text-white font-mono mt-0.5 truncate">
                {formatCurrency(totalJourTTC)}
              </div>
              <div className="text-[9px] text-sky-300 font-mono truncate">
                CA HT : {formatCurrency(totalJourHT)}
              </div>
              {totalJourRemises > 0 && (
                <div className="text-[9px] text-amber-400 mt-0.5 font-mono">
                  Remises : -{formatCurrency(totalJourRemises)}
                </div>
              )}
            </div>

            <div className="p-1.5 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Encaissé</div>
              <div className="text-sm sm:text-base font-black text-emerald-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalJourEncaisse)}
              </div>
              <div className="text-[9px] text-emerald-300/80 mt-0.5">
                {countSoldes} soldée(s)
              </div>
            </div>

            <div className="p-1.5 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Reste Dû</div>
              <div className="text-sm sm:text-base font-black text-rose-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalJourReste)}
              </div>
              <div className="text-[9px] text-rose-300/80 mt-0.5">
                {countNonPayes + countPartiels} en attente
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-3 py-1 bg-slate-950 border-b border-slate-800 text-[10px] font-mono shrink-0 overflow-x-auto scrollbar-none">
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-slate-300">TTC: <strong className="text-white">{formatCurrency(totalJourTTC)}</strong></span>
              <span className="text-emerald-300">Enc.: <strong className="text-emerald-400">{formatCurrency(totalJourEncaisse)}</strong></span>
              <span className="text-rose-300">Reste: <strong className="text-rose-400">{formatCurrency(totalJourReste)}</strong></span>
            </div>
            <span className="text-amber-400 font-bold shrink-0">{filtered.length} facture(s)</span>
          </div>
        )}

        {/* Date Selector + Search & Filter Toolbar */}
        {showFilters && (
        <div className="p-2 bg-slate-900/90 border-b border-slate-800 space-y-1.5 shrink-0">
          {/* Date quick buttons + Date picker */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayStr);
                setDateScope('TODAY');
              }}
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                isSelectedToday
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              Aujourd'hui ({countToday})
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(yesterdayStr);
                setDateScope('DATE');
              }}
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                isSelectedYesterday
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              Hier ({countYesterday})
            </button>
            <div className={`flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] ${
              dateScope === 'DATE' && !isSelectedToday && !isSelectedYesterday
                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                : 'bg-slate-950 border-slate-700 text-slate-300'
            }`}>
              <Calendar size={12} className="text-amber-400 shrink-0" />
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
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                dateScope === 'ALL'
                  ? 'bg-slate-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Toutes ({scopedInvoices.length})
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Rechercher facture par numéro, client..."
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

          {/* Status filter tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs scrollbar-none">
            {[
              { id: 'ALL', label: `Toutes (${targetInvoices.length})` },
              { id: 'UNPAID', label: `Non Payées (${countNonPayes})` },
              { id: 'PARTIAL', label: `Partiel (${countPartiels})` },
              { id: 'PAID', label: `Soldées (${countSoldes})` },
              ...(countAnnulees > 0 ? [{ id: 'CANCELLED', label: `Annulées (${countAnnulees})` }] : []),
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  statusFilter === f.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        )}

        {/* Invoices List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 grid grid-cols-1 md:grid-cols-2 gap-2 content-start">
          {filtered.length === 0 ? (
            <div className="col-span-full text-center py-12 px-4 bg-slate-950 rounded-xl border border-slate-800">
              <Receipt size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
              <h4 className="text-xs font-bold text-white">
                {targetInvoices.length === 0
                  ? `Aucune facture émise (${printDateLabel})`
                  : 'Aucune facture ne correspond au filtre'}
              </h4>
              <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                Sélectionnez « Hier », une autre date ou « Toutes » ci-dessus pour consulter et imprimer les factures correspondantes.
              </p>
            </div>
          ) : (
            filtered.map((inv) => (
              <div
                key={inv.id}
                onClick={() => setSelectedInvoice(inv)}
                className="p-3 bg-slate-950 rounded-xl border border-slate-800 hover:border-slate-700 transition-all cursor-pointer space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-xs text-amber-400">
                        {inv.invoiceNumber}
                      </span>
                      {getStatusBadge(inv.status)}
                    </div>
                    <h4 className="text-xs font-bold text-white mt-1 truncate">
                      {inv.clientName}
                    </h4>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Date : <span className="text-slate-300">{formatDate(inv.date)}</span>
                      {inv.orderNumber && ` · Commande ${inv.orderNumber}`}
                    </div>
                  </div>

                  {/* Financial amounts */}
                  <div className="text-right shrink-0 bg-slate-900/90 p-2 rounded-lg border border-slate-800 min-w-[120px]">
                    <div className="text-[9px] text-amber-400 font-bold uppercase">Facture TTC</div>
                    <div className={`text-sm font-black font-mono ${inv.status === 'CANCELLED' ? 'line-through text-slate-500' : 'text-white'}`}>
                      {formatCurrency(inv.totalTTC)}
                    </div>
                    <div className="text-[10px] text-emerald-400 font-semibold font-mono mt-0.5">
                      Payé : {formatCurrency(inv.paidAmount)}
                    </div>
                    {inv.remainingAmount > 0 && inv.status !== 'CANCELLED' && (
                      <div className="text-[10px] text-rose-400 font-bold font-mono">
                        Reste : {formatCurrency(inv.remainingAmount)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Action Footer */}
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-900 text-xs">
                  <span className="text-[10px] text-slate-400 font-mono">
                    {inv.items.length} article(s) · Stock: {inv.status === 'CANCELLED' ? 'Annulé' : inv.deductStock ? 'Déduit' : 'Inchangé'}
                  </span>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {canPrintInvoice && (
                      <button
                        onClick={() => onOpenPrintReceipt({ type: 'INVOICE', item: inv })}
                        className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-semibold flex items-center gap-1 border border-slate-700 cursor-pointer"
                        title="Imprimer ticket"
                      >
                        <Printer size={12} />
                        <span>Ticket</span>
                      </button>
                    )}
                    {inv.status !== 'PAID' && inv.status !== 'CANCELLED' && onOpenPaymentForInvoice && canCreatePayment && (
                      <button
                        onClick={() => {
                          onClose();
                          onOpenPaymentForInvoice(inv);
                        }}
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer shadow-sm"
                      >
                        <CreditCard size={12} />
                        <span>Encaisser</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Detailed Modal on Invoice Click */}
        {selectedInvoice && (
          <div className="absolute inset-0 z-20 bg-slate-900 flex flex-col animate-in fade-in">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <Receipt size={17} className="text-amber-400" />
                <span className="font-mono text-xs font-bold text-white uppercase tracking-wider">
                  Facture {selectedInvoice.invoiceNumber}
                </span>
                {getStatusBadge(selectedInvoice.status)}
              </div>
              <button
                onClick={() => setSelectedInvoice(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {/* Header Société */}
              <div className="p-3 bg-slate-950 rounded-xl border border-amber-500/30">
                <div className="text-[10px] text-amber-400 font-bold uppercase">Émetteur</div>
                <div className="text-sm font-black text-white mt-0.5">{config.companyName || 'Ste Zitouni Frères de commerce'}</div>
                <div className="text-[11px] font-mono text-slate-300 mt-0.5">MF : {config.companyMF || '1854487SPM000'}</div>
                <div className="text-[11px] text-slate-400">Tél : {config.companyPhone || '98405183 / 98231795'}</div>
              </div>

              {/* Client & Date */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-[10px] text-slate-400">Client :</div>
                    <div className="font-bold text-white text-sm">{selectedInvoice.clientName}</div>
                    {(() => {
                      const mf =
                        selectedInvoice.clientMF ||
                        clients.find((c) => c.id === selectedInvoice.clientId)?.matriculeFiscal;
                      return mf ? (
                        <div className="text-[11px] font-mono text-amber-300 font-bold mt-0.5">
                          MF : {mf}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400">Heure émission :</div>
                    <div className="font-mono text-amber-300 font-bold">{formatTimeOnly(selectedInvoice.date)}</div>
                  </div>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-1.5">
                <div className="font-bold text-slate-300">Articles facturés ({selectedInvoice.items.length})</div>
                <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                  {selectedInvoice.items.map((it, idx) => {
                    const prodRef = findProductForOrderItem(products, it);
                    const saleUnit = getItemSaleUnit(it, prodRef);
                    const displayQty = getItemDisplayQty(it, prodRef);
                    const unitDisplayTTC = it.totalTTC / Math.max(1, displayQty);
                    return (
                    <div
                      key={idx}
                      className="p-2 bg-slate-950 rounded-lg border border-slate-800 flex justify-between items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-white truncate">{it.productName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatOrderItemQtyLabel(it, true, prodRef)} x {formatCurrency(unitDisplayTTC)} TTC
                          {saleUnit === 'CARTON' ? '/ctn' : ''}
                          {it.discountPercent > 0 && ` (-${it.discountPercent}%)`}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-white shrink-0 ml-2">
                        {formatCurrency(it.totalTTC)}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* Totals */}
              {(() => {
                const docTax = getResolvedDocumentTaxBreakdown(
                  selectedInvoice,
                  config.taxRateDefault || 19,
                  products
                );
                const effDisc = getEffectiveDocumentDiscount(selectedInvoice);
                const brutTTC =
                  effDisc > 0.005
                    ? selectedInvoice.totalBrutTTC ||
                      Math.max(0, selectedInvoice.totalTTC - docTax.timbreFiscal) + effDisc
                    : Math.max(0, selectedInvoice.totalTTC - docTax.timbreFiscal);
                return (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Total Brut TTC :</span>
                  <span className="font-mono text-white">
                    {formatCurrency(brutTTC)}
                  </span>
                </div>
                {effDisc > 0.005 && (
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>Remise déduite :</span>
                    <span className="font-mono">- {formatCurrency(effDisc)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                  <span>CA Net HT (Total HT) :</span>
                  <span className="font-mono text-slate-200">{formatCurrency(docTax.totalHT)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>{docTax.vatLabel} :</span>
                  <span className="font-mono text-slate-200">{formatCurrency(docTax.totalVAT)}</span>
                </div>
                {docTax.timbreFiscal > 0 && (
                  <div className="flex justify-between text-amber-300 font-semibold">
                    <span>Timbre Fiscal :</span>
                    <span className="font-mono">+ {formatCurrency(docTax.timbreFiscal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-200 font-black text-sm pt-1 border-t border-slate-800">
                  <span className="text-amber-300">Total Net TTC :</span>
                  <span className="font-mono text-amber-400 text-base">{formatCurrency(selectedInvoice.totalTTC)}</span>
                </div>
                <div className="flex justify-between text-emerald-400 font-semibold pt-1 border-t border-slate-800">
                  <span>Montant Encaissé :</span>
                  <span className="font-mono">{formatCurrency(selectedInvoice.paidAmount)}</span>
                </div>
                {selectedInvoice.status === 'CANCELLED' ? (
                  <div className="text-center text-rose-300 font-bold py-1.5 bg-rose-950/40 border border-rose-500/30 rounded mt-1">
                    ✕ Facture Annulée{selectedInvoice.cancelReason ? ` — ${selectedInvoice.cancelReason}` : ''}
                  </div>
                ) : selectedInvoice.remainingAmount > 0 ? (
                  <div className="flex justify-between text-rose-400 font-bold">
                    <span>Reste à Payer :</span>
                    <span className="font-mono">{formatCurrency(selectedInvoice.remainingAmount)}</span>
                  </div>
                ) : (
                  <div className="text-center text-emerald-400 font-bold py-1 bg-emerald-950/40 rounded mt-1">
                    ✓ Facture Intégralement Soldée
                  </div>
                )}
              </div>
                );
              })()}
            </div>

            <div className="p-3 bg-slate-800 border-t border-slate-700 flex justify-between gap-2">
              <button
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold text-xs rounded-lg"
              >
                Retour
              </button>
              <div className="flex gap-2">
                {canPrintInvoice && (
                  <button
                    onClick={() => onOpenPrintReceipt({ type: 'INVOICE', item: selectedInvoice })}
                    className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                    title="Imprimer cette facture client sur rouleau thermique continu 80mm"
                  >
                    <Printer size={13} />
                    <span>Imprimer Facture (80mm)</span>
                  </button>
                )}
                {selectedInvoice.status !== 'PAID' && selectedInvoice.status !== 'CANCELLED' && onOpenPaymentForInvoice && canCreatePayment && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenPaymentForInvoice(selectedInvoice);
                    }}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <CreditCard size={13} />
                    <span>Encaisser {formatCurrency(selectedInvoice.remainingAmount)}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-400">
            {targetInvoices.length} facture(s) affichée(s) ({printDateLabel})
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
