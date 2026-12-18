import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useOfflineReadiness } from '../utils/pwaOffline';
import { generateStandaloneAndroidHtml } from '../utils/exportStandaloneAndroidApp';
import {
  APK_INFO,
  downloadAndroidApkConfig,
  downloadAndroidApkBuilderBundle,
} from '../utils/apkGenerator';
import {
  saveBackupToLocalVault,
  saveTextFileCrossPlatform,
} from '../utils/backupDownload';
import { useApp } from '../context/AppContext';
import { APP_VERSION, APP_CREATOR } from '../utils/appVersion';
import {
  Download,
  Smartphone,
  QrCode,
  Copy,
  Check,
  X,
  Database,
  FileSpreadsheet,
  Share2,
  HardDriveDownload,
  Upload,
  WifiOff,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
  FileCode2,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  ArrowRight,
  FileArchive,
} from 'lucide-react';

interface DownloadAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DownloadAppModal: React.FC<DownloadAppModalProps> = ({ isOpen, onClose }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const {
    offlineReady,
    storagePersisted,
    cachedAssetsCount,
    lastChecked,
    refreshOfflineCache,
    forceHardUpdateApp,
  } = useOfflineReadiness();

  const {
    products,
    clients,
    orders,
    invoices,
    payments,
    caisseFloats,
    stockMovements,
    depots,
    stockEntries,
    users,
    config,
    importJSONData,
  } = useApp();

  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [activeTab, setActiveTab] = useState<'zip' | 'apk' | 'install' | 'qr' | 'export'>('zip');
  const [customUrl, setCustomUrl] = useState<string>('');
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-dev-q6ohiamdjtvow6boecdlng-600610454144.europe-west3.run.app';
  const sharedOrigin = activeOrigin.includes('https://ais-dev-')
    ? activeOrigin.replace('https://ais-dev-', 'https://ais-pre-')
    : 'https://ais-pre-q6ohiamdjtvow6boecdlng-600610454144.europe-west3.run.app';

  const defaultUrl = activeOrigin;
  const targetUrl = (customUrl.trim() || defaultUrl).replace(/\/$/, '');

  // Direct PWABuilder generator link pre-filled with the public shared app URL
  const pwaBuilderUrl = `https://www.pwabuilder.com?url=${encodeURIComponent(sharedOrigin)}`;

  useEffect(() => {
    if (isOpen) {
      setCustomUrl(activeOrigin);
      void refreshOfflineCache();
    }
  }, [isOpen, activeOrigin, refreshOfflineCache]);

  useEffect(() => {
    if (isOpen && targetUrl) {
      QRCode.toDataURL(targetUrl, {
        width: 260,
        margin: 1.5,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      })
        .then((url) => setQrCodeUrl(url))
        .catch(() => {});
    }
  }, [isOpen, targetUrl]);

  if (!isOpen) return null;

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleRefreshCache = async () => {
    setRefreshingCache(true);
    await refreshOfflineCache();
    setRefreshingCache(false);
    showFeedback(
      'success',
      'Cache hors-connexion vérifié et prêt pour votre téléphone Android.'
    );
  };

  const handleForceUpdate = async () => {
    setRefreshingCache(true);
    await forceHardUpdateApp();
  };

  const handleCopyUrl = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const handleShareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: config.companyName || 'Ste Zitouni Frères - ZitouniPDA',
          text: 'Application Ste Zitouni Frères de commerce - Gestion Stock & Facturation hors-ligne.',
          url: targetUrl,
        });
      } catch {
        // User cancelled
      }
    } else {
      handleCopyUrl();
    }
  };

  const buildBackupObject = () => ({
    appName: 'Ste Zitouni Frères - ZitouniPDA',
    version: APP_VERSION,
    creator: APP_CREATOR,
    exportDate: new Date().toISOString(),
    config,
    products,
    clients,
    orders,
    invoices,
    payments,
    caisseFloats,
    stockMovements,
    depots,
    stockEntries,
    users,
  });

  // Export full JSON database backup
  const handleExportJSON = async () => {
    const backupData = buildBackupObject();
    const fileName = `zitouni_sauvegarde_${new Date().toISOString().slice(0, 10)}.json`;
    await saveBackupToLocalVault(fileName, backupData);
    const res = await saveTextFileCrossPlatform({
      fileName,
      content: JSON.stringify(backupData, null, 2),
      mimeType: 'application/json',
      shareTitle: 'Sauvegarde Ste Zitouni Frères',
      shareText: 'Fichier de données hors-ligne ZitouniPDA (.json)',
    });
    if (res.cancelled) return;
    showFeedback(
      res.ok ? 'success' : 'error',
      res.ok
        ? res.savedPath
          ? `Sauvegarde enregistrée dans ${res.savedPath} (${products.length} articles, ${clients.length} clients, ${invoices.length} factures).`
          : `Sauvegarde complète enregistrée (${products.length} articles, ${clients.length} clients, ${invoices.length} factures).`
        : 'Copie enregistrée dans le Coffre-fort Local (utilisez Partager si le navigateur bloque).'
    );
  };

  // Share JSON file
  const handleShareJSONFile = async () => {
    const backupData = buildBackupObject();
    const fileName = `zitouni_sauvegarde_${new Date().toISOString().slice(0, 10)}.json`;
    await saveBackupToLocalVault(fileName, backupData);
    const res = await saveTextFileCrossPlatform({
      fileName,
      content: JSON.stringify(backupData, null, 2),
      mimeType: 'application/json',
      shareTitle: 'Sauvegarde Ste Zitouni Frères',
      shareText: 'Fichier de données hors-ligne ZitouniPDA (.json)',
      preferShare: true,
    });
    if (res.ok) {
      showFeedback('success', 'Sauvegarde JSON partagée / enregistrée.');
    }
  };

  // Import JSON backup
  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const raw = event.target?.result;
        if (typeof raw !== 'string') throw new Error('Lecture impossible');
        const parsed = JSON.parse(raw);

        if (
          !parsed ||
          typeof parsed !== 'object' ||
          (!Array.isArray(parsed.products) &&
            !Array.isArray(parsed.clients) &&
            !Array.isArray(parsed.orders) &&
            !Array.isArray(parsed.invoices) &&
            !Array.isArray(parsed.payments) &&
            !Array.isArray(parsed.depots) &&
            !Array.isArray(parsed.stockEntries) &&
            !Array.isArray(parsed.stockMovements))
        ) {
          showFeedback(
            'error',
            'Ce fichier JSON ne contient pas une sauvegarde ZitouniPDA valide.'
          );
          return;
        }

        importJSONData({
          config: parsed.config,
          products: parsed.products,
          clients: parsed.clients,
          orders: parsed.orders,
          invoices: parsed.invoices,
          payments: parsed.payments,
          caisseFloats: parsed.caisseFloats,
          stockMovements: parsed.stockMovements,
          depots: parsed.depots,
          stockEntries: parsed.stockEntries,
          users: parsed.users,
        });

        const pCount = Array.isArray(parsed.products) ? parsed.products.length : 0;
        const cCount = Array.isArray(parsed.clients) ? parsed.clients.length : 0;
        const iCount = Array.isArray(parsed.invoices) ? parsed.invoices.length : 0;
        showFeedback(
          'success',
          `Base vidée et restaurée uniquement avec le Back Up : ${pCount} articles, ${cCount} clients, ${iCount} factures.`
        );
      } catch {
        showFeedback(
          'error',
          'Erreur lors de la lecture du fichier JSON. Vérifiez le fichier sélectionné.'
        );
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  // Standalone Single-File Offline Android HTML Application
  const handleDownloadStandaloneHtml = async () => {
    const htmlContent = generateStandaloneAndroidHtml({
      config,
      products,
      clients,
      orders,
      invoices,
      payments,
      stockMovements,
    });
    const fileName = `Ste_Zitouni_Android_HorsLigne_${new Date().toISOString().slice(0, 10)}.html`;
    const res = await saveTextFileCrossPlatform({
      fileName,
      content: htmlContent,
      mimeType: 'text/html;charset=utf-8',
      shareTitle: 'Application Autonome Android ZitouniPDA',
      shareText: 'Application HTML hors-ligne Ste Zitouni Frères.',
    });
    if (res.ok) {
      showFeedback(
        'success',
        res.savedPath
          ? `Application autonome enregistrée dans ${res.savedPath} !`
          : 'Application autonome Android (.html) téléchargée avec toutes vos données intégrées !'
      );
    }
  };

  // Export Products CSV
  const handleExportProductsCSV = () => {
    const headers = [
      'Code SKU',
      'Code Barres EAN',
      'Désignation',
      'Catégorie',
      'Prix Achat HT (DT)',
      'Prix Vente HT (DT)',
      'TVA %',
      'Prix Vente TTC (DT)',
      'Stock Actuel',
      'Seuil Alerte',
      'Unité',
      'Emplacement',
    ];

    const rows = products.map((p) => {
      const ttc = Number((p.sellPriceHT * (1 + (p.vatRate || 19) / 100)).toFixed(3));
      return [
        `"${p.code}"`,
        `"${p.barcode}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.category}"`,
        p.purchasePrice.toFixed(3),
        p.sellPriceHT.toFixed(3),
        p.vatRate,
        ttc.toFixed(3),
        p.stockQty,
        p.minStockAlert,
        `"${p.unit}"`,
        `"${p.aisleLocation}"`,
      ];
    });

    const csvContent =
      '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `zitouni_articles_${new Date().toISOString().slice(0, 10)}.csv`,
      content: csvContent,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'Catalogue Articles ZitouniPDA (CSV)',
    }).then((res) => {
      if (res.ok) {
        showFeedback(
          'success',
          res.savedPath
            ? `Catalogue articles exporté dans ${res.savedPath}`
            : 'Catalogue articles exporté en CSV (Excel).'
        );
      }
    });
  };

  // Export Invoices CSV
  const handleExportInvoicesCSV = () => {
    const headers = [
      'Numéro Facture',
      'Date',
      'Client',
      'Total Brut TTC (DT)',
      'Remise Déduite (DT)',
      'Net HT (DT)',
      'TVA (DT)',
      'Timbre Fiscal (DT)',
      'Net TTC (DT)',
      'Payé (DT)',
      'Reste à Payer (DT)',
      'Statut',
      'Impact Stock',
    ];

    const rows = invoices.map((inv) => [
      `"${inv.invoiceNumber}"`,
      `"${new Date(inv.date).toLocaleDateString('fr-FR')}"`,
      `"${inv.clientName.replace(/"/g, '""')}"`,
      (inv.totalBrutTTC ?? Math.max(0, inv.totalTTC - (inv.timbreFiscal || 0)) + (inv.discountAmount || 0)).toFixed(3),
      (inv.discountAmount || 0).toFixed(3),
      inv.totalHT.toFixed(3),
      inv.totalVAT.toFixed(3),
      (inv.timbreFiscal || 0).toFixed(3),
      inv.totalTTC.toFixed(3),
      inv.paidAmount.toFixed(3),
      inv.remainingAmount.toFixed(3),
      `"${inv.status}"`,
      `"${inv.deductStock ? 'Déduit' : 'Conservé tel quel'}"`,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    void saveTextFileCrossPlatform({
      fileName: `zitouni_factures_${new Date().toISOString().slice(0, 10)}.csv`,
      content: csvContent,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'Journal Factures ZitouniPDA (CSV)',
    }).then((res) => {
      if (res.ok) {
        showFeedback(
          'success',
          res.savedPath
            ? `Journal des factures exporté dans ${res.savedPath}`
            : 'Journal des factures exporté en CSV (Excel).'
        );
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2">
            <Package size={20} className="text-amber-400" />
            <div>
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                <span>Générer l'APK & Installer l'App Android</span>
                <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 rounded text-[9px] font-bold">
                  .APK / PWA
                </span>
              </h3>
              <p className="text-[10px] text-slate-400">
                Ste Zitouni Frères de commerce · MF: {config.companyMF || '1854487SPM000'}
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

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 border-b shrink-0 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/90 text-emerald-300 border-emerald-800'
                : 'bg-rose-950/90 text-rose-300 border-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle size={15} className="shrink-0 text-rose-400" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Tab switchers */}
        <div className="grid grid-cols-5 border-b border-slate-800 bg-slate-950/70 p-1 gap-1 shrink-0">
          <button
            onClick={() => setActiveTab('zip')}
            className={`py-2 px-1 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'zip'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileArchive size={14} />
            <span>Projet ZIP</span>
          </button>

          <button
            onClick={() => setActiveTab('apk')}
            className={`py-2 px-1 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'apk'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Package size={14} />
            <span>APK</span>
          </button>

          <button
            onClick={() => setActiveTab('install')}
            className={`py-2 px-1 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'install'
                ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Smartphone size={14} />
            <span>Install Direct</span>
          </button>

          <button
            onClick={() => setActiveTab('qr')}
            className={`py-2 px-1 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'qr'
                ? 'bg-blue-500 text-white font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <QrCode size={14} />
            <span>QR Mobile</span>
          </button>

          <button
            onClick={() => setActiveTab('export')}
            className={`py-2 px-1 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'export'
                ? 'bg-purple-600 text-white font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDriveDownload size={14} />
            <span>Données</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 0: TÉLÉCHARGER LE PROJET COMPLET EN ZIP */}
          {activeTab === 'zip' && (
            <div className="space-y-3.5">
              {/* Main Zip Card */}
              <div className="p-4 bg-gradient-to-br from-slate-950 to-slate-900 rounded-xl border border-amber-500/50 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 font-black text-xl flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/25">
                    <FileArchive size={26} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                        Code Source Complet &amp; Données
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold">
                        v{APP_VERSION} · {APP_CREATOR}
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-white mt-1">
                      Télécharger le projet complet (Archive ZIP)
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      Archive contenant la totalité du code source (React, Vite, TypeScript, Tailwind CSS, configuration PWA, icônes HD Android, données et scripts de compilation APK).
                    </p>
                  </div>
                </div>

                <div className="pt-1">
                  <a
                    href="/stockpda_zitouni_projet_complet.zip"
                    download="stockpda_zitouni_projet_complet.zip"
                    onClick={() => {
                      showFeedback('success', 'Téléchargement du projet ZIP démarré !');
                    }}
                    className="w-full py-3.5 px-4 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-sm rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 active:scale-98 transition-all cursor-pointer"
                  >
                    <Download size={18} className="stroke-[2.5]" />
                    <span>Télécharger le projet (stockpda_zitouni_projet_complet.zip)</span>
                  </a>
                </div>
              </div>

              {/* What is included in the ZIP */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                <div className="font-bold text-slate-200 flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-400" />
                  <span>Contenu de l'archive ZIP :</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                    <strong className="text-slate-300 block">📁 Code Source & UI :</strong>
                    Tous les composants, vues (Stock, Commandes, Factures, Règlements, Bip sonore, etc.).
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                    <strong className="text-slate-300 block">📱 Android APK &amp; Impression :</strong>
                    Capacitor 7, pont natif Android (<code className="text-amber-300">scripts/android-patch.mjs</code>), Bluetooth &amp; Spouleur d&apos;impression.
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                    <strong className="text-slate-300 block">💾 Données &amp; Sauvegarde :</strong>
                    Sync Firebase temps réel, remises, déstockage et sauvegarde JSON dans Téléchargements.
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                    <strong className="text-slate-300 block">⚙️ Build Cloud GitHub :</strong>
                    <code className="text-amber-300">.github/workflows/build-apk.yml</code> + signature persistante &amp; package.json.
                  </div>
                </div>
              </div>

              {/* How to run locally */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-amber-300">
                  Comment lancer le projet sur votre ordinateur :
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 text-[11px] pl-0.5">
                  <li>Décompressez le fichier <strong>stockpda_zitouni_projet_complet.zip</strong> dans un dossier.</li>
                  <li>Ouvrez un terminal dans le dossier et exécutez <code className="text-amber-300 bg-slate-900 px-1 py-0.5 rounded">npm install</code>.</li>
                  <li>Lancez l'application en mode local avec <code className="text-amber-300 bg-slate-900 px-1 py-0.5 rounded">npm run dev</code>.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 1: GENERATE APK */}
          {activeTab === 'apk' && (
            <div className="space-y-3.5">
              {/* APK Specs Card */}
              <div className="p-3.5 bg-gradient-to-br from-slate-950 to-slate-900 rounded-xl border border-amber-500/40 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 font-black text-lg flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/25">
                      APK
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-white">
                        {APK_INFO.appName}
                      </h4>
                      <p className="text-[11px] font-mono text-amber-300">
                        Package ID : {APK_INFO.packageName} (v{APK_INFO.versionName})
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    Android 6.0+ (SDK 35)
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-800">
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 block text-[10px]">Société</span>
                    <strong className="text-slate-200 truncate block">
                      {APK_INFO.author}
                    </strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 block text-[10px]">
                      Matricule Fiscal
                    </span>
                    <strong className="text-amber-400 block">{APK_INFO.mf}</strong>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 block text-[10px]">Créé par</span>
                    <strong className="text-emerald-300 truncate block">{APK_INFO.creator}</strong>
                  </div>
                </div>
              </div>

              {/* IMPORTANT NOTICE: Direct Multi-Device Install (No APK Compilation Needed) */}
              <div className="p-3.5 bg-emerald-950/35 rounded-xl border border-emerald-600/50 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Smartphone size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-extrabold text-emerald-300">
                      Installation immédiate sur plusieurs appareils (Sans compiler d'APK)
                    </h5>
                    <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                      Scannez le QR Code (onglet <strong>QR Mobile</strong>) ou ouvrez le lien public sur n'importe quel téléphone Android, tablette ou PDA, puis appuyez sur{' '}
                      <strong className="text-white">Chrome ⋮ &gt; Installer l'application</strong>. L'icône s'installe sur l'écran d'accueil et fonctionne{' '}
                      <strong className="text-emerald-300">100% hors-ligne</strong>.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setActiveTab('qr')}
                    className="flex-1 py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode size={14} />
                    <span>Afficher QR Code Multi-Appareils</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('install')}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold rounded-lg border border-emerald-700/60 cursor-pointer"
                  >
                    Guide Install
                  </button>
                </div>
              </div>

              {/* METHOD A: Automatic Cloud APK Compilation via GitHub Actions (No PC Android Studio) */}
              <div className="p-4 bg-slate-950 rounded-xl border border-amber-500/40 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-xs shrink-0">
                    1
                  </div>
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                      <span>Compiler le vrai fichier .APK dans le Cloud (Sans Android Studio)</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                        Automatique &amp; Gratuit
                      </span>
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      Le ZIP du projet inclut <code className="text-amber-300">capacitor.config.json</code>,{' '}
                      <code className="text-amber-300">scripts/android-patch.mjs</code> (login Google natif Android, impression native, Bluetooth &amp; sauvegarde Téléchargements) et{' '}
                      <code className="text-amber-300">.github/workflows/build-apk.yml</code> (signature stable entre compilations).
                    </p>
                  </div>
                </div>

                <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800/80 text-[11px] text-slate-300 space-y-1.5">
                  <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-0.5">
                    <li>Téléchargez et décompressez le <strong>Projet ZIP</strong> (onglet 1).</li>
                    <li>Créez ou mettez à jour votre dépôt sur <strong>github.com</strong> avec tous les fichiers (y compris le dossier caché <code className="text-amber-300">.github/</code> et <code className="text-amber-300">scripts/</code>).</li>
                    <li>
                      Ouvrez l&apos;onglet <strong>Actions</strong> sur GitHub : l&apos;APK{' '}
                      <code className="text-emerald-400 font-mono">ZitouniPDA-APK</code> est compilé automatiquement en ~3 min !
                    </li>
                    <li>Téléchargez <code className="text-emerald-400 font-mono">ZitouniPDA.apk</code> (ou <code className="text-emerald-400 font-mono">app-debug.apk</code>), installez-le, puis ajoutez l&apos;empreinte <strong>SHA-1</strong> affichée lors du premier login Google dans Firebase Console (1 seule fois).</li>
                  </ol>
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-200 leading-snug">
                    <strong>Note si une ancienne version était déjà installée :</strong> désinstallez l&apos;ancien APK une seule fois avant d&apos;installer celui-ci (sinon Android affiche « Application non installée » à cause de l&apos;ancienne signature). Les mises à jour suivantes s&apos;installeront directement sans désinstaller.
                  </div>
                </div>

                <a
                  href="/stockpda_zitouni_projet_complet.zip"
                  download="stockpda_zitouni_projet_complet.zip"
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
                >
                  <Download size={15} />
                  <span>Télécharger le Projet ZIP prêt pour compilation APK</span>
                </a>
              </div>

              {/* METHOD B: 1-Click PWABuilder (Instant APK generator) */}
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-blue-500/20 text-blue-300 flex items-center justify-center font-bold text-xs shrink-0">
                    2
                  </div>
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>Génération APK via PWABuilder (URL Publique)</span>
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      Utilise automatiquement l'URL publique partagée (<code className="text-blue-300 font-mono text-[10px]">ais-pre-...</code>) pour générer un package Android :
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <a
                    href={pwaBuilderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs rounded-xl flex items-center justify-center gap-2 transition-all"
                  >
                    <Package size={16} />
                    <span>Ouvrir PWABuilder avec l'URL publique</span>
                    <ExternalLink size={14} />
                  </a>
                </div>
              </div>

              {/* METHOD C: Download Package Config & Command-line bundle */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center font-bold text-xs shrink-0">
                    3
                  </div>
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-bold text-white">
                      Configuration TWA / Bubblewrap
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Manifeste TWA et kit ligne de commande :
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      downloadAndroidApkConfig(targetUrl);
                      showFeedback(
                        'success',
                        'Configuration Android TWA Manifest téléchargée (.json)'
                      );
                    }}
                    className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Manifest TWA (.JSON)</span>
                  </button>

                  <button
                    onClick={() => {
                      downloadAndroidApkBuilderBundle(targetUrl);
                      showFeedback(
                        'success',
                        'Dossier instructions de compilation APK téléchargé'
                      );
                    }}
                    className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <Layers size={14} />
                    <span>Kit Builder APK</span>
                  </button>
                </div>
              </div>

              {/* DIRECT APK EQUIVALENT: Standalone Offline HTML */}
              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800/80 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200">
                    Fichier autonome universel (Tout appareil sans installation) :
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Téléchargez l'application complète en fichier unique (.html) à copier par USB/WhatsApp
                  </div>
                </div>
                <button
                  onClick={handleDownloadStandaloneHtml}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Download size={13} />
                  <span>App .HTML</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: DIRECT PWA INSTALL */}
          {activeTab === 'install' && (
            <div className="space-y-3.5">
              {/* Offline Readiness Status */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      size={16}
                      className={offlineReady ? 'text-emerald-400' : 'text-amber-400'}
                    />
                    <span className="text-xs font-bold text-white">
                      État Hors-Connexion :{' '}
                      <span className={offlineReady ? 'text-emerald-400' : 'text-amber-400'}>
                        {offlineReady ? 'Prêt (100% Hors-Ligne)' : 'Initialisation...'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={handleRefreshCache}
                      disabled={refreshingCache}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw size={12} className={refreshingCache ? 'animate-spin' : ''} />
                      <span>Vérifier</span>
                    </button>
                    <button
                      onClick={handleForceUpdate}
                      disabled={refreshingCache}
                      title="Actualiser l'application sans toucher aux données locales"
                      className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                    >
                      <span>Mettre à jour</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                    <span className="text-slate-400 block">Réseau</span>
                    <strong className={isOnline ? 'text-emerald-400' : 'text-amber-400'}>
                      {isOnline ? 'En ligne' : 'Mode Avion'}
                    </strong>
                  </div>
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                    <span className="text-slate-400 block">Cache</span>
                    <strong className="text-slate-200">
                      {cachedAssetsCount > 0 ? `${cachedAssetsCount} fichiers` : 'Actif'}
                    </strong>
                  </div>
                  <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                    <span className="text-slate-400 block">Stockage</span>
                    <strong className="text-amber-400">
                      {storagePersisted ? 'Protégé' : 'Actif'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Install PWA Prompt */}
              <div className="p-4 bg-gradient-to-br from-slate-950 to-slate-900 rounded-xl border border-emerald-800/60 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 font-black text-base flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/20">
                    SZ
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-extrabold text-white">
                      Installer comme application Android native (PWA)
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      S'installe instantanément sur l'écran d'accueil sans passer par le Play
                      Store. Lance l'application en plein écran avec accès hors-ligne total.
                    </p>
                  </div>
                </div>

                {isInstalled ? (
                  <div className="w-full py-2.5 px-3 bg-emerald-950/80 border border-emerald-700 rounded-xl text-emerald-300 text-xs font-bold flex items-center justify-center gap-2">
                    <Check size={16} />
                    <span>Application installée et prête à fonctionner hors-ligne !</span>
                  </div>
                ) : isInstallable ? (
                  <button
                    onClick={install}
                    className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-98 transition-all cursor-pointer"
                  >
                    <Download size={18} />
                    <span>Installer sur mon appareil maintenant</span>
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    {isInIframe && (
                      <div className="p-2.5 bg-amber-950/40 border border-amber-700/60 rounded-lg space-y-2">
                        <p className="text-[11px] text-amber-200 leading-relaxed">
                          Ouvrez dans Google Chrome pour installer l'application : utilisez{' '}
                          <strong>Lien Actif</strong> pour voir vos modifications immédiates, ou{' '}
                          <strong>Lien Partagé</strong> après publication.
                        </p>
                        <div className="flex gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800">
                          <button
                            type="button"
                            onClick={() => setCustomUrl(activeOrigin)}
                            className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                              targetUrl === activeOrigin
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Lien Actif (Immédiat)
                          </button>
                          <button
                            type="button"
                            onClick={() => setCustomUrl(sharedOrigin)}
                            className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                              targetUrl === sharedOrigin
                                ? 'bg-blue-500 text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Lien Partagé (Public)
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <a
                            href={targetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <ExternalLink size={14} />
                            <span>Ouvrir dans Chrome</span>
                          </a>
                          <button
                            onClick={() => setActiveTab('qr')}
                            className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                          >
                            <QrCode size={14} />
                            <span>QR Code</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="p-3 bg-slate-900/90 rounded-lg border border-slate-800 text-xs text-slate-300 space-y-1.5">
                      <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                        <WifiOff size={13} />
                        <span>Installation manuelle sur téléphone Android :</span>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-slate-300 text-[11px] pl-0.5">
                        <li>
                          Ouvrez le lien dans <strong>Google Chrome</strong> sur Android.
                        </li>
                        <li>
                          Appuyez sur le menu <strong>⋮</strong> (en haut à droite de Chrome).
                        </li>
                        <li>
                          Sélectionnez <strong>"Installer l'application"</strong> ou{' '}
                          <strong>"Ajouter à l'écran d'accueil"</strong>.
                        </li>
                      </ol>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: QR CODE */}
          {activeTab === 'qr' && (
            <div className="space-y-4 text-center">
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 flex flex-col items-center">
                <div className="text-xs font-semibold text-slate-200 mb-2">
                  Scannez ce QR Code avec l'appareil photo de votre smartphone Android :
                </div>

                {/* Choix rapide entre Lien Actif et Lien Partagé Public */}
                <div className="flex w-full gap-1.5 mb-3 bg-slate-900 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCustomUrl(activeOrigin)}
                    className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      targetUrl === activeOrigin
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Lien Actif (Immédiat)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomUrl(sharedOrigin)}
                    className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      targetUrl === sharedOrigin
                        ? 'bg-blue-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Lien Public Partagé
                  </button>
                </div>

                {qrCodeUrl ? (
                  <div className="p-3 bg-white rounded-xl shadow-lg border-2 border-amber-500/60">
                    <img
                      src={qrCodeUrl}
                      alt="QR Code d'accès Android"
                      className="w-48 h-48 block"
                    />
                  </div>
                ) : (
                  <div className="w-48 h-48 bg-slate-900 rounded-xl flex items-center justify-center text-slate-500 text-xs">
                    Génération du QR Code...
                  </div>
                )}

                <div className="mt-3 p-2.5 bg-amber-950/30 border border-amber-700/50 rounded-lg text-left text-[11px] text-amber-200 space-y-1 w-full">
                  <div className="font-bold text-amber-300">
                    Éviter « Page inexistante » lors du scan :
                  </div>
                  <ul className="list-disc list-inside text-slate-300 space-y-0.5 text-[10px]">
                    <li>
                      <strong>Lien Actif</strong> : fonctionne immédiatement sur téléphone si Chrome est connecté avec votre compte Google.
                    </li>
                    <li>
                      <strong>Lien Public Partagé</strong> : fonctionne sur tout appareil <strong>uniquement après avoir cliqué sur « Share / Partager »</strong> en haut d'AI Studio (sinon il affiche « Page inexistante »).
                    </li>
                  </ul>
                </div>

                <div className="mt-3 w-full space-y-2 text-left">
                  <div className="text-[11px] text-slate-400">
                    Adresse d'accès de l'application :
                  </div>
                  <div className="flex gap-1.5 items-center bg-slate-900 p-1.5 rounded-lg border border-slate-800">
                    <input
                      type="text"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      className="bg-transparent text-slate-200 text-xs font-mono flex-1 outline-none px-1.5"
                    />
                    <button
                      onClick={handleCopyUrl}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold rounded flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedUrl ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink size={14} />
                      <span>Ouvrir dans un nouvel onglet</span>
                    </a>
                    <button
                      onClick={handleShareLink}
                      className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                    >
                      <Share2 size={14} />
                      <span>Partager</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: EXPORT / IMPORT DATA */}
          {activeTab === 'export' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-300 leading-relaxed">
                Transférez vos données entre vos appareils (PC, PDA durci, smartphone Android) :
              </div>

              {/* JSON Complete Backup */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-blue-900/60 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-blue-950 text-blue-400 border border-blue-800 flex items-center justify-center shrink-0">
                    <Database size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-extrabold text-white">
                      Sauvegarde Complète (.JSON)
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Articles ({products.length}), clients ({clients.length}), commandes (
                      {orders.length}), factures ({invoices.length}), règlements (
                      {payments.length}).
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleExportJSON}
                    className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Télécharger JSON</span>
                  </button>
                  <button
                    onClick={handleShareJSONFile}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <Share2 size={14} />
                    <span>Partager</span>
                  </button>
                </div>
              </div>

              {/* Import JSON */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-amber-900/60 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-amber-950 text-amber-400 border border-amber-800 flex items-center justify-center shrink-0">
                    <Upload size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-extrabold text-white">
                      Restaurer une sauvegarde sur cet appareil (.JSON)
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Vide les données actuelles et charge uniquement le contenu du fichier{' '}
                      <code className="text-amber-300">.json</code> (aucun cumul).
                    </p>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJSON}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload size={14} />
                  <span>Importer un fichier .JSON</span>
                </button>
              </div>

              {/* Accounting CSV Exports */}
              <div className="pt-1 space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Exports Excel (CSV)
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={handleExportProductsCSV}
                    className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-400" />
                    <span>Articles CSV</span>
                  </button>
                  <button
                    onClick={handleExportInvoicesCSV}
                    className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-400" />
                    <span>Factures CSV</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-400">
            Stockage 100% autonome sur votre appareil
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
