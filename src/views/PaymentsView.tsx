import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Payment, PaymentMethod, Invoice } from '../types';
import {
  formatCurrency,
  formatDate,
  isToday,
  formatTimeOnly,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
  isSameLocalDate,
  formatLocalDateInputLabel,
  resolvePaymentBalances,
  resolvePaymentStatusInfo,
  getPaymentCashBreakdown,
  getPaymentReceivedCashBreakdown,
  getPaymentReturnedChangeBreakdown,
} from '../utils/formatters';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { PrintableType } from '../components/PrintReceiptModal';
import { ClientIconSelector } from '../components/ClientIconSelector';
import {
  CreditCard,
  Banknote,
  Building,
  FileCheck2,
  Plus,
  Search,
  CheckCircle2,
  Printer,
  X,
  Coins,
  History,
  Calculator,
  User,
  Calendar,
  ShieldCheck,
  UserPlus,
  DollarSign,
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Receipt,
  Save,
  Check,
  Users,
  Edit3,
  Lock,
  Trash2,
  Maximize2,
  Minimize2,
  List,
  LayoutGrid,
  Landmark,
} from 'lucide-react';

interface PaymentsViewProps {
  initialInvoiceToPay?: Invoice | null;
  onClearInitialInvoice?: () => void;
  initialClientIdToPay?: string | null;
  onClearInitialClient?: () => void;
  onOpenPrintReceipt: (data: { type: PrintableType; item: any }) => void;
  onOpenCreditsModal?: (clientId?: string) => void;
  onOpenTreasuryReport?: () => void;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  initialInvoiceToPay,
  onClearInitialInvoice,
  initialClientIdToPay,
  onClearInitialClient,
  onOpenPrintReceipt,
  onOpenCreditsModal,
  onOpenTreasuryReport,
}) => {
  const {
    payments,
    invoices,
    clients,
    recordClientPayment,
    deletePayment,
    saveClient,
    updateClientInitialBalance,
    config,
    getClientFinancialSummary,
    getCaisseFloat,
    setCaisseFloat,
    isSuperAdmin,
    lockedDepotId,
    activeDepot,
    hasFormAccess,
    hasActionAccess,
    priceCategories,
  } = useApp();

  const canCreatePayment = hasActionAccess('payments.create');
  const canCreatePaymentClient = hasActionAccess('payments.create_client');
  const canPrintPaymentReceipt = hasActionAccess('payments.print_receipt');
  const canPrintPaymentJournal = hasActionAccess('payments.print_journal');
  const canCancelPayment = isSuperAdmin || hasActionAccess('payments.cancel');
  const canViewPaymentStats =
    isSuperAdmin || (hasFormAccess('statistics') && hasActionAccess('statistics.payments_kpi'));

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMethod, setFilterMethod] = useState<string>('ALL');
  const [dateScope, setDateScope] = useState<'TODAY' | 'DATE' | 'ALL'>('TODAY');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateInputValue());
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const [showTopSummary, setShowTopSummary] = useState(true);
  const [historyViewMode, setHistoryViewMode] = useState<'cards' | 'compact'>('cards');
  const [displayLimit, setDisplayLimit] = useState(80);

  // New Payment Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [settleMode, setSettleMode] = useState<'CLIENT_GLOBAL' | 'INITIAL_BALANCE' | 'INVOICE'>('CLIENT_GLOBAL');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const payAmountInputRef = React.useRef<HTMLInputElement | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState<string>(() => getLocalDateInputValue());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [receivedCash, setReceivedCash] = useState<number>(0);
  const [receivedBilletsAmount, setReceivedBilletsAmount] = useState<number>(0);
  const [receivedMonnaieAmount, setReceivedMonnaieAmount] = useState<number>(0);
  const [returnedChangeBillets, setReturnedChangeBillets] = useState<number>(0);
  const [returnedChangeMonnaie, setReturnedChangeMonnaie] = useState<number>(0);
  const [referenceNote, setReferenceNote] = useState('');

  // Fond de Caisse inline editor state
  const [isEditingFloat, setIsEditingFloat] = useState(false);
  const [floatBilletsInput, setFloatBilletsInput] = useState<number>(0);
  const [floatMonnaieInput, setFloatMonnaieInput] = useState<number>(0);

  const snapToMultipleOf5 = (val: number) =>
    Number((Math.floor(Math.max(0, val || 0) / 5) * 5).toFixed(3));

  const isMultipleOf5 = (val: number) =>
    Math.abs((val || 0) - Math.round((val || 0) / 5) * 5) < 0.001;

  const applyChangeSplitDefault = (changeAmount: number) => {
    const safeChange = Math.max(0, Number((changeAmount || 0).toFixed(3)));
    const defBillets = snapToMultipleOf5(safeChange);
    const defMonnaie = Math.max(0, Number((safeChange - defBillets).toFixed(3)));
    setReturnedChangeBillets(defBillets);
    setReturnedChangeMonnaie(defMonnaie);
  };

  const handleUpdateReceivedCash = (val: number, currentPayAmount = payAmount) => {
    const safeVal = Math.max(0, Number((val || 0).toFixed(3)));
    const recBillets = snapToMultipleOf5(safeVal);
    const recMonnaie = Math.max(0, Number((safeVal - recBillets).toFixed(3)));
    setReceivedCash(safeVal);
    setReceivedBilletsAmount(recBillets);
    setReceivedMonnaieAmount(recMonnaie);
    const change =
      safeVal > currentPayAmount
        ? Number((safeVal - currentPayAmount).toFixed(3))
        : 0;
    applyChangeSplitDefault(change);
  };

  const applyCashSplitDefault = (amount: number) => {
    const safeAmt = Math.max(0, Number((amount || 0).toFixed(3)));
    const defaultBillets = snapToMultipleOf5(safeAmt);
    const defaultMonnaie = Math.max(0, Number((safeAmt - defaultBillets).toFixed(3)));
    setReceivedCash(safeAmt);
    setReceivedBilletsAmount(defaultBillets);
    setReceivedMonnaieAmount(defaultMonnaie);
    setReturnedChangeBillets(0);
    setReturnedChangeMonnaie(0);
  };

  // Formulaire nouveau client en bas du modal
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientCompany, setNewClientCompany] = useState('');
  const [newClientMF, setNewClientMF] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientCity, setNewClientCity] = useState('');
  const [newClientInitialBalance, setNewClientInitialBalance] = useState('0');
  const [newClientPriceCategory, setNewClientPriceCategory] = useState('');
  const [clientCreationSuccess, setClientCreationSuccess] = useState<string | null>(null);

  // Saisie / modification d'ancien solde pour un client déjà saisi (Super Admin uniquement)
  const [isEditingExistingInitBal, setIsEditingExistingInitBal] = useState(false);
  const [existingInitBalValue, setExistingInitBalValue] = useState('0');
  const [existingInitBalFeedback, setExistingInitBalFeedback] = useState<string | null>(null);

  // Selected payment view & Super Admin delete confirmation
  const [viewingPayment, setViewingPayment] = useState<Payment | null>(null);
  const [deletePaymentTarget, setDeletePaymentTarget] = useState<Payment | null>(null);
  const [deletePaymentFeedback, setDeletePaymentFeedback] = useState<string | null>(null);

  const handleConfirmDeletePayment = () => {
    if (!canCancelPayment || !deletePaymentTarget) return;
    const removed = deletePaymentTarget;
    const ok = deletePayment(removed.id);
    if (ok) {
      if (viewingPayment?.id === removed.id) {
        setViewingPayment(null);
      }
      setDeletePaymentFeedback(
        `Règlement ${removed.paymentNumber} (${formatCurrency(removed.amount)} - ${removed.clientName}) supprimé. Solde client et factures recalculés.`
      );
      setTimeout(() => setDeletePaymentFeedback(null), 5000);
    }
    setDeletePaymentTarget(null);
  };

  // Scope payments & invoices by active depot when not Super Admin
  const effectiveDepotId = lockedDepotId || activeDepot.id;
  const scopedPayments = useMemo(
    () =>
      isSuperAdmin
        ? payments
        : payments.filter((p) => !p.depotId || p.depotId === effectiveDepotId),
    [payments, isSuperAdmin, effectiveDepotId]
  );
  const scopedInvoices = useMemo(
    () =>
      isSuperAdmin
        ? invoices
        : invoices.filter((i) => !i.depotId || i.depotId === effectiveDepotId),
    [invoices, isSuperAdmin, effectiveDepotId]
  );

  // Unpaid invoices list
  const pendingInvoices = useMemo(
    () => scopedInvoices.filter((i) => i.status === 'UNPAID' || i.status === 'PARTIAL'),
    [scopedInvoices]
  );

  // Current selected client calculations (calcul direct, réactif et exact)
  const currentClient = (selectedClientId ? clients.find((c) => c.id === selectedClientId) : null) || clients[0];
  const clientSummary = currentClient ? getClientFinancialSummary(currentClient.id) : null;
  const clientInitialBal = clientSummary?.remainingInitialBal || 0;
  const clientUnpaidInvoices = clientSummary?.unpaidInvoices || [];
  const clientUnpaidInvoicesTotal = clientSummary?.unpaidInvoicesRemaining || 0;
  const soldeGlobalARegler = clientSummary?.totalDue || 0;

  const selectedInvoiceObj =
    settleMode === 'INVOICE'
      ? clientUnpaidInvoices.find((i) => i.id === selectedInvoiceId) ||
        clientUnpaidInvoices[0] ||
        null
      : null;
  const targetDebtAmount =
    settleMode === 'INVOICE'
      ? selectedInvoiceObj
        ? selectedInvoiceObj.remainingAmount
        : 0
      : settleMode === 'INITIAL_BALANCE'
      ? clientInitialBal
      : soldeGlobalARegler;

  // Trigger from outside (e.g. from Invoices view "Encaisser un règlement")
  useEffect(() => {
    if (initialInvoiceToPay) {
      if (canCreatePayment) {
        setSelectedClientId(initialInvoiceToPay.clientId);
        setSelectedInvoiceId(initialInvoiceToPay.id);
        setSettleMode('INVOICE');
        setPayAmount(initialInvoiceToPay.remainingAmount);
        setPayDate(dateScope === 'DATE' && selectedDate ? selectedDate : getLocalDateInputValue());
        applyCashSplitDefault(initialInvoiceToPay.remainingAmount);
        setPayMethod('CASH');
        setIsModalOpen(true);
      }
      if (onClearInitialInvoice) onClearInitialInvoice();
    }
  }, [initialInvoiceToPay, onClearInitialInvoice, canCreatePayment]);

  // Trigger from Credits modal ("Régler Compte (Partiel / Total)")
  useEffect(() => {
    if (initialClientIdToPay) {
      if (canCreatePayment) {
        const summary = getClientFinancialSummary(initialClientIdToPay);
        setSelectedClientId(initialClientIdToPay);
        setSettleMode('CLIENT_GLOBAL');
        setSelectedInvoiceId(summary.unpaidInvoices[0]?.id || '');
        setPayAmount(summary.totalDue);
        setPayDate(dateScope === 'DATE' && selectedDate ? selectedDate : getLocalDateInputValue());
        applyCashSplitDefault(summary.totalDue);
        setPayMethod('CASH');
        setIsModalOpen(true);
      }
      if (onClearInitialClient) onClearInitialClient();
    }
  }, [initialClientIdToPay, onClearInitialClient, canCreatePayment]);

  const openNewPaymentModal = () => {
    const firstDebtorClient =
      (currentClient && getClientFinancialSummary(currentClient.id).totalDue > 0.005
        ? currentClient
        : null) ||
      (pendingInvoices.length > 0
        ? clients.find((c) => c.id === pendingInvoices[0].clientId) || null
        : null) ||
      clients.find((c) => getClientFinancialSummary(c.id).totalDue > 0.005) ||
      clients[0];

    if (firstDebtorClient) {
      const summary = getClientFinancialSummary(firstDebtorClient.id);
      setSelectedClientId(firstDebtorClient.id);
      setSettleMode('CLIENT_GLOBAL');
      setSelectedInvoiceId(summary.unpaidInvoices[0]?.id || '');
      setPayAmount(summary.totalDue);
      applyCashSplitDefault(summary.totalDue);
    }
    setPayDate(dateScope === 'DATE' && selectedDate ? selectedDate : getLocalDateInputValue());
    setPayMethod('CASH');
    setIsModalOpen(true);
  };

  // When selected client changes
  const handleSelectClient = (clientId: string) => {
    setSelectedClientId(clientId);
    setIsEditingExistingInitBal(false);
    setExistingInitBalFeedback(null);
    const summary = getClientFinancialSummary(clientId);

    if (summary.unpaidInvoices.length > 0) {
      setSelectedInvoiceId(summary.unpaidInvoices[0].id);
      if (settleMode === 'INVOICE') {
        setPayAmount(summary.unpaidInvoices[0].remainingAmount);
        applyCashSplitDefault(summary.unpaidInvoices[0].remainingAmount);
        return;
      }
    } else {
      setSelectedInvoiceId('');
      if (settleMode === 'INVOICE') {
        setSettleMode(summary.remainingInitialBal > 0.005 ? 'INITIAL_BALANCE' : 'CLIENT_GLOBAL');
      }
    }

    if (settleMode === 'INITIAL_BALANCE') {
      if (summary.remainingInitialBal > 0.005) {
        setPayAmount(summary.remainingInitialBal);
        applyCashSplitDefault(summary.remainingInitialBal);
        return;
      }
      setSettleMode('CLIENT_GLOBAL');
    }

    setPayAmount(summary.totalDue);
    applyCashSplitDefault(summary.totalDue);
  };

  // Sauvegarder l'ancien solde d'un client déjà saisi (Super Admin uniquement)
  const handleSaveExistingClientInitialBalance = () => {
    if (!isSuperAdmin || !currentClient) return;
    const parsed = parseFloat(existingInitBalValue);
    const safeVal = isNaN(parsed) ? 0 : Math.max(0, Number(parsed.toFixed(3)));
    const oldInit = Number((currentClient.initialBalance || 0).toFixed(3));
    const delta = safeVal - oldInit;
    updateClientInitialBalance(currentClient.id, safeVal);
    if (settleMode === 'CLIENT_GLOBAL') {
      const updatedTotalDue = Math.max(0, Number((soldeGlobalARegler + delta).toFixed(3)));
      setPayAmount(updatedTotalDue);
      if (payMethod === 'CASH') applyCashSplitDefault(updatedTotalDue);
    } else if (settleMode === 'INITIAL_BALANCE') {
      const updatedInit = Math.max(0, Number((clientInitialBal + delta).toFixed(3)));
      setPayAmount(updatedInit);
      if (payMethod === 'CASH') applyCashSplitDefault(updatedInit);
    }
    setIsEditingExistingInitBal(false);
    setExistingInitBalFeedback(`Ancien solde mis à jour : ${formatCurrency(safeVal)}`);
    setTimeout(() => setExistingInitBalFeedback(null), 3000);
  };

  // When selected invoice changes, update suggested amount
  const handleSelectInvoice = (id: string) => {
    setSelectedInvoiceId(id);
    const inv = invoices.find((i) => i.id === id);
    if (inv) {
      setSelectedClientId(inv.clientId);
      setPayAmount(inv.remainingAmount);
      applyCashSplitDefault(inv.remainingAmount);
    }
  };

  // Handle client creation from bottom form
  const handleCreateNewClientWithBalance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreatePaymentClient) return;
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
    setSelectedInvoiceId('');
    setSettleMode('CLIENT_GLOBAL');
    setPayAmount(initBal);
    applyCashSplitDefault(initBal);
    setClientCreationSuccess(
      `Client "${created.name}" créé avec succès ! Solde de départ de ${formatCurrency(initBal)} enregistré et chargé.`
    );
    setNewClientName('');
    setNewClientCompany('');
    setNewClientMF('');
    setNewClientPhone('');
    setNewClientCity('');
    setNewClientInitialBalance('0');
    setNewClientPriceCategory('');

    setTimeout(() => setClientCreationSuccess(null), 4000);
  };

  // Cash change calculation (3 décimales pour les millimes TND)
  const calculatedChange =
    payMethod === 'CASH' && receivedCash > payAmount
      ? Number((receivedCash - payAmount).toFixed(3))
      : 0;

  // Net drawer movement for the current cash payment (received - returned)
  const effectiveRecBillets = snapToMultipleOf5(receivedBilletsAmount);
  const effectiveRecMonnaie = Math.max(
    0,
    Number(((receivedMonnaieAmount || 0) + Math.max(0, (receivedBilletsAmount || 0) - effectiveRecBillets)).toFixed(3))
  );
  const maxRetBilletsAllowed = snapToMultipleOf5(calculatedChange);
  const effectiveRetBillets =
    calculatedChange > 0
      ? Math.min(maxRetBilletsAllowed, snapToMultipleOf5(returnedChangeBillets))
      : 0;
  const effectiveRetMonnaie =
    calculatedChange > 0
      ? Math.max(0, Number((calculatedChange - effectiveRetBillets).toFixed(3)))
      : 0;
  const netCashBilletsDelta = Number((effectiveRecBillets - effectiveRetBillets).toFixed(3));
  const netCashMonnaieDelta = Number((effectiveRecMonnaie - effectiveRetMonnaie).toFixed(3));

  const submitPaymentWithAmount = (finalPayAmount: number) => {
    if (!canCreatePayment) return;
    const safePayAmount = Number((finalPayAmount || 0).toFixed(3));
    if (safePayAmount <= 0) return;
    if (payMethod === 'CASH' && receivedCash + 0.001 < safePayAmount) return;

    const actualChange =
      payMethod === 'CASH' && receivedCash > safePayAmount
        ? Number((receivedCash - safePayAmount).toFixed(3))
        : 0;
    const maxRetB = snapToMultipleOf5(actualChange);
    const actualRetBillets =
      actualChange > 0 ? Math.min(maxRetB, snapToMultipleOf5(returnedChangeBillets)) : 0;
    const actualRetMonnaie =
      actualChange > 0 ? Math.max(0, Number((actualChange - actualRetBillets).toFixed(3))) : 0;
    const actualNetBillets = Number((effectiveRecBillets - actualRetBillets).toFixed(3));
    const actualNetMonnaie = Number((effectiveRecMonnaie - actualRetMonnaie).toFixed(3));

    let recorded: Payment | null = null;
    const effectivePayDate = payDate || todayStr;

    if (settleMode === 'INVOICE' && selectedInvoiceObj) {
      recorded = recordClientPayment({
        clientId: selectedClientId || (currentClient ? currentClient.id : ''),
        invoiceId: selectedInvoiceObj.id,
        settleTarget: 'INVOICE',
        amount: safePayAmount,
        method: payMethod,
        date: effectivePayDate,
        referenceNote: referenceNote.trim() || undefined,
        receivedCash: payMethod === 'CASH' ? receivedCash : undefined,
        receivedBilletsAmount: payMethod === 'CASH' ? effectiveRecBillets : undefined,
        receivedMonnaieAmount: payMethod === 'CASH' ? effectiveRecMonnaie : undefined,
        returnedChange: payMethod === 'CASH' ? actualChange : undefined,
        returnedChangeBillets: payMethod === 'CASH' ? actualRetBillets : undefined,
        returnedChangeMonnaie: payMethod === 'CASH' ? actualRetMonnaie : undefined,
        cashBilletsAmount: payMethod === 'CASH' ? actualNetBillets : undefined,
        cashMonnaieAmount: payMethod === 'CASH' ? actualNetMonnaie : undefined,
      });
    } else if (settleMode === 'INITIAL_BALANCE' && currentClient) {
      recorded = recordClientPayment({
        clientId: currentClient.id,
        settleTarget: 'INITIAL_BALANCE',
        amount: safePayAmount,
        method: payMethod,
        date: effectivePayDate,
        referenceNote: referenceNote.trim() || undefined,
        receivedCash: payMethod === 'CASH' ? receivedCash : undefined,
        receivedBilletsAmount: payMethod === 'CASH' ? effectiveRecBillets : undefined,
        receivedMonnaieAmount: payMethod === 'CASH' ? effectiveRecMonnaie : undefined,
        returnedChange: payMethod === 'CASH' ? actualChange : undefined,
        returnedChangeBillets: payMethod === 'CASH' ? actualRetBillets : undefined,
        returnedChangeMonnaie: payMethod === 'CASH' ? actualRetMonnaie : undefined,
        cashBilletsAmount: payMethod === 'CASH' ? actualNetBillets : undefined,
        cashMonnaieAmount: payMethod === 'CASH' ? actualNetMonnaie : undefined,
      });
    } else if (currentClient) {
      recorded = recordClientPayment({
        clientId: currentClient.id,
        settleTarget: 'CLIENT_GLOBAL',
        amount: safePayAmount,
        method: payMethod,
        date: effectivePayDate,
        referenceNote: referenceNote.trim() || undefined,
        receivedCash: payMethod === 'CASH' ? receivedCash : undefined,
        receivedBilletsAmount: payMethod === 'CASH' ? effectiveRecBillets : undefined,
        receivedMonnaieAmount: payMethod === 'CASH' ? effectiveRecMonnaie : undefined,
        returnedChange: payMethod === 'CASH' ? actualChange : undefined,
        returnedChangeBillets: payMethod === 'CASH' ? actualRetBillets : undefined,
        returnedChangeMonnaie: payMethod === 'CASH' ? actualRetMonnaie : undefined,
        cashBilletsAmount: payMethod === 'CASH' ? actualNetBillets : undefined,
        cashMonnaieAmount: payMethod === 'CASH' ? actualNetMonnaie : undefined,
      });
    }

    setIsModalOpen(false);
    setReferenceNote('');
    if (recorded) {
      if (effectivePayDate !== todayStr) {
        setSelectedDate(effectivePayDate);
        setDateScope('DATE');
      }
      setViewingPayment(recorded);
    }
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    submitPaymentWithAmount(payAmount);
  };

  // Count calculations & filtering by date scope (Conserve tout le stock et l'historique complet)
  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();
  const todayPayments = useMemo(
    () => scopedPayments.filter((p) => isToday(p.date)),
    [scopedPayments]
  );
  const yesterdayPayments = useMemo(
    () => scopedPayments.filter((p) => isSameLocalDate(p.date, yesterdayStr)),
    [scopedPayments, yesterdayStr]
  );
  const activePayments = useMemo(
    () =>
      dateScope === 'TODAY'
        ? todayPayments
        : dateScope === 'DATE'
        ? scopedPayments.filter((p) => isSameLocalDate(p.date, selectedDate))
        : scopedPayments,
    [dateScope, todayPayments, scopedPayments, selectedDate]
  );

  const isSelectedYesterday = dateScope === 'DATE' && selectedDate === yesterdayStr;
  const isSelectedToday = dateScope === 'TODAY' || (dateScope === 'DATE' && selectedDate === todayStr);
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

  // Fond de Caisse pour la journée sélectionnée
  const activeDateKey =
    dateScope === 'TODAY' ? todayStr : dateScope === 'DATE' ? selectedDate : '';
  const caisseScopeKey = isSuperAdmin ? 'ALL' : effectiveDepotId;
  const currentCaisseFloat = activeDateKey
    ? getCaisseFloat(activeDateKey, caisseScopeKey)
    : { billets: 0, monnaie: 0 };
  const fondBillets = currentCaisseFloat.billets;
  const fondMonnaie = currentCaisseFloat.monnaie;
  const fondTotal = Number((fondBillets + fondMonnaie).toFixed(3));

  // Pour projection en temps réel dans le modal (basée sur la date saisie)
  const modalCaisseDateKey = payDate || todayStr;
  const todayFloat = getCaisseFloat(modalCaisseDateKey, caisseScopeKey);
  const todayCashPayments = scopedPayments.filter(
    (p) => isSameLocalDate(p.date, modalCaisseDateKey) && p.method === 'CASH'
  );
  const currentTodayCaisseBillets = Number(
    (
      todayFloat.billets +
      todayCashPayments.reduce((acc, p) => acc + getPaymentCashBreakdown(p).billets, 0)
    ).toFixed(3)
  );
  const currentTodayCaisseMonnaie = Number(
    (
      todayFloat.monnaie +
      todayCashPayments.reduce((acc, p) => acc + getPaymentCashBreakdown(p).monnaie, 0)
    ).toFixed(3)
  );
  const currentTodayCaisseTotal = Number(
    (currentTodayCaisseBillets + currentTodayCaisseMonnaie).toFixed(3)
  );

  const handlePrintScopedPayments = (globalOnly = false) => {
    if (!canPrintPaymentJournal || activePayments.length === 0) return;
    onOpenPrintReceipt({
      type: 'PAYMENTS_JOURNAL',
      item: {
        payments: activePayments,
        date: printDateIso,
        dateLabel: printDateLabel,
        depotName: !isSuperAdmin ? activeDepot.name : 'Tous les dépôts',
        globalOnly,
        caisseFloat:
          dateScope !== 'ALL' && (fondBillets > 0 || fondMonnaie > 0)
            ? { billets: fondBillets, monnaie: fondMonnaie }
            : undefined,
      },
    });
  };

  // Daily Tour Settlement / Caisse KPIs for the selected scope (avec défalcation Billet / Monnaie / Chèque + Fond)
  const cashPayments = activePayments.filter((p) => p.method === 'CASH');
  const totalCash = cashPayments.reduce((acc, p) => acc + p.amount, 0);
  const totalCashBillets = Number(
    cashPayments.reduce((acc, p) => acc + getPaymentCashBreakdown(p).billets, 0).toFixed(3)
  );
  const totalCashMonnaie = Number(
    cashPayments.reduce((acc, p) => acc + getPaymentCashBreakdown(p).monnaie, 0).toFixed(3)
  );

  const caisseBillets = Number((fondBillets + totalCashBillets).toFixed(3));
  const caisseMonnaie = Number((fondMonnaie + totalCashMonnaie).toFixed(3));
  const caisseCashTotal = Number((caisseBillets + caisseMonnaie).toFixed(3));

  const totalCheck = activePayments
    .filter((p) => p.method === 'CHECK')
    .reduce((acc, p) => acc + p.amount, 0);

  const totalCard = activePayments
    .filter((p) => p.method === 'CARD')
    .reduce((acc, p) => acc + p.amount, 0);

  const totalTransfer = activePayments
    .filter((p) => p.method === 'TRANSFER')
    .reduce((acc, p) => acc + p.amount, 0);

  const totalAllSettled = activePayments.reduce((acc, p) => acc + p.amount, 0);
  const caisseGlobalTotal = Number((fondTotal + totalAllSettled).toFixed(3));

  // Filtered payments (triés du plus récent au plus ancien selon la date du règlement)
  const filteredPayments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activePayments
      .filter((p) => {
        const matchesSearch =
          q === '' ||
          p.paymentNumber.toLowerCase().includes(q) ||
          p.clientName.toLowerCase().includes(q) ||
          p.invoiceNumber.toLowerCase().includes(q);

        const matchesMethod = filterMethod === 'ALL' || p.method === filterMethod;
        return matchesSearch && matchesMethod;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [activePayments, searchTerm, filterMethod]);

  useEffect(() => {
    setDisplayLimit(80);
  }, [searchTerm, filterMethod, dateScope, selectedDate, effectiveDepotId]);

  const visiblePayments = useMemo(
    () => (filteredPayments.length > displayLimit ? filteredPayments.slice(0, displayLimit) : filteredPayments),
    [filteredPayments, displayLimit]
  );

  const getMethodBadge = (m: PaymentMethod) => {
    switch (m) {
      case 'CASH':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
            <Coins size={11} /> Espèces
          </span>
        );
      case 'CARD':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800 flex items-center gap-1">
            <CreditCard size={11} /> Carte Bancaire
          </span>
        );
      case 'TRANSFER':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800 flex items-center gap-1">
            <Building size={11} /> Virement
          </span>
        );
      case 'CHECK':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1">
            <FileCheck2 size={11} /> Chèque
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={
        isHistoryExpanded
          ? 'fixed inset-0 z-40 flex flex-col min-h-0 bg-slate-950 text-slate-100'
          : 'flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100'
      }
    >
      {/* Expanded Full-Screen Header */}
      {isHistoryExpanded && (
        <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-amber-500/40 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
              <History size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>Historique Agrandi des Encaissements</span>
                <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 font-mono text-[10px] font-black">
                  {filteredPayments.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {printDateLabel} · {!isSuperAdmin ? activeDepot.name : (config.companyName || 'Ste Zitouni Frères')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsHistoryExpanded(false)}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer transition-colors"
            title="Revenir à l'affichage normal"
          >
            <Minimize2 size={14} />
            <span>Réduire</span>
          </button>
        </div>
      )}

      {/* Caisse / Tournée Settlement Strip */}
      {canViewPaymentStats && (showTopSummary ? (
        <div className="p-1.5 bg-slate-900 border-b border-slate-800 space-y-1 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 text-center">
            <div className="p-1 bg-slate-950/60 rounded border border-emerald-900/60">
              <div className="text-[9px] text-emerald-300/80 font-medium leading-tight">
                {fondTotal > 0 ? 'Solde Billets' : 'Billets (Esp.)'}
              </div>
              <div className="text-xs font-bold text-emerald-400 tabular-nums truncate leading-tight mt-0.5">
                {formatCurrency(caisseBillets)}
              </div>
            </div>
            <div className="p-1 bg-slate-950/60 rounded border border-teal-900/60">
              <div className="text-[9px] text-teal-300/80 font-medium leading-tight">
                {fondTotal > 0 ? 'Solde Monnaie' : 'Monnaie (Esp.)'}
              </div>
              <div className={`text-xs font-bold tabular-nums truncate leading-tight mt-0.5 ${caisseMonnaie < 0 ? 'text-rose-400' : 'text-teal-400'}`}>
                {formatCurrency(caisseMonnaie)}
              </div>
            </div>
            <div className="p-1 bg-slate-950/60 rounded border border-amber-900/60">
              <div className="text-[9px] text-amber-300/80 font-medium leading-tight">Chèque</div>
              <div className="text-xs font-bold text-amber-400 tabular-nums truncate leading-tight mt-0.5">
                {formatCurrency(totalCheck)}
              </div>
            </div>
            <div className="p-1 bg-slate-950/60 rounded border border-slate-800/80">
              <div className="text-[9px] text-blue-300/80 font-medium leading-tight">CB / Vir.</div>
              <div className="text-xs font-bold text-blue-400 tabular-nums truncate leading-tight mt-0.5">
                {formatCurrency(totalCard + totalTransfer)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-1 bg-slate-950/80 rounded border border-slate-700">
              <div className="text-[9px] text-slate-300 font-semibold leading-tight">
                {fondTotal > 0 ? 'Solde Caisse' : 'Total Caisse'}
              </div>
              <div className="text-xs font-black text-white tabular-nums truncate leading-tight mt-0.5">
                {formatCurrency(caisseGlobalTotal)}
              </div>
            </div>
          </div>

          {/* Fond de Caisse bar + Summary */}
          {dateScope !== 'ALL' && (
            <div className="bg-slate-950/70 rounded-lg border border-slate-800 px-2 py-1 text-[10px] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="text-slate-300 flex flex-wrap items-center gap-x-2">
                  <span>
                    Fond caisse :{' '}
                    <strong className="text-amber-300 font-mono">{formatCurrency(fondTotal)}</strong>
                    {fondTotal > 0 && (
                      <span className="text-slate-400 ml-1">
                        ({formatCurrency(fondBillets)} B + {formatCurrency(fondMonnaie)} M)
                      </span>
                    )}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span>
                    Espèces Caisse :{' '}
                    <strong className="text-emerald-400 font-mono">{formatCurrency(caisseCashTotal)}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFloatBilletsInput(fondBillets);
                      setFloatMonnaieInput(fondMonnaie);
                      setIsEditingFloat((v) => !v);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 size={10} />
                    <span>{fondTotal > 0 ? 'Modifier Fond' : 'Saisir Fond Caisse'}</span>
                  </button>
                  <span className="text-slate-400">
                    {activePayments.length} règl.
                  </span>
                </div>
              </div>

              {isEditingFloat && (
                <div className="pt-1.5 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-1.5 items-end">
                  <div>
                    <label className="block text-[9px] text-emerald-300 font-semibold mb-0.5">
                      Fond Billets (×5 {config.currency})
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setFloatBilletsInput((v) => Math.max(0, snapToMultipleOf5(v) - 5))}
                        className="px-1.5 py-1 rounded bg-slate-800 text-slate-200 font-mono font-bold border border-slate-700 cursor-pointer"
                      >
                        -5
                      </button>
                      <input
                        type="number"
                        step="5"
                        min="0"
                        value={floatBilletsInput || ''}
                        onChange={(e) => setFloatBilletsInput(Math.max(0, parseFloat(e.target.value) || 0))}
                        onBlur={() => setFloatBilletsInput((v) => snapToMultipleOf5(v))}
                        placeholder="100"
                        className="w-full bg-slate-900 border border-emerald-700/70 rounded px-2 py-1 text-xs font-bold text-emerald-300 font-mono text-right focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setFloatBilletsInput((v) => snapToMultipleOf5(v) + 5)}
                        className="px-1.5 py-1 rounded bg-slate-800 text-emerald-300 font-mono font-bold border border-slate-700 cursor-pointer"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[9px] text-teal-300 font-semibold mb-0.5">
                      Fond Monnaie ({config.currency})
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={floatMonnaieInput || ''}
                      onChange={(e) => setFloatMonnaieInput(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="5.000"
                      className="w-full bg-slate-900 border border-teal-700/70 rounded px-2 py-1 text-xs font-bold text-teal-300 font-mono text-right focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (activeDateKey) {
                          const cleanB = snapToMultipleOf5(floatBilletsInput);
                          setCaisseFloat(activeDateKey, cleanB, floatMonnaieInput, caisseScopeKey);
                        }
                        setIsEditingFloat(false);
                      }}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Check size={11} />
                      <span>Enregistrer ({formatCurrency(snapToMultipleOf5(floatBilletsInput) + floatMonnaieInput)})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingFloat(false)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {dateScope === 'ALL' && (
            <div className="flex items-center justify-between px-1 text-[10px] text-slate-400">
              <span>
                Total Espèces : <strong className="text-emerald-400 font-mono">{formatCurrency(totalCash)}</strong>
              </span>
              <span>
                {activePayments.length} règlement{activePayments.length > 1 ? 's' : ''}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-900 border-b border-slate-800 text-[10px] font-mono shrink-0 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-slate-300">
              Caisse: <strong className="text-white">{formatCurrency(caisseGlobalTotal)}</strong>
            </span>
            <span className="text-emerald-300">
              Esp.: <strong className="text-emerald-400">{formatCurrency(caisseCashTotal)}</strong>
            </span>
            {totalCheck > 0 && (
              <span className="text-amber-300">
                Chq: <strong className="text-amber-400">{formatCurrency(totalCheck)}</strong>
              </span>
            )}
          </div>
          <span className="text-amber-400 font-bold shrink-0">
            {filteredPayments.length} règl.
          </span>
        </div>
      ))}

      {/* Action Toolbar */}
      <div className="p-1.5 space-y-1.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Recherche n° reçu, client, facture..."
              className="w-full bg-slate-950 text-slate-100 pl-8 pr-6 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                title="Effacer la recherche"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {onOpenCreditsModal && (
            <button
              onClick={() => onOpenCreditsModal()}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="Consulter l'état des créances et crédits clients (global ou par client)"
            >
              <CreditCard size={14} className="text-rose-400" />
              <span className="hidden sm:inline">Crédits Clients</span>
            </button>
          )}
          {onOpenTreasuryReport && (
            <button
              onClick={onOpenTreasuryReport}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/40 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors shadow-sm cursor-pointer"
              title="État Admin Caisse & Trésorerie : contrôle (Total Facture + Global) - (Facture Non Réglée + Caisse de Jour) = Écart"
            >
              <Landmark size={14} className="text-sky-400" />
              <span className="hidden sm:inline">Trésorerie</span>
            </button>
          )}
          {canCreatePayment && (
            <button
              onClick={openNewPaymentModal}
              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span className="hidden xs:inline">Encaisser Règlement</span>
              <span className="xs:hidden">Encaisser</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryViewMode((prev) => (prev === 'cards' ? 'compact' : 'cards'))}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-bold shrink-0 transition-colors cursor-pointer ${
              historyViewMode === 'compact'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
            title={
              historyViewMode === 'compact'
                ? 'Passer à la vue cartes détaillées'
                : 'Passer à la vue liste compacte (plus d’encaissements visibles)'
            }
          >
            {historyViewMode === 'compact' ? <LayoutGrid size={14} /> : <List size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setShowTopSummary((prev) => !prev)}
            className="px-1.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg flex items-center shrink-0 transition-colors cursor-pointer"
            title={showTopSummary ? 'Masquer caisse & filtres pour agrandir l’historique' : 'Afficher caisse & filtres'}
          >
            {showTopSummary ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setIsHistoryExpanded((prev) => !prev)}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-extrabold shrink-0 transition-colors cursor-pointer shadow-sm ${
              isHistoryExpanded
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/50'
            }`}
            title={isHistoryExpanded ? 'Réduire l’historique' : 'Agrandir l’historique des encaissements en plein écran'}
          >
            {isHistoryExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden sm:inline">{isHistoryExpanded ? 'Réduire' : 'Agrandir'}</span>
          </button>
        </div>

        {showTopSummary && (
          <>
            {/* Date Scope Selector: Aujourd'hui / Hier / Date choisie / Tout l'historique */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayStr);
                    setDateScope('TODAY');
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    isSelectedToday
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Aujourd'hui ({todayPayments.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(yesterdayStr);
                    setDateScope('DATE');
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    isSelectedYesterday
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Hier ({yesterdayPayments.length})
                </button>
                <div className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border ${
                  dateScope === 'DATE' && !isSelectedToday && !isSelectedYesterday
                    ? 'bg-amber-500/20 border-amber-500'
                    : 'bg-slate-900 border-slate-700'
                }`}>
                  <Calendar size={11} className="text-amber-400 shrink-0" />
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
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    dateScope === 'ALL'
                      ? 'bg-slate-700 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tout ({scopedPayments.length})
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {canPrintPaymentJournal && (
                  <>
                    <button
                      type="button"
                      onClick={() => handlePrintScopedPayments(false)}
                      disabled={activePayments.length === 0}
                      className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1 text-[11px] font-bold shrink-0 transition-colors cursor-pointer shadow-sm"
                      title={
                        activePayments.length > 0
                          ? `Imprimer la défalcation détaillée avec clients (${activePayments.length} règlements - ${printDateLabel})`
                          : `Aucun règlement (${printDateLabel}) à imprimer`
                      }
                    >
                      <Printer size={12} />
                      <span>
                        {isSelectedToday
                          ? `Défalc. Jour (${activePayments.length})`
                          : isSelectedYesterday
                          ? `Défalc. Hier (${activePayments.length})`
                          : dateScope === 'DATE'
                          ? `Défalc. ${formatLocalDateInputLabel(selectedDate)} (${activePayments.length})`
                          : `Défalc. Tout (${activePayments.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintScopedPayments(true)}
                      disabled={activePayments.length === 0}
                      className="px-2 py-0.5 bg-emerald-950/70 hover:bg-emerald-900/80 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/40 rounded-lg flex items-center gap-1 text-[11px] font-bold shrink-0 transition-colors cursor-pointer shadow-sm"
                      title={
                        activePayments.length > 0
                          ? `Imprimer uniquement le total global défalqué du jour sans liste clients (${printDateLabel})`
                          : `Aucun règlement (${printDateLabel}) à imprimer`
                      }
                    >
                      <Printer size={12} />
                      <span>
                        {isSelectedToday
                          ? 'Global Jour'
                          : isSelectedYesterday
                          ? 'Global Hier'
                          : dateScope === 'DATE'
                          ? `Global ${formatLocalDateInputLabel(selectedDate)}`
                          : 'Global Tout'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Method filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs scrollbar-none">
              {['ALL', 'CASH', 'CARD', 'TRANSFER', 'CHECK'].map((m) => (
                <button
                  key={m}
                  onClick={() => setFilterMethod(m)}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    filterMethod === m
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'ALL'
                    ? 'Tous modes'
                    : m === 'CASH'
                    ? 'Espèces'
                    : m === 'CARD'
                    ? 'Carte CB'
                    : m === 'TRANSFER'
                    ? 'Virement'
                    : 'Chèque'}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Payments History List */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto ${
          isHistoryExpanded
            ? historyViewMode === 'compact'
              ? 'p-2.5 sm:p-3 space-y-1.5'
              : 'p-2.5 sm:p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 content-start'
            : historyViewMode === 'compact'
            ? 'p-1.5 space-y-1.5'
            : 'p-2 space-y-2'
        }`}
      >
        {deletePaymentFeedback && (
          <div className="col-span-full px-3 py-2 rounded-xl bg-emerald-950/80 border border-emerald-700/70 text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
              <span>{deletePaymentFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeletePaymentFeedback(null)}
              className="text-emerald-400 hover:text-white shrink-0 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}
        {filteredPayments.length === 0 ? (
          <div className="col-span-full text-center py-10 px-4 bg-slate-900/60 rounded-xl border border-slate-800/80 m-2">
            <Coins size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
            <p className="text-sm font-semibold text-slate-200">
              {dateScope === 'TODAY'
                ? "Aucun règlement enregistré aujourd'hui."
                : dateScope === 'DATE'
                ? `Aucun règlement enregistré le ${formatLocalDateInputLabel(selectedDate)}.`
                : 'Aucun règlement enregistré.'}
            </p>
            {dateScope !== 'ALL' && scopedPayments.length > 0 ? (
              <div className="mt-2 text-xs text-slate-400">
                <p>L'historique complet ({scopedPayments.length} règlements antérieurs) reste bien sauvegardé.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={() => setDateScope('ALL')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-lg"
                  >
                    Consulter tout l'historique
                  </button>
                  {canCreatePayment && (
                    <button
                      onClick={openNewPaymentModal}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg"
                    >
                      + Encaisser Règlement
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-1">
                Utilisez le bouton "Encaisser Règlement" pour enregistrer un paiement.
              </p>
            )}
          </div>
        ) : historyViewMode === 'compact' ? (
          visiblePayments.map((pay) => {
            const cardBalances = resolvePaymentBalances({
              payment: pay,
              clients,
              invoices,
              payments,
              currentClientTotalDue: getClientFinancialSummary(pay.clientId).totalDue,
            });
            const cardStatus = resolvePaymentStatusInfo({
              payment: pay,
              montantRestantClient: cardBalances.montantRestant,
            });
            return (
              <div
                key={pay.id}
                onClick={() => setViewingPayment(pay)}
                className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-lg px-2.5 py-2 cursor-pointer transition-all shadow-sm flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-xs text-amber-400">
                      {pay.paymentNumber}
                    </span>
                    {getMethodBadge(pay.method)}
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded font-bold border ${
                        cardStatus.isPartial
                          ? 'bg-amber-950/80 text-amber-300 border-amber-700/70'
                          : 'bg-emerald-950/80 text-emerald-300 border-emerald-700/70'
                      }`}
                    >
                      {cardStatus.shortTag}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      · {formatDate(pay.date)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs mt-0.5 min-w-0">
                    <span className="font-semibold text-white truncate">{pay.clientName}</span>
                    <span className="text-[10px] text-slate-400 font-mono truncate shrink-0">
                      Réf: {pay.invoiceNumber}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-xs sm:text-sm font-black text-emerald-400 tabular-nums">
                      +{formatCurrency(pay.amount)}
                    </div>
                    {cardStatus.isPartial && (
                      <div className="text-[9px] text-amber-300 font-mono tabular-nums">
                        Reste: {formatCurrency(cardBalances.montantRestant)}
                      </div>
                    )}
                  </div>
                  {canCancelPayment && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletePaymentTarget(pay);
                      }}
                      className="p-1.5 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/70 cursor-pointer transition-colors"
                      title="Annuler / Supprimer ce règlement"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          visiblePayments.map((pay) => {
            const cardBalances = resolvePaymentBalances({
              payment: pay,
              clients,
              invoices,
              payments,
              currentClientTotalDue: getClientFinancialSummary(pay.clientId).totalDue,
            });
            const cardStatus = resolvePaymentStatusInfo({
              payment: pay,
              montantRestantClient: cardBalances.montantRestant,
            });
            return (
            <div
              key={pay.id}
              onClick={() => setViewingPayment(pay)}
              className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-2.5 cursor-pointer transition-all shadow-sm space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-xs text-amber-400">
                      {pay.paymentNumber}
                    </span>
                    {getMethodBadge(pay.method)}
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                        cardStatus.isPartial
                          ? 'bg-amber-950/80 text-amber-300 border-amber-700/70'
                          : 'bg-emerald-950/80 text-emerald-300 border-emerald-700/70'
                      }`}
                    >
                      {cardStatus.shortTag}
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-white mt-1 truncate">
                    {pay.clientName}
                  </h4>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Réf: <span className="font-mono font-bold text-slate-300">{pay.invoiceNumber}</span> · {formatDate(pay.date)}
                  </div>
                  {cardStatus.isPartial && (
                    <div className="text-[10px] text-amber-300/90 font-mono mt-0.5">
                      {cardStatus.scope === 'INVOICE' && typeof cardStatus.invoiceAfter === 'number'
                        ? `Reste facture : ${formatCurrency(cardStatus.invoiceAfter)} · Reste compte : ${formatCurrency(cardBalances.montantRestant)}`
                        : cardStatus.scope === 'INITIAL_BALANCE' && typeof cardStatus.invoiceAfter === 'number'
                        ? `Reste ancien solde : ${formatCurrency(cardStatus.invoiceAfter)} · Reste compte : ${formatCurrency(cardBalances.montantRestant)}`
                        : `Reste compte client : ${formatCurrency(cardBalances.montantRestant)}`}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-1">
                  <div className="text-sm font-black text-emerald-400 tabular-nums">
                    +{formatCurrency(pay.amount)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Opérateur: {pay.operator}
                  </div>
                  {canCancelPayment && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletePaymentTarget(pay);
                      }}
                      className="mt-0.5 px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/70 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Annuler / Supprimer ce règlement"
                    >
                      <Trash2 size={11} />
                      <span>Supprimer</span>
                    </button>
                  )}
                </div>
              </div>

              {pay.method === 'CASH' && (() => {
                const cashSplit = getPaymentCashBreakdown(pay);
                const recSplit =
                  pay.receivedCash !== undefined ? getPaymentReceivedCashBreakdown(pay) : null;
                const retSplit =
                  pay.returnedChange && pay.returnedChange > 0
                    ? getPaymentReturnedChangeBreakdown(pay)
                    : null;
                return (
                  <div className="text-[10px] text-emerald-300/90 pt-1 border-t border-slate-800/80 space-y-0.5 font-mono">
                    <div className="flex items-center justify-between">
                      <span>
                        Net Caisse :{' '}
                        <strong>
                          {cashSplit.billets >= 0 ? '+' : ''}
                          {formatCurrency(cashSplit.billets)}
                        </strong>{' '}
                        B
                      </span>
                      <span className={cashSplit.monnaie < 0 ? 'text-amber-300' : 'text-teal-300'}>
                        <strong>
                          {cashSplit.monnaie >= 0 ? '+' : ''}
                          {formatCurrency(cashSplit.monnaie)}
                        </strong>{' '}
                        M
                      </span>
                    </div>
                    {retSplit && recSplit && (
                      <div className="flex flex-wrap items-center justify-between gap-1 text-amber-300/90 text-[9px]">
                        <span>
                          Reçu: {formatCurrency(recSplit.billets)} B
                          {recSplit.monnaie > 0 ? ` + ${formatCurrency(recSplit.monnaie)} M` : ''}
                        </span>
                        <span>
                          Rendu: {retSplit.billets > 0 ? `${formatCurrency(retSplit.billets)} B + ` : ''}
                          {formatCurrency(retSplit.monnaie)} M
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {pay.referenceNote && (
                <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/80 truncate">
                  Note: {pay.referenceNote}
                </div>
              )}
            </div>
            );
          })
        )}
        {filteredPayments.length > visiblePayments.length && (
          <div className="pt-2 pb-1 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setDisplayLimit((prev) => prev + 80)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Afficher plus ({visiblePayments.length} / {filteredPayments.length})
            </button>
            <button
              type="button"
              onClick={() => setDisplayLimit(filteredPayments.length)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold rounded-xl border border-slate-800 cursor-pointer"
            >
              Tout afficher
            </button>
          </div>
        )}
      </div>

      {/* RECORD PAYMENT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <CreditCard size={17} className="text-amber-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Saisie d'Encaissement Règlement
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* En-tête Ste Zitouni Frères de commerce */}
              <div className="p-2.5 bg-slate-950 rounded-xl border border-emerald-500/30 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-white text-xs">
                    {config.companyName || 'Ste Zitouni Frères de commerce'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    MF : <span className="text-amber-400 font-semibold">{config.companyMF || '1854487SPM000'}</span> · Tél : {config.companyPhone || '98405183 / 98231795'}
                  </div>
                </div>
                <span className="text-[9px] font-bold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800">
                  Caisse
                </span>
              </div>

              {/* Date du règlement (Saisie à date) */}
              <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                    <Calendar size={13} className="text-amber-400" />
                    <span>Date du Règlement *</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPayDate(todayStr)}
                      className={`text-[10px] px-2 py-0.5 rounded font-bold border cursor-pointer ${
                        payDate === todayStr
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      Aujourd&apos;hui
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayDate(yesterdayStr)}
                      className={`text-[10px] px-2 py-0.5 rounded font-bold border cursor-pointer ${
                        payDate === yesterdayStr
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      Hier
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value || todayStr)}
                    required
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                  />
                  {payDate !== todayStr && (
                    <span className="text-[10px] px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold shrink-0">
                      Date : {formatLocalDateInputLabel(payDate)}
                    </span>
                  )}
                </div>
              </div>

              {/* Mode Selector: Solde Global / Ancien Solde / Facture Ancienne */}
              <div className="grid grid-cols-3 bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px] gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSettleMode('CLIENT_GLOBAL');
                    setPayAmount(soldeGlobalARegler);
                    applyCashSplitDefault(soldeGlobalARegler);
                  }}
                  className={`py-1.5 px-1.5 rounded-lg font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    settleMode === 'CLIENT_GLOBAL'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users size={13} />
                  <span className="truncate">Solde Global</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettleMode('INITIAL_BALANCE');
                    setPayAmount(clientInitialBal);
                    applyCashSplitDefault(clientInitialBal);
                  }}
                  className={`py-1.5 px-1.5 rounded-lg font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    settleMode === 'INITIAL_BALANCE'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <History size={13} />
                  <span className="truncate">Ancien Solde</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettleMode('INVOICE');
                    const invTarget =
                      clientUnpaidInvoices.find((i) => i.id === selectedInvoiceId) ||
                      clientUnpaidInvoices[0];
                    if (invTarget) {
                      setSelectedInvoiceId(invTarget.id);
                      setPayAmount(invTarget.remainingAmount);
                      applyCashSplitDefault(invTarget.remainingAmount);
                    } else {
                      setPayAmount(0);
                      applyCashSplitDefault(0);
                    }
                  }}
                  className={`py-1.5 px-1.5 rounded-lg font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    settleMode === 'INVOICE'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Receipt size={13} />
                  <span className="truncate">Facture ({clientUnpaidInvoices.length})</span>
                </button>
              </div>

              {/* Client Selection */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1.5">
                  Client à régler *
                </label>
                <ClientIconSelector
                  clients={clients}
                  selectedClientId={selectedClientId || currentClient?.id || ''}
                  onSelectClient={handleSelectClient}
                  getClientExtraInfo={(c) => {
                    const sum = getClientFinancialSummary(c.id);
                    return sum.totalDue > 0
                      ? { badge: `Dû: ${formatCurrency(sum.totalDue)}`, badgeTone: 'rose' }
                      : { badge: 'Soldé', badgeTone: 'emerald' };
                  }}
                />
              </div>

              {/* GRAND BANDEAU : SOLDE GLOBAL TOTAL À RÉGLER */}
              <div className="p-3 bg-gradient-to-br from-slate-950 to-slate-900 rounded-xl border-2 border-amber-500/60 shadow-lg space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 flex items-center gap-1">
                    <DollarSign size={13} className="text-amber-400" />
                    <span>Solde Global Total à Régler</span>
                  </span>
                  <span className="text-[9px] px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 font-bold border border-amber-800">
                    Client: {currentClient?.name || '—'}
                  </span>
                </div>

                <div className="flex items-baseline justify-between pt-0.5">
                  <div className="text-2xl sm:text-3xl font-black text-white font-mono tracking-tight">
                    {formatCurrency(soldeGlobalARegler)}
                  </div>
                  {soldeGlobalARegler > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmount(soldeGlobalARegler);
                        if (payMethod === 'CASH') applyCashSplitDefault(soldeGlobalARegler);
                      }}
                      className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                      title="Copier le solde global dans le montant à régler"
                    >
                      Régler Tout
                    </button>
                  )}
                </div>

                {/* Sub-breakdown: Solde départ + Factures impayées */}
                <div className="pt-1.5 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-[10px]">
                  <div className="p-1.5 bg-slate-950/80 rounded border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-slate-400 font-medium">Ancien solde</span>
                      {isSuperAdmin && currentClient && !isEditingExistingInitBal && (
                        <button
                          type="button"
                          onClick={() => {
                            setExistingInitBalValue((currentClient.initialBalance || 0).toString());
                            setIsEditingExistingInitBal(true);
                          }}
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[9px] font-bold flex items-center gap-0.5 cursor-pointer"
                          title="Saisir ou modifier l'ancien solde (Super Admin)"
                        >
                          <Edit3 size={9} />
                          <span>{(currentClient.initialBalance || 0) > 0 ? 'Modifier' : 'Saisir'}</span>
                        </button>
                      )}
                    </div>
                    {isSuperAdmin && isEditingExistingInitBal ? (
                      <div className="flex items-center gap-1 pt-0.5">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={existingInitBalValue}
                          onChange={(e) => setExistingInitBalValue(e.target.value)}
                          className="w-full bg-slate-900 border border-amber-500/60 rounded px-1.5 py-0.5 text-xs font-mono font-bold text-white text-right focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleSaveExistingClientInitialBalance}
                          className="p-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded cursor-pointer"
                          title="Enregistrer ancien solde"
                        >
                          <Check size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingExistingInitBal(false)}
                          className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                          title="Annuler"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <span className={`font-mono font-bold block ${clientInitialBal > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                        {formatCurrency(clientInitialBal)}
                      </span>
                    )}
                    {existingInitBalFeedback && (
                      <span className="block text-[9px] text-emerald-400 font-bold">{existingInitBalFeedback}</span>
                    )}
                  </div>
                  <div className="p-1.5 bg-slate-950/80 rounded border border-slate-800">
                    <span className="text-slate-400 block font-medium">
                      Factures impayées ({clientUnpaidInvoices.length})
                    </span>
                    <span className={`font-mono font-bold ${clientUnpaidInvoicesTotal > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {formatCurrency(clientUnpaidInvoicesTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* CHOIX DE RÈGLEMENT : ANCIEN SOLDE & FACTURES ANCIENNES À SÉLECTIONNER (Partiel ou Complet) */}
              {(clientInitialBal > 0.005 || clientUnpaidInvoices.length > 0) && (
                <div className="p-3 bg-slate-950/90 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-amber-300 uppercase tracking-wide flex items-center gap-1.5">
                      <Receipt size={13} className="text-amber-400" />
                      <span>Choix à solder (Partiel ou Complet)</span>
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Cliquez sur une ligne
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {/* Option Ancien Solde (Report antérieur) */}
                    {clientInitialBal > 0.005 && (
                      <div
                        onClick={() => {
                          setSettleMode('INITIAL_BALANCE');
                          setPayAmount(clientInitialBal);
                          applyCashSplitDefault(clientInitialBal);
                        }}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                          settleMode === 'INITIAL_BALANCE'
                            ? 'bg-amber-500/15 border-amber-400 shadow-sm'
                            : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-black uppercase">
                                Ancien Solde
                              </span>
                              <span className="text-[11px] font-bold text-white truncate">
                                Créance antérieure
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-black text-amber-400 font-mono">
                              {formatCurrency(clientInitialBal)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSettleMode('INITIAL_BALANCE');
                              setPayAmount(0);
                              if (payMethod === 'CASH') applyCashSplitDefault(0);
                              setTimeout(() => payAmountInputRef.current?.focus(), 30);
                            }}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-700/50 text-[10px] font-bold cursor-pointer"
                          >
                            Solder Partiel
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSettleMode('INITIAL_BALANCE');
                              setPayAmount(clientInitialBal);
                              if (payMethod === 'CASH') applyCashSplitDefault(clientInitialBal);
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold cursor-pointer"
                          >
                            Solder Complet
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Liste des Factures Anciennes / Impayées (triées de la plus ancienne à la plus récente) */}
                    {clientUnpaidInvoices.map((inv, idx) => {
                      const isSelectedInv = settleMode === 'INVOICE' && selectedInvoiceObj?.id === inv.id;
                      const isOldest = idx === 0;
                      return (
                        <div
                          key={inv.id}
                          onClick={() => {
                            setSettleMode('INVOICE');
                            setSelectedInvoiceId(inv.id);
                            setPayAmount(inv.remainingAmount);
                            applyCashSplitDefault(inv.remainingAmount);
                          }}
                          className={`p-2.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                            isSelectedInv
                              ? 'bg-amber-500/15 border-amber-400 shadow-sm'
                              : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-xs text-white">
                                  {inv.invoiceNumber}
                                </span>
                                {isOldest && clientUnpaidInvoices.length > 1 && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold">
                                    Plus ancienne
                                  </span>
                                )}
                                <span
                                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                                    inv.status === 'PARTIAL'
                                      ? 'bg-amber-950/80 text-amber-300 border-amber-700/60'
                                      : 'bg-rose-950/80 text-rose-300 border-rose-700/60'
                                  }`}
                                >
                                  {inv.status === 'PARTIAL' ? 'Partielle' : 'Impayée'}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                {formatDate(inv.date)} · TTC : {formatCurrency(inv.totalTTC)}
                                {inv.paidAmount > 0 && ` · Payé : ${formatCurrency(inv.paidAmount)}`}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[9px] text-slate-400">Reste dû</div>
                              <div className="text-xs font-black text-rose-400 font-mono">
                                {formatCurrency(inv.remainingAmount)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSettleMode('INVOICE');
                                setSelectedInvoiceId(inv.id);
                                setPayAmount(0);
                                if (payMethod === 'CASH') applyCashSplitDefault(0);
                                setTimeout(() => payAmountInputRef.current?.focus(), 30);
                              }}
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-700/50 text-[10px] font-bold cursor-pointer"
                            >
                              Solder Partiel
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSettleMode('INVOICE');
                                setSelectedInvoiceId(inv.id);
                                setPayAmount(inv.remainingAmount);
                                if (payMethod === 'CASH') applyCashSplitDefault(inv.remainingAmount);
                              }}
                              className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold cursor-pointer"
                            >
                              Solder Complet
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Option Solde Global Complet (Tout cumuler) */}
                    {(clientInitialBal > 0.005 || clientUnpaidInvoices.length > 1) && soldeGlobalARegler > 0.005 && (
                      <div
                        onClick={() => {
                          setSettleMode('CLIENT_GLOBAL');
                          setPayAmount(soldeGlobalARegler);
                          applyCashSplitDefault(soldeGlobalARegler);
                        }}
                        className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          settleMode === 'CLIENT_GLOBAL'
                            ? 'bg-emerald-500/15 border-emerald-400 shadow-sm'
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-emerald-300">
                          Tout le compte (Global cumulé)
                        </div>
                        <div className="text-xs font-black text-white font-mono">
                          {formatCurrency(soldeGlobalARegler)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Saisie libre du Montant à Régler (Partiel ou Total) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-bold text-white flex items-center gap-1">
                    <span>Montant à Régler ({config.currency}) *</span>
                    <span className="text-[10px] text-amber-400 font-normal">
                      {settleMode === 'INITIAL_BALANCE'
                        ? '(Ancien solde)'
                        : settleMode === 'INVOICE' && selectedInvoiceObj
                        ? `(${selectedInvoiceObj.invoiceNumber})`
                        : '(Solde global)'}
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmount(0);
                        if (payMethod === 'CASH') applyCashSplitDefault(0);
                        setTimeout(() => payAmountInputRef.current?.focus(), 30);
                      }}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold border border-sky-700/50 cursor-pointer"
                      title="Vider pour saisir un montant partiel"
                    >
                      Partiel
                    </button>
                    {targetDebtAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayAmount(targetDebtAmount);
                          if (payMethod === 'CASH') applyCashSplitDefault(targetDebtAmount);
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 font-bold cursor-pointer"
                      >
                        Complet : {formatCurrency(targetDebtAmount)}
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <input
                    ref={payAmountInputRef}
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={payAmount || ''}
                    onChange={(e) => {
                      const val = Math.max(0, parseFloat(e.target.value) || 0);
                      setPayAmount(val);
                      if (payMethod === 'CASH') applyCashSplitDefault(val);
                    }}
                    placeholder="Saisir montant partiel ou complet..."
                    className="w-full bg-slate-950 border-2 border-emerald-500/60 rounded-xl px-3 py-2.5 text-lg font-black text-emerald-400 font-mono focus:outline-none focus:border-emerald-400 pr-12 text-right"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono font-bold">
                    {config.currency}
                  </span>
                </div>

                {/* Raccourcis partiels & montants rapides */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] text-slate-400 font-medium mr-0.5">Raccourcis :</span>
                  {targetDebtAmount > 1 && [0.25, 0.5].map((ratio) => {
                    const partVal = Number((targetDebtAmount * ratio).toFixed(3));
                    if (partVal <= 0 || partVal >= targetDebtAmount) return null;
                    return (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => {
                          setPayAmount(partVal);
                          if (payMethod === 'CASH') applyCashSplitDefault(partVal);
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-sky-950/80 hover:bg-sky-900 text-sky-300 font-mono font-bold border border-sky-700/60 transition-colors cursor-pointer"
                      >
                        {Math.round(ratio * 100)}%
                      </button>
                    );
                  })}
                  {[10, 20, 50, 100, 200, 300, 400, 500]
                    .filter((val) => targetDebtAmount <= 0 || val < targetDebtAmount)
                    .map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setPayAmount(val);
                        if (payMethod === 'CASH') applyCashSplitDefault(val);
                      }}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono font-semibold transition-colors cursor-pointer"
                    >
                      {val} DT
                    </button>
                  ))}
                  {targetDebtAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmount(targetDebtAmount);
                        if (payMethod === 'CASH') applyCashSplitDefault(targetDebtAmount);
                      }}
                      className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-mono font-bold border border-amber-500/40 transition-colors cursor-pointer"
                    >
                      Tout Régler ({formatCurrency(targetDebtAmount)})
                    </button>
                  )}
                </div>

                {/* Aperçu en temps réel : Règlement Partiel vs Soldé + Reste après règlement */}
                {payAmount > 0 && (() => {
                  const isInvoiceMode = settleMode === 'INVOICE' && Boolean(selectedInvoiceObj);
                  const isInitBalMode = settleMode === 'INITIAL_BALANCE';
                  const invBefore = selectedInvoiceObj ? selectedInvoiceObj.remainingAmount : 0;
                  const invAfter = Math.max(0, Number((invBefore - payAmount).toFixed(3)));
                  const initAfter = Math.max(0, Number((clientInitialBal - payAmount).toFixed(3)));
                  const globalAfter = Math.max(0, Number((soldeGlobalARegler - payAmount).toFixed(3)));
                  const isExceedingInvoice = isInvoiceMode && payAmount > invBefore + 0.005;
                  const isExceedingInitBal = isInitBalMode && clientInitialBal > 0 && payAmount > clientInitialBal + 0.005;
                  const isExceedingGlobal = soldeGlobalARegler > 0 && payAmount > soldeGlobalARegler + 0.005;
                  const isPartialPreview = targetDebtAmount > 0 && payAmount + 0.005 < targetDebtAmount;
                  const isFullPreview = targetDebtAmount > 0 && Math.abs(payAmount - targetDebtAmount) <= 0.005;

                  return (
                    <div className={`p-2 rounded-lg border text-[10px] space-y-1 ${
                      isExceedingInvoice || isExceedingInitBal || isExceedingGlobal
                        ? 'bg-rose-950/40 border-rose-500/50 text-rose-200'
                        : isPartialPreview
                        ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                        : 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                    }`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black uppercase tracking-wider">
                          {isExceedingGlobal
                            ? 'DÉPASSEMENT SOLDE DÛ'
                            : isExceedingInvoice
                            ? 'DÉPASSE RESTE FACTURE'
                            : isExceedingInitBal
                            ? 'DÉPASSE ANCIEN SOLDE'
                            : isPartialPreview
                            ? isInvoiceMode
                              ? 'RÈGLEMENT PARTIEL FACTURE'
                              : isInitBalMode
                              ? 'RÈGLEMENT PARTIEL ANCIEN SOLDE'
                              : 'RÈGLEMENT PARTIEL COMPTE'
                            : isFullPreview
                            ? isInvoiceMode
                              ? 'FACTURE INTÉGRALEMENT SOLDÉE'
                              : isInitBalMode
                              ? 'ANCIEN SOLDE SOLDÉ'
                              : 'COMPTE CLIENT SOLDÉ'
                            : 'AVANCE / RÈGLEMENT LIBRE'}
                        </span>
                        {isPartialPreview && (
                          <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Partiel
                          </span>
                        )}
                      </div>

                      {isInitBalMode && (
                        <div className="flex items-center justify-between font-mono">
                          <span>Reste Ancien Solde :</span>
                          <span className="font-bold">
                            {formatCurrency(clientInitialBal)} → {formatCurrency(initAfter)}
                          </span>
                        </div>
                      )}

                      {isInvoiceMode && selectedInvoiceObj && (
                        <div className="flex items-center justify-between font-mono">
                          <span>Reste facture ({selectedInvoiceObj.invoiceNumber}) :</span>
                          <span className="font-bold">
                            {formatCurrency(invBefore)} → {formatCurrency(invAfter)}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between font-mono">
                        <span>Reste compte global client :</span>
                        <span className="font-bold">
                          {formatCurrency(soldeGlobalARegler)} → {formatCurrency(globalAfter)}
                        </span>
                      </div>

                      {isExceedingInitBal && (
                        <div className="pt-1 border-t border-rose-500/30 flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[9px] text-rose-300">
                            L'excédent ({formatCurrency(payAmount - clientInitialBal)}) sera imputé sur les factures.
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPayAmount(clientInitialBal);
                                if (payMethod === 'CASH') applyCashSplitDefault(clientInitialBal);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold cursor-pointer"
                            >
                              Limiter à {formatCurrency(clientInitialBal)}
                            </button>
                            {!isExceedingGlobal && (
                              <button
                                type="button"
                                onClick={() => setSettleMode('CLIENT_GLOBAL')}
                                className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold cursor-pointer"
                              >
                                Passer en Compte Global
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {isExceedingInvoice && selectedInvoiceObj && (
                        <div className="pt-1 border-t border-rose-500/30 flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[9px] text-rose-300">
                            L'excédent ({formatCurrency(payAmount - invBefore)}) sera imputé sur les autres dettes du client.
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPayAmount(invBefore);
                                if (payMethod === 'CASH') applyCashSplitDefault(invBefore);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold cursor-pointer"
                            >
                              Limiter à {formatCurrency(invBefore)}
                            </button>
                            {!isExceedingGlobal && (
                              <button
                                type="button"
                                onClick={() => setSettleMode('CLIENT_GLOBAL')}
                                className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold cursor-pointer"
                              >
                                Passer en Compte Global
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {isExceedingGlobal && (
                        <div className="pt-1 border-t border-rose-500/30 flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[9px] text-rose-300">
                            Astuce : pour rendre la monnaie sur un billet supérieur, saisissez {formatCurrency(soldeGlobalARegler)} ici et le billet remis plus bas.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPayAmount(soldeGlobalARegler);
                              if (payMethod === 'CASH') applyCashSplitDefault(soldeGlobalARegler);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold shrink-0 cursor-pointer"
                          >
                            Ajuster à {formatCurrency(soldeGlobalARegler)}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Mode de Règlement */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1.5">
                  Mode de Règlement
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('CASH');
                      applyCashSplitDefault(payAmount);
                    }}
                    className={`py-2 px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      payMethod === 'CASH'
                        ? 'bg-emerald-950 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Coins size={14} />
                    <span>Espèces</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('CARD')}
                    className={`py-2 px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      payMethod === 'CARD'
                        ? 'bg-blue-950 border-blue-500 text-blue-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <CreditCard size={14} />
                    <span>Carte Bancaire</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('TRANSFER')}
                    className={`py-2 px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      payMethod === 'TRANSFER'
                        ? 'bg-purple-950 border-purple-500 text-purple-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Building size={14} />
                    <span>Virement</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('CHECK')}
                    className={`py-2 px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      payMethod === 'CHECK'
                        ? 'bg-amber-950 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <FileCheck2 size={14} />
                    <span>Chèque</span>
                  </button>
                </div>
              </div>

              {/* Flux Espèces Unifié : Somme Remise (Billets ×5 + Monnaie) -> Rendu Client (Billets ×5 + Monnaie) -> Net Caisse */}
              {payMethod === 'CASH' && (() => {
                const maxRetBillets = snapToMultipleOf5(calculatedChange);
                const autoRetMonnaie = Math.max(0, Number((calculatedChange - maxRetBillets).toFixed(3)));
                const projectedBillets = Number((currentTodayCaisseBillets + netCashBilletsDelta).toFixed(3));
                const projectedMonnaie = Number((currentTodayCaisseMonnaie + netCashMonnaieDelta).toFixed(3));
                const projectedTotal = Number((projectedBillets + projectedMonnaie).toFixed(3));

                return (
                <div className="space-y-3">
                  {/* 1. Somme remise par le client + Détail Billets ×5 & Monnaie */}
                  <div className="p-3 bg-slate-950 rounded-xl border border-emerald-800/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                        <Calculator size={14} />
                        <span>Espèces Remises par le Client</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateReceivedCash(receivedCash)}
                          className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold border border-slate-700 cursor-pointer"
                          title="Répartir automatiquement (Billets multiples de 5 + Monnaie)"
                        >
                          Auto (×5)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReceivedBilletsAmount(0);
                            setReceivedMonnaieAmount(Number((receivedCash || 0).toFixed(3)));
                          }}
                          className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-teal-300 font-semibold border border-slate-700 cursor-pointer"
                        >
                          100% Monnaie
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-300 font-semibold mb-1">
                        Somme Remise par le client ({config.currency}) :
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min={payAmount}
                        value={receivedCash || ''}
                        onChange={(e) => handleUpdateReceivedCash(parseFloat(e.target.value) || 0)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-base font-black text-white font-mono text-right focus:outline-none focus:border-emerald-400"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {Array.from(new Set([
                          payAmount,
                          Math.ceil(payAmount / 5) * 5 || 5,
                          Math.ceil(payAmount / 10) * 10 || 10,
                          Math.ceil(payAmount / 20) * 20 || 20,
                          50,
                          100,
                          200,
                        ]))
                          .filter((val) => val >= payAmount)
                          .slice(0, 6)
                          .map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => handleUpdateReceivedCash(val)}
                              className={`text-[10px] px-2 py-0.5 rounded font-mono cursor-pointer border ${
                                Math.abs(receivedCash - val) < 0.001
                                  ? 'bg-emerald-600 text-white border-emerald-400 font-bold'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                              }`}
                            >
                              {val} {config.currency}
                            </button>
                          ))}
                      </div>
                    </div>

                    {receivedCash + 0.001 < payAmount && (
                      <div className="p-2 rounded-lg bg-amber-950/50 border border-amber-500/50 text-[10px] text-amber-200 space-y-1.5">
                        <div>
                          Somme remise (<strong>{formatCurrency(receivedCash)}</strong>) inférieure au montant à régler (<strong>{formatCurrency(payAmount)}</strong>).
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {receivedCash > 0 && (
                            <button
                              type="button"
                              onClick={() => setPayAmount(receivedCash)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                            >
                              Encaisser {formatCurrency(receivedCash)} en Partiel
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleUpdateReceivedCash(payAmount)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold border border-amber-500/40 cursor-pointer"
                          >
                            Compléter remise à {formatCurrency(payAmount)}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                      <div>
                        <label className="block text-[10px] text-emerald-300 font-semibold mb-1">
                          Billets remis (×5 {config.currency})
                        </label>
                        <input
                          type="number"
                          step="5"
                          min="0"
                          value={receivedBilletsAmount || ''}
                          onChange={(e) => {
                            const raw = Math.max(0, parseFloat(e.target.value) || 0);
                            setReceivedBilletsAmount(raw);
                            if (isMultipleOf5(raw)) {
                              if (raw > receivedCash) {
                                setReceivedCash(raw);
                                setReceivedMonnaieAmount(0);
                                applyChangeSplitDefault(raw > payAmount ? raw - payAmount : 0);
                              } else {
                                setReceivedMonnaieAmount(Math.max(0, Number((receivedCash - raw).toFixed(3))));
                              }
                            }
                          }}
                          onBlur={() => {
                            const snapped = snapToMultipleOf5(receivedBilletsAmount);
                            setReceivedBilletsAmount(snapped);
                            if (snapped > receivedCash) {
                              setReceivedCash(snapped);
                              setReceivedMonnaieAmount(0);
                              applyChangeSplitDefault(snapped > payAmount ? snapped - payAmount : 0);
                            } else {
                              setReceivedMonnaieAmount(Math.max(0, Number((receivedCash - snapped).toFixed(3))));
                            }
                          }}
                          placeholder="0 (mult. 5)"
                          className="w-full bg-slate-900 border border-emerald-700/70 rounded-lg px-2.5 py-1 text-sm font-bold text-emerald-300 font-mono text-right focus:outline-none focus:border-emerald-400"
                        />
                        <div className="flex items-center justify-end gap-1 mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const next = Math.max(0, snapToMultipleOf5(receivedBilletsAmount) - 5);
                              setReceivedBilletsAmount(next);
                              setReceivedMonnaieAmount(Math.max(0, Number((receivedCash - next).toFixed(3))));
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono font-bold border border-slate-700 cursor-pointer"
                          >
                            -5
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = snapToMultipleOf5(receivedBilletsAmount) + 5;
                              setReceivedBilletsAmount(next);
                              if (next > receivedCash) {
                                setReceivedCash(next);
                                setReceivedMonnaieAmount(0);
                                applyChangeSplitDefault(next > payAmount ? next - payAmount : 0);
                              } else {
                                setReceivedMonnaieAmount(Math.max(0, Number((receivedCash - next).toFixed(3))));
                              }
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-mono font-bold border border-slate-700 cursor-pointer"
                          >
                            +5
                          </button>
                        </div>
                        {effectiveRecBillets > 0 && receivedMonnaieAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setReceivedCash(effectiveRecBillets);
                              setReceivedMonnaieAmount(0);
                              applyChangeSplitDefault(
                                effectiveRecBillets > payAmount ? effectiveRecBillets - payAmount : 0
                              );
                            }}
                            className="mt-1 w-full text-[9px] text-right text-emerald-300 hover:underline font-semibold cursor-pointer"
                          >
                            Total remis = {formatCurrency(effectiveRecBillets)} (0 Monnaie)
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="block text-[10px] text-teal-300 font-semibold mb-1">
                          Monnaie remise ({config.currency})
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={receivedMonnaieAmount || ''}
                          onChange={(e) => {
                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                            setReceivedMonnaieAmount(val);
                            const newRec = Number((snapToMultipleOf5(receivedBilletsAmount) + val).toFixed(3));
                            setReceivedCash(newRec);
                            applyChangeSplitDefault(newRec > payAmount ? newRec - payAmount : 0);
                          }}
                          placeholder="0.000"
                          className="w-full bg-slate-900 border border-teal-700/70 rounded-lg px-2.5 py-1 text-sm font-bold text-teal-300 font-mono text-right focus:outline-none focus:border-teal-400"
                        />
                        <div className="text-[9px] text-slate-400 mt-1 text-right">
                          Billets toujours en multiples de 5
                        </div>
                      </div>
                    </div>

                    {!isMultipleOf5(receivedBilletsAmount) && (
                      <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-[10px] text-rose-300">
                        <span>Billets doit être un multiple de 5 (ex: {snapToMultipleOf5(receivedBilletsAmount)})</span>
                        <button
                          type="button"
                          onClick={() => {
                            const snapped = snapToMultipleOf5(receivedBilletsAmount);
                            setReceivedBilletsAmount(snapped);
                            setReceivedMonnaieAmount(Math.max(0, Number((receivedCash - snapped).toFixed(3))));
                          }}
                          className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold shrink-0 cursor-pointer"
                        >
                          Corriger
                        </button>
                      </div>
                    )}

                    {/* 2. Montant à rendre au client (Billet ×5 & Monnaie) */}
                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-semibold">Montant à rendre au client :</span>
                      <span className="text-base font-extrabold text-amber-400 font-mono">
                        {formatCurrency(calculatedChange)}
                      </span>
                    </div>

                    {calculatedChange > 0 && (
                      <div className="p-2.5 rounded-lg bg-slate-900/90 border border-amber-500/40 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold text-amber-300">
                            Détail du Rendu Client (Billet ×5 & Monnaie)
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {maxRetBillets >= 5 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReturnedChangeBillets(maxRetBillets);
                                  setReturnedChangeMonnaie(autoRetMonnaie);
                                }}
                                className={`text-[10px] px-2 py-0.5 rounded font-bold border cursor-pointer ${
                                  Math.abs(returnedChangeBillets - maxRetBillets) < 0.001
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-slate-800 text-amber-300 border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                {maxRetBillets} Billet{maxRetBillets > 5 ? 's' : ''} + {autoRetMonnaie} Monnaie
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setReturnedChangeBillets(0);
                                setReturnedChangeMonnaie(calculatedChange);
                              }}
                              className={`text-[10px] px-2 py-0.5 rounded font-bold border cursor-pointer ${
                                returnedChangeBillets === 0
                                  ? 'bg-teal-500 text-slate-950 border-teal-400'
                                  : 'bg-slate-800 text-teal-300 border-slate-700 hover:bg-slate-700'
                              }`}
                            >
                              Tout Monnaie ({formatCurrency(calculatedChange)})
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-emerald-300 font-semibold mb-1">
                              Billets à rendre (×5)
                            </label>
                            <input
                              type="number"
                              step="5"
                              min="0"
                              max={maxRetBillets}
                              value={returnedChangeBillets || ''}
                              onChange={(e) => {
                                const raw = Math.max(0, parseFloat(e.target.value) || 0);
                                setReturnedChangeBillets(raw);
                                if (isMultipleOf5(raw) && raw <= maxRetBillets) {
                                  setReturnedChangeMonnaie(
                                    Math.max(0, Number((calculatedChange - raw).toFixed(3)))
                                  );
                                }
                              }}
                              onBlur={() => {
                                const snapped = Math.min(maxRetBillets, snapToMultipleOf5(returnedChangeBillets));
                                setReturnedChangeBillets(snapped);
                                setReturnedChangeMonnaie(
                                  Math.max(0, Number((calculatedChange - snapped).toFixed(3)))
                                );
                              }}
                              placeholder="0 (mult. 5)"
                              className="w-full bg-slate-950 border border-emerald-700/70 rounded-lg px-2.5 py-1 text-sm font-bold text-emerald-300 font-mono text-right focus:outline-none focus:border-emerald-400"
                            />
                            <div className="flex items-center justify-end gap-1 mt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = Math.max(0, snapToMultipleOf5(returnedChangeBillets) - 5);
                                  setReturnedChangeBillets(next);
                                  setReturnedChangeMonnaie(
                                    Math.max(0, Number((calculatedChange - next).toFixed(3)))
                                  );
                                }}
                                className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono font-bold border border-slate-700 cursor-pointer"
                              >
                                -5
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = Math.min(
                                    maxRetBillets,
                                    snapToMultipleOf5(returnedChangeBillets) + 5
                                  );
                                  setReturnedChangeBillets(next);
                                  setReturnedChangeMonnaie(
                                    Math.max(0, Number((calculatedChange - next).toFixed(3)))
                                  );
                                }}
                                className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-mono font-bold border border-slate-700 cursor-pointer"
                              >
                                +5
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="block text-[10px] text-teal-300 font-semibold mb-1">
                              Monnaie à rendre ({config.currency})
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              max={calculatedChange}
                              value={returnedChangeMonnaie || ''}
                              onChange={(e) => {
                                const raw = Math.min(calculatedChange, Math.max(0, parseFloat(e.target.value) || 0));
                                setReturnedChangeMonnaie(raw);
                                const rem = Number((calculatedChange - raw).toFixed(3));
                                if (isMultipleOf5(rem)) {
                                  setReturnedChangeBillets(rem);
                                }
                              }}
                              onBlur={() => {
                                const snappedB = Math.min(
                                  maxRetBillets,
                                  snapToMultipleOf5(calculatedChange - returnedChangeMonnaie)
                                );
                                setReturnedChangeBillets(snappedB);
                                setReturnedChangeMonnaie(
                                  Math.max(0, Number((calculatedChange - snappedB).toFixed(3)))
                                );
                              }}
                              placeholder="0.000"
                              className="w-full bg-slate-950 border border-teal-700/70 rounded-lg px-2.5 py-1 text-sm font-bold text-teal-300 font-mono text-right focus:outline-none focus:border-teal-400"
                            />
                            <div className="text-[9px] text-slate-400 mt-1 text-right font-mono">
                              Total : {formatCurrency(returnedChangeBillets + returnedChangeMonnaie)}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. Impact Net Caisse & Solde Caisse Projeté */}
                    <div className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1 text-[10px] font-mono">
                      <div className="flex items-center justify-between text-slate-300 font-sans font-bold">
                        <span>Impact Net en Caisse (Reçu − Rendu) :</span>
                        <span className="font-mono text-white">+{formatCurrency(payAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-emerald-300">
                          Billets : {netCashBilletsDelta >= 0 ? '+' : ''}
                          {formatCurrency(netCashBilletsDelta)}
                        </span>
                        <span className={netCashMonnaieDelta < 0 ? 'text-amber-300' : 'text-teal-300'}>
                          Monnaie : {netCashMonnaieDelta >= 0 ? '+' : ''}
                          {formatCurrency(netCashMonnaieDelta)}
                        </span>
                      </div>
                      {(currentTodayCaisseTotal > 0 || netCashBilletsDelta !== 0 || netCashMonnaieDelta !== 0) && (
                        <div className="pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-1 text-slate-200">
                          <span className="font-sans text-slate-400">Solde Espèces Caisse après :</span>
                          <span className="font-bold">
                            <span className="text-emerald-400">{formatCurrency(projectedBillets)} B</span>
                            {' + '}
                            <span className={projectedMonnaie < 0 ? 'text-rose-400' : 'text-teal-400'}>
                              {formatCurrency(projectedMonnaie)} M
                            </span>
                            {' = '}
                            <span className="text-white">{formatCurrency(projectedTotal)}</span>
                          </span>
                        </div>
                      )}
                      {projectedMonnaie < 0 && (
                        <div className="text-[9px] text-rose-300 font-sans">
                          Attention : monnaie insuffisante en caisse ({formatCurrency(currentTodayCaisseMonnaie)} dispo).
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* Reference / Memo */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Référence / Note d'encaissement
                </label>
                <input
                  type="text"
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                  placeholder={
                    payMethod === 'CARD'
                      ? 'N° transaction TPE / Auth'
                      : payMethod === 'CHECK'
                      ? 'N° chèque / Banque'
                      : 'Remarque éventuelle'
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Alerte + Action directe en bas si Somme Remise < Montant à Régler */}
              {payMethod === 'CASH' && receivedCash > 0 && receivedCash + 0.001 < payAmount && (
                <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/60 space-y-2 text-[11px] text-amber-200">
                  <div>
                    Vous avez saisi <strong>{formatCurrency(receivedCash)}</strong> en espèces remises alors que le montant à régler est de <strong>{formatCurrency(payAmount)}</strong>.
                  </div>
                  <button
                    type="button"
                    onClick={() => submitPaymentWithAmount(receivedCash)}
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <CheckCircle2 size={15} />
                    <span>
                      Encaisser {formatCurrency(receivedCash)} en Règlement Partiel
                      {targetDebtAmount > receivedCash
                        ? ` (Reste : ${formatCurrency(targetDebtAmount - receivedCash)})`
                        : ''}
                    </span>
                  </button>
                </div>
              )}

              {/* Confirmation Actions */}
              <div className="pt-1 flex justify-between gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={handleSubmitPayment}
                  disabled={
                    payAmount <= 0 || (payMethod === 'CASH' && receivedCash + 0.001 < payAmount)
                  }
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-40 flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {targetDebtAmount > 0 && payAmount > 0 && payAmount + 0.005 < targetDebtAmount
                      ? `Confirmer Partiel (${formatCurrency(payAmount)})`
                      : `Confirmer Règlement (${formatCurrency(payAmount)})`}
                  </span>
                </button>
              </div>

              {/* EN BAS : FORMULAIRE CLIENT POUR LA CRÉATION AINSI QUE LE SOLDE */}
              {canCreatePaymentClient && (
              <div className="mt-4 pt-3 border-t-2 border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-amber-500/20 text-amber-400 flex items-center justify-center">
                      <UserPlus size={14} />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-white uppercase tracking-wider">
                        Création Nouveau Client & Solde de Départ
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Ajoutez directement un client ici avec son solde antérieur pour régler
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewClientForm(!showNewClientForm)}
                    className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>{showNewClientForm ? 'Masquer formulaire' : '+ Ouvrir formulaire'}</span>
                    {showNewClientForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                {clientCreationSuccess && (
                  <div className="p-2.5 bg-emerald-950/90 border border-emerald-800 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>{clientCreationSuccess}</span>
                  </div>
                )}

                {showNewClientForm && (
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5 animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          Nom du Client *
                        </label>
                        <input
                          type="text"
                          value={newClientName}
                          onChange={(e) => setNewClientName(e.target.value)}
                          placeholder="Ex: Mohamed Ben Salah"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Société / Enseigne
                        </label>
                        <input
                          type="text"
                          value={newClientCompany}
                          onChange={(e) => setNewClientCompany(e.target.value)}
                          placeholder="Ex: Ste Quincaillerie Centrale"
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
                          Ancien Solde / Créance Antérieure du Client ({config.currency}) — Super Admin :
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
                          Indiquez l'ancienne créance du client. Elle sera enregistrée comme solde global à régler.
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
                        type="button"
                        onClick={handleCreateNewClientWithBalance}
                        disabled={!newClientName.trim()}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        <Save size={14} />
                        <span>Enregistrer Client & Charger son Solde</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW PAYMENT RECEIPT MODAL */}
      {viewingPayment && (() => {
        const viewingBalances = resolvePaymentBalances({
          payment: viewingPayment,
          clients,
          invoices,
          payments,
          currentClientTotalDue: getClientFinancialSummary(viewingPayment.clientId).totalDue,
        });
        const viewingStatus = resolvePaymentStatusInfo({
          payment: viewingPayment,
          montantRestantClient: viewingBalances.montantRestant,
        });
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <span className="font-mono text-xs font-bold text-emerald-400">
                Reçu {viewingPayment.paymentNumber}
              </span>
              <button
                onClick={() => setViewingPayment(null)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              {/* En-tête officiel Ste Zitouni Frères de commerce */}
              <div className="p-3 bg-slate-950 rounded-xl border border-emerald-500/30 text-center space-y-0.5">
                <div className="font-black text-amber-400 text-xs uppercase tracking-wide">
                  {config.companyName || 'Ste Zitouni Frères de commerce'}
                </div>
                <div className="text-[11px] font-mono text-slate-200">
                  MF : <span className="text-amber-300 font-bold">{config.companyMF || '1854487SPM000'}</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Tél : <span className="text-slate-300">{config.companyPhone || '98405183 / 98231795'}</span>
                </div>
              </div>

              <div className="text-center py-1">
                <div className="w-10 h-10 rounded-full bg-emerald-950 border border-emerald-500 text-emerald-400 flex items-center justify-center mx-auto mb-1">
                  <CheckCircle2 size={24} />
                </div>
                <div className="text-xs text-slate-400 uppercase tracking-widest">
                  Reçu de Règlement
                </div>
                <div className="text-2xl font-black text-white font-mono mt-0.5">
                  {formatCurrency(viewingPayment.amount)}
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                  {getMethodBadge(viewingPayment.method)}
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                      viewingStatus.isPartial
                        ? 'bg-amber-950 text-amber-300 border-amber-700'
                        : 'bg-emerald-950 text-emerald-300 border-emerald-700'
                    }`}
                  >
                    {viewingStatus.statusLabel}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1.5 font-mono">
                <div className="flex justify-between text-slate-400">
                  <span>Client:</span>
                  <span className="text-slate-200 font-bold">{viewingPayment.clientName}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>{viewingStatus.scope === 'INVOICE' ? 'Facture Rapprochée:' : 'Imputation:'}</span>
                  <span className="text-amber-400 font-bold">{viewingPayment.invoiceNumber}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Date & Heure:</span>
                  <span className="text-slate-200">{formatDate(viewingPayment.date)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Opérateur:</span>
                  <span className="text-slate-200">{viewingPayment.operator}</span>
                </div>
                <div className="pt-1.5 border-t border-slate-800 space-y-1">
                  {(viewingStatus.scope === 'INVOICE' || viewingStatus.scope === 'INITIAL_BALANCE') &&
                    typeof viewingStatus.invoiceBefore === 'number' &&
                    typeof viewingStatus.invoiceAfter === 'number' && (
                    <>
                      <div className="flex justify-between text-slate-300">
                        <span>
                          {viewingStatus.scope === 'INITIAL_BALANCE'
                            ? 'Ancien Solde Avant:'
                            : 'Reste Facture Avant:'}
                        </span>
                        <span className="font-bold">{formatCurrency(viewingStatus.invoiceBefore)}</span>
                      </div>
                      <div className="flex justify-between text-amber-300 font-bold">
                        <span>
                          {viewingStatus.scope === 'INITIAL_BALANCE'
                            ? 'Ancien Solde Après:'
                            : 'Reste Facture Après:'}
                        </span>
                        <span>{formatCurrency(viewingStatus.invoiceAfter)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-slate-300">
                    <span>Solde Compte Total:</span>
                    <span className="font-bold">{formatCurrency(viewingBalances.soldeTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>Montant de Règlement:</span>
                    <span>{formatCurrency(viewingPayment.amount)}</span>
                  </div>
                  <div className="flex justify-between text-amber-400 font-black pt-1 border-t border-slate-800/80">
                    <span>Reste Compte Client:</span>
                    <span>{formatCurrency(viewingBalances.montantRestant)}</span>
                  </div>
                </div>
                {viewingPayment.method === 'CASH' && (() => {
                  const split = getPaymentCashBreakdown(viewingPayment);
                  return (
                    <div className="pt-1 border-t border-slate-800 space-y-0.5">
                      <div className="flex justify-between text-emerald-300">
                        <span>Net Caisse Billets :</span>
                        <span className="font-bold">
                          {split.billets >= 0 ? '+' : ''}
                          {formatCurrency(split.billets)}
                        </span>
                      </div>
                      <div className={`flex justify-between ${split.monnaie < 0 ? 'text-amber-300' : 'text-teal-300'}`}>
                        <span>Net Caisse Monnaie :</span>
                        <span className="font-bold">
                          {split.monnaie >= 0 ? '+' : ''}
                          {formatCurrency(split.monnaie)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                {viewingPayment.receivedCash !== undefined && (() => {
                  const recSplit = getPaymentReceivedCashBreakdown(viewingPayment);
                  const retSplit =
                    viewingPayment.returnedChange && viewingPayment.returnedChange > 0
                      ? getPaymentReturnedChangeBreakdown(viewingPayment)
                      : null;
                  return (
                    <>
                      <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800">
                        <span>Espèces Remises:</span>
                        <span className="text-slate-200">{formatCurrency(viewingPayment.receivedCash)}</span>
                      </div>
                      <div className="pl-2 space-y-0.5 text-[11px] text-slate-300">
                        <div className="flex justify-between">
                          <span>• Reçu Billets :</span>
                          <span>{formatCurrency(recSplit.billets)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>• Reçu Monnaie :</span>
                          <span>{formatCurrency(recSplit.monnaie)}</span>
                        </div>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Monnaie Rendue:</span>
                        <span className="text-amber-400 font-bold">{formatCurrency(viewingPayment.returnedChange || 0)}</span>
                      </div>
                      {retSplit && (
                        <div className="pl-2 space-y-0.5 text-[11px]">
                          <div className="flex justify-between text-emerald-300">
                            <span>• Rendu Billets :</span>
                            <span className="font-bold">{formatCurrency(retSplit.billets)}</span>
                          </div>
                          <div className="flex justify-between text-teal-300">
                            <span>• Rendu Monnaie :</span>
                            <span className="font-bold">{formatCurrency(retSplit.monnaie)}</span>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="bg-slate-950 p-2 rounded-xl border border-slate-800 flex flex-col items-center">
                <BarcodeDisplay code={viewingPayment.paymentNumber} height={32} showText={true} />
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setViewingPayment(null)}
                  className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Fermer
                </button>
                {canCancelPayment && (
                  <button
                    type="button"
                    onClick={() => setDeletePaymentTarget(viewingPayment)}
                    className="px-3 py-2 bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-700/70 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Annuler / Supprimer ce règlement"
                  >
                    <Trash2 size={14} />
                    <span>Supprimer</span>
                  </button>
                )}
              </div>
              {canPrintPaymentReceipt && (
                <button
                  onClick={() => onOpenPrintReceipt({ type: 'PAYMENT', item: viewingPayment })}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Imprimer Ticket Reçu</span>
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* CONFIRM DELETE PAYMENT MODAL */}
      {canCancelPayment && deletePaymentTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-rose-800/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 bg-rose-950/70 border-b border-rose-800/70">
              <div className="flex items-center gap-2 text-rose-200">
                <Trash2 size={17} className="text-rose-400" />
                <span className="text-xs font-black uppercase tracking-wider">
                  Supprimer Règlement {deletePaymentTarget.paymentNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDeletePaymentTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Client :</span>
                  <span className="font-bold text-white text-right">{deletePaymentTarget.clientName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Montant encaissé :</span>
                  <span className="font-mono font-black text-rose-400">
                    {formatCurrency(deletePaymentTarget.amount)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Imputation :</span>
                  <span className="font-mono text-amber-300 text-right">
                    {deletePaymentTarget.invoiceNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Date :</span>
                  <span className="text-slate-200">{formatDate(deletePaymentTarget.date)}</span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-700/50 text-[11px] text-amber-200 flex items-start gap-2 leading-snug">
                <AlertCircle size={15} className="shrink-0 text-amber-400 mt-0.5" />
                <span>
                  Cette action supprimera définitivement ce règlement et recalculera automatiquement le solde du client ainsi que le reste à payer des factures concernées.
                </span>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletePaymentTarget(null)}
                className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePayment}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={14} />
                <span>Confirmer la Suppression</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
