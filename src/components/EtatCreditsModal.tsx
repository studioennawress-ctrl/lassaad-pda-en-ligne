import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Client, Invoice, Payment } from '../types';
import { formatCurrency, formatDate, formatDateShort, formatTimeOnly } from '../utils/formatters';
import { printThermalElement } from '../utils/printHelper';
import { ClientIconSelector } from './ClientIconSelector';
import {
  CreditCard,
  Printer,
  Download,
  X,
  Search,
  User,
  Users,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Calendar,
  Receipt,
  Banknote,
  DollarSign,
  ChevronRight,
  ArrowRight,
  TrendingUp,
  FileText,
  Save,
  Check,
  UserPlus,
  ChevronDown,
  ChevronUp,
  Lock,
} from 'lucide-react';

interface EtatCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPaymentForInvoice?: (invoice: Invoice) => void;
  onOpenPaymentForClient?: (clientId: string) => void;
  onOpenPrintReceipt?: (data: any) => void;
  initialClientId?: string;
  reportSwitcher?: React.ReactNode;
}

export const EtatCreditsModal: React.FC<EtatCreditsModalProps> = ({
  isOpen,
  onClose,
  onOpenPaymentForInvoice,
  onOpenPaymentForClient,
  onOpenPrintReceipt,
  initialClientId,
  reportSwitcher,
}) => {
  const {
    clients,
    invoices,
    payments,
    updateClientInitialBalance,
    saveClient,
    config,
    getClientFinancialSummary,
    isSuperAdmin,
    hasFormAccess,
    hasActionAccess,
    priceCategories,
  } = useApp();

  const canEditInitialBalance = isSuperAdmin;
  const canEditClientBalance = hasActionAccess('reports.edit_client_balance');
  const canExportPrint = hasActionAccess('reports.export_print');
  const canCreatePayment = hasFormAccess('payments') && hasActionAccess('payments.create');

  const [activeTab, setActiveTab] = useState<'GLOBAL' | 'PER_CLIENT'>(
    initialClientId ? 'PER_CLIENT' : 'GLOBAL'
  );
  const [selectedClientId, setSelectedClientId] = useState<string>(
    initialClientId || clients[0]?.id || ''
  );
  const [filterMode, setFilterMode] = useState<'ALL' | 'DEBTORS_ONLY'>('DEBTORS_ONLY');
  const [searchQuery, setSearchQuery] = useState('');

  // Formulaire création client en bas
  const [showBottomClientForm, setShowBottomClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientCompany, setNewClientCompany] = useState('');
  const [newClientMF, setNewClientMF] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientCity, setNewClientCity] = useState('');
  const [newClientInitialBalance, setNewClientInitialBalance] = useState('0');
  const [newClientPriceCategory, setNewClientPriceCategory] = useState('');
  const [clientCreatedMsg, setClientCreatedMsg] = useState<string | null>(null);

  const handleCreateNewClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditClientBalance && !canEditInitialBalance) return;
    if (!newClientName.trim()) return;

    const initBal = isSuperAdmin ? Math.max(0, parseFloat(newClientInitialBalance) || 0) : 0;
    const created = saveClient({
      code: `CLI-${Math.floor(100 + Math.random() * 900)}`,
      name: newClientName.trim(),
      company: newClientCompany.trim() || undefined,
      matriculeFiscal: newClientMF.trim() || undefined,
      phone: newClientPhone.trim() || '98405183',
      address: 'Adresse client',
      city: newClientCity.trim() || 'Sfax',
      priceCategory: newClientPriceCategory || undefined,
      initialBalance: initBal,
      creditLimit: 2000,
    });

    setSelectedClientId(created.id);
    setActiveTab('PER_CLIENT');
    setClientCreatedMsg(`Client "${created.name}" créé avec succès ! Solde de départ de ${formatCurrency(initBal)} enregistré.`);
    setNewClientName('');
    setNewClientCompany('');
    setNewClientMF('');
    setNewClientPhone('');
    setNewClientCity('');
    setNewClientInitialBalance('0');
    setNewClientPriceCategory('');

    setTimeout(() => setClientCreatedMsg(null), 4000);
  };

  // Editing initial balance modal / inline state
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [editingInitialBalanceValue, setEditingInitialBalanceValue] = useState<string>('0');
  const [editSuccessMsg, setEditSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  // Calculs détaillés par client (facturé, payé, solde départ, solde calculé unifié)
  const clientStats = clients.map((client) => {
    const summary = getClientFinancialSummary(client.id);
    const clientInvoices = invoices.filter((i) => i.clientId === client.id && i.status !== 'CANCELLED');
    const clientPayments = payments.filter((p) => p.clientId === client.id);

    return {
      client,
      initialBal: summary.initialBal,
      totalInvoicedTTC: summary.totalInvoiced,
      totalPaidInvoices: summary.totalPaid,
      unpaidInvoicesRemaining: summary.unpaidInvoicesRemaining,
      remainingInitialBal: summary.remainingInitialBal,
      totalDue: summary.totalDue,
      invoiceCount: clientInvoices.length,
      unpaidInvoiceCount: summary.unpaidInvoices.length,
      paymentCount: clientPayments.length,
    };
  });

  // Filtrage global
  const filteredClientStats = clientStats.filter(({ client, totalDue }) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      client.name.toLowerCase().includes(q) ||
      client.code.toLowerCase().includes(q) ||
      (client.phone && client.phone.includes(q)) ||
      (client.city && client.city.toLowerCase().includes(q));

    const matchesFilter = filterMode === 'ALL' || totalDue > 0.001;
    return matchesSearch && matchesFilter;
  });

  // KPIs Globaux
  const globalTotalInitial = clientStats.reduce((sum, s) => sum + s.initialBal, 0);
  const globalTotalInvoiced = clientStats.reduce((sum, s) => sum + s.totalInvoicedTTC, 0);
  const globalTotalPaid = clientStats.reduce((sum, s) => sum + s.totalPaidInvoices, 0);
  const globalTotalDue = clientStats.reduce((sum, s) => sum + s.totalDue, 0);
  const debtorsCount = clientStats.filter((s) => s.totalDue > 0.001).length;

  // Données pour le client actuellement sélectionné en mode par client
  const currentClient = clients.find((c) => c.id === selectedClientId) || clients[0];
  const currentClientInvoices = currentClient
    ? invoices
        .filter((i) => i.clientId === currentClient.id && i.status !== 'CANCELLED')
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    : [];
  const currentClientPayments = currentClient
    ? payments.filter((p) => p.clientId === currentClient.id).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    : [];

  const currentClientStat = clientStats.find((s) => s.client.id === currentClient?.id);
  const currentInitialBal = currentClientStat?.initialBal || 0;
  const currentTotalDue = currentClientStat?.totalDue || 0;

  // Construction de l'historique chronologique unifié pour le relevé client
  type LedgerEntry = {
    date: string;
    type: 'INITIAL_BALANCE' | 'INVOICE' | 'PAYMENT';
    ref: string;
    label: string;
    debit: number; // augmente la dette
    credit: number; // diminue la dette
    rawItem?: Invoice | Payment;
  };

  const ledgerEntries: LedgerEntry[] = [];

  if (currentInitialBal > 0) {
    ledgerEntries.push({
      date: 'Antérieur',
      type: 'INITIAL_BALANCE',
      ref: 'SOLDE-DEPART',
      label: 'Solde de départ / Dette antérieure initiale reportée',
      debit: currentInitialBal,
      credit: 0,
    });
  }

  currentClientInvoices.forEach((inv) => {
    ledgerEntries.push({
      date: inv.date,
      type: 'INVOICE',
      ref: inv.invoiceNumber,
      label: `Facture vente (${inv.items.length} art.)`,
      debit: inv.totalTTC,
      credit: 0,
      rawItem: inv,
    });
  });

  currentClientPayments.forEach((pmt) => {
    ledgerEntries.push({
      date: pmt.date,
      type: 'PAYMENT',
      ref: pmt.paymentNumber,
      label: `Règlement reçu (${pmt.method}) - Réf: ${pmt.invoiceNumber}`,
      debit: 0,
      credit: pmt.amount,
      rawItem: pmt,
    });
  });

  // Calcul du solde progressif sur chaque ligne du grand livre
  let runningBalance = 0;
  const ledgerWithBalance = ledgerEntries.map((entry) => {
    runningBalance += entry.debit - entry.credit;
    return {
      ...entry,
      balanceAfter: Number(runningBalance.toFixed(3)),
    };
  });

  // Action pour ouvrir la modification du solde de départ (Super Admin uniquement)
  const handleOpenEditInitialBalance = (client: Client) => {
    if (!canEditInitialBalance) return;
    setEditingClient(client);
    setEditingInitialBalanceValue((client.initialBalance || 0).toString());
    setEditSuccessMsg(null);
  };

  const handleSaveInitialBalance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditInitialBalance || !editingClient) return;

    const val = parseFloat(editingInitialBalanceValue);
    const safeVal = isNaN(val) ? 0 : Math.max(0, Number(val.toFixed(3)));

    updateClientInitialBalance(editingClient.id, safeVal);
    setEditSuccessMsg(`Ancien solde mis à jour pour ${editingClient.name} : ${formatCurrency(safeVal)}`);
    setTimeout(() => {
      setEditingClient(null);
      setEditSuccessMsg(null);
    }, 1200);
  };

  // Export CSV
  const handleExportCSV = () => {
    if (!canExportPrint) return;
    if (activeTab === 'GLOBAL') {
      const headers = ['Code Client', 'Nom Client', 'Téléphone', 'Ville', 'Solde Initial (DT)', 'Total Facturé TTC (DT)', 'Total Payé (DT)', 'Solde Actuel Dû (DT)', 'Limite Crédit (DT)'];
      const rows = clientStats.map((s) => [
        `"${s.client.code}"`,
        `"${s.client.name}"`,
        `"${s.client.phone || ''}"`,
        `"${s.client.city || ''}"`,
        s.initialBal.toFixed(3),
        s.totalInvoicedTTC.toFixed(3),
        s.totalPaidInvoices.toFixed(3),
        s.totalDue.toFixed(3),
        (s.client.creditLimit || 0).toFixed(3),
      ]);
      const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `etat_credits_clients_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (currentClient) {
      const headers = ['Date', 'Type', 'Référence', 'Désignation', 'Débit / Facturé (DT)', 'Crédit / Payé (DT)', 'Solde Dû (DT)'];
      const rows = ledgerWithBalance.map((l) => [
        `"${l.date}"`,
        `"${l.type}"`,
        `"${l.ref}"`,
        `"${l.label}"`,
        l.debit.toFixed(3),
        l.credit.toFixed(3),
        l.balanceAfter.toFixed(3),
      ]);
      const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `releve_compte_${currentClient.code}_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // Impression
  const handlePrint = (thermal = true) => {
    if (!canExportPrint) return;
    if (activeTab === 'GLOBAL') {
      if (onOpenPrintReceipt) {
        onOpenPrintReceipt({
          type: 'CLIENTS_CREDIT_REPORT',
          item: {
            clientStats: filteredClientStats,
            globalTotalDue,
            globalTotalInitial,
            globalTotalInvoiced,
            globalTotalPaid,
          },
        });
      } else {
        printThermalElement('credits-printable-area', `Etat_Credits_Clients_Ste_Zitouni`, thermal);
      }
    } else {
      if (onOpenPrintReceipt && currentClient) {
        onOpenPrintReceipt({
          type: 'CLIENT_ACCOUNT_STATEMENT',
          item: {
            client: currentClient,
            stat: currentClientStat,
            ledger: ledgerWithBalance,
            currentTotalDue,
          },
        });
      } else {
        printThermalElement('credits-printable-area', `Releve_Compte_${currentClient?.name}`, thermal);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96dvh]">
        {reportSwitcher}
        {/* Top Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center shrink-0">
              <CreditCard size={18} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <span>État des Crédits Clients</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 font-mono">
                  {formatCurrency(globalTotalDue)}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400">
                Ste Zitouni Frères de commerce · MF 1854487SPM000 · Gestion des Soldes & Créances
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

        {/* Mode Selector Tabs (Global vs Par Client) */}
        <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              onClick={() => setActiveTab('GLOBAL')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer ${
                activeTab === 'GLOBAL'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users size={14} />
              <span>Mode Global ({debtorsCount} débiteurs)</span>
            </button>
            <button
              onClick={() => setActiveTab('PER_CLIENT')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer ${
                activeTab === 'PER_CLIENT'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User size={14} />
              <span>Fiche & Relevé par Client</span>
            </button>
          </div>

          {canExportPrint && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleExportCSV}
                className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg border border-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                title="Exporter au format CSV"
              >
                <Download size={13} />
                <span className="hidden sm:inline">CSV</span>
              </button>
              <button
                onClick={() => handlePrint(false)}
                className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg border border-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                title="Imprimer au format page standard A4"
              >
                <FileText size={13} />
                <span className="hidden sm:inline">Page A4</span>
              </button>
              <button
                onClick={() => handlePrint(true)}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1 shadow-md shadow-amber-500/20 transition-colors cursor-pointer"
                title="Imprimer l'état sur rouleau thermique continu 80mm"
              >
                <Printer size={13} className="stroke-[2.5]" />
                <span>Rouleau 80mm</span>
              </button>
            </div>
          )}
        </div>

        {/* Global Financial Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-2 bg-slate-900 border-b border-slate-800 text-center shrink-0">
          <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Solde Départ Initial</div>
            <div className="text-xs sm:text-sm font-extrabold text-amber-300 tabular-nums">
              {formatCurrency(globalTotalInitial)}
            </div>
          </div>
          <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Total Facturé TTC</div>
            <div className="text-xs sm:text-sm font-extrabold text-blue-300 tabular-nums">
              {formatCurrency(globalTotalInvoiced)}
            </div>
          </div>
          <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Total Règlements Encaissés</div>
            <div className="text-xs sm:text-sm font-extrabold text-emerald-400 tabular-nums">
              {formatCurrency(globalTotalPaid)}
            </div>
          </div>
          <div className="p-1.5 bg-slate-950/70 rounded-lg border border-rose-900/50 bg-rose-950/20">
            <div className="text-[10px] text-rose-300 uppercase font-black">Créance Globale Dûe</div>
            <div className="text-xs sm:text-sm font-black text-rose-400 tabular-nums">
              {formatCurrency(globalTotalDue)}
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          
          {/* TAB 1: MODE GLOBAL */}
          {activeTab === 'GLOBAL' && (
            <div className="space-y-3">
              {/* Search & Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrer client, code, téléphone, ville..."
                    className="w-full bg-slate-950 text-slate-100 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
                  <button
                    onClick={() => setFilterMode('DEBTORS_ONLY')}
                    className={`px-2.5 py-1 rounded font-bold text-[11px] transition-all cursor-pointer ${
                      filterMode === 'DEBTORS_ONLY'
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Débiteurs ({debtorsCount})
                  </button>
                  <button
                    onClick={() => setFilterMode('ALL')}
                    className={`px-2.5 py-1 rounded font-bold text-[11px] transition-all cursor-pointer ${
                      filterMode === 'ALL'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Tous les clients ({clients.length})
                  </button>
                </div>
              </div>

              {/* Clients Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden shadow-inner">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-900/90 text-slate-400 font-bold border-b border-slate-800 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3">Client</th>
                        <th className="py-2.5 px-2 text-right">Solde Départ</th>
                        <th className="py-2.5 px-2 text-right">Facturé TTC</th>
                        <th className="py-2.5 px-2 text-right">Encaissé</th>
                        <th className="py-2.5 px-3 text-right">Solde Actuel Dû</th>
                        <th className="py-2.5 px-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono">
                      {filteredClientStats.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-500 font-sans">
                            Aucun client ne correspond aux critères sélectionnés.
                          </td>
                        </tr>
                      ) : (
                        filteredClientStats.map((stat) => {
                          const isDebtor = stat.totalDue > 0.001;
                          return (
                            <tr
                              key={stat.client.id}
                              className={`hover:bg-slate-800/40 transition-colors ${
                                isDebtor ? 'bg-rose-950/10' : ''
                              }`}
                            >
                              <td className="py-2.5 px-3 font-sans">
                                <div className="font-bold text-white flex items-center gap-1.5">
                                  <span>{stat.client.name}</span>
                                  {stat.client.company && (
                                    <span className="text-[10px] text-slate-400">({stat.client.company})</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 flex items-center gap-2">
                                  <span className="font-mono text-amber-400">{stat.client.code}</span>
                                  {stat.client.phone && <span>· {stat.client.phone}</span>}
                                  {stat.client.city && <span>· {stat.client.city}</span>}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <span className={stat.initialBal > 0 ? 'text-amber-400 font-bold' : 'text-slate-500'}>
                                    {formatCurrency(stat.initialBal)}
                                  </span>
                                  {canEditInitialBalance && (
                                    <button
                                      onClick={() => handleOpenEditInitialBalance(stat.client)}
                                      className="p-1 text-amber-400/80 hover:text-amber-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                                      title="Saisir / ajuster l'ancien solde (Super Admin uniquement)"
                                    >
                                      <Edit3 size={11} />
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right text-slate-300">
                                {formatCurrency(stat.totalInvoicedTTC)}
                              </td>
                              <td className="py-2.5 px-2 text-right text-emerald-400">
                                {formatCurrency(stat.totalPaidInvoices)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`px-2 py-0.5 rounded font-black text-xs ${
                                    isDebtor
                                      ? 'bg-rose-950/80 text-rose-300 border border-rose-800'
                                      : 'bg-emerald-950/60 text-emerald-400 border border-emerald-900'
                                  }`}
                                >
                                  {formatCurrency(stat.totalDue)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1 font-sans">
                                  <button
                                    onClick={() => {
                                      setSelectedClientId(stat.client.id);
                                      setActiveTab('PER_CLIENT');
                                    }}
                                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Consulter le relevé détaillé de ce client"
                                  >
                                    <span>Relevé</span>
                                    <ChevronRight size={11} />
                                  </button>
                                  {onOpenPaymentForClient && canCreatePayment && isDebtor && (
                                    <button
                                      onClick={() => {
                                        onClose();
                                        onOpenPaymentForClient(stat.client.id);
                                      }}
                                      className="px-2 py-1 bg-emerald-600/90 hover:bg-emerald-500 text-white rounded font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                                      title="Encaisser un règlement partiel ou total sur ce compte client"
                                    >
                                      <Banknote size={11} />
                                      <span>Régler</span>
                                    </button>
                                  )}
                                </div>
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

          {/* TAB 2: MODE PAR CLIENT (RELEVÉ & FICHE DE COMPTE) */}
          {activeTab === 'PER_CLIENT' && currentClient && (
            <div className="space-y-3">
              {/* Client Selector Bar (Icônes + Recherche Rapide) */}
              <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <User size={13} className="text-amber-400" />
                    <span>Sélectionner un Client :</span>
                  </label>
                  {canEditInitialBalance ? (
                    <button
                      onClick={() => handleOpenEditInitialBalance(currentClient)}
                      className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit3 size={12} />
                      <span>Saisir / Ajuster Ancien Solde</span>
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 bg-slate-900 border border-slate-800 rounded text-[10px] text-slate-400 flex items-center gap-1">
                      <Lock size={10} className="text-amber-400" />
                      <span>Ancien solde : Super Admin</span>
                    </span>
                  )}
                </div>

                <ClientIconSelector
                  clients={clients}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                  maxHeightClass="max-h-40"
                  getClientExtraInfo={(c) => {
                    const stat = clientStats.find((s) => s.client.id === c.id);
                    const due = stat?.totalDue || 0;
                    return due > 0
                      ? { badge: `Dû: ${formatCurrency(due)}`, badgeTone: 'rose' }
                      : { badge: 'Soldé', badgeTone: 'emerald' };
                  }}
                />
              </div>

              {/* Client Info Card */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-white uppercase flex items-center gap-2">
                    <span>{currentClient.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-amber-400 font-mono">
                      {currentClient.code}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 space-x-2">
                    {currentClient.company && <span>Société : <strong>{currentClient.company}</strong></span>}
                    {currentClient.phone && <span>· Tél : <strong>{currentClient.phone}</strong></span>}
                    {currentClient.city && <span>· Ville : <strong>{currentClient.city}</strong></span>}
                  </div>
                </div>

                {/* Balance Summary Box */}
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">Solde Dû par le Client</div>
                    <div className="text-base font-black text-rose-400 font-mono">
                      {formatCurrency(currentTotalDue)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Grand Livre Chronologique (Relevé de Compte) */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden shadow-inner">
                <div className="p-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                  <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                    <FileText size={14} className="text-amber-400" />
                    <span>Grand Livre & Relevé Chronologique des Opérations</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {ledgerWithBalance.length} opération(s)
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="bg-slate-900/60 text-slate-400 font-bold border-b border-slate-800 text-[10px] tracking-wider uppercase">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-2">Type / Réf</th>
                        <th className="py-2 px-3">Désignation</th>
                        <th className="py-2 px-2 text-right">Débit (+)</th>
                        <th className="py-2 px-2 text-right">Crédit (-)</th>
                        <th className="py-2 px-3 text-right">Solde Dû</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {ledgerWithBalance.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                            Aucune opération enregistrée pour ce client.
                          </td>
                        </tr>
                      ) : (
                        ledgerWithBalance.map((item, idx) => {
                          const isInitial = item.type === 'INITIAL_BALANCE';
                          const isInvoice = item.type === 'INVOICE';
                          const isPayment = item.type === 'PAYMENT';

                          return (
                            <tr
                              key={idx}
                              className={`hover:bg-slate-800/30 transition-colors ${
                                isInitial ? 'bg-amber-500/10 font-bold' : ''
                              }`}
                            >
                              <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                                {isInitial ? 'Report' : formatDateShort(item.date)}
                              </td>
                              <td className="py-2 px-2 whitespace-nowrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isInitial
                                      ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                      : isInvoice
                                      ? 'bg-blue-950 text-blue-300 border border-blue-800'
                                      : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                  }`}
                                >
                                  {item.ref}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-sans text-slate-200">
                                {item.label}
                              </td>
                              <td className="py-2 px-2 text-right font-bold text-rose-300">
                                {item.debit > 0 ? formatCurrency(item.debit) : '—'}
                              </td>
                              <td className="py-2 px-2 text-right font-bold text-emerald-400">
                                {item.credit > 0 ? formatCurrency(item.credit) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-black text-white">
                                {formatCurrency(item.balanceAfter)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="bg-slate-900 border-t-2 border-slate-700 font-bold text-xs">
                      <tr>
                        <td colSpan={3} className="py-2.5 px-3 text-white uppercase font-black font-sans">
                          TOTAL SOLDE ACTUEL DU PAR LE CLIENT :
                        </td>
                        <td className="py-2.5 px-2 text-right text-rose-300">
                          {formatCurrency(ledgerWithBalance.reduce((s, e) => s + e.debit, 0))}
                        </td>
                        <td className="py-2.5 px-2 text-right text-emerald-400">
                          {formatCurrency(ledgerWithBalance.reduce((s, e) => s + e.credit, 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right text-rose-400 font-black text-sm">
                          {formatCurrency(currentTotalDue)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Quick actions for this client (Compte global OU facture spécifique, partiel ou total) */}
              {canCreatePayment &&
                currentTotalDue > 0.005 &&
                (onOpenPaymentForClient || onOpenPaymentForInvoice) && (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-300">
                    Le client peut solder <strong className="text-emerald-300">partiellement ou en totalité</strong> son compte ({formatCurrency(currentTotalDue)}) ou une facture.
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenPaymentForClient && (
                      <button
                        onClick={() => {
                          onClose();
                          onOpenPaymentForClient(currentClient.id);
                        }}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Banknote size={14} />
                        <span>Régler Compte (Partiel / Total)</span>
                      </button>
                    )}
                    {onOpenPaymentForInvoice &&
                      currentClientInvoices.some((i) => i.status !== 'PAID' && i.status !== 'CANCELLED') && (
                      <button
                        onClick={() => {
                          const firstUnpaid = currentClientInvoices.find(
                            (i) => i.status !== 'PAID' && i.status !== 'CANCELLED'
                          );
                          if (firstUnpaid) {
                            onClose();
                            onOpenPaymentForInvoice(firstUnpaid);
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Receipt size={14} />
                        <span>Régler une Facture</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* FORMULAIRE EN BAS : CRÉATION CLIENT AVEC SOLDE DE DÉPART */}
          {(canEditClientBalance || canEditInitialBalance) && (
          <div className="mt-4 pt-3 border-t-2 border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <UserPlus size={14} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white uppercase tracking-wider">
                    Formulaire Création Client & Solde de Départ
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Ajoutez un nouveau client et définissez son solde d'ouverture / créance antérieure
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBottomClientForm(!showBottomClientForm)}
                className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
              >
                <span>{showBottomClientForm ? 'Masquer formulaire' : '+ Nouveau Client avec Solde'}</span>
                {showBottomClientForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            {clientCreatedMsg && (
              <div className="p-2.5 bg-emerald-950/90 border border-emerald-800 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <span>{clientCreatedMsg}</span>
              </div>
            )}

            {showBottomClientForm && (
              <form onSubmit={handleCreateNewClient} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5 animate-in fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Nom du Client *
                    </label>
                    <input
                      type="text"
                      required
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder="Ex: Hedi Khemakhem"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Société / Raison Sociale
                    </label>
                    <input
                      type="text"
                      value={newClientCompany}
                      onChange={(e) => setNewClientCompany(e.target.value)}
                      placeholder="Ex: Société Zitouni Distribution"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Matricule Fiscal (MF)
                  </label>
                  <input
                    type="text"
                    value={newClientMF}
                    onChange={(e) => setNewClientMF(e.target.value.toUpperCase())}
                    placeholder="Ex: 1234567/A/M/000"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Téléphone
                    </label>
                    <input
                      type="text"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      placeholder="98 123 456"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Ville
                    </label>
                    <input
                      type="text"
                      value={newClientCity}
                      onChange={(e) => setNewClientCity(e.target.value)}
                      placeholder="Sfax, Tunis, Sousse..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-sky-300 mb-1">
                    Catégorie de Prix (Tarif Client)
                  </label>
                  <select
                    value={newClientPriceCategory}
                    onChange={(e) => setNewClientPriceCategory(e.target.value)}
                    className="w-full bg-slate-900 border border-sky-500/40 rounded-lg px-2.5 py-1.5 text-xs text-white font-semibold focus:outline-none focus:border-sky-400"
                  >
                    <option value="">Tarif Standard (Catalogue)</option>
                    {priceCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* CHAMP CLÉ : SOLDE DE DÉPART (SUPER ADMIN UNIQUEMENT) */}
                {isSuperAdmin ? (
                  <div className="p-2.5 bg-amber-500/10 border border-amber-500/40 rounded-xl space-y-1">
                    <label className="block text-[11px] font-black text-amber-300">
                      Ancien Solde / Solde de Départ ({config.currency}) — Super Admin :
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={newClientInitialBalance}
                        onChange={(e) => setNewClientInitialBalance(e.target.value)}
                        placeholder="0.000"
                        className="w-full bg-slate-900 border border-amber-500/60 rounded-lg px-3 py-1.5 text-base font-black text-white font-mono text-right pr-12 focus:outline-none focus:border-amber-400"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-400">
                        {config.currency}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Cette créance antérieure sera inscrite comme point de départ dans le grand livre et s'additionnera aux factures pour former le solde global.
                    </p>
                  </div>
                ) : (
                  <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl text-[10px] text-slate-400 flex items-center gap-1.5">
                    <Lock size={12} className="text-amber-400 shrink-0" />
                    <span>La saisie de l'ancien solde est réservée exclusivement au Super Admin.</span>
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    type="submit"
                    disabled={!newClientName.trim()}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Save size={14} />
                    <span>Enregistrer Client & Solde de Départ</span>
                  </button>
                </div>
              </form>
            )}
          </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Fermer
          </button>
          {canExportPrint && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handlePrint(false)}
                className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-bold rounded-lg border border-slate-600 transition-colors cursor-pointer"
              >
                Imprimer Page A4
              </button>
              <button
                onClick={() => handlePrint(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-colors cursor-pointer"
              >
                <Printer size={14} className="stroke-[2.5]" />
                <span>Imprimer Rouleau 80mm</span>
              </button>
            </div>
          )}
        </div>

        {/* MODAL DE MODIFICATION DU SOLDE DE DÉPART (SUPER ADMIN UNIQUEMENT) */}
        {editingClient && canEditInitialBalance && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <DollarSign size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-white">Solde de Départ / Créance Antérieure</h4>
                    <p className="text-[11px] text-slate-400">{editingClient.name} ({editingClient.code})</p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingClient(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {editSuccessMsg ? (
                <div className="p-3 bg-emerald-950/80 border border-emerald-800 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} />
                  <span>{editSuccessMsg}</span>
                </div>
              ) : (
                <form onSubmit={handleSaveInitialBalance} className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-300">
                      Montant du Solde de Départ Initial (en Dinars Tunisiens DT) :
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={editingInitialBalanceValue}
                        onChange={(e) => setEditingInitialBalanceValue(e.target.value)}
                        className="w-full bg-slate-950 text-white font-mono font-bold text-lg px-3 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-amber-400 text-right pr-12"
                        placeholder="0.000"
                        autoFocus
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                        DT
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 pt-1">
                      Indiquez la dette antérieure du client avant l'utilisation du terminal. Elle s'additionnera automatiquement aux factures émises pour calculer son solde restant dû.
                    </p>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingClient(null)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20"
                    >
                      <Save size={14} />
                      <span>Enregistrer Solde</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
