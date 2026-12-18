import React, { useState, useEffect } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Order, Invoice, Payment, Product, StockEntry } from '../types';
import { formatCurrency, formatDate, formatDateShort, formatTimeOnly, resolvePaymentBalances, resolvePaymentStatusInfo, getPaymentCashBreakdown, getPaymentReceivedCashBreakdown, getPaymentReturnedChangeBreakdown } from '../utils/formatters';
import {
  formatOrderItemQtyLabel,
  getItemDisplayQty,
  getItemSaleUnit,
  hasProductColisage,
  getPiecesPerCarton,
  getStockDisplayParts,
  getProductUnitShort,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getStockSaleValueTTC,
  getStockPurchaseValueHT,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  getResolvedDocumentTaxBreakdown,
} from '../utils/packaging';
import { BarcodeDisplay } from './BarcodeDisplay';
import { printThermalElement } from '../utils/printHelper';
import {
  ThermalPaperWidth,
  ThermalEncoding,
  PrinterLanguage,
  InvoicePrintMode,
  getBluetoothStatus,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  printBytesOverBluetooth,
  triggerRawBtPrint,
  buildDocumentBytes,
  buildTestTicketBytes,
  listNativePairedPrinters,
  selectNativeBluetoothPrinter,
  isNativeAndroidBluetoothAvailable,
  NativePairedPrinter,
} from '../utils/bluetoothPrinter';
import {
  Printer,
  X,
  CheckCircle2,
  AlertCircle,
  Bluetooth,
  BluetoothConnected,
  Smartphone,
  HelpCircle,
  Loader2,
  FlaskConical,
  Unplug,
} from 'lucide-react';

export type PrintableType =
  | 'ORDER'
  | 'INVOICE'
  | 'INVOICES_JOURNAL'
  | 'PAYMENT'
  | 'PAYMENTS_JOURNAL'
  | 'STOCK_PRODUCT'
  | 'STOCK_REPORT'
  | 'STOCK_ENTRY'
  | 'INVOICES_DETAILED_REPORT'
  | 'CLIENTS_CREDIT_REPORT'
  | 'CLIENT_ACCOUNT_STATEMENT'
  | 'MARGIN_REPORT'
  | 'TREASURY_REPORT'
  | 'BON_SORTIE_REPORT'
  | 'CREDIT_IN_OUT_REPORT';

interface PrintReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: {
    type: PrintableType;
    item: any;
  } | null;
}

export const PrintReceiptModal: React.FC<PrintReceiptModalProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  const {
    config,
    clients,
    products,
    invoices,
    payments,
    getClientFinancialSummary,
    stockMovements,
    isSuperAdmin,
    lockedDepotId,
    activeDepot,
    depots,
  } = useApp();
  const [printPaperMode, setPrintPaperMode] = useState<'80MM' | 'A4'>('80MM');
  const [btWidth, setBtWidth] = useState<ThermalPaperWidth>(() => {
    try {
      return localStorage.getItem('stockpda_bt_paper_width') === '32' ? 32 : 48;
    } catch {
      return 48;
    }
  });
  const [btEncoding, setBtEncoding] = useState<ThermalEncoding>(() => {
    try {
      return localStorage.getItem('stockpda_bt_encoding') === 'CP858' ? 'CP858' : 'ASCII';
    } catch {
      return 'ASCII';
    }
  });
  const [btLanguage, setBtLanguage] = useState<PrinterLanguage>(() => {
    try {
      const saved = localStorage.getItem('stockpda_bt_language');
      if (saved === 'CPCL' || saved === 'ESCPOS' || saved === 'ZPL') return saved;
      return 'ZPL';
    } catch {
      return 'ZPL';
    }
  });
  const [invoicePrintMode, setInvoicePrintMode] = useState<InvoicePrintMode>(() => {
    try {
      return localStorage.getItem('stockpda_invoice_print_mode') === 'TTC_ONLY'
        ? 'TTC_ONLY'
        : 'WITH_VAT';
    } catch {
      return 'WITH_VAT';
    }
  });
  const [btStatus, setBtStatus] = useState(() => getBluetoothStatus());
  const [btBusy, setBtBusy] = useState(false);
  const [btFeedback, setBtFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [showBtHelp, setShowBtHelp] = useState(false);
  const [nativePrintersList, setNativePrintersList] = useState<NativePairedPrinter[]>([]);
  const [showNativePrinterPicker, setShowNativePrinterPicker] = useState(false);
  const [paymentsGlobalOnly, setPaymentsGlobalOnly] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setBtStatus(getBluetoothStatus());
      setBtFeedback(null);
      setShowNativePrinterPicker(false);
      if (data?.type === 'PAYMENTS_JOURNAL') {
        setPaymentsGlobalOnly(Boolean(data.item?.globalOnly));
      }
    }
  }, [isOpen, data]);

  const handleChangeBtWidth = (w: ThermalPaperWidth) => {
    setBtWidth(w);
    try {
      localStorage.setItem('stockpda_bt_paper_width', String(w));
    } catch {
      // ignore
    }
  };

  const handleChangeBtEncoding = (enc: ThermalEncoding) => {
    setBtEncoding(enc);
    try {
      localStorage.setItem('stockpda_bt_encoding', enc);
    } catch {
      // ignore
    }
  };

  const handleChangeBtLanguage = (lang: PrinterLanguage) => {
    setBtLanguage(lang);
    try {
      localStorage.setItem('stockpda_bt_language', lang);
    } catch {
      // ignore
    }
  };

  const handleChangeInvoicePrintMode = (mode: InvoicePrintMode) => {
    setInvoicePrintMode(mode);
    try {
      localStorage.setItem('stockpda_invoice_print_mode', mode);
    } catch {
      // ignore
    }
  };

  if (!isOpen || !data) return null;

  const isOrder = data.type === 'ORDER';
  const isInvoice = data.type === 'INVOICE';
  const isInvoicesJournal = data.type === 'INVOICES_JOURNAL';
  const isPayment = data.type === 'PAYMENT';
  const isPaymentsJournal = data.type === 'PAYMENTS_JOURNAL';
  const isStockProduct = data.type === 'STOCK_PRODUCT';
  const isStockReport = data.type === 'STOCK_REPORT';
  const isStockEntry = data.type === 'STOCK_ENTRY';
  const isDetailedInvoicesReport = data.type === 'INVOICES_DETAILED_REPORT';
  const isClientsCreditReport = data.type === 'CLIENTS_CREDIT_REPORT';
  const isClientAccountStatement = data.type === 'CLIENT_ACCOUNT_STATEMENT';
  const isMarginReport = data.type === 'MARGIN_REPORT';
  const isTreasuryReport = data.type === 'TREASURY_REPORT';
  const isBonSortieReport = data.type === 'BON_SORTIE_REPORT';
  const isCreditInOutReport = data.type === 'CREDIT_IN_OUT_REPORT';

  const orderItem = isOrder ? (data.item as Order) : null;
  const invoiceItem = isInvoice ? (data.item as Invoice) : null;
  const invoiceClientMF =
    isInvoice && invoiceItem
      ? invoiceItem.clientMF || clients.find((c) => c.id === invoiceItem.clientId)?.matriculeFiscal
      : undefined;
  const invoiceDepotObj =
    isInvoice && invoiceItem?.depotId
      ? depots.find((d) => d.id === invoiceItem.depotId)
      : undefined;
  const invoiceDriverName =
    isInvoice && invoiceItem
      ? invoiceItem.driverName || invoiceDepotObj?.driverName || ''
      : '';
  const invoiceVehiclePlate =
    isInvoice && invoiceItem
      ? invoiceItem.vehiclePlate || invoiceDepotObj?.vehiclePlate || ''
      : '';
  const paymentItem = isPayment ? (data.item as Payment) : null;
  const paymentBalances =
    isPayment && paymentItem
      ? resolvePaymentBalances({
          payment: paymentItem,
          clients,
          invoices,
          payments,
          currentClientTotalDue: getClientFinancialSummary(paymentItem.clientId).totalDue,
        })
      : null;
  const paymentStatusInfo =
    isPayment && paymentItem && paymentBalances
      ? resolvePaymentStatusInfo({
          payment: paymentItem,
          montantRestantClient: paymentBalances.montantRestant,
        })
      : null;
  const paymentsJournalItem = isPaymentsJournal
    ? (data.item as {
        payments: Payment[];
        date?: string;
        dateLabel?: string;
        depotName?: string;
        globalOnly?: boolean;
        caisseFloat?: { billets: number; monnaie: number };
      })
    : null;
  const productItem = isStockProduct ? (data.item as Product & { depotId?: string; depotName?: string }) : null;
  const stockEntryItem = isStockEntry ? (data.item as StockEntry) : null;
  const journalItem = isInvoicesJournal
    ? (data.item as { invoices: Invoice[]; date?: string; dateLabel?: string })
    : null;
  const reportItem = isStockReport
    ? (data.item as { products: Product[]; filterCategory?: string; filterState?: string; depotId?: string; depotName?: string })
    : null;
  const detailedInvoicesItem = isDetailedInvoicesReport
    ? (data.item as { invoices: Invoice[]; title?: string; scope?: string; date?: string; dateLabel?: string })
    : null;
  const creditsReportItem = isClientsCreditReport ? (data.item as { clientStats: any[]; globalTotalDue: number; globalTotalInitial: number; globalTotalInvoiced: number; globalTotalPaid: number }) : null;
  const clientStatementItem = isClientAccountStatement ? (data.item as { client: any; stat: any; ledger: any[]; currentTotalDue: number }) : null;
  const marginReportItem = isMarginReport
    ? (data.item as {
        mode: 'DATE' | 'MONTH';
        periodLabel: string;
        depotLabel: string;
        groups: any[];
        totals: {
          invoiceCount: number;
          totalPieces: number;
          caHT: number;
          caNetGoodsTTC?: number;
          totalVAT?: number;
          totalTimbre?: number;
          caTTC: number;
          costHT: number;
          marginHT: number;
          marginRate: number;
        };
        productsSummary: any[];
        detailTab?: 'SUMMARY' | 'INVOICES' | 'PRODUCTS';
      })
    : null;
  const treasuryReportItem = isTreasuryReport
    ? (data.item as {
        periodLabel: string;
        depotLabel: string;
        globalModeLabel: string;
        usePhysicalCountedCaisse?: boolean;
        useHistoricalUnpaidAtEnd?: boolean;
        includeFondInCaisse?: boolean;
        report: any;
      })
    : null;
  const bonSortieItem = isBonSortieReport
    ? (data.item as {
        depotId: string;
        depotLabel: string;
        driverName?: string;
        vehiclePlate?: string;
        targetDate: string;
        targetDateLabel: string;
        jMinus1DateLabel: string;
        dayStockEntries: any[];
        rows: any[];
        totals: {
          j1: number;
          be: number;
          j1PlusBe: number;
          otherIn: number;
          sorties: number;
          end: number;
          valTTC: number;
          valAchatHT: number;
        };
        totalBECount: number;
        totalBEQtyPieces: number;
        totalBEValueHT: number;
      })
    : null;
  const bonSortieDepotObj =
    isBonSortieReport && bonSortieItem?.depotId && bonSortieItem.depotId !== 'ALL'
      ? depots.find((d) => d.id === bonSortieItem.depotId)
      : undefined;
  const bonSortieDriverName =
    isBonSortieReport && bonSortieItem
      ? bonSortieItem.driverName || bonSortieDepotObj?.driverName || ''
      : '';
  const bonSortieVehiclePlate =
    isBonSortieReport && bonSortieItem
      ? bonSortieItem.vehiclePlate || bonSortieDepotObj?.vehiclePlate || ''
      : '';
  const creditInOutItem = isCreditInOutReport
    ? (data.item as {
        viewMode: 'DAILY' | 'GLOBAL';
        periodLabel: string;
        depotLabel: string;
        scopeModeLabel: string;
        useHistoricalUnpaidAtEnd?: boolean;
        report: any;
      })
    : null;

  // Exact reference and title according to type (NEVER default to stock report for invoices!)
  let docCode = '';
  let docTitle = '';
  let modalTitle = '';

  if (isInvoice && invoiceItem) {
    docCode = invoiceItem.invoiceNumber;
    docTitle = 'FACTURE CLIENT';
    modalTitle = `Facture Client ${invoiceItem.invoiceNumber} - Rouleau 80mm`;
  } else if (isInvoicesJournal && journalItem) {
    const jDateSlug = journalItem.date ? journalItem.date.slice(0, 10) : new Date().toISOString().slice(0, 10);
    docCode = `JOURNAL-${jDateSlug}`;
    docTitle = journalItem.dateLabel
      ? `JOURNAL DES FACTURES (${journalItem.dateLabel.toUpperCase()})`
      : 'JOURNAL DES FACTURES DU JOUR';
    modalTitle = journalItem.dateLabel
      ? `Journal des Factures (${journalItem.dateLabel}) - Rouleau 80mm`
      : 'Journal des Factures du Jour - Rouleau 80mm';
  } else if (isDetailedInvoicesReport && detailedInvoicesItem) {
    const dDateSlug = detailedInvoicesItem.date
      ? detailedInvoicesItem.date.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    docCode = `DET-FAC-${dDateSlug}`;
    docTitle =
      detailedInvoicesItem.title ||
      (detailedInvoicesItem.dateLabel
        ? `ÉTAT DÉTAILLÉ DES FACTURES (${detailedInvoicesItem.dateLabel.toUpperCase()})`
        : 'ÉTAT DÉTAILLÉ DES FACTURES');
    modalTitle = detailedInvoicesItem.dateLabel
      ? `État Détaillé Factures (${detailedInvoicesItem.dateLabel}) - Rouleau 80mm`
      : 'État Détaillé des Factures - Rouleau 80mm';
  } else if (isClientsCreditReport && creditsReportItem) {
    docCode = `CRED-GLO-${new Date().toISOString().slice(0, 10)}`;
    docTitle = 'ÉTAT GLOBAL CRÉDITS CLIENTS';
    modalTitle = 'État Global des Crédits - Rouleau 80mm';
  } else if (isClientAccountStatement && clientStatementItem) {
    docCode = `RELEVE-${clientStatementItem.client?.code || 'CLT'}`;
    docTitle = 'RELEVÉ DE COMPTE CLIENT';
    modalTitle = `Relevé de Compte ${clientStatementItem.client?.name || ''} - Rouleau 80mm`;
  } else if (isMarginReport && marginReportItem) {
    const slug = new Date().toISOString().slice(0, 10);
    docCode = marginReportItem.mode === 'MONTH' ? `MARGE-MOIS-${slug}` : `MARGE-DATE-${slug}`;
    docTitle =
      marginReportItem.mode === 'MONTH'
        ? 'ÉTAT DE MARGE PAR MOIS'
        : 'ÉTAT DE MARGE PAR DATE';
    modalTitle = `État de Marge (${marginReportItem.periodLabel}) - Rouleau 80mm`;
  } else if (isTreasuryReport && treasuryReportItem) {
    const slug = new Date().toISOString().slice(0, 10);
    docCode = `TRES-${slug}`;
    docTitle = 'ÉTAT ADMIN CAISSE & TRÉSORERIE';
    modalTitle = `État Caisse & Trésorerie (${treasuryReportItem.periodLabel}) - Rouleau 80mm`;
  } else if (isBonSortieReport && bonSortieItem) {
    docCode = `BS-${bonSortieItem.targetDate || new Date().toISOString().slice(0, 10)}`;
    docTitle = 'ÉTAT BON DE SORTIE';
    modalTitle = `État Bon de Sortie (${bonSortieItem.targetDateLabel}) - Rouleau 80mm`;
  } else if (isCreditInOutReport && creditInOutItem) {
    docCode = `ES-CRD-${creditInOutItem.viewMode}-${new Date().toISOString().slice(0, 10)}`;
    docTitle = 'ÉTAT ENTRÉE & SORTIE CRÉDIT';
    modalTitle = `État Entrée & Sortie Crédit (${creditInOutItem.periodLabel}) - Rouleau 80mm`;
  } else if (isOrder && orderItem) {
    docCode = orderItem.orderNumber;
    docTitle = 'BON DE COMMANDE';
    modalTitle = `Bon de Commande ${orderItem.orderNumber} - Rouleau 80mm`;
  } else if (isPayment && paymentItem) {
    docCode = paymentItem.paymentNumber;
    docTitle = "REÇU D'ENCAISSEMENT";
    modalTitle = `Reçu de Règlement ${paymentItem.paymentNumber} - Rouleau 80mm`;
  } else if (isPaymentsJournal && paymentsJournalItem) {
    const pDateSlug = paymentsJournalItem.date
      ? paymentsJournalItem.date.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    docCode = paymentsGlobalOnly ? `REG-GLO-${pDateSlug}` : `REG-${pDateSlug}`;
    docTitle = paymentsGlobalOnly
      ? paymentsJournalItem.dateLabel
        ? `GLOBAL RÈGLEMENTS (${paymentsJournalItem.dateLabel.toUpperCase()})`
        : 'GLOBAL RÈGLEMENTS DU JOUR'
      : paymentsJournalItem.dateLabel
      ? `JOURNAL DES RÈGLEMENTS (${paymentsJournalItem.dateLabel.toUpperCase()})`
      : 'JOURNAL DES RÈGLEMENTS DU JOUR';
    modalTitle = paymentsGlobalOnly
      ? paymentsJournalItem.dateLabel
        ? `Global Règlements (${paymentsJournalItem.dateLabel}) - Sans Clients`
        : 'Global Règlements du Jour - Sans Clients'
      : paymentsJournalItem.dateLabel
      ? `Journal des Règlements (${paymentsJournalItem.dateLabel}) - Rouleau 80mm`
      : 'Journal des Règlements du Jour - Rouleau 80mm';
  } else if (isStockProduct && productItem) {
    docCode = productItem.code || productItem.barcode;
    docTitle = 'FICHE DE STOCK ARTICLE';
    modalTitle = `Fiche de Stock ${productItem.code} - Rouleau 80mm`;
  } else if (isStockEntry && stockEntryItem) {
    docCode = stockEntryItem.entryNumber;
    docTitle = "BON D'ENTRÉE EN STOCK";
    modalTitle = `Bon d'Entrée ${stockEntryItem.entryNumber} - Rouleau 80mm`;
  } else if (isStockReport && reportItem) {
    docCode = `INV-${new Date().toISOString().slice(0, 10)}`;
    docTitle = 'ÉTAT DU STOCK GLOBAL';
    modalTitle = 'État du Stock Valorisé - Rouleau 80mm';
  } else {
    docCode = 'DOC-001';
    docTitle = 'DOCUMENT DE CAISSE';
    modalTitle = 'Impression Ticket - Rouleau 80mm';
  }

  const handlePrint = (forceThermal = true) => {
    const ok = printThermalElement('printable-receipt', `${docTitle} ${docCode} - Ste Zitouni Frères`, forceThermal);
    if (ok && typeof window !== 'undefined' && window.ZitouniAndroid?.printHtml) {
      setBtFeedback({
        type: 'info',
        message: forceThermal
          ? 'Spouleur d’impression Android (80mm) ouvert — choisissez votre imprimante (Zebra Print, Wi-Fi ou Enregistrer en PDF).'
          : 'Spouleur d’impression Android (Page A4) ouvert.',
      });
    }
  };

  // For product stock sheet (scoped by depot)
  const productDepotId = !isSuperAdmin
    ? (lockedDepotId || activeDepot.id)
    : (productItem?.depotId || 'ALL');
  const productDepotLabel =
    productDepotId === 'ALL'
      ? 'Tous les Dépôts'
      : productItem?.depotName || depots.find((d) => d.id === productDepotId)?.name || activeDepot.name;
  const productQtyInDepot = productItem ? getProductStockInDepot(productItem, productDepotId) : 0;

  const productMovements = isStockProduct && productItem
    ? stockMovements.filter((m) => {
        if (m.productId !== productItem.id) return false;
        if (productDepotId === 'ALL') return true;
        return m.depotId ? m.depotId === productDepotId : productDepotId === 'depot-1';
      })
    : [];

  // For stock report (scoped by depot)
  const reportDepotId = !isSuperAdmin
    ? (lockedDepotId || activeDepot.id)
    : (reportItem?.depotId || 'ALL');
  const reportDepotLabel =
    reportDepotId === 'ALL'
      ? 'Tous les Dépôts'
      : reportItem?.depotName || depots.find((d) => d.id === reportDepotId)?.name || activeDepot.name;

  const reportProducts = isStockReport && reportItem?.products ? reportItem.products : [];
  const reportTotalUnits = reportProducts.reduce((sum, p) => sum + getProductStockInDepot(p, reportDepotId), 0);
  const reportTotalValAchatHT = reportProducts.reduce(
    (sum, p) => sum + getStockPurchaseValueHT(getProductStockInDepot(p, reportDepotId), p),
    0
  );
  const reportTotalValVenteTTC = reportProducts.reduce(
    (sum, p) =>
      sum + getStockSaleValueTTC(getProductStockInDepot(p, reportDepotId), p, config.taxRateDefault || 19),
    0
  );
  const reportAlertsCount = reportProducts.filter((p) => {
    const q = getProductStockInDepot(p, reportDepotId);
    return q > 0 && q <= p.minStockAlert;
  }).length;
  const reportRupturesCount = reportProducts.filter(
    (p) => getProductStockInDepot(p, reportDepotId) === 0
  ).length;

  // For invoices journal
  const journalInvoices = isInvoicesJournal && journalItem?.invoices ? journalItem.invoices : [];
  const journalTotalHT = Number(
    journalInvoices
      .reduce(
        (acc, inv) => acc + getResolvedDocumentTaxBreakdown(inv, config.taxRateDefault || 19, products).totalHT,
        0
      )
      .toFixed(3)
  );
  const journalTotalTTC = journalInvoices.reduce((acc, inv) => acc + inv.totalTTC, 0);
  const journalTotalPaid = journalInvoices.reduce((acc, inv) => acc + inv.paidAmount, 0);
  const journalTotalRemaining = journalInvoices.reduce((acc, inv) => acc + inv.remainingAmount, 0);
  const journalTotalRemises = journalInvoices.reduce((acc, inv) => acc + getEffectiveDocumentDiscount(inv), 0);

  // For payments journal
  const journalPayments = isPaymentsJournal && paymentsJournalItem?.payments ? paymentsJournalItem.payments : [];
  const journalPayCash = journalPayments.filter((p) => p.method === 'CASH');
  const journalPayCard = journalPayments.filter((p) => p.method === 'CARD');
  const journalPayCheck = journalPayments.filter((p) => p.method === 'CHECK');
  const journalPayTransfer = journalPayments.filter((p) => p.method === 'TRANSFER');
  const journalPayTotalCash = journalPayCash.reduce((acc, p) => acc + p.amount, 0);
  const journalPayTotalCashBillets = Number(
    journalPayCash.reduce((acc, p) => acc + getPaymentCashBreakdown(p).billets, 0).toFixed(3)
  );
  const journalPayTotalCashMonnaie = Number(
    journalPayCash.reduce((acc, p) => acc + getPaymentCashBreakdown(p).monnaie, 0).toFixed(3)
  );
  const journalPayFloatBillets = paymentsJournalItem?.caisseFloat?.billets || 0;
  const journalPayFloatMonnaie = paymentsJournalItem?.caisseFloat?.monnaie || 0;
  const journalPayFloatTotal = Number((journalPayFloatBillets + journalPayFloatMonnaie).toFixed(3));
  const journalPaySoldeBillets = Number((journalPayFloatBillets + journalPayTotalCashBillets).toFixed(3));
  const journalPaySoldeMonnaie = Number((journalPayFloatMonnaie + journalPayTotalCashMonnaie).toFixed(3));
  const journalPaySoldeCash = Number((journalPaySoldeBillets + journalPaySoldeMonnaie).toFixed(3));
  const journalPayTotalCard = journalPayCard.reduce((acc, p) => acc + p.amount, 0);
  const journalPayTotalCheck = journalPayCheck.reduce((acc, p) => acc + p.amount, 0);
  const journalPayTotalTransfer = journalPayTransfer.reduce((acc, p) => acc + p.amount, 0);
  const journalPayTotalAll = journalPayments.reduce((acc, p) => acc + p.amount, 0);
  const journalPayGlobalCaisse = Number((journalPayFloatTotal + journalPayTotalAll).toFixed(3));

  const getPaymentMethodLabel = (m: Payment['method']) => {
    switch (m) {
      case 'CASH':
        return 'Espèces';
      case 'CARD':
        return 'Carte CB';
      case 'CHECK':
        return 'Chèque';
      case 'TRANSFER':
        return 'Virement';
      default:
        return m;
    }
  };

  // For detailed invoices
  const detailedInvoices = isDetailedInvoicesReport && detailedInvoicesItem?.invoices ? detailedInvoicesItem.invoices : [];
  const detailedTotalHT = Number(
    detailedInvoices
      .reduce(
        (acc, inv) => acc + getResolvedDocumentTaxBreakdown(inv, config.taxRateDefault || 19, products).totalHT,
        0
      )
      .toFixed(3)
  );
  const detailedTotalTTC = detailedInvoices.reduce((acc, inv) => acc + inv.totalTTC, 0);
  const detailedTotalPaid = detailedInvoices.reduce((acc, inv) => acc + inv.paidAmount, 0);
  const detailedTotalRemaining = detailedInvoices.reduce((acc, inv) => acc + inv.remainingAmount, 0);
  const detailedTotalRemises = detailedInvoices.reduce((acc, inv) => acc + getEffectiveDocumentDiscount(inv), 0);

  const buildCurrentPrinterBytes = (langOverride?: PrinterLanguage) =>
    buildDocumentBytes({
      type: data.type,
      item:
        isInvoice && invoiceItem
          ? {
              ...invoiceItem,
              ...(invoiceClientMF ? { clientMF: invoiceClientMF } : {}),
              ...(invoiceDriverName ? { driverName: invoiceDriverName } : {}),
              ...(invoiceVehiclePlate ? { vehiclePlate: invoiceVehiclePlate } : {}),
            }
          : isBonSortieReport && bonSortieItem
          ? {
              ...bonSortieItem,
              ...(bonSortieDriverName ? { driverName: bonSortieDriverName } : {}),
              ...(bonSortieVehiclePlate ? { vehiclePlate: bonSortieVehiclePlate } : {}),
            }
          : isPayment && paymentItem && paymentBalances
          ? {
              ...paymentItem,
              balanceBefore: paymentBalances.soldeTotal,
              balanceAfter: paymentBalances.montantRestant,
            }
          : isPaymentsJournal && paymentsJournalItem
          ? { ...paymentsJournalItem, globalOnly: paymentsGlobalOnly }
          : data.item,
      config,
      docCode,
      docTitle,
      paperWidth: btWidth,
      encoding: btEncoding,
      language: langOverride || btLanguage,
      invoicePrintMode,
      productDepotLabel,
      productQtyInDepot,
      productMovements,
      reportDepotLabel,
      reportProducts,
      products,
      getProductStockInScope: (p) => getProductStockInDepot(p, reportDepotId),
    });

  const handleSelectNativePrinter = (printer: NativePairedPrinter) => {
    selectNativeBluetoothPrinter(printer);
    setBtStatus(getBluetoothStatus());
    setShowNativePrinterPicker(false);
    if (printer.isZebra && btLanguage === 'ESCPOS') {
      handleChangeBtLanguage('ZPL');
    }
    setBtFeedback({
      type: 'success',
      message: printer.isZebra
        ? `Imprimante Zebra sélectionnée (${printer.name}) — Protocole Zebra ZPL prêt.`
        : `Imprimante Bluetooth sélectionnée : ${printer.name}`,
    });
  };

  const handleConnectBluetooth = async () => {
    setBtBusy(true);
    setBtFeedback(null);
    try {
      if (isNativeAndroidBluetoothAvailable() || btStatus.mode === 'NATIVE_ANDROID') {
        const paired = listNativePairedPrinters();
        setNativePrintersList(paired);
        if (paired.length === 0) {
          setShowNativePrinterPicker(false);
          setBtFeedback({
            type: 'error',
            message:
              'Aucune imprimante Bluetooth appairée. Ouvrez Paramètres Android > Bluetooth, associez votre imprimante (ex : Zebra ZQ320+ ou thermique 80mm), puis réessayez.',
          });
        } else if (paired.length === 1) {
          handleSelectNativePrinter(paired[0]);
        } else {
          setShowNativePrinterPicker(true);
          setBtFeedback({
            type: 'info',
            message: `${paired.length} appareils Bluetooth appairés détectés. Touchez votre imprimante ci-dessous.`,
          });
        }
        return;
      }

      const res = await connectBluetoothPrinter();
      setBtStatus(getBluetoothStatus());
      if (res.isZebra && btLanguage === 'ESCPOS') {
        handleChangeBtLanguage('ZPL');
      }
      setBtFeedback({
        type: 'success',
        message: res.isZebra
          ? `Imprimante Zebra détectée et connectée (${res.deviceName}) — Protocole Zebra ZPL prêt.`
          : `Imprimante BLE connectée : ${res.deviceName}`,
      });
    } catch (err: any) {
      setBtStatus(getBluetoothStatus());
      setBtFeedback({
        type: 'error',
        message: err?.message || 'Échec de connexion Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const handleDisconnectBluetooth = () => {
    disconnectBluetoothPrinter();
    setShowNativePrinterPicker(false);
    setBtStatus(getBluetoothStatus());
    setBtFeedback({
      type: 'info',
      message: 'Imprimante Bluetooth déconnectée.',
    });
  };

  const handlePrintBluetoothBLE = async () => {
    setBtBusy(true);
    setBtFeedback(null);
    try {
      let langToUse = btLanguage;
      if (btStatus.mode === 'NATIVE_ANDROID') {
        if (btStatus.isZebra && langToUse === 'ESCPOS') {
          langToUse = 'ZPL';
          handleChangeBtLanguage('ZPL');
        }
        const bytes = buildCurrentPrinterBytes(langToUse);
        const res = await printBytesOverBluetooth(bytes);
        setBtStatus(getBluetoothStatus());
        if (res.isZebra && langToUse === 'ESCPOS') {
          handleChangeBtLanguage('ZPL');
        }
        setBtFeedback({
          type: 'success',
          message: `Ticket ${langToUse} envoyé en Bluetooth vers "${res.deviceName}" (${bytes.length} octets).`,
        });
        return;
      }

      if (!btStatus.connected) {
        const conn = await connectBluetoothPrinter();
        setBtStatus(getBluetoothStatus());
        if (conn.isZebra && langToUse === 'ESCPOS') {
          langToUse = 'ZPL';
          handleChangeBtLanguage('ZPL');
        }
      }
      const bytes = buildCurrentPrinterBytes(langToUse);
      const res = await printBytesOverBluetooth(bytes);
      setBtStatus(getBluetoothStatus());
      setBtFeedback({
        type: 'success',
        message: `Ticket ${langToUse} envoyé en Bluetooth vers "${res.deviceName}" (${bytes.length} octets).`,
      });
    } catch (err: any) {
      setBtStatus(getBluetoothStatus());
      if (err?.message === 'SELECT_NATIVE_PRINTER') {
        try {
          const paired = listNativePairedPrinters();
          setNativePrintersList(paired);
          setShowNativePrinterPicker(true);
          setBtFeedback({
            type: 'info',
            message: 'Sélectionnez votre imprimante dans la liste Bluetooth ci-dessus puis relancez l’impression.',
          });
        } catch (listErr: any) {
          setBtFeedback({
            type: 'error',
            message: listErr?.message || 'Impossible de lister les imprimantes Bluetooth.',
          });
        }
        return;
      }
      setBtFeedback({
        type: 'error',
        message: err?.message || 'Impossible d\'imprimer en Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const handleTestBluetoothBLE = async () => {
    setBtBusy(true);
    setBtFeedback(null);
    try {
      const bytes = buildTestTicketBytes(
        config.companyName || 'Ste Zitouni Frères de commerce',
        btWidth,
        btEncoding,
        btLanguage
      );
      const res = await printBytesOverBluetooth(bytes);
      setBtStatus(getBluetoothStatus());
      setBtFeedback({
        type: 'success',
        message: `Ticket de test (${btLanguage}) imprimé sur "${res.deviceName}".`,
      });
    } catch (err: any) {
      setBtStatus(getBluetoothStatus());
      if (err?.message === 'SELECT_NATIVE_PRINTER') {
        try {
          const paired = listNativePairedPrinters();
          setNativePrintersList(paired);
          setShowNativePrinterPicker(true);
          setBtFeedback({
            type: 'info',
            message: 'Sélectionnez votre imprimante dans la liste Bluetooth ci-dessus.',
          });
        } catch (listErr: any) {
          setBtFeedback({
            type: 'error',
            message: listErr?.message || 'Impossible de lister les imprimantes Bluetooth.',
          });
        }
        return;
      }
      setBtFeedback({
        type: 'error',
        message: err?.message || 'Échec du test d\'impression Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const handlePrintRawBT = () => {
    try {
      const bytes = buildCurrentPrinterBytes(btLanguage);
      triggerRawBtPrint(bytes);
      setBtFeedback({
        type: 'info',
        message:
          btLanguage === 'ESCPOS'
            ? 'Impression ESC/POS envoyée à RawBT. Pour Zebra ZQ320 Plus, préférez « Associer BLE » + « Bluetooth BLE » (mode Zebra ZPL) ou l\'appli gratuite « Zebra Print » via « Système 80mm ».'
            : `Flux ${btLanguage} envoyé à RawBT. Remarque : sur Zebra ZQ320 Plus, l'application officielle « Zebra Print » (Play Store) avec « Système 80mm » ou la connexion « Bluetooth BLE » directe est recommandée.`,
      });
    } catch (err: any) {
      setBtFeedback({
        type: 'error',
        message: err?.message || 'Erreur préparation ticket RawBT.',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96dvh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Printer size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-xs sm:text-sm font-black text-white uppercase tracking-wider block truncate">
                {modalTitle}
              </span>
              <span className="text-[10px] text-amber-400 font-semibold flex items-center gap-1">
                <span>Rouleau continu 80 mm</span> · <span>Toutes lignes complètes</span>
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Paper Format & Bluetooth Configuration Bar */}
        <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 space-y-2 text-xs shrink-0 max-h-[42vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-400 text-[11px]">Aperçu & Format :</span>
            <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={() => setPrintPaperMode('80MM')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                  printPaperMode === '80MM'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Rouleau 80mm
              </button>
              <button
                onClick={() => setPrintPaperMode('A4')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                  printPaperMode === 'A4'
                    ? 'bg-slate-700 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Page A4
              </button>
            </div>
          </div>

          {isInvoice && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
              <span className="text-slate-300 text-[11px] font-semibold">Type d&apos;impression :</span>
              <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleChangeInvoicePrintMode('WITH_VAT')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                    invoicePrintMode === 'WITH_VAT'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Facture avec TVA
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeInvoicePrintMode('TTC_ONLY')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                    invoicePrintMode === 'TTC_ONLY'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Facture TTC
                </button>
              </div>
            </div>
          )}

          {isPaymentsJournal && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
              <span className="text-slate-300 text-[11px] font-semibold">Affichage Règlements :</span>
              <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPaymentsGlobalOnly(false)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                    !paymentsGlobalOnly
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Détaillé (Avec Clients)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentsGlobalOnly(true)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                    paymentsGlobalOnly
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Global Jour (Sans Clients)
                </button>
              </div>
            </div>
          )}

          {/* Bluetooth Thermal Bar */}
          <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {btStatus.connected ? (
                  <BluetoothConnected size={14} className="text-emerald-400 shrink-0" />
                ) : (
                  <Bluetooth size={14} className="text-sky-400 shrink-0" />
                )}
                <span className="text-[11px] font-bold text-slate-200 truncate">
                  {btStatus.connected
                    ? `${btStatus.mode === 'NATIVE_ANDROID' ? 'BT Android' : 'BLE'} : ${btStatus.deviceName}`
                    : btStatus.mode === 'NATIVE_ANDROID'
                    ? 'Bluetooth Android (Appairé / Zebra)'
                    : 'Bluetooth (Zebra ZQ320+ & Thermique)'}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {!btStatus.connected ? (
                  <button
                    type="button"
                    onClick={handleConnectBluetooth}
                    disabled={btBusy}
                    className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {btBusy ? <Loader2 size={11} className="animate-spin" /> : <Bluetooth size={11} />}
                    <span>{btStatus.mode === 'NATIVE_ANDROID' ? 'Choisir Imprimante' : 'Associer BLE'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTestBluetoothBLE}
                      disabled={btBusy}
                      className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Imprimer un ticket de test"
                    >
                      <FlaskConical size={11} />
                      <span>Tester</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectBluetooth}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Déconnecter / Changer d'imprimante"
                    >
                      <Unplug size={11} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowBtHelp((v) => !v)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors border ${
                    showBtHelp
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  <HelpCircle size={11} />
                  <span>Guide Zebra</span>
                </button>
              </div>
            </div>

            {/* Protocol / Language, Paper Width & Encoding selectors */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
              <div className="flex items-center gap-1">
                <span>Langage :</span>
                <button
                  type="button"
                  onClick={() => handleChangeBtLanguage('ZPL')}
                  className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    btLanguage === 'ZPL' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Langage natif Zebra ZQ320 Plus (ZPL)"
                >
                  Zebra ZPL
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeBtLanguage('CPCL')}
                  className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    btLanguage === 'CPCL' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Mode mobile Zebra CPCL"
                >
                  Zebra CPCL
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeBtLanguage('ESCPOS')}
                  className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    btLanguage === 'ESCPOS' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Imprimantes génériques Xprinter, Rongta, Epson"
                >
                  ESC/POS
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <span>Papier :</span>
                  <button
                    type="button"
                    onClick={() => handleChangeBtWidth(48)}
                    className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                      btWidth === 48 ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeBtWidth(32)}
                    className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                      btWidth === 32 ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    58mm
                  </button>
                </div>
                {btLanguage === 'ESCPOS' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleChangeBtEncoding(btEncoding === 'ASCII' ? 'CP858' : 'ASCII')}
                      className="px-1.5 py-0.5 rounded font-bold cursor-pointer bg-slate-800 text-slate-300"
                      title="Basculer encodage ESC/POS"
                    >
                      {btEncoding}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Feedback Banner */}
            {btFeedback && (
              <div
                className={`p-2 rounded border text-[11px] flex items-start gap-1.5 ${
                  btFeedback.type === 'success'
                    ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                    : btFeedback.type === 'error'
                    ? 'bg-rose-950/60 border-rose-700/60 text-rose-300'
                    : 'bg-sky-950/60 border-sky-700/60 text-sky-200'
                }`}
              >
                {btFeedback.type === 'success' ? (
                  <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                )}
                <span className="leading-snug">{btFeedback.message}</span>
              </div>
            )}

            {/* Native Android Paired Printers Picker */}
            {showNativePrinterPicker && nativePrintersList.length > 0 && (
              <div className="p-2 rounded bg-slate-950 border border-sky-500/40 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-sky-300 uppercase">
                    Imprimantes Bluetooth appairées (Android) :
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNativePrinterPicker(false)}
                    className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1 max-h-28 overflow-y-auto">
                  {nativePrintersList.map((p) => (
                    <button
                      key={p.address}
                      type="button"
                      onClick={() => handleSelectNativePrinter(p)}
                      className={`w-full text-left px-2.5 py-1.5 rounded border text-[11px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        btStatus.address === p.address
                          ? 'bg-sky-500/20 border-sky-400 text-white font-bold'
                          : 'bg-slate-900 border-slate-800 hover:border-sky-500/60 text-slate-200'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="text-[9px] font-mono text-slate-400 shrink-0">
                        {p.isZebra ? 'Zebra · ' : ''}
                        {p.address}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible Zebra ZQ320 Plus & Bluetooth Guide */}
            {showBtHelp && (
              <div className="p-2.5 rounded bg-slate-950 border border-slate-700 text-[10px] text-slate-300 space-y-1.5 leading-relaxed">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-black text-amber-400 uppercase">
                    Guide Spécial Zebra ZQ320 Plus &amp; APK Android :
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBtHelp(false)}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] font-bold cursor-pointer shrink-0"
                  >
                    Fermer
                  </button>
                </div>
                <p>
                  La <strong>Zebra ZQ320 Plus</strong> utilise le langage <strong>Zebra ZPL / CPCL</strong> (et
                  ESC/POS pour Xprinter/Rongta/Epson) :
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong className="text-emerald-300">Dans l&apos;APK Android compilé</strong> : associez
                    votre imprimante une seule fois dans <strong>Paramètres Android &gt; Bluetooth</strong>,
                    puis appuyez sur <strong>« Choisir Imprimante »</strong> et{' '}
                    <strong>« Bluetooth BT »</strong> (connexion directe SPP sans navigateur).
                  </li>
                  <li>
                    <strong className="text-sky-300">Sur Google Chrome (Web BLE)</strong> : activez{' '}
                    <strong>Bluetooth + Localisation (GPS)</strong>, choisissez{' '}
                    <strong>Zebra ZPL</strong> (ou ESC/POS), puis appuyez sur{' '}
                    <strong>« Associer BLE »</strong>.
                  </li>
                  <li>
                    <strong className="text-amber-300">
                      Via Spouleur Android / « Zebra Print » officiel
                    </strong>{' '}
                    : appuyez simplement sur <strong>« Système 80mm »</strong> ou{' '}
                    <strong>« Système A4 »</strong> pour ouvrir la fenêtre d&apos;impression Android (Zebra
                    Print, Wi-Fi ou PDF).
                  </li>
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Thermal Roll Preview Canvas (Continuous roll, no truncation) */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-950 flex justify-center">
          <div
            id="printable-receipt"
            className="w-full max-w-[340px] bg-white text-black p-4 rounded-sm shadow-2xl font-mono text-[11px] leading-relaxed border border-slate-300 select-text my-auto"
            style={{ minHeight: '400px' }}
          >
            {/* Official Enterprise Header */}
            <div className="text-center pb-2.5 border-b-2 border-dashed border-black space-y-0.5">
              <div className="text-sm font-black tracking-tight text-black uppercase">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </div>
              <div className="text-[11px] font-black text-black">
                MF : {config.companyMF || '1854487SPM000'}
              </div>
              <div className="text-[10px] text-black font-sans font-semibold">
                Tél : {config.companyPhone || '98405183 / 98231795'}
              </div>
              {config.companyAddress && (
                <div className="text-[9px] text-black font-sans">
                  {config.companyAddress}
                </div>
              )}
              <div className="text-[9px] text-black font-sans pt-0.5">
                Terminal : {config.deviceSerial} · Opérateur : {config.operatorName || 'Principal'}
              </div>
              <div className="text-[9px] text-black font-sans">
                Édité le {new Date().toLocaleDateString('fr-FR')} à {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>

            {/* Document Title & Reference Header */}
            <div className="py-2.5 text-center border-b-2 border-dashed border-black">
              {isInvoice && invoiceItem?.status === 'CANCELLED' && (
                <div className="mb-1.5 py-1 px-2 border-2 border-black font-black text-xs uppercase tracking-widest">
                  *** FACTURE ANNULÉE ***
                </div>
              )}
              <div className="text-xs font-black tracking-wider uppercase text-black">
                {docTitle}
              </div>
              {isInvoice && (
                <div className="text-[9px] font-bold uppercase text-black tracking-wide">
                  ({invoicePrintMode === 'WITH_VAT' ? 'FACTURE AVEC TVA' : 'FACTURE TTC'})
                </div>
              )}
              <div className="text-sm font-black text-black mt-0.5">
                N° {docCode}
              </div>
              {(isInvoice || isOrder) && (
                <div className="text-[10px] text-black mt-0.5">
                  Date émission : {formatDate(isInvoice ? invoiceItem!.date : orderItem!.date)}
                </div>
              )}
              {isStockEntry && stockEntryItem && (
                <div className="text-[10px] text-black mt-0.5">
                  Date réception : {formatDate(stockEntryItem.date)}
                </div>
              )}
              {isPaymentsJournal && paymentsJournalItem && (
                <div className="text-[10px] font-bold text-black mt-0.5">
                  Journée : {paymentsJournalItem.dateLabel || formatDateShort(paymentsJournalItem.date || new Date().toISOString())}
                </div>
              )}
            </div>

            {/* Client & Depot Info (For Invoice or Order) */}
            {(isInvoice || isOrder) && (
              <div className="py-2 border-b border-dashed border-black text-[10px] space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-bold">CLIENT :</span>
                  <span className="font-black text-black uppercase">
                    {isInvoice ? invoiceItem!.clientName : orderItem!.clientName}
                  </span>
                </div>
                {isInvoice && invoiceClientMF && (
                  <div className="flex justify-between text-black">
                    <span className="font-bold">MF CLIENT :</span>
                    <span className="font-black font-mono uppercase">{invoiceClientMF}</span>
                  </div>
                )}
                {isInvoice && invoiceItem?.clientAddress && (
                  <div className="text-black">{invoiceItem.clientAddress}</div>
                )}
                {isInvoice && invoiceItem?.clientPhone && (
                  <div className="text-black">Tél : {invoiceItem.clientPhone}</div>
                )}
                {(isInvoice ? invoiceItem?.depotName : orderItem?.depotName) && (
                  <div className="text-[10px] font-black text-black pt-0.5">
                    DÉPÔT : {(isInvoice ? invoiceItem?.depotName : orderItem?.depotName)}
                  </div>
                )}
                {isInvoice && invoiceDriverName && (
                  <div className="flex justify-between text-[10px] text-black">
                    <span className="font-bold">CHAUFFEUR :</span>
                    <span className="font-black uppercase">{invoiceDriverName}</span>
                  </div>
                )}
                {isInvoice && invoiceVehiclePlate && (
                  <div className="flex justify-between text-[10px] text-black">
                    <span className="font-bold">MATRICULE VÉHICULE :</span>
                    <span className="font-black font-mono uppercase">{invoiceVehiclePlate}</span>
                  </div>
                )}
                {isInvoice && invoiceItem?.orderNumber && (
                  <div className="text-[10px] font-black text-black pt-0.5">
                    RÉF. COMMANDE : <span className="font-mono">{invoiceItem.orderNumber}</span>
                  </div>
                )}
                {isOrder && orderItem?.depotOrderPrefix && (
                  <div className="text-[9px] text-black pt-0.5">
                    Préfixe Dépôt : {orderItem.depotOrderPrefix}
                  </div>
                )}
              </div>
            )}

            {/* Bon d'Entrée Reception Header (Depot, Fournisseur, BL) */}
            {isStockEntry && stockEntryItem && (
              <div className="py-2 border-b border-dashed border-black text-[10px] space-y-1">
                <div className="flex justify-between">
                  <span className="font-bold">DÉPÔT DESTINATION :</span>
                  <span className="font-black text-black uppercase">
                    {stockEntryItem.depotName}
                  </span>
                </div>
                {stockEntryItem.supplierName && (
                  <div className="flex justify-between">
                    <span className="font-bold">FOURNISSEUR :</span>
                    <span className="font-black text-black uppercase">
                      {stockEntryItem.supplierName}
                    </span>
                  </div>
                )}
                {stockEntryItem.supplierBL && (
                  <div className="flex justify-between">
                    <span className="font-bold">N° BL / FACTURE :</span>
                    <span className="font-mono font-bold text-black">
                      {stockEntryItem.supplierBL}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[9px] text-black">
                  <span>RÉCEPTIONNAIRE :</span>
                  <span className="font-bold">{stockEntryItem.operator}</span>
                </div>
              </div>
            )}

            {/* 1. FACTURE CLIENT / BON DE COMMANDE - TOUTES LES LIGNES COMPLÈTES SANS COUPURE */}
            {(isInvoice || isOrder) && (() => {
              const isTtcOnlyInvoice = isInvoice && invoicePrintMode === 'TTC_ONLY';
              const doc = isInvoice ? invoiceItem! : orderItem!;
              const docDisc = getEffectiveDocumentDiscount(doc);
              const timbreVal = isInvoice ? (invoiceItem?.timbreFiscal || 0) : 0;
              const brutTTC =
                docDisc > 0.005
                  ? doc.totalBrutTTC || Math.max(0, doc.totalTTC - timbreVal) + docDisc
                  : Math.max(0, doc.totalTTC - timbreVal);

              return (
              <>
                <div className="py-2 border-b border-dashed border-black">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>ARTICLE (RÉF / DÉSIGNATION)</span>
                    <span className="text-right">TOTAL TTC</span>
                  </div>

                  <div className="py-1 space-y-2">
                    {doc.items.map((item, idx) => {
                      const prodRef = findProductForOrderItem(products, item);
                      const saleUnit = getItemSaleUnit(item, prodRef);
                      const displayQty = getItemDisplayQty(item, prodRef);
                      const unitDisplayTTC = item.totalTTC / Math.max(1, displayQty);
                      const lineDiscountDisplay =
                        ((item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005) &&
                        item.discountAmount &&
                        item.discountAmount > 0.005
                          ? item.discountAmount
                          : 0;
                      return (
                        <div key={idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1.5">
                          <div className="flex justify-between items-start font-bold">
                            <span className="pr-1 text-black">
                              {idx + 1}. {item.productName}
                            </span>
                            <span className="font-black text-black shrink-0 font-mono">
                              {formatCurrency(item.totalTTC)}
                            </span>
                          </div>

                          <div className="flex justify-between text-[9px] text-black font-sans mt-0.5">
                            <span>
                              {formatOrderItemQtyLabel(item, true, prodRef)} {item.productCode ? `(${item.productCode})` : ''} x{' '}
                              {formatCurrency(unitDisplayTTC)} TTC{saleUnit === 'CARTON' ? '/ctn' : ''}
                              {item.discountPercent > 0 && ` (Remise -${item.discountPercent}%)`}
                            </span>
                            {lineDiscountDisplay > 0 && (
                              <span className="font-bold">
                                -{formatCurrency(lineDiscountDisplay)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Financial Summary on Invoice Roll (TVA uniquement en bas pour Facture avec TVA) */}
                <div className="py-2.5 border-b-2 border-dashed border-black space-y-1 text-[11px]">
                  {docDisc > 0.005 && (
                    <>
                      <div className="flex justify-between text-black">
                        <span>Total Brut TTC :</span>
                        <span className="font-mono">{formatCurrency(brutTTC)}</span>
                      </div>
                      <div className="flex justify-between font-black text-black">
                        <span>Total Remise Déduite :</span>
                        <span className="font-mono">- {formatCurrency(docDisc)}</span>
                      </div>
                    </>
                  )}

                  {!isTtcOnlyInvoice && (() => {
                    const docTax = getResolvedDocumentTaxBreakdown(
                      doc,
                      config.taxRateDefault || 19,
                      products
                    );
                    return (
                    <>
                      <div className="flex justify-between text-black">
                        <span>Total Net HT :</span>
                        <span className="font-mono">{formatCurrency(docTax.totalHT)}</span>
                      </div>
                      <div className="flex justify-between text-black">
                        <span>{docTax.vatLabel} :</span>
                        <span className="font-mono">{formatCurrency(docTax.totalVAT)}</span>
                      </div>
                    </>
                    );
                  })()}

                  {isInvoice && timbreVal > 0 && (
                    <div className="flex justify-between text-black font-bold">
                      <span>Timbre Fiscal :</span>
                      <span className="font-mono">+ {formatCurrency(timbreVal)}</span>
                    </div>
                  )}

                  {/* Grand Total Net TTC */}
                  <div className="flex justify-between text-sm font-black text-black pt-1.5 border-t-2 border-black">
                    <span>NET À PAYER TTC :</span>
                    <span className="font-mono text-base font-black">{formatCurrency(doc.totalTTC)}</span>
                  </div>

                  {isInvoice && (
                    <>
                      <div className="flex justify-between text-black pt-1 border-t border-dotted border-black">
                        <span>Montant Déjà Réglé :</span>
                        <span className="font-mono font-bold">{formatCurrency(invoiceItem!.paidAmount)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black">
                        <span>SOLDE RESTANT DÛ :</span>
                        <span className="font-mono font-black">{formatCurrency(invoiceItem!.remainingAmount)}</span>
                      </div>
                    </>
                  )}
                </div>
              </>
              );
            })()}

            {/* 2. JOURNAL DES FACTURES (Rouleau 80mm) */}
            {isInvoicesJournal && (() => {
              const jLabel = (journalItem?.dateLabel || 'DU JOUR').toUpperCase();
              return (
              <div className="py-2 space-y-2 text-[11px]">
                {/* Journal Summary */}
                <div className="border-2 border-black p-2 rounded-sm space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    SYNTHÈSE {jLabel} ({journalInvoices.length} FACTURES)
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total CA Net HT :</span>
                    <span className="font-bold font-mono">{formatCurrency(journalTotalHT)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Facturé TTC :</span>
                    <span className="font-black font-mono">{formatCurrency(journalTotalTTC)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Encaissé :</span>
                    <span className="font-bold font-mono">{formatCurrency(journalTotalPaid)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Reste à Encaisser :</span>
                    <span className="font-bold font-mono">{formatCurrency(journalTotalRemaining)}</span>
                  </div>
                  {journalTotalRemises > 0 && (
                    <div className="flex justify-between text-black text-[10px]">
                      <span>Remises consenties :</span>
                      <span className="font-mono">- {formatCurrency(journalTotalRemises)}</span>
                    </div>
                  )}
                </div>

                {/* Detail of Invoices */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>FACTURE / CLIENT</span>
                    <span className="text-right">TTC · STATUT</span>
                  </div>

                  <div className="py-1 space-y-1.5">
                    {journalInvoices.map((inv, idx) => (
                      <div key={inv.id || idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                        <div className="flex justify-between font-black text-black">
                          <span>{inv.invoiceNumber} · {formatDateShort(inv.date)}</span>
                          <span className="font-mono">{formatCurrency(inv.totalTTC)}</span>
                        </div>
                        <div className="flex justify-between text-[9px] text-black">
                          <span>{inv.clientName}</span>
                          <span>
                            {inv.status === 'PAID'
                              ? 'SOLDÉE'
                              : `Reste ${formatCurrency(inv.remainingAmount)}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Journal Final Total */}
                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>TOTAL ({jLabel}) TTC :</span>
                  <span className="text-sm font-black font-mono">{formatCurrency(journalTotalTTC)}</span>
                </div>
              </div>
              );
            })()}

            {/* 2b. JOURNAL DES RÈGLEMENTS DÉFALQUÉ BILLET / MONNAIE / CHÈQUE (Rouleau 80mm) */}
            {isPaymentsJournal && paymentsJournalItem && (() => {
              const pLabel = (paymentsJournalItem.dateLabel || 'DU JOUR').toUpperCase();
              return (
              <div className="py-2 space-y-2 text-[11px]">
                {/* Payments Summary with Cash Billet/Monnaie/Check breakdown */}
                <div className="border-2 border-black p-2 rounded-sm space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    {paymentsGlobalOnly
                      ? `MONTANT GLOBAL DÉFALQUÉ (${journalPayments.length} RÈGL.)`
                      : `DÉFALCATION ${pLabel} (${journalPayments.length} RÈGL.)`}
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Journée :</span>
                    <span className="font-bold">{paymentsJournalItem.dateLabel || formatDateShort(paymentsJournalItem.date || new Date().toISOString())}</span>
                  </div>
                  {paymentsJournalItem.depotName && (
                    <div className="flex justify-between text-black text-[10px] pb-0.5 border-b border-dotted border-black">
                      <span>Dépôt :</span>
                      <span className="font-black uppercase">{paymentsJournalItem.depotName}</span>
                    </div>
                  )}
                  {journalPayFloatTotal > 0 && (
                    <div className="pt-0.5 space-y-0.5 border-b border-dashed border-black pb-1">
                      <div className="text-[10px] font-black uppercase text-black">
                        Fond de Caisse (Départ) :
                      </div>
                      <div className="flex justify-between text-black pl-2">
                        <span>• Fond Billets :</span>
                        <span className="font-bold font-mono">{formatCurrency(journalPayFloatBillets)}</span>
                      </div>
                      <div className="flex justify-between text-black pl-2">
                        <span>• Fond Monnaie :</span>
                        <span className="font-bold font-mono">{formatCurrency(journalPayFloatMonnaie)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black pl-2 pt-0.5 border-t border-dotted border-black">
                        <span>= Total Fond de Caisse :</span>
                        <span className="font-mono">{formatCurrency(journalPayFloatTotal)}</span>
                      </div>
                    </div>
                  )}
                  <div className="pt-0.5 space-y-0.5 border-b border-dashed border-black pb-1">
                    <div className="text-[10px] font-black uppercase text-black">
                      Espèces ({journalPayCash.length}) — Mouvements Nets :
                    </div>
                    <div className="flex justify-between text-black pl-2">
                      <span>• Net Billets :</span>
                      <span className="font-bold font-mono">
                        {journalPayTotalCashBillets >= 0 ? '+' : ''}
                        {formatCurrency(journalPayTotalCashBillets)}
                      </span>
                    </div>
                    <div className="flex justify-between text-black pl-2">
                      <span>• Net Monnaie :</span>
                      <span className="font-bold font-mono">
                        {journalPayTotalCashMonnaie >= 0 ? '+' : ''}
                        {formatCurrency(journalPayTotalCashMonnaie)}
                      </span>
                    </div>
                    <div className="flex justify-between text-black font-black pl-2 pt-0.5 border-t border-dotted border-black">
                      <span>= Encaissé Espèces :</span>
                      <span className="font-mono">{formatCurrency(journalPayTotalCash)}</span>
                    </div>
                  </div>
                  {journalPayFloatTotal > 0 && (
                    <div className="pt-0.5 space-y-0.5 border-b-2 border-black pb-1 bg-slate-100 px-1 rounded-sm">
                      <div className="text-[10px] font-black uppercase text-black">
                        Solde Caisse Espèces (Fond + Mvts) :
                      </div>
                      <div className="flex justify-between text-black pl-2">
                        <span>• Solde Billets :</span>
                        <span className="font-black font-mono">{formatCurrency(journalPaySoldeBillets)}</span>
                      </div>
                      <div className="flex justify-between text-black pl-2">
                        <span>• Solde Monnaie :</span>
                        <span className="font-black font-mono">{formatCurrency(journalPaySoldeMonnaie)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black pl-2 pt-0.5 border-t border-black">
                        <span>= SOLDE CAISSE ESPÈCES :</span>
                        <span className="font-mono">{formatCurrency(journalPaySoldeCash)}</span>
                      </div>
                    </div>
                  )}
                  <div className="flex justify-between text-black font-bold">
                    <span>Chèque ({journalPayCheck.length}) :</span>
                    <span className="font-mono">{formatCurrency(journalPayTotalCheck)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Carte Bancaire ({journalPayCard.length}) :</span>
                    <span className="font-bold font-mono">{formatCurrency(journalPayTotalCard)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Virement ({journalPayTransfer.length}) :</span>
                    <span className="font-bold font-mono">{formatCurrency(journalPayTotalTransfer)}</span>
                  </div>
                  <div className="flex justify-between text-black font-black pt-1 border-t-2 border-black">
                    <span>{paymentsGlobalOnly ? 'TOTAL GLOBAL ENCAISSÉ :' : 'TOTAL ENCAISSÉ :'}</span>
                    <span className="font-mono">{formatCurrency(journalPayTotalAll)}</span>
                  </div>
                  {journalPayFloatTotal > 0 && (
                    <div className="flex justify-between text-black font-black pt-0.5 border-t border-dotted border-black">
                      <span>TOTAL CAISSE (+FOND) :</span>
                      <span className="font-mono">{formatCurrency(journalPayGlobalCaisse)}</span>
                    </div>
                  )}
                </div>

                {/* Detail of Payments (uniquement en mode détaillé) */}
                {!paymentsGlobalOnly && (
                  <div className="border-b-2 border-dashed border-black pb-2">
                    <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                      <span>REÇU · CLIENT · FACTURE</span>
                      <span className="text-right">MODE · MONTANT</span>
                    </div>

                    <div className="py-1 space-y-1.5">
                      {journalPayments.map((pay, idx) => {
                        const split = pay.method === 'CASH' ? getPaymentCashBreakdown(pay) : null;
                        const recSplit =
                          pay.method === 'CASH' && pay.receivedCash !== undefined
                            ? getPaymentReceivedCashBreakdown(pay)
                            : null;
                        const retSplit =
                          pay.method === 'CASH' && pay.returnedChange && pay.returnedChange > 0
                            ? getPaymentReturnedChangeBreakdown(pay)
                            : null;
                        return (
                        <div key={pay.id || idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between font-black text-black">
                            <span>
                              {pay.paymentNumber} · {formatDateShort(pay.date)} {formatTimeOnly(pay.date)}
                            </span>
                            <span className="font-mono">+{formatCurrency(pay.amount)}</span>
                          </div>
                          <div className="flex justify-between text-[9px] text-black">
                            <span className="font-bold truncate pr-1">{pay.clientName}</span>
                            <span className="shrink-0 font-semibold">{getPaymentMethodLabel(pay.method)}</span>
                          </div>
                          {split && (
                            <div className="text-[9px] text-black font-mono space-y-0.5">
                              <div className="flex justify-between">
                                <span>
                                  Net Billets: {split.billets >= 0 ? '+' : ''}
                                  {formatCurrency(split.billets)}
                                </span>
                                <span>
                                  Monnaie: {split.monnaie >= 0 ? '+' : ''}
                                  {formatCurrency(split.monnaie)}
                                </span>
                              </div>
                              {retSplit && recSplit && (
                                <div className="flex justify-between text-[8px]">
                                  <span>Reçu: {formatCurrency(recSplit.billets)}B/{formatCurrency(recSplit.monnaie)}M</span>
                                  <span>Rendu: {formatCurrency(retSplit.billets)}B/{formatCurrency(retSplit.monnaie)}M</span>
                                </div>
                              )}
                            </div>
                          )}
                          <div className="flex justify-between text-[9px] text-black">
                            <span>
                              Réf : {pay.invoiceNumber}
                              {pay.isPartial ? ' [PARTIEL]' : pay.isPartial === false ? ' [SOLDÉ]' : ''}
                            </span>
                            <span>Op : {pay.operator}</span>
                          </div>
                          {pay.isPartial && (
                            <div className="text-[8px] text-black font-mono">
                              {typeof pay.invoiceRemainingAfter === 'number'
                                ? `Reste fac: ${formatCurrency(pay.invoiceRemainingAfter)}`
                                : typeof pay.balanceAfter === 'number'
                                ? `Reste cpt: ${formatCurrency(pay.balanceAfter)}`
                                : ''}
                            </div>
                          )}
                          {pay.referenceNote && (
                            <div className="text-[8px] text-black italic truncate">
                              Note : {pay.referenceNote}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Final Total */}
                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>
                    {journalPayFloatTotal > 0
                      ? 'TOTAL CAISSE (+FOND) :'
                      : paymentsGlobalOnly
                      ? `TOTAL GLOBAL (${pLabel}) :`
                      : `TOTAL RÈGLEMENTS (${pLabel}) :`}
                  </span>
                  <span className="text-sm font-black font-mono">
                    {formatCurrency(journalPayFloatTotal > 0 ? journalPayGlobalCaisse : journalPayTotalAll)}
                  </span>
                </div>
              </div>
              );
            })()}

            {/* 3. REÇU D'ENCAISSEMENT RÈGLEMENT */}
            {isPayment && paymentItem && (
              <div className="py-2.5 border-b-2 border-dashed border-black space-y-1.5 text-[11px]">
                {paymentStatusInfo && (
                  <div className="text-center font-black text-[10px] uppercase border border-black py-0.5 px-1 bg-slate-100">
                    {paymentStatusInfo.statusLabel}
                  </div>
                )}
                <div className="flex justify-between text-black">
                  <span>{paymentStatusInfo?.scope === 'INVOICE' ? 'Facture Référence :' : 'Imputation :'}</span>
                  <span className="font-bold">{paymentItem.invoiceNumber}</span>
                </div>
                <div className="flex justify-between text-black">
                  <span>Client :</span>
                  <span className="font-bold">{paymentItem.clientName}</span>
                </div>
                <div className="flex justify-between text-black">
                  <span>Mode de Règlement :</span>
                  <span className="font-bold">{getPaymentMethodLabel(paymentItem.method)}</span>
                </div>
                {paymentItem.method === 'CASH' && (() => {
                  const split = getPaymentCashBreakdown(paymentItem);
                  return (
                    <div className="flex justify-between text-[10px] text-black font-mono bg-slate-100 px-1.5 py-0.5 rounded border border-black/30">
                      <span>
                        Net Billets:{' '}
                        <strong>
                          {split.billets >= 0 ? '+' : ''}
                          {formatCurrency(split.billets)}
                        </strong>
                      </span>
                      <span>
                        Net Monnaie:{' '}
                        <strong>
                          {split.monnaie >= 0 ? '+' : ''}
                          {formatCurrency(split.monnaie)}
                        </strong>
                      </span>
                    </div>
                  );
                })()}
                <div className="border-t border-black pt-1.5 space-y-1">
                  {(paymentStatusInfo?.scope === 'INVOICE' || paymentStatusInfo?.scope === 'INITIAL_BALANCE') &&
                    typeof paymentStatusInfo.invoiceBefore === 'number' &&
                    typeof paymentStatusInfo.invoiceAfter === 'number' && (
                    <>
                      <div className="flex justify-between text-black text-[10px]">
                        <span>
                          {paymentStatusInfo.scope === 'INITIAL_BALANCE'
                            ? 'Ancien Solde Avant :'
                            : 'Reste Facture Avant :'}
                        </span>
                        <span className="font-mono font-bold">{formatCurrency(paymentStatusInfo.invoiceBefore)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black text-[10px]">
                        <span>
                          {paymentStatusInfo.scope === 'INITIAL_BALANCE'
                            ? 'RESTE ANCIEN SOLDE :'
                            : 'RESTE SUR FACTURE :'}
                        </span>
                        <span className="font-mono">{formatCurrency(paymentStatusInfo.invoiceAfter)}</span>
                      </div>
                    </>
                  )}
                  {paymentBalances && (
                    <div className="flex justify-between text-black">
                      <span>Solde Total Compte :</span>
                      <span className="font-mono font-bold">{formatCurrency(paymentBalances.soldeTotal)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-black text-black">
                    <span>MONTANT RÈGLEMENT :</span>
                    <span className="font-mono text-base">{formatCurrency(paymentItem.amount)}</span>
                  </div>
                  {paymentBalances && (
                    <div className="flex justify-between text-xs font-black text-black pt-0.5 border-t border-dashed border-black">
                      <span>RESTE SOLDE COMPTE :</span>
                      <span className="font-mono">{formatCurrency(paymentBalances.montantRestant)}</span>
                    </div>
                  )}
                </div>
                {paymentItem.receivedCash !== undefined && (() => {
                  const recSplit = getPaymentReceivedCashBreakdown(paymentItem);
                  const retSplit =
                    paymentItem.returnedChange && paymentItem.returnedChange > 0
                      ? getPaymentReturnedChangeBreakdown(paymentItem)
                      : null;
                  return (
                    <div className="pt-1 border-t border-dashed border-black space-y-0.5">
                      <div className="flex justify-between text-black">
                        <span>Espèces Reçues :</span>
                        <span className="font-mono">{formatCurrency(paymentItem.receivedCash)}</span>
                      </div>
                      <div className="flex justify-between text-[10px] text-black font-mono pl-2">
                        <span>Reçu Billets: <strong>{formatCurrency(recSplit.billets)}</strong></span>
                        <span>Monnaie: <strong>{formatCurrency(recSplit.monnaie)}</strong></span>
                      </div>
                      <div className="flex justify-between font-bold text-black">
                        <span>Monnaie Rendue :</span>
                        <span className="font-mono">{formatCurrency(paymentItem.returnedChange || 0)}</span>
                      </div>
                      {retSplit && (
                        <div className="flex justify-between text-[10px] text-black font-mono pl-2">
                          <span>Rendu Billets: <strong>{formatCurrency(retSplit.billets)}</strong></span>
                          <span>Monnaie: <strong>{formatCurrency(retSplit.monnaie)}</strong></span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* 4. FICHE ARTICLE INDIVIDUELLE */}
            {isStockProduct && productItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-b border-dashed border-black pb-2">
                  <div className="text-xs font-black text-black leading-tight">
                    {productItem.name}
                  </div>
                  <div className="flex justify-between text-[10px] text-black mt-1">
                    <span>Réf : <strong className="text-black">{productItem.code}</strong></span>
                    <span>Allée : <strong className="text-black">{productItem.aisleLocation}</strong></span>
                  </div>
                  <div className="text-[10px] text-black">
                    Catégorie : {productItem.category}
                  </div>
                  <div className="text-[10px] font-bold text-black">
                    Dépôt : {productDepotLabel}
                  </div>
                </div>

                <div className="p-2 border-2 border-black rounded text-center my-1">
                  <div className="text-[10px] uppercase font-bold tracking-wider">
                    STOCK PHYSIQUE ({productDepotLabel.toUpperCase()})
                  </div>
                  {(() => {
                    const parts = getStockDisplayParts(productQtyInDepot, productItem);
                    return parts.hasColisage ? (
                      <>
                        <div className="text-xl font-black text-black my-0.5 font-mono leading-tight">
                          {parts.primaryText}
                        </div>
                        <div className="text-xs font-black text-black font-mono">
                          {parts.totalPieces} pcs ({parts.piecesPerCarton} pcs/ctn)
                        </div>
                        {parts.secondaryText && (
                          <div className="text-[10px] font-bold text-black font-mono mb-0.5">
                            {parts.secondaryText}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-xl font-black text-black my-0.5 font-mono">
                        {productQtyInDepot} {productItem.unit}
                      </div>
                    );
                  })()}
                  <div className="text-[10px] font-bold text-black">
                    {productQtyInDepot === 0
                      ? '⚠️ RUPTURE DE STOCK'
                      : productQtyInDepot <= productItem.minStockAlert
                      ? `⚠️ STOCK FAIBLE (Alerte min : ${productItem.minStockAlert})`
                      : '✓ STOCK DISPONIBLE'}
                  </div>
                </div>

                <div className="border-b border-dashed border-black pb-2 space-y-1">
                  {hasProductColisage(productItem) ? (
                    <>
                      <div className="flex justify-between text-black">
                        <span>Prix Carton HT :</span>
                        <span className="font-mono font-bold">{formatCurrency(getCartonSellPriceHT(productItem))}</span>
                      </div>
                      <div className="flex justify-between text-xs font-black text-black">
                        <span>PRIX CARTON ({getPiecesPerCarton(productItem)} pcs) TTC :</span>
                        <span className="font-mono">{formatCurrency(getCartonSellPriceTTC(productItem))}</span>
                      </div>
                      <div className="flex justify-between text-black pt-1 border-t border-dotted border-black">
                        <span>Prix Pièce HT :</span>
                        <span className="font-mono font-bold">{formatCurrency(getPieceSellPriceHT(productItem))}</span>
                      </div>
                      <div className="flex justify-between text-xs font-black text-black">
                        <span>PRIX PIÈCE TTC :</span>
                        <span className="font-mono">{formatCurrency(getPieceSellPriceTTC(productItem))}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-black">
                        <span>Prix Vente HT :</span>
                        <span className="font-mono font-bold">{formatCurrency(productItem.sellPriceHT)}</span>
                      </div>
                      <div className="flex justify-between text-black">
                        <span>TVA ({productItem.vatRate}%) :</span>
                        <span className="font-mono">{formatCurrency(productItem.sellPriceHT * productItem.vatRate / 100)}</span>
                      </div>
                      <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                        <span>PRIX PUBLIC TTC :</span>
                        <span className="font-mono">{formatCurrency(productItem.sellPriceHT * (1 + productItem.vatRate / 100))}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-xs font-bold text-black pt-1 border-t border-dotted border-black">
                    <span>VALEUR TOTALE STOCK TTC :</span>
                    <span className="font-mono font-black">{formatCurrency(getStockSaleValueTTC(productQtyInDepot, productItem))}</span>
                  </div>
                </div>

                {productMovements.length > 0 && (
                  <div className="border-b border-dashed border-black pb-2">
                    <div className="font-black text-[10px] mb-1">
                      MOUVEMENTS ENREGISTRÉS :
                    </div>
                    <div className="space-y-1 text-[9px]">
                      {productMovements.map((m) => (
                        <div key={m.id} className="flex justify-between text-black">
                          <span>{new Date(m.date).toLocaleDateString('fr-FR')} - {m.reason}</span>
                          <span className="font-bold font-mono">
                            {m.type === 'IN' ? `+${m.qty}` : `-${m.qty}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. ÉTAT DE STOCK VALORISÉ COMPLET */}
            {isStockReport && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    SYNTHÈSE STOCK — {reportDepotLabel.toUpperCase()}
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Références :</span>
                    <span className="font-black font-mono">{reportProducts.length}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Unités Physiques :</span>
                    <span className="font-black font-mono">{reportTotalUnits}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Valeur Achat HT :</span>
                    <span className="font-bold font-mono">{formatCurrency(reportTotalValAchatHT)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Valeur Vente TTC :</span>
                    <span className="font-black font-mono">{formatCurrency(reportTotalValVenteTTC)}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px] pt-1 border-t border-black">
                    <span>Alertes Min : <strong>{reportAlertsCount}</strong></span>
                    <span>Ruptures : <strong>{reportRupturesCount}</strong></span>
                  </div>
                </div>

                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>DÉSIGNATION / RÉF</span>
                    <span className="text-right">QTÉ · VAL. STOCK</span>
                  </div>
                  <div className="py-1 space-y-1.5">
                    {reportProducts.map((p) => {
                      const qtyInScope = getProductStockInDepot(p, reportDepotId);
                      const defaultVat = config.taxRateDefault || 19;
                      const unitTTC = hasProductColisage(p)
                        ? getCartonSellPriceTTC(p, defaultVat)
                        : getPieceSellPriceTTC(p, defaultVat);
                      const valTTC = getStockSaleValueTTC(qtyInScope, p, defaultVat);
                      const isOut = qtyInScope === 0;
                      const parts = getStockDisplayParts(qtyInScope, p);
                      const unitShort = getProductUnitShort(p);

                      return (
                        <div key={p.id} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between items-baseline gap-2 font-black text-black">
                            <span className="truncate">{p.name}</span>
                            <span className={`shrink-0 text-right font-mono whitespace-nowrap ${isOut ? 'text-black font-black' : ''}`}>
                              {parts.inlineText}
                            </span>
                          </div>
                          <div className="flex justify-between items-baseline gap-2 text-[9px] text-black">
                            <span className="truncate">
                              {p.code} · {p.aisleLocation} · {formatCurrency(unitTTC)}/{unitShort}
                            </span>
                            <span className="shrink-0 font-mono font-black text-[10px] whitespace-nowrap">
                              {formatCurrency(valTTC)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>VALEUR TOTALE TTC :</span>
                  <span className="text-sm font-black font-mono">{formatCurrency(reportTotalValVenteTTC)}</span>
                </div>
              </div>
            )}

            {/* 6. ÉTAT DÉTAILLÉ DES FACTURES (ARTICLE PAR ARTICLE SUR ROULEAU 80MM) */}
            {isDetailedInvoicesReport && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    SYNTHÈSE DES FACTURES
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Nombre de Factures :</span>
                    <span className="font-black font-mono">{detailedInvoices.length}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total CA Net HT :</span>
                    <span className="font-bold font-mono">{formatCurrency(detailedTotalHT)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Facturé TTC :</span>
                    <span className="font-black font-mono">{formatCurrency(detailedTotalTTC)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Encaissé :</span>
                    <span className="font-bold font-mono">{formatCurrency(detailedTotalPaid)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Reste Dû :</span>
                    <span className="font-bold font-mono">{formatCurrency(detailedTotalRemaining)}</span>
                  </div>
                  {detailedTotalRemises > 0 && (
                    <div className="flex justify-between text-black text-[10px]">
                      <span>Total Remises :</span>
                      <span className="font-mono">- {formatCurrency(detailedTotalRemises)}</span>
                    </div>
                  )}
                </div>

                {/* All Invoices with Full Itemized Details */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="font-black text-black pb-1 border-b border-black text-[10px] uppercase">
                    DÉTAIL ARTICLE PAR ARTICLE PAR FACTURE :
                  </div>
                  <div className="py-1 space-y-2.5">
                    {detailedInvoices.map((inv, idx) => (
                      <div key={inv.id || idx} className="text-[10px] border-b border-dotted border-slate-400 pb-2">
                        {/* Invoice Header */}
                        <div className="flex justify-between font-black text-black text-[11px]">
                          <span>{inv.invoiceNumber}</span>
                          <span className="font-mono">{formatCurrency(inv.totalTTC)}</span>
                        </div>
                        <div className="flex justify-between text-[9px] text-black">
                          <span className="font-bold uppercase">{inv.clientName}</span>
                          <span>{formatDateShort(inv.date)}</span>
                        </div>
                        
                        {/* Articles in this invoice */}
                        <div className="pl-1 pt-1 space-y-0.5 border-l border-slate-300 my-1">
                          {inv.items.map((it, itemIdx) => {
                            const prodRef = findProductForOrderItem(products, it);
                            return (
                            <div key={itemIdx} className="text-[9px] flex justify-between text-black">
                              <span className="truncate pr-1">
                                {formatOrderItemQtyLabel(it, true, prodRef)} · {it.productName}
                                {it.discountPercent > 0 && ` (-${it.discountPercent}%)`}
                              </span>
                              <span className="font-mono shrink-0">{formatCurrency(it.totalTTC)}</span>
                            </div>
                            );
                          })}
                        </div>

                        {/* Timbre fiscal if present */}
                        {(inv.timbreFiscal || 0) > 0 && (
                          <div className="flex justify-between text-[9px] text-black font-semibold">
                            <span>Timbre Fiscal :</span>
                            <span className="font-mono">+ {formatCurrency(inv.timbreFiscal || 0)}</span>
                          </div>
                        )}

                        {/* Invoice settlement state */}
                        <div className="flex justify-between text-[9px] text-black pt-0.5">
                          <span>Payé : <strong className="font-mono">{formatCurrency(inv.paidAmount)}</strong></span>
                          <span>
                            Reste dû :{' '}
                            <strong className="font-mono">
                              {inv.status === 'PAID' ? '0.000 DT (SOLDÉ)' : formatCurrency(inv.remainingAmount)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>TOTAL FACTURÉ TTC :</span>
                  <span className="text-sm font-black font-mono">{formatCurrency(detailedTotalTTC)}</span>
                </div>
              </div>
            )}

            {/* 7. ÉTAT GLOBAL DES CRÉDITS CLIENTS SUR ROULEAU 80MM */}
            {isClientsCreditReport && creditsReportItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    SYNTHÈSE DES CRÉDITS CLIENTS
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Nombre de Débiteurs :</span>
                    <span className="font-black font-mono">
                      {creditsReportItem.clientStats.filter((s: any) => s.totalDue > 0.001).length}
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Solde Départ Global :</span>
                    <span className="font-bold font-mono">{formatCurrency(creditsReportItem.globalTotalInitial)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Facturé TTC :</span>
                    <span className="font-bold font-mono">{formatCurrency(creditsReportItem.globalTotalInvoiced)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Encaissé :</span>
                    <span className="font-bold font-mono">{formatCurrency(creditsReportItem.globalTotalPaid)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                    <span>TOTAL CRÉANCES DUES :</span>
                    <span className="font-mono">{formatCurrency(creditsReportItem.globalTotalDue)}</span>
                  </div>
                </div>

                {/* Clients Debtors List */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>CLIENT (RÉF)</span>
                    <span className="text-right">SOLDE DÛ</span>
                  </div>
                  <div className="py-1 space-y-1.5">
                    {creditsReportItem.clientStats
                      .filter((s: any) => s.totalDue > 0.001)
                      .map((stat: any, idx: number) => (
                        <div key={stat.client.id || idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between font-black text-black">
                            <span className="truncate pr-1 uppercase">{stat.client.name}</span>
                            <span className="font-mono font-black">{formatCurrency(stat.totalDue)}</span>
                          </div>
                          <div className="flex justify-between text-[9px] text-black">
                            <span>{stat.client.code} · Tél: {stat.client.phone || '—'}</span>
                            <span>
                              {stat.initialBal > 0 && `Dép: ${formatCurrency(stat.initialBal)} · `}
                              Fact: {formatCurrency(stat.totalInvoicedTTC)}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>TOTAL CRÉANCE GLOBALE :</span>
                  <span className="text-sm font-black font-mono">{formatCurrency(creditsReportItem.globalTotalDue)}</span>
                </div>
              </div>
            )}

            {/* 8. RELEVÉ DE COMPTE CLIENT INDIVIDUEL SUR ROULEAU 80MM */}
            {isClientAccountStatement && clientStatementItem && (
              <div className="py-2 space-y-2 text-[11px]">
                {/* Client Identification Box */}
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    FICHE DE COMPTE CLIENT
                  </div>
                  <div className="flex justify-between text-black">
                    <span className="font-bold">Client :</span>
                    <span className="font-black uppercase">{clientStatementItem.client.name}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Code : {clientStatementItem.client.code}</span>
                    <span>Tél : {clientStatementItem.client.phone || '—'}</span>
                  </div>
                  {clientStatementItem.client.company && (
                    <div className="text-[10px] text-black">
                      Société : {clientStatementItem.client.company}
                    </div>
                  )}
                  {clientStatementItem.client.matriculeFiscal && (
                    <div className="text-[10px] text-black font-mono font-bold">
                      MF : {clientStatementItem.client.matriculeFiscal}
                    </div>
                  )}
                  {clientStatementItem.client.city && (
                    <div className="text-[10px] text-black">
                      Ville : {clientStatementItem.client.city}
                    </div>
                  )}
                  {clientStatementItem.stat?.initialBal > 0 && (
                    <div className="flex justify-between text-black text-[10px] pt-1 border-t border-black">
                      <span>Solde Départ / Antérieur :</span>
                      <span className="font-bold font-mono">{formatCurrency(clientStatementItem.stat.initialBal)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                    <span>SOLDE RESTANT DÛ :</span>
                    <span className="font-mono text-sm">{formatCurrency(clientStatementItem.currentTotalDue)}</span>
                  </div>
                </div>

                {/* Chronological Ledger Entries */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>DATE · RÉF</span>
                    <span className="text-right">MVT · SOLDE</span>
                  </div>
                  <div className="py-1 space-y-1.5">
                    {clientStatementItem.ledger.map((entry: any, idx: number) => {
                      const isInitial = entry.type === 'INITIAL_BALANCE';
                      const isDebit = entry.debit > 0;
                      return (
                        <div key={idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between font-bold text-black">
                            <span>
                              {isInitial ? 'REPORT' : formatDateShort(entry.date)} · {entry.ref}
                            </span>
                            <span className="font-mono">
                              {isDebit ? `+${formatCurrency(entry.debit)}` : `-${formatCurrency(entry.credit)}`}
                            </span>
                          </div>
                          <div className="flex justify-between text-[9px] text-black">
                            <span className="truncate pr-1">{entry.label}</span>
                            <span>Solde: <strong className="font-mono">{formatCurrency(entry.balanceAfter)}</strong></span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Final Total Statement */}
                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>SOLDE FINAL DÛ :</span>
                  <span className="text-sm font-black font-mono">{formatCurrency(clientStatementItem.currentTotalDue)}</span>
                </div>
              </div>
            )}

            {/* 9. BON D'ENTRÉE EN STOCK SUR ROULEAU THERMIQUE 80MM */}
            {isStockEntry && stockEntryItem && (
              <div className="py-2 space-y-2 text-[11px]">
                {/* Reception Summary Box */}
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    RÉCEPTION MARCHANDISE DÉPÔT
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Dépôt Destination :</span>
                    <span className="font-black uppercase">{stockEntryItem.depotName}</span>
                  </div>
                  {stockEntryItem.supplierName && (
                    <div className="flex justify-between text-black">
                      <span>Fournisseur :</span>
                      <span className="font-bold">{stockEntryItem.supplierName}</span>
                    </div>
                  )}
                  {stockEntryItem.supplierBL && (
                    <div className="flex justify-between text-black">
                      <span>Réf. BL / Facture :</span>
                      <span className="font-mono font-bold">{stockEntryItem.supplierBL}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-black">
                    <span>Nombre d'Articles :</span>
                    <span className="font-mono font-black">{stockEntryItem.items.length}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Total Unités Reçues :</span>
                    <span className="font-mono font-black">{stockEntryItem.totalQty}</span>
                  </div>
                  {stockEntryItem.totalValueHT !== undefined && stockEntryItem.totalValueHT > 0 && (
                    <div className="flex justify-between text-black pt-1 border-t border-black">
                      <span>Valeur Achat HT :</span>
                      <span className="font-mono font-black">{formatCurrency(stockEntryItem.totalValueHT)}</span>
                    </div>
                  )}
                </div>

                {/* Itemized Received Products Table */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>ARTICLE (RÉF / CODE)</span>
                    <span className="text-right">QTÉ REÇUE · P.A HT</span>
                  </div>

                  <div className="py-1 space-y-2">
                    {stockEntryItem.items.map((item, idx) => (
                      <div key={idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1.5">
                        <div className="flex justify-between items-start font-bold">
                          <span className="pr-1 text-black">
                            {idx + 1}. {item.productName}
                          </span>
                          <span className="font-black text-black shrink-0 font-mono">
                            +{item.saleUnit === 'CARTON' && item.packCount ? `${item.packCount} ctn (${item.quantity} pcs)` : item.quantity}
                          </span>
                        </div>
                        <div className="flex justify-between text-[9px] text-black font-sans mt-0.5">
                          <span>Code : {item.productCode}</span>
                          {item.unitPriceHT ? (
                            <span>
                              x {formatCurrency(item.unitPriceHT)} = <strong className="font-mono">{formatCurrency(item.totalHT || (item.saleUnit === 'CARTON' && item.packCount ? item.packCount : item.quantity) * item.unitPriceHT)}</strong>
                            </span>
                          ) : (
                            <span>Entrée en stock</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Total Received Summary */}
                <div className="py-2 border-b-2 border-dashed border-black space-y-1 text-xs">
                  <div className="flex justify-between font-black text-black">
                    <span>TOTAL UNITÉS PHYSIQUES :</span>
                    <span className="font-mono text-sm">{stockEntryItem.totalQty} pièces</span>
                  </div>
                  {stockEntryItem.totalValueHT !== undefined && stockEntryItem.totalValueHT > 0 && (
                    <div className="flex justify-between font-black text-black">
                      <span>VALEUR TOTALE ACHAT HT :</span>
                      <span className="font-mono text-sm">{formatCurrency(stockEntryItem.totalValueHT)}</span>
                    </div>
                  )}
                </div>

                {stockEntryItem.notes && (
                  <div className="text-[10px] text-black italic pb-1">
                    Note : {stockEntryItem.notes}
                  </div>
                )}

                {/* Warehouse Signature Box */}
                <div className="py-2 border-b border-black text-[9px] text-black">
                  <div className="flex justify-between">
                    <div>
                      <div>Visa & Signature Réceptionnaire :</div>
                      <div className="h-10 border-b border-dotted border-black mt-2 w-36"></div>
                    </div>
                    <div className="text-right">
                      <div>Cachet Société / Dépôt :</div>
                      <div className="h-10 border-b border-dotted border-black mt-2 w-36"></div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 10. ÉTAT DE MARGE PAR DATE / PAR MOIS SUR ROULEAU 80MM */}
            {isMarginReport && marginReportItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    {marginReportItem.mode === 'MONTH' ? 'SYNTHÈSE MARGE PAR MOIS' : 'SYNTHÈSE MARGE PAR DATE'}
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Dépôt :</span>
                    <span className="font-bold uppercase">{marginReportItem.depotLabel}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Période :</span>
                    <span className="font-bold text-right">{marginReportItem.periodLabel}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Factures validées :</span>
                    <span className="font-black font-mono">
                      {marginReportItem.totals.invoiceCount} ({marginReportItem.totals.totalPieces} pcs)
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Vente Net HT :</span>
                    <span className="font-bold font-mono">{formatCurrency(marginReportItem.totals.caHT)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Achat Net HT :</span>
                    <span className="font-bold font-mono">{formatCurrency(marginReportItem.totals.costHT)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                    <span>MARGE NET HT :</span>
                    <span className="font-mono">
                      {marginReportItem.totals.marginHT >= 0 ? '+' : ''}
                      {formatCurrency(marginReportItem.totals.marginHT)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px] font-black text-black">
                    <span>Taux de Marge :</span>
                    <span className="font-mono">{marginReportItem.totals.marginRate.toFixed(2)}%</span>
                  </div>
                </div>

                {marginReportItem.detailTab === 'PRODUCTS' ? (
                  <div className="border-b-2 border-dashed border-black pb-2">
                    <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                      <span>ARTICLE (QTÉ)</span>
                      <span className="text-right">MARGE HT (%)</span>
                    </div>
                    <div className="py-1 space-y-1.5">
                      {marginReportItem.productsSummary.map((p: any, idx: number) => {
                        const unitMargin =
                          typeof p.unitMarginHT === 'number'
                            ? p.unitMarginHT
                            : Number(((p.avgUnitSaleHT || 0) - (p.unitCostHT || 0)).toFixed(3));
                        return (
                          <div key={p.key || idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                            <div className="flex justify-between font-bold text-black">
                              <span className="truncate pr-1">{idx + 1}. {p.productName}</span>
                              <span className="font-mono font-black shrink-0">
                                {p.marginHT >= 0 ? '+' : ''}
                                {formatCurrency(p.marginHT)}
                              </span>
                            </div>
                            <div className="flex justify-between text-[9px] text-black font-mono">
                              <span>{p.quantityPieces} pcs · Vente HT: {formatCurrency(p.caHT)}</span>
                              <span>Achat HT: {formatCurrency(p.costHT)} ({Number(p.marginRate || 0).toFixed(2)}%)</span>
                            </div>
                            <div className="flex justify-between text-[8px] text-black font-mono">
                              <span>PUVHT: {formatCurrency(p.avgUnitSaleHT || 0)} · PUAHT: {formatCurrency(p.unitCostHT || 0)}</span>
                              <span>Marge U: {unitMargin >= 0 ? '+' : ''}{formatCurrency(unitMargin)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="border-b-2 border-dashed border-black pb-2">
                    <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                      <span>{marginReportItem.mode === 'MONTH' ? 'MOIS (FACTURES)' : 'DATE (FACTURES)'}</span>
                      <span className="text-right">MARGE HT (%)</span>
                    </div>
                    <div className="py-1 space-y-1.5">
                      {marginReportItem.groups.map((g: any) => (
                        <div key={g.key} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between font-black text-black">
                            <span className="truncate pr-1">
                              {g.label} ({g.invoiceCount} fact.)
                            </span>
                            <span className="font-mono shrink-0">
                              {g.marginHT >= 0 ? '+' : ''}
                              {formatCurrency(g.marginHT)}
                            </span>
                          </div>
                          <div className="flex justify-between text-[9px] text-black font-mono">
                            <span>Vente HT: {formatCurrency(g.caHT)}</span>
                            <span>Achat HT: {formatCurrency(g.costHT)} · {Number(g.marginRate || 0).toFixed(2)}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-1 flex justify-between items-center text-xs font-black text-black border-b border-black pb-2">
                  <span>TOTAL MARGE HT :</span>
                  <span className="text-sm font-black font-mono">
                    {marginReportItem.totals.marginHT >= 0 ? '+' : ''}
                    {formatCurrency(marginReportItem.totals.marginHT)} ({marginReportItem.totals.marginRate.toFixed(2)}%)
                  </span>
                </div>
              </div>
            )}

            {/* 11. ÉTAT ADMIN CAISSE & TRÉSORERIE SUR ROULEAU 80MM */}
            {isTreasuryReport && treasuryReportItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    CONTRÔLE TRÉSORERIE ADMIN
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Dépôt :</span>
                    <span className="font-bold uppercase">{treasuryReportItem.depotLabel}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Période :</span>
                    <span className="font-bold text-right">{treasuryReportItem.periodLabel}</span>
                  </div>
                  <div className="text-[9px] text-black border-b border-dotted border-black pb-1">
                    Global : <span className="font-semibold">{treasuryReportItem.globalModeLabel}</span>
                  </div>

                  <div className="flex justify-between text-black pt-0.5">
                    <span>+ Total Facture ({treasuryReportItem.report.invoiceCount}) :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.totalFacture || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>+ Global :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.globalAmount || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black border-b border-black pb-1 font-black">
                    <span>= Total A (Fact. + Global) :</span>
                    <span className="font-mono">
                      {formatCurrency(treasuryReportItem.report.leftSum || 0)}
                    </span>
                  </div>

                  <div className="flex justify-between text-black pt-0.5">
                    <span>- Facture Non Réglée ({treasuryReportItem.report.unpaidInvoiceCount}) :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.factureNonReglee || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>- Caisse de Jour ({treasuryReportItem.report.paymentCount}) :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.caisseDeJour || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black border-b border-black pb-1 font-black">
                    <span>= Total B (Non Réglée + Caisse) :</span>
                    <span className="font-mono">
                      {formatCurrency(treasuryReportItem.report.rightSum || 0)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-xs font-black text-black pt-1">
                    <span>ÉCART (A - B) :</span>
                    <span className="text-sm font-mono">
                      {(treasuryReportItem.report.ecart || 0) > 0.005 ? '+' : ''}
                      {formatCurrency(treasuryReportItem.report.ecart || 0)}
                    </span>
                  </div>
                  <div className="text-[10px] font-black text-center uppercase border border-black py-0.5 rounded">
                    {Math.abs(treasuryReportItem.report.ecart || 0) <= 0.005
                      ? 'TRÉSORERIE ÉQUILIBRÉE'
                      : (treasuryReportItem.report.ecart || 0) > 0.005
                      ? 'MANQUE EN CAISSE À JUSTIFIER'
                      : 'EXCÉDENT EN CAISSE À JUSTIFIER'}
                  </div>
                </div>

                <div className="border-b-2 border-dashed border-black pb-2 space-y-1 text-[10px]">
                  <div className="font-black text-black border-b border-black pb-0.5 uppercase">
                    Ventilation Caisse de Jour
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Espèces Nets (Billets + Monnaie) :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.caisseCashTotal || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[9px] text-black pl-2">
                    <span>Billets : {formatCurrency(treasuryReportItem.report.caisseCashBillets || 0)}</span>
                    <span>Monnaie : {formatCurrency(treasuryReportItem.report.caisseCashMonnaie || 0)}</span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Chèques :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.caisseCheckTotal || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Carte Bancaire (TPE) :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.caisseCardTotal || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-black">
                    <span>Virements :</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(treasuryReportItem.report.caisseTransferTotal || 0)}
                    </span>
                  </div>
                  {treasuryReportItem.includeFondInCaisse && (treasuryReportItem.report.fondDeCaisseTotal || 0) > 0 && (
                    <div className="flex justify-between text-black font-bold border-t border-dotted border-black pt-0.5">
                      <span>Fond de caisse inclus :</span>
                      <span className="font-mono">
                        {formatCurrency(treasuryReportItem.report.fondDeCaisseTotal || 0)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-black font-black border-t border-black pt-1">
                    <span>Caisse attendue (Fact+Glo-NonRégl.) :</span>
                    <span className="font-mono">
                      {formatCurrency(treasuryReportItem.report.theoriqueAttenduEnCaisse || 0)}
                    </span>
                  </div>
                </div>

                {Array.isArray(treasuryReportItem.report.unpaidInvoices) &&
                  treasuryReportItem.report.unpaidInvoices.length > 0 && (
                    <div className="border-b-2 border-dashed border-black pb-2 space-y-1 text-[9px]">
                      <div className="font-black text-black uppercase border-b border-black pb-0.5">
                        Factures Non Réglées ({treasuryReportItem.report.unpaidInvoices.length})
                      </div>
                      {treasuryReportItem.report.unpaidInvoices.slice(0, 25).map((u: any) => (
                        <div key={u.invoice.id} className="flex justify-between text-black font-mono">
                          <span className="truncate pr-1">
                            {u.invoice.invoiceNumber} · {u.invoice.clientName}
                          </span>
                          <span className="font-bold shrink-0">
                            {formatCurrency(
                              treasuryReportItem.useHistoricalUnpaidAtEnd
                                ? u.unpaidAtPeriodEnd
                                : u.currentRemaining
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* 12. ÉTAT BON DE SORTIE (ARTICLE, QUANTITÉ, VALEUR DE STOCK) SUR ROULEAU 80MM */}
            {isBonSortieReport && bonSortieItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    BON DE SORTIE
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Dépôt :</span>
                    <span className="font-bold uppercase">{bonSortieItem.depotLabel}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Date :</span>
                    <span className="font-bold font-mono">{bonSortieItem.targetDateLabel}</span>
                  </div>
                  {bonSortieDriverName && (
                    <div className="flex justify-between text-black text-[10px]">
                      <span>Chauffeur :</span>
                      <span className="font-black uppercase">{bonSortieDriverName}</span>
                    </div>
                  )}
                  {bonSortieVehiclePlate && (
                    <div className="flex justify-between text-black text-[10px]">
                      <span>Matricule Véhicule :</span>
                      <span className="font-black font-mono uppercase">{bonSortieVehiclePlate}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-black pt-1 border-t border-dotted border-black text-[10px]">
                    <span>Articles :</span>
                    <span className="font-bold font-mono">{bonSortieItem.rows.length}</span>
                  </div>
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                    <span>QUANTITÉ TOTALE :</span>
                    <span className="font-mono">{bonSortieItem.totals.j1PlusBe} unités</span>
                  </div>
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-dotted border-black">
                    <span>VALEUR DE STOCK :</span>
                    <span className="font-mono">{formatCurrency(bonSortieItem.totals.valTTC || 0)}</span>
                  </div>
                </div>

                {/* Liste simplifiée : Article · Quantité (unité réelle) · Valeur de Stock */}
                <div className="border-b-2 border-dashed border-black pb-2">
                  <div className="flex justify-between font-black text-black pb-1 border-b border-black text-[10px]">
                    <span>ARTICLE / RÉF</span>
                    <span className="text-right">QTÉ · VAL. STOCK</span>
                  </div>
                  <div className="py-1 space-y-1.5">
                    {bonSortieItem.rows.map((r: any, idx: number) => {
                      const totParts = getStockDisplayParts(r.totalJ1PlusBE, r.product);
                      return (
                        <div key={r.product.id || idx} className="text-[10px] border-b border-dotted border-slate-300 pb-1">
                          <div className="flex justify-between items-baseline gap-2 font-bold text-black">
                            <span className="truncate">
                              {idx + 1}. {r.product.name}
                            </span>
                            <span className="font-mono font-black shrink-0 whitespace-nowrap">
                              {totParts.inlineText}
                            </span>
                          </div>
                          <div className="flex justify-between items-baseline gap-2 text-[9px] text-black font-mono">
                            <span className="truncate">
                              {r.product.code}
                              {r.product.aisleLocation ? ` · ${r.product.aisleLocation}` : ''}
                            </span>
                            <span className="font-black text-[10px] shrink-0 whitespace-nowrap">
                              {formatCurrency(r.valVenteTTC_J1PlusBE || 0)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 13. ÉTAT ENTRÉE & SORTIE CRÉDIT SUR ROULEAU 80MM */}
            {isCreditInOutReport && creditInOutItem && (
              <div className="py-2 space-y-2 text-[11px]">
                <div className="border-2 border-black p-2 rounded space-y-1">
                  <div className="text-center font-black text-xs uppercase border-b border-black pb-1">
                    ENTRÉE &amp; SORTIE CRÉDIT
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Dépôt :</span>
                    <span className="font-bold uppercase">{creditInOutItem.depotLabel}</span>
                  </div>
                  <div className="flex justify-between text-black text-[10px]">
                    <span>Période :</span>
                    <span className="font-bold text-right">{creditInOutItem.periodLabel}</span>
                  </div>
                  <div className="text-[9px] text-black border-b border-dotted border-black pb-1">
                    Source Entrée : <span className="font-semibold">{creditInOutItem.scopeModeLabel}</span>
                  </div>

                  <div className="flex justify-between text-black pt-0.5 font-black">
                    <span>+ ENTRÉE CRÉDIT ({creditInOutItem.report.entreeCount || 0}) :</span>
                    <span className="font-mono">
                      +{formatCurrency(creditInOutItem.report.totalEntreeCredit || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[9px] text-black pl-2">
                    <span>Ancien Solde Départ :</span>
                    <span className="font-mono">
                      {formatCurrency(creditInOutItem.report.entreeInitialBalanceAmount || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[9px] text-black pl-2 border-b border-dotted border-black pb-1">
                    <span>Factures Antérieures :</span>
                    <span className="font-mono">
                      {formatCurrency(creditInOutItem.report.entreePriorInvoicesAmount || 0)}
                    </span>
                  </div>

                  <div className="flex justify-between text-black pt-0.5 font-black">
                    <span>− SORTIE CRÉDIT ({creditInOutItem.report.sortieCount || 0}) :</span>
                    <span className="font-mono">
                      -{formatCurrency(creditInOutItem.report.totalSortieCredit || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[9px] text-black pl-2 border-b border-black pb-1">
                    <span>Impayées / Partielles :</span>
                    <span className="font-mono">
                      {creditInOutItem.report.sortieUnpaidOnlyCount || 0} /{' '}
                      {creditInOutItem.report.sortiePartialCount || 0}
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-xs font-black text-black pt-1">
                    <span>SOLDE NET (E − S) :</span>
                    <span className="text-sm font-mono">
                      {(creditInOutItem.report.soldeNetFlux || 0) > 0.005 ? '+' : ''}
                      {formatCurrency(creditInOutItem.report.soldeNetFlux || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px] text-black font-bold border-t border-dotted border-black pt-1">
                    <span>Total Créances Clients :</span>
                    <span className="font-mono">
                      {formatCurrency(creditInOutItem.report.globalTotalDue || 0)}
                    </span>
                  </div>
                </div>

                {Array.isArray(creditInOutItem.report.entreeItems) &&
                  creditInOutItem.report.entreeItems.length > 0 && (
                    <div className="border-b-2 border-dashed border-black pb-2 space-y-1 text-[9px]">
                      <div className="font-black text-black uppercase border-b border-black pb-0.5">
                        Entrées · Anciens Soldes ({creditInOutItem.report.entreeItems.length})
                      </div>
                      {creditInOutItem.report.entreeItems.slice(0, 30).map((e: any) => (
                        <div key={e.payment.id} className="border-b border-dotted border-slate-300 pb-0.5 text-black">
                          <div className="flex justify-between font-bold">
                            <span className="truncate pr-1">
                              {formatDateShort(e.payment.date)} · {e.payment.clientName}
                            </span>
                            <span className="font-mono shrink-0">
                              +{formatCurrency(e.entreeAmount || 0)}
                            </span>
                          </div>
                          <div className="text-[8px] font-mono truncate">
                            {e.payment.paymentNumber} · {e.linkedRefs}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {Array.isArray(creditInOutItem.report.sortieItems) &&
                  creditInOutItem.report.sortieItems.length > 0 && (
                    <div className="border-b-2 border-dashed border-black pb-2 space-y-1 text-[9px]">
                      <div className="font-black text-black uppercase border-b border-black pb-0.5">
                        Sorties · Fact. Non Réglées ({creditInOutItem.report.sortieItems.length})
                      </div>
                      {creditInOutItem.report.sortieItems.slice(0, 30).map((s: any) => (
                        <div key={s.invoice.id} className="border-b border-dotted border-slate-300 pb-0.5 text-black">
                          <div className="flex justify-between font-bold">
                            <span className="truncate pr-1">
                              {s.invoice.invoiceNumber} · {s.invoice.clientName}
                            </span>
                            <span className="font-mono shrink-0">
                              -{formatCurrency(s.remainingAmount || 0)}
                            </span>
                          </div>
                          <div className="flex justify-between text-[8px] font-mono">
                            <span>{formatDateShort(s.invoice.date)} · TTC {formatCurrency(s.totalTTC || 0)}</span>
                            <span>Payé {formatCurrency(s.paidAmount || 0)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* Barcode & Footer at Bottom of Continuous Roll */}
            <div className="pt-2.5 pb-1 flex flex-col items-center">
              <BarcodeDisplay code={docCode} height={34} showText={true} />
              <div className="text-[9px] text-black text-center mt-2 font-sans font-semibold">
                Merci de votre visite et de votre confiance.
              </div>
              <div className="text-[8px] text-black text-center font-sans">
                Ste Zitouni Frères de commerce · StockPDA Pro
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="px-3 sm:px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
          >
            Fermer
          </button>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 justify-end">
            <button
              onClick={() => handlePrint(false)}
              className="px-2.5 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-bold rounded-lg border border-slate-600 cursor-pointer transition-colors"
              title="Imprimer ou enregistrer en PDF format A4"
            >
              Système A4
            </button>
            <button
              onClick={() => handlePrint(true)}
              className="px-2.5 py-2 bg-slate-700 hover:bg-slate-600 text-amber-300 text-[11px] font-bold rounded-lg border border-slate-600 flex items-center gap-1 cursor-pointer transition-colors"
              title="Impression navigateur / spouleur système 80mm"
            >
              <Printer size={13} />
              <span>Système 80mm</span>
            </button>
            <button
              onClick={handlePrintRawBT}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer transition-colors"
              title="Imprimer sur imprimante Bluetooth déjà associée dans Android via RawBT"
            >
              <Smartphone size={14} />
              <span>Bluetooth RawBT</span>
            </button>
            <button
              onClick={handlePrintBluetoothBLE}
              disabled={btBusy}
              className="px-3 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer transition-colors"
              title="Connexion et impression directe Bluetooth (ZPL / CPCL / ESC-POS)"
            >
              {btBusy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Bluetooth size={14} className="stroke-[2.5]" />
              )}
              <span>{btStatus.mode === 'NATIVE_ANDROID' ? 'Bluetooth BT' : 'Bluetooth BLE'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
