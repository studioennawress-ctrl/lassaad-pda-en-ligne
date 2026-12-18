import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  exitNativeOrBrowserApp,
  saveTextFileCrossPlatform,
  type BackupSnapshotPayload,
} from '../utils/backupDownload';
import { APP_VERSION, APP_CREATOR } from '../utils/appVersion';
import {
  Power,
  ShieldCheck,
  Database,
  Download,
  Cloud,
  CheckCircle2,
  X,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

export interface AppExitedSummary {
  savedAt: string;
  syncedToCloud: boolean;
  cloudPending: boolean;
  backupFileSavedPath?: string;
  counts: {
    products: number;
    clients: number;
    orders: number;
    invoices: number;
    payments: number;
  };
}

interface QuitAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAppExited: (summary: AppExitedSummary) => void;
}

export const QuitAppModal: React.FC<QuitAppModalProps> = ({
  isOpen,
  onClose,
  onAppExited,
}) => {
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
    isSuperAdmin,
    firebaseUser,
    cloudStatus,
    flushAllDataForSave,
    logoutSession,
  } = useApp();

  const [exportJsonFile, setExportJsonFile] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusStep, setStatusStep] = useState<string>('');

  if (!isOpen) return null;

  const handleConfirmQuit = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    setStatusStep('Sauvegarde locale et Coffre-fort interne...');

    try {
      const flushResult = await flushAllDataForSave();

      let backupFileSavedPath: string | undefined;
      if (exportJsonFile && isSuperAdmin) {
        setStatusStep('Création du fichier Back Up (.JSON)...');
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const fileName = `zitouni_backup_quitter_${now.getFullYear()}-${pad(
          now.getMonth() + 1
        )}-${pad(now.getDate())}_${pad(now.getHours())}h${pad(now.getMinutes())}.json`;

        const payload: BackupSnapshotPayload = {
          appName: 'Ste Zitouni Frères - ZitouniPDA',
          version: APP_VERSION,
          creator: APP_CREATOR,
          exportDate: now.toISOString(),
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
        };

        const fileRes = await saveTextFileCrossPlatform({
          fileName,
          content: JSON.stringify(payload, null, 2),
          mimeType: 'application/json',
          shareTitle: 'Back Up avant fermeture - ZitouniPDA',
          shareText: 'Sauvegarde complète Ste Zitouni Frères (.json)',
        });
        if (fileRes.ok) {
          backupFileSavedPath = fileRes.savedPath || fileName;
        }
      }

      setStatusStep('Verrouillage de la session et fermeture...');
      logoutSession();

      const summary: AppExitedSummary = {
        savedAt: new Date().toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        syncedToCloud: flushResult.syncedToCloud,
        cloudPending: flushResult.cloudPending,
        backupFileSavedPath,
        counts: {
          products: products.length,
          clients: clients.length,
          orders: orders.length,
          invoices: invoices.length,
          payments: payments.length,
        },
      };

      onAppExited(summary);
      onClose();

      // Slight delay so React commits the closed state cleanly before native process exit
      window.setTimeout(() => {
        void exitNativeOrBrowserApp();
      }, 150);
    } finally {
      setIsProcessing(false);
      setStatusStep('');
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
              <Power size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                Quitter l&apos;application
              </h3>
              <p className="text-[11px] text-slate-400">
                Confirmation &amp; sauvegarde complète des données
              </p>
            </div>
          </div>
          {!isProcessing && (
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
              title="Annuler"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5">
          <div className="p-3 bg-amber-950/30 border border-amber-600/40 rounded-xl flex items-start gap-2.5 text-xs text-amber-100">
            <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              Voulez-vous vraiment quitter <strong>ZitouniPDA</strong> ? Toutes vos saisies (stock, commandes, factures, règlements) seront <strong>sauvegardées automatiquement</strong> avant la fermeture.
            </div>
          </div>

          {/* Data summary */}
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-400" />
                <span>Données prêtes à être sauvegardées</span>
              </span>
              {firebaseUser && (
                <span className="flex items-center gap-1 text-[10px] text-sky-300">
                  <Cloud size={12} />
                  <span>{cloudStatus === 'synced' ? 'Cloud actif' : 'Cloud'}</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-[10px] text-center">
              <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 block">Articles</span>
                <strong className="text-white font-mono">{products.length}</strong>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 block">Clients</span>
                <strong className="text-white font-mono">{clients.length}</strong>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 block">Comm.</span>
                <strong className="text-white font-mono">{orders.length}</strong>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 block">Factures</span>
                <strong className="text-emerald-400 font-mono">{invoices.length}</strong>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-slate-400 block">Règl.</span>
                <strong className="text-amber-400 font-mono">{payments.length}</strong>
              </div>
            </div>
          </div>

          {/* Automatic Vault + Optional JSON Export */}
          <div className="space-y-2">
            <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-700/40 flex items-center gap-2 text-[11px] text-emerald-200">
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
              <span>
                Sauvegarde automatique dans la mémoire locale + Coffre-fort interne activée.
              </span>
            </div>

            {isSuperAdmin && (
              <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/40 flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={exportJsonFile}
                  onChange={(e) => setExportJsonFile(e.target.checked)}
                  disabled={isProcessing}
                  className="mt-0.5 w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                />
                <div className="text-[11px] text-slate-200 leading-snug">
                  <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                    <Download size={13} />
                    <span>Exporter aussi un fichier Back Up (.JSON)</span>
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Enregistre une copie externe supplémentaire sur votre téléphone / PC avant fermeture.
                  </div>
                </div>
              </label>
            )}
          </div>

          {isProcessing && (
            <div className="p-2.5 bg-slate-950 border border-amber-500/40 rounded-xl flex items-center gap-2 text-xs text-amber-300 font-semibold">
              <Loader2 size={15} className="animate-spin shrink-0" />
              <span>{statusStep || 'Sauvegarde en cours...'}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="flex-1 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmQuit()}
              disabled={isProcessing}
              className="flex-[1.5] py-2.5 px-3 bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 disabled:opacity-60 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer"
            >
              {isProcessing ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Database size={15} className="stroke-[2.5]" />
              )}
              <span>{isProcessing ? 'Sauvegarde...' : 'Sauvegarder & Quitter'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
