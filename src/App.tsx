import React, { useState, useMemo, useCallback, Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { HeaderPDA } from './components/HeaderPDA';
import { BottomNavPDA } from './components/BottomNavPDA';
import { ReportSwitcherBar, type ReportModalId } from './components/ReportSwitcherBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StockView } from './views/StockView';
import type { PrintableType } from './components/PrintReceiptModal';
import type { AppExitedSummary } from './components/QuitAppModal';
import { Product, Invoice } from './types';
import { getFirstPermittedTab } from './utils/permissions';
import { isProductActive } from './utils/packaging';
import { APP_VERSION_LABEL } from './utils/appVersion';
import { ScanBarcode, Lock, CheckCircle2, RotateCcw, ShieldCheck } from 'lucide-react';

const OrdersView = lazy(() => import('./views/OrdersView').then((m) => ({ default: m.OrdersView })));
const InvoicesView = lazy(() => import('./views/InvoicesView').then((m) => ({ default: m.InvoicesView })));
const PaymentsView = lazy(() => import('./views/PaymentsView').then((m) => ({ default: m.PaymentsView })));

const ScannerModal = lazy(() => import('./components/ScannerModal').then((m) => ({ default: m.ScannerModal })));
const PrintReceiptModal = lazy(() => import('./components/PrintReceiptModal').then((m) => ({ default: m.PrintReceiptModal })));
const DownloadAppModal = lazy(() => import('./components/DownloadAppModal').then((m) => ({ default: m.DownloadAppModal })));
const ConsultationStockModal = lazy(() => import('./components/ConsultationStockModal').then((m) => ({ default: m.ConsultationStockModal })));
const ConsultationFacturesJourModal = lazy(() => import('./components/ConsultationFacturesJourModal').then((m) => ({ default: m.ConsultationFacturesJourModal })));
const EtatStockModal = lazy(() => import('./components/EtatStockModal').then((m) => ({ default: m.EtatStockModal })));
const EtatBonSortieModal = lazy(() => import('./components/EtatBonSortieModal').then((m) => ({ default: m.EtatBonSortieModal })));
const EtatArticlesInactifsModal = lazy(() => import('./components/EtatArticlesInactifsModal').then((m) => ({ default: m.EtatArticlesInactifsModal })));
const EtatFacturesDetailleModal = lazy(() => import('./components/EtatFacturesDetailleModal').then((m) => ({ default: m.EtatFacturesDetailleModal })));
const EtatCreditsModal = lazy(() => import('./components/EtatCreditsModal').then((m) => ({ default: m.EtatCreditsModal })));
const EtatEntreeSortieCreditModal = lazy(() => import('./components/EtatEntreeSortieCreditModal').then((m) => ({ default: m.EtatEntreeSortieCreditModal })));
const EtatMargeModal = lazy(() => import('./components/EtatMargeModal').then((m) => ({ default: m.EtatMargeModal })));
const EtatCaisseTresorerieModal = lazy(() => import('./components/EtatCaisseTresorerieModal').then((m) => ({ default: m.EtatCaisseTresorerieModal })));
const CompanySettingsModal = lazy(() => import('./components/CompanySettingsModal').then((m) => ({ default: m.CompanySettingsModal })));
const BonEntreeModal = lazy(() => import('./components/BonEntreeModal').then((m) => ({ default: m.BonEntreeModal })));
const DepotAuthModal = lazy(() => import('./components/DepotAuthModal').then((m) => ({ default: m.DepotAuthModal })));
const BackupRestoreModal = lazy(() => import('./components/BackupRestoreModal').then((m) => ({ default: m.BackupRestoreModal })));
const CloudSupervisionModal = lazy(() => import('./components/CloudSupervisionModal').then((m) => ({ default: m.CloudSupervisionModal })));
const QuitAppModal = lazy(() => import('./components/QuitAppModal').then((m) => ({ default: m.QuitAppModal })));

function TabSuspenseFallback() {
  return (
    <div className="flex-1 flex items-center justify-center bg-slate-950 text-xs text-slate-400">
      Chargement…
    </div>
  );
}

function PDAAppContent() {
  const {
    products,
    activeTab,
    setActiveTab,
    deviceMode,
    ruggedBezel,
    accessRole,
    isSuperAdmin,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  // Scanner modal state
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerCallback, setScannerCallback] = useState<((prod: Product) => void) | null>(null);

  // Download / Install, Backup & Cloud modals state
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Unified Consultation & États modal state
  const [activeReportModal, setActiveReportModal] = useState<ReportModalId | null>(null);
  const [creditsModalClientId, setCreditsModalClientId] = useState<string | undefined>(undefined);

  // Paramétrage Société & Bons d'Entrée & Authentification Dépôt & Quitter
  const [isCompanySettingsOpen, setIsCompanySettingsOpen] = useState(false);
  const [isBonEntreeOpen, setIsBonEntreeOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isQuitModalOpen, setIsQuitModalOpen] = useState(false);
  const [exitedSummary, setExitedSummary] = useState<AppExitedSummary | null>(null);

  // Settlement prefill
  const [invoiceForPayment, setInvoiceForPayment] = useState<Invoice | null>(null);
  const [clientForPayment, setClientForPayment] = useState<string | null>(null);

  // Thermal Receipt & Continuous Roll Modal
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printData, setPrintData] = useState<{
    type: PrintableType;
    item: any;
  } | null>(null);

  const handleOpenScanner = useCallback((callback?: (prod: Product) => void) => {
    if (callback) {
      setScannerCallback(() => callback);
    } else {
      setScannerCallback(null);
    }
    setIsScannerOpen(true);
  }, []);

  const handleOpenPaymentForInvoice = useCallback(
    (invoice: Invoice) => {
      setActiveReportModal(null);
      setClientForPayment(null);
      setInvoiceForPayment(invoice);
      setActiveTab('payments');
    },
    [setActiveTab]
  );

  const handleOpenPaymentForClient = useCallback(
    (clientId: string) => {
      setActiveReportModal(null);
      setInvoiceForPayment(null);
      setClientForPayment(clientId);
      setActiveTab('payments');
    },
    [setActiveTab]
  );

  const handleOpenCreditsModal = useCallback((clientId?: string) => {
    setCreditsModalClientId(clientId);
    setActiveReportModal('credits');
  }, []);

  const canStockReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_stock_consultation'));
  const canTodayInvoices =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_today_invoices'));
  const canEtatStock =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_stock_report'));
  const canBonSortie =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_bon_sortie'));
  const canInactiveProducts =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_inactive_products'));
  const canDetailedInvoices =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_detailed_invoices'));
  const canCreditsReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_credits'));
  const canCreditFlowReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_credit_flow'));
  const canViewMarginReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_margin_report'));
  const canViewTreasuryReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_treasury'));

  const allowedReports = useMemo(
    () => ({
      stock: canStockReport,
      today_invoices: canTodayInvoices,
      etat_stock: canEtatStock,
      bon_sortie: canBonSortie,
      inactifs: canInactiveProducts,
      detailed_invoices: canDetailedInvoices,
      credits: canCreditsReport,
      credit_flow: canCreditFlowReport,
      margin: canViewMarginReport,
      treasury: canViewTreasuryReport,
    }),
    [
      canStockReport,
      canTodayInvoices,
      canEtatStock,
      canBonSortie,
      canInactiveProducts,
      canDetailedInvoices,
      canCreditsReport,
      canCreditFlowReport,
      canViewMarginReport,
      canViewTreasuryReport,
    ]
  );

  const inactiveProductsCount = useMemo(
    () => products.filter((p) => !isProductActive(p)).length,
    [products]
  );

  const renderReportSwitcher = (current: ReportModalId) => (
    <ReportSwitcherBar
      activeReport={current}
      onSwitch={(next) => {
        if (next === 'credits') {
          setCreditsModalClientId(undefined);
        }
        setActiveReportModal(next);
      }}
      allowedReports={allowedReports}
      inactiveCount={inactiveProductsCount}
    />
  );

  const handleOpenPrintReceipt = useCallback((data: { type: PrintableType; item: any }) => {
    setPrintData(data);
    setIsPrintModalOpen(true);
  }, []);

  const canCameraScan = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canPayCreate = hasFormAccess('payments') && hasActionAccess('payments.create');
  const canBonEntree = hasFormAccess('bon_entree');

  const openScannerToolbar = useMemo(
    () => (canCameraScan ? () => handleOpenScanner() : undefined),
    [canCameraScan, handleOpenScanner]
  );
  const openDownloadModal = useMemo(
    () => (isSuperAdmin ? () => setIsDownloadModalOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openStockConsultation = useMemo(
    () => (canStockReport ? () => setActiveReportModal('stock') : undefined),
    [canStockReport]
  );
  const openTodayInvoices = useMemo(
    () => (canTodayInvoices ? () => setActiveReportModal('today_invoices') : undefined),
    [canTodayInvoices]
  );
  const openEtatStock = useMemo(
    () => (canEtatStock ? () => setActiveReportModal('etat_stock') : undefined),
    [canEtatStock]
  );
  const openBonSortie = useMemo(
    () => (canBonSortie ? () => setActiveReportModal('bon_sortie') : undefined),
    [canBonSortie]
  );
  const openInactiveProducts = useMemo(
    () => (canInactiveProducts ? () => setActiveReportModal('inactifs') : undefined),
    [canInactiveProducts]
  );
  const openDetailedInvoices = useMemo(
    () => (canDetailedInvoices ? () => setActiveReportModal('detailed_invoices') : undefined),
    [canDetailedInvoices]
  );
  const openCreditsModalGlobal = useMemo(
    () => (canCreditsReport ? () => handleOpenCreditsModal() : undefined),
    [canCreditsReport, handleOpenCreditsModal]
  );
  const openCreditFlowReport = useMemo(
    () => (canCreditFlowReport ? () => setActiveReportModal('credit_flow') : undefined),
    [canCreditFlowReport]
  );
  const openMarginReport = useMemo(
    () => (canViewMarginReport ? () => setActiveReportModal('margin') : undefined),
    [canViewMarginReport]
  );
  const openTreasuryReport = useMemo(
    () => (canViewTreasuryReport ? () => setActiveReportModal('treasury') : undefined),
    [canViewTreasuryReport]
  );
  const openCompanySettings = useMemo(
    () => (isSuperAdmin ? () => setIsCompanySettingsOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openAuthModal = useCallback(() => setIsAuthModalOpen(true), []);
  const openBackupModal = useMemo(
    () => (isSuperAdmin ? () => setIsBackupModalOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openCloudModal = useCallback(() => setIsCloudModalOpen(true), []);
  const openQuitModal = useCallback(() => setIsQuitModalOpen(true), []);

  const openBonEntreeCallback = useMemo(
    () => (canBonEntree ? () => setIsBonEntreeOpen(true) : undefined),
    [canBonEntree]
  );
  const openNavigateToInvoices = useMemo(
    () => (hasFormAccess('invoices') ? () => setActiveTab('invoices') : undefined),
    [hasFormAccess, setActiveTab]
  );
  const handleBottomNavScan = useCallback(() => handleOpenScanner(), [handleOpenScanner]);

  const headerProps = useMemo(
    () => ({
      onOpenScanner: openScannerToolbar,
      onOpenDownloadModal: openDownloadModal,
      onOpenStockConsultation: openStockConsultation,
      onOpenTodayInvoices: openTodayInvoices,
      onOpenEtatStock: openEtatStock,
      onOpenBonSortie: openBonSortie,
      onOpenInactiveProducts: openInactiveProducts,
      onOpenDetailedInvoices: openDetailedInvoices,
      onOpenCreditsModal: openCreditsModalGlobal,
      onOpenCreditFlowReport: openCreditFlowReport,
      onOpenMarginReport: openMarginReport,
      onOpenTreasuryReport: openTreasuryReport,
      onOpenCompanySettings: openCompanySettings,
      onOpenAuthModal: openAuthModal,
      onOpenBackupModal: openBackupModal,
      onOpenCloudModal: openCloudModal,
      onOpenQuitModal: openQuitModal,
    }),
    [
      openScannerToolbar,
      openDownloadModal,
      openStockConsultation,
      openTodayInvoices,
      openEtatStock,
      openBonSortie,
      openInactiveProducts,
      openDetailedInvoices,
      openCreditsModalGlobal,
      openCreditFlowReport,
      openMarginReport,
      openTreasuryReport,
      openCompanySettings,
      openAuthModal,
      openBackupModal,
      openCloudModal,
      openQuitModal,
    ]
  );

  // Render current active tab content (strictly respecting form permissions)
  const renderTabContent = () => {
    const canStock = hasFormAccess('stock');
    const canOrders = hasFormAccess('orders');
    const canInvoices = hasFormAccess('invoices');
    const canPayments = hasFormAccess('payments');

    if (!canStock && !canOrders && !canInvoices && !canPayments) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-950">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center text-amber-400">
            <Lock size={26} />
          </div>
          <h3 className="text-sm font-black text-white uppercase">Accès aux formulaires limité</h3>
          <p className="text-xs text-slate-400 max-w-xs">
            Aucun formulaire principal (Stock, Commandes, Factures, Règlements) n'est activé pour ce compte.
            {hasFormAccess('reports') && " Utilisez la barre d'États ci-dessus pour consulter vos rapports autorisés."}
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-1">
            {canBonEntree && (
              <button
                onClick={() => setIsBonEntreeOpen(true)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Ouvrir Bon d'Entrée
              </button>
            )}
            <button
              onClick={() => setIsAuthModalOpen(true)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Changer d'utilisateur
            </button>
          </div>
        </div>
      );
    }

    const isTabPermitted =
      (activeTab === 'stock' && canStock) ||
      (activeTab === 'orders' && canOrders) ||
      (activeTab === 'invoices' && canInvoices) ||
      (activeTab === 'payments' && canPayments);

    const targetTab = isTabPermitted ? activeTab : getFirstPermittedTab(hasFormAccess);

    switch (targetTab) {
      case 'stock':
        return (
          <StockView
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onNavigateToInvoices={openNavigateToInvoices}
            onOpenBonEntree={openBonEntreeCallback}
            onOpenBonSortie={openBonSortie}
            onOpenInactiveProducts={openInactiveProducts}
          />
        );
      case 'orders':
        return (
          <Suspense fallback={<TabSuspenseFallback />}>
            <OrdersView
              onOpenScanner={handleOpenScanner}
              onOpenPrintReceipt={handleOpenPrintReceipt}
            />
          </Suspense>
        );
      case 'invoices':
        return (
          <Suspense fallback={<TabSuspenseFallback />}>
            <InvoicesView
              onOpenScanner={handleOpenScanner}
              onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
              onOpenPrintReceipt={handleOpenPrintReceipt}
              onOpenDetailedInvoices={openDetailedInvoices}
              onOpenCreditsModal={openCreditsModalGlobal}
              onOpenMarginReport={openMarginReport}
            />
          </Suspense>
        );
      case 'payments':
        return (
          <Suspense fallback={<TabSuspenseFallback />}>
            <PaymentsView
              initialInvoiceToPay={invoiceForPayment}
              onClearInitialInvoice={() => setInvoiceForPayment(null)}
              initialClientIdToPay={clientForPayment}
              onClearInitialClient={() => setClientForPayment(null)}
              onOpenPrintReceipt={handleOpenPrintReceipt}
              onOpenCreditsModal={openCreditsModalGlobal}
              onOpenTreasuryReport={openTreasuryReport}
            />
          </Suspense>
        );
      default:
        return (
          <Suspense fallback={<TabSuspenseFallback />}>
            <OrdersView
              onOpenScanner={handleOpenScanner}
              onOpenPrintReceipt={handleOpenPrintReceipt}
            />
          </Suspense>
        );
    }
  };

  const showScanner = canCameraScan && isScannerOpen;
  const showDownload = isSuperAdmin && isDownloadModalOpen;
  const showBackup = isSuperAdmin && isBackupModalOpen;
  const showCloud = isCloudModalOpen;
  const showStockConsult = canStockReport && activeReportModal === 'stock';
  const showTodayInvoices = canTodayInvoices && activeReportModal === 'today_invoices';
  const showEtatStock = canEtatStock && activeReportModal === 'etat_stock';
  const showBonSortie = canBonSortie && activeReportModal === 'bon_sortie';
  const showInactiveProducts = canInactiveProducts && activeReportModal === 'inactifs';
  const showDetailedInvoices = canDetailedInvoices && activeReportModal === 'detailed_invoices';
  const showCreditsReport = canCreditsReport && activeReportModal === 'credits';
  const showCreditFlowReport = canCreditFlowReport && activeReportModal === 'credit_flow';
  const showMarginReport = canViewMarginReport && activeReportModal === 'margin';
  const showTreasuryReport = canViewTreasuryReport && activeReportModal === 'treasury';
  const showCompanySettings = isSuperAdmin && isCompanySettingsOpen;
  const showBonEntree = canBonEntree && isBonEntreeOpen;
  const showPrintModal = isPrintModalOpen;
  const showAuthModal = !exitedSummary && (accessRole === null || isAuthModalOpen);
  const showQuitModal = isQuitModalOpen;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center">
      {/* Offline Status Floating Pill */}
      <OfflineIndicator />

      {/* If deviceMode is expanded (Desktop mode) */}
      {deviceMode === 'expanded' ? (
        <div className="w-full h-screen flex flex-col">
          <HeaderPDA {...headerProps} />
          <main className="flex-1 flex flex-col min-h-0 overflow-hidden max-w-7xl w-full mx-auto p-2 sm:p-4">
            <div className="flex-1 flex flex-col min-h-0 rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-2xl">
              {renderTabContent()}
              <BottomNavPDA onOpenScanner={handleBottomNavScan} />
            </div>
          </main>
        </div>
      ) : (
        /* PDA Handheld Mode */
        <div className="w-full flex justify-center items-center p-0 sm:p-4 md:p-6 lg:p-8">
          {ruggedBezel ? (
            /* Rugged Industrial Handheld Enclosure (Zebra/Honeywell style) */
            <div className="relative w-full max-w-[440px] h-[100dvh] sm:h-[840px] bg-slate-900 sm:rounded-[42px] sm:border-[8px] sm:border-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden sm:ring-4 sm:ring-slate-950">
              {/* Rugged Top Emitter & Scanner Lens */}
              <div className="hidden sm:flex items-center justify-between px-6 py-2 bg-slate-900 border-b border-slate-800/80 shrink-0 select-none">
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-[10px] font-mono font-bold text-slate-400">ZEBRA / HONEYWELL COMPATIBLE</span>
                </div>
                <div className="w-16 h-2 rounded-full bg-red-950 border border-red-700/60 shadow-[0_0_8px_#ef4444]" />
              </div>

              {/* Touch Screen Area */}
              <div className="flex-1 flex flex-col min-h-0 bg-slate-950 overflow-hidden relative">
                <HeaderPDA {...headerProps} />
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
                  {renderTabContent()}
                </div>
                <BottomNavPDA onOpenScanner={handleBottomNavScan} />
              </div>

              {/* Rugged Bottom Chin with Physical Scan & Keypad Grips */}
              <div className="hidden sm:flex items-center justify-between px-6 py-2.5 bg-slate-900 border-t border-slate-800 shrink-0 select-none">
                <div className="w-8 h-2 rounded-full bg-slate-800" />

                {canCameraScan ? (
                  <button
                    onClick={() => handleOpenScanner()}
                    className="px-6 py-1.5 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl font-black text-xs tracking-wider flex items-center gap-1.5 shadow-lg shadow-amber-500/20 border-2 border-slate-800 transition-all cursor-pointer"
                    title="Déclencheur Matériel Laser"
                  >
                    <ScanBarcode size={15} />
                    <span>DÉCLENCHEUR SCAN</span>
                  </button>
                ) : (
                  <div className="text-[10px] font-mono text-slate-500">SESSION RESTREINTE</div>
                )}

                <div className="w-8 h-2 rounded-full bg-slate-800" />
              </div>
            </div>
          ) : (
            /* Clean Full Mobile View */
            <div className="w-full max-w-[430px] h-[100dvh] flex flex-col bg-slate-950 overflow-hidden border-x border-slate-800 shadow-2xl">
              <HeaderPDA {...headerProps} />
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {renderTabContent()}
              </div>
              <BottomNavPDA onOpenScanner={handleBottomNavScan} />
            </div>
          )}
        </div>
      )}

      {/* Strictly Conditional & Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {showScanner && (
          <ScannerModal
            isOpen
            onClose={() => setIsScannerOpen(false)}
            onProductScanned={(prod) => {
              if (scannerCallback) {
                scannerCallback(prod);
              }
            }}
            title="Scanner Code-Barres Laser"
          />
        )}

        {showDownload && (
          <DownloadAppModal
            isOpen
            onClose={() => setIsDownloadModalOpen(false)}
          />
        )}

        {showBackup && (
          <BackupRestoreModal
            isOpen
            onClose={() => setIsBackupModalOpen(false)}
          />
        )}

        {showCloud && (
          <CloudSupervisionModal
            isOpen
            onClose={() => setIsCloudModalOpen(false)}
          />
        )}

        {showStockConsult && (
          <ConsultationStockModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('stock')}
          />
        )}

        {showTodayInvoices && (
          <ConsultationFacturesJourModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('today_invoices')}
          />
        )}

        {showEtatStock && (
          <EtatStockModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('etat_stock')}
          />
        )}

        {showBonSortie && (
          <EtatBonSortieModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('bon_sortie')}
          />
        )}

        {showInactiveProducts && (
          <EtatArticlesInactifsModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            reportSwitcher={renderReportSwitcher('inactifs')}
          />
        )}

        {showDetailedInvoices && (
          <EtatFacturesDetailleModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('detailed_invoices')}
          />
        )}

        {showCreditsReport && (
          <EtatCreditsModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            onOpenPaymentForClient={canPayCreate ? handleOpenPaymentForClient : undefined}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            initialClientId={creditsModalClientId}
            reportSwitcher={renderReportSwitcher('credits')}
          />
        )}

        {showCreditFlowReport && (
          <EtatEntreeSortieCreditModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            reportSwitcher={renderReportSwitcher('credit_flow')}
          />
        )}

        {showMarginReport && (
          <EtatMargeModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('margin')}
          />
        )}

        {showTreasuryReport && (
          <EtatCaisseTresorerieModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('treasury')}
          />
        )}

        {showCompanySettings && (
          <CompanySettingsModal
            isOpen
            onClose={() => setIsCompanySettingsOpen(false)}
          />
        )}

        {showBonEntree && (
          <BonEntreeModal
            isOpen
            onClose={() => setIsBonEntreeOpen(false)}
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
          />
        )}

        {showPrintModal && (
          <PrintReceiptModal
            isOpen
            onClose={() => setIsPrintModalOpen(false)}
            data={printData}
          />
        )}

        {showAuthModal && (
          <DepotAuthModal
            isOpen
            canDismiss={accessRole !== null}
            onClose={() => setIsAuthModalOpen(false)}
          />
        )}

        {showQuitModal && (
          <QuitAppModal
            isOpen
            onClose={() => setIsQuitModalOpen(false)}
            onAppExited={(summary) => setExitedSummary(summary)}
          />
        )}
      </Suspense>

      {/* Écran de fermeture sécurisée (pour navigateurs / PWA où window.close est bloqué) */}
      {exitedSummary && (
        <div className="fixed inset-0 z-[130] bg-slate-950 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/40 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 size={30} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-black text-white uppercase tracking-wide">
                Application Sauvegardée &amp; Fermée
              </h2>
              <p className="text-xs text-slate-300">
                Toutes vos données ont été sauvegardées en toute sécurité à{' '}
                <strong className="text-emerald-400 font-mono">{exitedSummary.savedAt}</strong>.
              </p>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-300 space-y-1.5 text-left">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <ShieldCheck size={14} />
                <span>Résumé enregistré sur l&apos;appareil :</span>
              </div>
              <div className="text-slate-400">
                {exitedSummary.counts.products} articles · {exitedSummary.counts.clients} clients ·{' '}
                {exitedSummary.counts.orders} commandes · {exitedSummary.counts.invoices} factures ·{' '}
                {exitedSummary.counts.payments} règlements
              </div>
              {exitedSummary.backupFileSavedPath && (
                <div className="text-emerald-300 font-medium">
                  Fichier Back Up : {exitedSummary.backupFileSavedPath}
                </div>
              )}
              {exitedSummary.syncedToCloud && (
                <div className="text-sky-300 font-medium">
                  Synchronisation Google Cloud terminée.
                </div>
              )}
              {exitedSummary.cloudPending && (
                <div className="text-amber-300 font-medium">
                  Copie locale sécurisée (envoi Cloud reprendra à la prochaine connexion).
                </div>
              )}
            </div>

            <p className="text-[11px] text-slate-400">
              Vous pouvez maintenant fermer cet onglet ou cette fenêtre en toute tranquillité.
            </p>

            <button
              onClick={() => setExitedSummary(null)}
              className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw size={15} />
              <span>Rouvrir l&apos;application</span>
            </button>

            <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-slate-400">
              {APP_VERSION_LABEL}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <PDAAppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
