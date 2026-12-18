import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { isProductActive } from '../utils/packaging';
import { APP_VERSION, APP_CREATOR } from '../utils/appVersion';
import {
  Wifi,
  WifiOff,
  Battery,
  Volume2,
  VolumeX,
  Smartphone,
  Monitor,
  RotateCcw,
  Zap,
  Download,
  Package,
  Calendar,
  FileText,
  CreditCard,
  Settings,
  Warehouse,
  Lock,
  ShieldCheck,
  KeyRound,
  Power,
  TrendingUp,
  Database,
  Cloud,
  CloudOff,
  LogOut,
  Save,
  CheckCircle2,
  Loader2,
  Landmark,
  ClipboardList,
  ArrowLeftRight,
} from 'lucide-react';

interface HeaderPDAProps {
  onOpenScanner?: () => void;
  onOpenDownloadModal?: () => void;
  onOpenStockConsultation?: () => void;
  onOpenTodayInvoices?: () => void;
  onOpenEtatStock?: () => void;
  onOpenBonSortie?: () => void;
  onOpenInactiveProducts?: () => void;
  onOpenDetailedInvoices?: () => void;
  onOpenCreditsModal?: () => void;
  onOpenCreditFlowReport?: () => void;
  onOpenMarginReport?: () => void;
  onOpenTreasuryReport?: () => void;
  onOpenCompanySettings?: () => void;
  onOpenAuthModal?: () => void;
  onOpenBackupModal?: () => void;
  onOpenCloudModal?: () => void;
  onOpenQuitModal?: () => void;
}

const HeaderClock: React.FC = React.memo(() => {
  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const updateTime = () => {
      const next = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      setCurrentTime((prev) => (prev === next ? prev : next));
    };
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  return <span className="text-white font-bold">{currentTime}</span>;
});

export const HeaderPDA: React.FC<HeaderPDAProps> = React.memo(({
  onOpenScanner,
  onOpenDownloadModal,
  onOpenStockConsultation,
  onOpenTodayInvoices,
  onOpenEtatStock,
  onOpenBonSortie,
  onOpenInactiveProducts,
  onOpenDetailedInvoices,
  onOpenCreditsModal,
  onOpenCreditFlowReport,
  onOpenMarginReport,
  onOpenTreasuryReport,
  onOpenCompanySettings,
  onOpenAuthModal,
  onOpenBackupModal,
  onOpenCloudModal,
  onOpenQuitModal,
}) => {
  const {
    products,
    config,
    updateConfig,
    deviceMode,
    setDeviceMode,
    ruggedBezel,
    setRuggedBezel,
    clearAllData,
    visibleDepots,
    activeDepot,
    setActiveDepotId,
    isSuperAdmin,
    currentUser,
    hasFormAccess,
    hasActionAccess,
    cloudStatus,
    deviceSessions,
    flushAllDataForSave,
  } = useApp();

  const inactiveCount = useMemo(
    () => products.filter((p) => !isProductActive(p)).length,
    [products]
  );

  const isOnline = useOnlineStatus();
  const [confirmClear, setConfirmClear] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const handleClearDatabase = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    clearAllData();
    setConfirmClear(false);
  };

  const handleQuickSave = async () => {
    if (saveState === 'saving') return;
    setSaveState('saving');
    try {
      await flushAllDataForSave();
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2500);
    } catch {
      setSaveState('idle');
    }
  };

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-slate-200 select-none shrink-0">
      {/* Upper Terminal Hardware Status Strip */}
      <div className="flex items-center justify-between px-3 py-1 bg-slate-950/80 text-[11px] font-mono border-b border-slate-800/80 text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-slate-300 hidden md:inline">{config.deviceSerial}</span>
          <span className="hidden md:inline">·</span>
          {isSuperAdmin ? (
            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-[10px] flex items-center gap-1 shrink-0">
              <ShieldCheck size={10} />
              <span>SUPER ADMIN</span>
            </span>
          ) : currentUser ? (
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold text-[10px] flex items-center gap-1 shrink-0 max-w-[150px] truncate">
              <Lock size={10} className="shrink-0" />
              <span className="truncate">{currentUser.name}</span>
            </span>
          ) : (
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold text-[10px] flex items-center gap-1 shrink-0">
              <Lock size={10} />
              <span>DÉPÔT LIÉ</span>
            </span>
          )}
          {isSuperAdmin && visibleDepots.length > 1 ? (
            <div className="flex items-center gap-1 text-amber-400 font-bold min-w-0">
              <Warehouse size={11} className="text-amber-400 shrink-0" />
              <select
                value={activeDepot.id}
                onChange={(e) => setActiveDepotId(e.target.value)}
                className="bg-transparent text-amber-300 font-bold text-[11px] focus:outline-none cursor-pointer truncate max-w-[140px]"
                title="Changer le dépôt actif"
              >
                {visibleDepots.map((d) => (
                  <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                    {d.name} [{d.orderPrefix}]
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-amber-400 font-bold flex items-center gap-1 truncate">
              <Warehouse size={11} className="text-amber-400 shrink-0" />
              <span className="truncate">{activeDepot.name}</span>
              <span className="font-mono text-[10px] text-amber-300">[{activeDepot.orderPrefix}]</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {isOnline ? (
            <span className="text-emerald-400 flex items-center gap-1 font-medium">
              <Wifi size={12} />
              <span className="hidden xs:inline">En ligne</span>
            </span>
          ) : (
            <span className="text-amber-400 flex items-center gap-1 font-bold">
              <WifiOff size={12} />
              <span>Hors-ligne (Local)</span>
            </span>
          )}
          <span className="flex items-center gap-1 text-slate-300">
            <Battery size={13} className="text-emerald-400" />
            <span>94%</span>
          </span>
          <HeaderClock />
        </div>
      </div>

      {/* Main Brand Row with always-visible Save & Quit actions on top-right */}
      <div className="px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          {/* Brand & Operator */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 font-black flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20 text-xs font-mono">
              SZ
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white tracking-tight leading-none truncate flex items-center gap-1.5">
                <span className="truncate">{config.companyName || 'Ste Zitouni Frères de commerce'}</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[9px] font-bold shrink-0">
                  v{APP_VERSION}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 leading-none mt-1 truncate">
                MF: <span className="text-amber-400 font-semibold">{config.companyMF || '1854487SPM000'}</span> · <span className="text-amber-300 font-bold">{activeDepot.name}</span> · <span className="text-slate-300 font-semibold">Créé par {APP_CREATOR}</span>
              </div>
            </div>
          </div>

          {/* Primary Save & Quit Controls (Always top-right, never wrapped or clipped) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleQuickSave()}
              disabled={saveState === 'saving'}
              className={`flex items-center gap-1 px-2 py-1.5 font-extrabold text-[11px] rounded-lg transition-all border active:scale-95 cursor-pointer shadow-sm ${
                saveState === 'saved'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border-emerald-500/50'
              }`}
              title="Enregistrer immédiatement toutes les données (mémoire locale + Cloud)"
            >
              {saveState === 'saving' ? (
                <Loader2 size={13} className="animate-spin shrink-0" />
              ) : saveState === 'saved' ? (
                <CheckCircle2 size={13} className="shrink-0" />
              ) : (
                <Save size={13} className="text-emerald-400 shrink-0" />
              )}
              <span>{saveState === 'saved' ? 'Enregistré' : 'Enregistrer'}</span>
            </button>

            {onOpenQuitModal && (
              <button
                type="button"
                onClick={onOpenQuitModal}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-600/25 hover:bg-rose-600/45 text-rose-200 font-extrabold text-[11px] rounded-lg transition-all border border-rose-500/60 active:scale-95 cursor-pointer shadow-sm"
                title="Quitter l'application avec confirmation et sauvegarde des données"
              >
                <LogOut size={13} className="text-rose-400 shrink-0" />
                <span>Quitter</span>
              </button>
            )}
          </div>
        </div>

        {/* Core System Controls (Wraps cleanly inside container width) */}
        <div className="w-full min-w-0 flex items-center gap-1.5 flex-wrap">
          {/* Bouton Changer d'accès / Verrouiller Session */}
          {onOpenAuthModal && (
            <button
              onClick={onOpenAuthModal}
              className={`flex items-center gap-1 px-2 py-1.5 font-bold text-xs rounded-lg transition-all border active:scale-95 cursor-pointer shadow-sm ${
                isSuperAdmin
                  ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border-emerald-500/40'
              }`}
              title={
                isSuperAdmin
                  ? 'Session Super Admin — Changer de compte ou verrouiller par mot de passe'
                  : `Dépôt verrouillé (${activeDepot.name}) — Saisir un autre mot de passe`
              }
            >
              <KeyRound size={14} className="shrink-0" />
              <span className="hidden md:inline">{isSuperAdmin ? 'Accès' : 'Changer'}</span>
            </button>
          )}

          {/* Bouton Paramétrage Société & Multi-Dépôts (Super Admin uniquement) */}
          {isSuperAdmin && onOpenCompanySettings && (
            <button
              onClick={onOpenCompanySettings}
              className="flex items-center gap-1 px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs rounded-lg transition-all border border-amber-500/40 active:scale-95 cursor-pointer shadow-sm"
              title="Paramétrer la société, coordonnées, multi-dépôts et mots de passe"
            >
              <Settings size={14} className="text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Paramètres</span>
            </button>
          )}

          {/* Bouton Cloud Temps Réel & Supervision Super Admin */}
          {onOpenCloudModal && (
            <button
              onClick={onOpenCloudModal}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 font-extrabold text-xs rounded-lg transition-all border active:scale-95 cursor-pointer shadow-sm ${
                cloudStatus === 'synced'
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/50'
                  : cloudStatus === 'offline'
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/50'
                  : cloudStatus === 'error'
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/50'
                  : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-sky-500/40'
              }`}
              title={
                isSuperAdmin
                  ? 'Supervision Temps Réel Super Admin & Multi-Téléphones Cloud'
                  : 'Statut Synchronisation Cloud Multi-Téléphones'
              }
            >
              {cloudStatus === 'disconnected' ? (
                <CloudOff size={14} className="shrink-0" />
              ) : (
                <Cloud size={14} className="shrink-0" />
              )}
              <span>
                {cloudStatus === 'synced'
                  ? isSuperAdmin
                    ? 'Live'
                    : 'Cloud'
                  : cloudStatus === 'offline'
                  ? 'Attente'
                  : 'Cloud'}
              </span>
              {cloudStatus === 'synced' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
              )}
              {isSuperAdmin && deviceSessions.length > 0 && (
                <span className="px-1 py-0.2 rounded bg-slate-950/70 text-[10px] font-mono text-emerald-200">
                  {deviceSessions.length}
                </span>
              )}
            </button>
          )}

          {/* Bouton Back Up & Restauration Base (Super Admin uniquement) */}
          {isSuperAdmin && onOpenBackupModal && (
            <button
              onClick={onOpenBackupModal}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 font-extrabold text-xs rounded-lg transition-all border border-emerald-500/50 active:scale-95 cursor-pointer shadow-sm"
              title="Back Up complet et restauration de la base de données (.JSON)"
            >
              <Database size={14} className="text-emerald-400 shrink-0" />
              <span>Back Up</span>
            </button>
          )}

          {/* Exporter Projet ZIP / APK / Base complète (Super Admin uniquement) */}
          {isSuperAdmin && onOpenDownloadModal && (
            <button
              onClick={onOpenDownloadModal}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-xs rounded-lg transition-all shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer"
              title="Télécharger le projet complet en ZIP, sauvegarder/importer la base ou installer sur Android"
            >
              <Download size={14} className="stroke-[2.5]" />
              <span className="hidden md:inline">ZIP / APK</span>
              <span className="md:hidden">ZIP</span>
            </button>
          )}

          {/* Quick Scan Laser Button */}
          {hasFormAccess('scanner') && hasActionAccess('scanner.camera') && onOpenScanner && (
            <button
              onClick={onOpenScanner}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-all shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer"
              title="Ouvrir le lecteur code-barres"
            >
              <Zap size={14} className="fill-slate-950 text-slate-950" />
              <span className="hidden sm:inline">SCAN</span>
            </button>
          )}

          {/* Sound Toggle */}
          <button
            onClick={() => updateConfig({ soundEnabled: !config.soundEnabled })}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors border cursor-pointer ${
              config.soundEnabled
                ? 'bg-slate-800 text-amber-400 border-slate-700 hover:bg-slate-700'
                : 'bg-slate-800/60 text-slate-500 border-slate-800 hover:bg-slate-800'
            }`}
            title={config.soundEnabled ? 'Bip sonore actif' : 'Bip sonore coupé'}
          >
            {config.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          {/* Mode Toggle (PDA View vs Wide Desktop) */}
          <button
            onClick={() => setDeviceMode(deviceMode === 'pda' ? 'expanded' : 'pda')}
            className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium border border-slate-700 transition-colors cursor-pointer"
            title="Basculer vue terminal mobile / grand écran"
          >
            {deviceMode === 'pda' ? (
              <>
                <Monitor size={13} />
                <span>Plein Écran</span>
              </>
            ) : (
              <>
                <Smartphone size={13} />
                <span>Mode Terminal</span>
              </>
            )}
          </button>

          {/* Rugged Bezel Toggle (only in PDA mode on wide screen) */}
          {deviceMode === 'pda' && (
            <button
              onClick={() => setRuggedBezel(!ruggedBezel)}
              className="hidden lg:flex items-center px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 text-[11px] border border-slate-700 cursor-pointer"
              title="Afficher/Masquer le boîtier durci PDA"
            >
              <span>{ruggedBezel ? 'Sans Boîtier' : 'Boîtier Durci'}</span>
            </button>
          )}

          {/* Clear database with inline two-tap confirmation (Super Admin uniquement) */}
          {isSuperAdmin && (
            <button
              onClick={handleClearDatabase}
              className={`h-8 rounded-lg flex items-center justify-center gap-1 px-2 border transition-colors text-[11px] font-bold cursor-pointer ${
                confirmClear
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'w-8 px-0 text-slate-400 hover:text-rose-400 hover:bg-slate-800 border-slate-800 hover:border-slate-700'
              }`}
              title="Vider complètement la base de données"
            >
              <RotateCcw size={14} />
              {confirmClear && <span>Vider ?</span>}
            </button>
          )}
        </div>
      </div>

      {/* Consultation & États Quick Strip */}
      {(onOpenStockConsultation ||
        onOpenTodayInvoices ||
        onOpenEtatStock ||
        onOpenBonSortie ||
        onOpenInactiveProducts ||
        onOpenDetailedInvoices ||
        onOpenCreditsModal ||
        onOpenCreditFlowReport ||
        onOpenMarginReport ||
        onOpenTreasuryReport) && (
        <div className="px-3 py-1.5 bg-slate-950/60 border-t border-slate-800/80 flex items-center gap-1.5 flex-wrap">
          {/* Consultation Stock Button */}
          {onOpenStockConsultation && (
            <button
              onClick={onOpenStockConsultation}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] rounded-lg transition-all border border-amber-500/30 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter le stock d'articles en direct"
            >
              <Package size={13} className="text-amber-400 shrink-0" />
              <span>Stock</span>
            </button>
          )}

          {/* Consultation Factures par Date Button */}
          {onOpenTodayInvoices && (
            <button
              onClick={onOpenTodayInvoices}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[11px] rounded-lg transition-all border border-emerald-500/30 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter et imprimer les factures par date (Aujourd'hui, Hier ou date choisie)"
            >
              <Calendar size={13} className="text-emerald-400 shrink-0" />
              <span>Factures / Date</span>
            </button>
          )}

          {/* État de Stock Valorisé Button */}
          {onOpenEtatStock && (
            <button
              onClick={onOpenEtatStock}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-200 font-bold text-[11px] rounded-lg transition-all border border-amber-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter et imprimer l'état de stock officiel valorisé"
            >
              <FileText size={13} className="text-amber-400 shrink-0" />
              <span>État Stock</span>
            </button>
          )}

          {/* État Bon de Sortie (Stock J-1 + BE du Jour) Button */}
          {onOpenBonSortie && (
            <button
              onClick={onOpenBonSortie}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-teal-300 font-bold text-[11px] rounded-lg transition-all border border-teal-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter l'État Bon de Sortie (Stock restant J-1 + tous les BE du jour)"
            >
              <ClipboardList size={13} className="text-teal-400 shrink-0" />
              <span>Bon Sortie</span>
            </button>
          )}

          {/* État des Articles Inactifs Button */}
          {onOpenInactiveProducts && (
            <button
              onClick={onOpenInactiveProducts}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold text-[11px] rounded-lg transition-all border border-rose-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter l'état des articles inactifs et les réactiver en cas de besoin"
            >
              <Power size={13} className="text-rose-400 shrink-0" />
              <span>Inactifs</span>
              {inactiveCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40 font-mono">
                  {inactiveCount}
                </span>
              )}
            </button>
          )}

          {/* État des Factures Détaillé Button */}
          {onOpenDetailedInvoices && (
            <button
              onClick={onOpenDetailedInvoices}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-blue-300 font-bold text-[11px] rounded-lg transition-all border border-blue-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter et imprimer l'état détaillé des factures avec détail des articles"
            >
              <FileText size={13} className="text-blue-400 shrink-0" />
              <span>Fact. Détaillé</span>
            </button>
          )}

          {/* État des Crédits Clients Button */}
          {onOpenCreditsModal && (
            <button
              onClick={onOpenCreditsModal}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold text-[11px] rounded-lg transition-all border border-rose-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter l'état des crédits et créances clients (global ou par client)"
            >
              <CreditCard size={13} className="text-rose-400 shrink-0" />
              <span>Crédits</span>
            </button>
          )}

          {/* État Entrée & Sortie Crédit (Journalier & Global) */}
          {onOpenCreditFlowReport && (
            <button
              onClick={onOpenCreditFlowReport}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] rounded-lg transition-all border border-amber-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="État Journalier & Global Entrée / Sortie Crédit (Encaissements Anciens Soldes & Factures Non Réglées)"
            >
              <ArrowLeftRight size={13} className="text-amber-400 shrink-0" />
              <span>Entrée/Sortie Crédit</span>
            </button>
          )}

          {/* État de Marge (Par Date & Par Mois) Button */}
          {onOpenMarginReport && (
            <button
              onClick={onOpenMarginReport}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[11px] rounded-lg transition-all border border-emerald-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="Consulter et imprimer l'état de marge par date et par mois"
            >
              <TrendingUp size={13} className="text-emerald-400 shrink-0" />
              <span>Marge</span>
            </button>
          )}

          {/* État Admin Caisse & Trésorerie (Super Admin uniquement) */}
          {onOpenTreasuryReport && (
            <button
              onClick={onOpenTreasuryReport}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-[11px] rounded-lg transition-all border border-sky-500/40 active:scale-95 cursor-pointer shadow-sm shrink-0"
              title="État Admin Caisse & Trésorerie : (Total Facture + Global) - (Facture Non Réglée + Caisse de Jour) = Écart"
            >
              <Landmark size={13} className="text-sky-400 shrink-0" />
              <span>Trésorerie</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
});
