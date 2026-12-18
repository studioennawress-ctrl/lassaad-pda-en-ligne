import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  copyTextToClipboard,
  deleteLocalVaultBackup,
  listLocalVaultBackups,
  saveBackupToLocalVault,
  saveTextFileCrossPlatform,
  type BackupSnapshotPayload,
  type InternalBackupRecord,
} from '../utils/backupDownload';
import { APP_VERSION, APP_CREATOR } from '../utils/appVersion';
import {
  Database,
  Download,
  Upload,
  Share2,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  RotateCcw,
  Copy,
  HardDrive,
  Trash2,
  Cloud,
  ClipboardPaste,
} from 'lucide-react';

interface BackupRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LAST_BACKUP_STORAGE_KEY = 'stockpda_v3_clean_last_backup_at';

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({ isOpen, onClose }) => {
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
    firebaseUser,
    cloudStatus,
    pushLocalDatabaseToCloud,
    importJSONData,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [vaultSnapshots, setVaultSnapshots] = useState<InternalBackupRecord[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    data: BackupSnapshotPayload;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadVault = async () => {
    const list = await listLocalVaultBackups();
    setVaultSnapshots(list);
  };

  useEffect(() => {
    if (isOpen) {
      void loadVault();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 7000);
  };

  const buildBackupObject = (): BackupSnapshotPayload => ({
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

  const getBackupFileName = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const timePart = `${pad(now.getHours())}h${pad(now.getMinutes())}`;
    return `zitouni_backup_complet_${datePart}_${timePart}.json`;
  };

  const recordBackupTimestamp = () => {
    const label = new Date().toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastBackupAt(label);
    try {
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, label);
    } catch {
      // Ignore storage error
    }
  };

  const validateParsedBackup = (parsed: unknown): parsed is BackupSnapshotPayload => {
    if (!parsed || typeof parsed !== 'object') return false;
    const obj = parsed as BackupSnapshotPayload;
    return (
      Array.isArray(obj.products) ||
      Array.isArray(obj.clients) ||
      Array.isArray(obj.orders) ||
      Array.isArray(obj.invoices) ||
      Array.isArray(obj.payments) ||
      Array.isArray(obj.depots) ||
      Array.isArray(obj.stockEntries) ||
      Array.isArray(obj.stockMovements)
    );
  };

  const handleDownloadBackup = async (preferShare = false) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const backupData = buildBackupObject();
      const fileName = getBackupFileName();
      const jsonContent = JSON.stringify(backupData, null, 2);

      // 1. Always save a safe snapshot inside local IndexedDB Vault first
      await saveBackupToLocalVault(fileName, backupData);
      await loadVault();

      // 2. Save/export to device storage using native Capacitor Filesystem / Share / Web File Picker / Deferred Blob
      const res = await saveTextFileCrossPlatform({
        fileName,
        content: jsonContent,
        mimeType: 'application/json',
        shareTitle: 'Back Up Base ZitouniPDA',
        shareText: 'Sauvegarde complète de la base commerciale Ste Zitouni Frères (.json)',
        preferShare,
      });

      if (res.cancelled) {
        recordBackupTimestamp();
        showFeedback(
          'success',
          'Enregistrement fichier annulé, mais une copie complète a été enregistrée dans le Coffre-fort Local de l’application.'
        );
        return;
      }

      if (res.ok) {
        recordBackupTimestamp();
        const whereMsg =
          res.method === 'capacitor-documents' && res.savedPath
            ? ` dans ${res.savedPath}`
            : res.method === 'capacitor-data' && res.savedPath
            ? ` dans ${res.savedPath}`
            : res.method === 'capacitor-share' || res.method === 'web-share'
            ? ' via le menu de partage Android'
            : ` (${fileName})`;
        showFeedback(
          'success',
          `Back Up sauvegardé${whereMsg} + Coffre-fort Local : ${products.length} articles, ${clients.length} clients, ${invoices.length} factures, ${payments.length} règlements.`
        );
      } else {
        recordBackupTimestamp();
        showFeedback(
          'success',
          'Back Up enregistré dans le Coffre-fort Local ci-dessous. Utilisez "Partager" ou "Copier JSON" pour l’envoyer hors du téléphone.'
        );
      }
    } catch {
      showFeedback('error', 'Impossible de générer la sauvegarde.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyBackupJSON = async () => {
    const backupData = buildBackupObject();
    const fileName = getBackupFileName();
    await saveBackupToLocalVault(fileName, backupData);
    await loadVault();
    const ok = await copyTextToClipboard(JSON.stringify(backupData));
    if (ok) {
      recordBackupTimestamp();
      showFeedback(
        'success',
        'Contenu JSON complet copié dans le presse-papiers et enregistré dans le Coffre-fort Local.'
      );
    } else {
      showFeedback('error', 'Copie presse-papiers refusée sur cet appareil.');
    }
  };

  const handleCloudBackup = async () => {
    if (!firebaseUser) {
      showFeedback('error', 'Connectez-vous au Cloud Google depuis le bouton Cloud en haut.');
      return;
    }
    setIsSaving(true);
    try {
      const ok = await pushLocalDatabaseToCloud();
      if (ok) {
        recordBackupTimestamp();
        showFeedback('success', 'Base complète sauvegardée sur Google Cloud en temps réel.');
      } else {
        showFeedback('error', 'Échec de la sauvegarde Cloud. Vérifiez votre connexion internet.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportVaultRecord = async (rec: InternalBackupRecord, preferShare = false) => {
    const res = await saveTextFileCrossPlatform({
      fileName: rec.fileName,
      content: JSON.stringify(rec.payload, null, 2),
      mimeType: 'application/json',
      shareTitle: 'Back Up ZitouniPDA',
      shareText: `Sauvegarde du ${new Date(rec.createdAt).toLocaleString('fr-FR')}`,
      preferShare,
    });
    if (res.ok) {
      showFeedback(
        'success',
        res.savedPath
          ? `Copie enregistrée dans ${res.savedPath}`
          : `Fichier ${rec.fileName} exporté.`
      );
    }
  };

  const handleDeleteVaultRecord = async (id: string) => {
    await deleteLocalVaultBackup(id);
    await loadVault();
  };

  const handleSelectRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const raw = event.target?.result;
        if (typeof raw !== 'string') throw new Error('Lecture impossible');
        const parsed = JSON.parse(raw) as unknown;

        if (!validateParsedBackup(parsed)) {
          showFeedback(
            'error',
            'Fichier invalide : ce JSON ne correspond pas à un Back Up ZitouniPDA.'
          );
          return;
        }

        setPendingRestore({
          fileName: file.name,
          data: parsed,
        });
      } catch {
        showFeedback(
          'error',
          'Impossible de lire ce fichier. Vérifiez qu’il s’agit bien d’un fichier .json valide.'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleParsePastedJson = () => {
    try {
      const parsed = JSON.parse(pastedJson.trim()) as unknown;
      if (!validateParsedBackup(parsed)) {
        showFeedback(
          'error',
          'Texte JSON invalide : ce contenu ne correspond pas à un Back Up ZitouniPDA.'
        );
        return;
      }
      setPendingRestore({
        fileName: 'Sauvegarde collée (texte JSON)',
        data: parsed,
      });
      setShowPasteBox(false);
      setPastedJson('');
    } catch {
      showFeedback('error', 'Format JSON incorrect. Vérifiez que tout le texte a été collé.');
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    const { data } = pendingRestore;

    importJSONData({
      config: data.config,
      products: data.products,
      clients: data.clients,
      orders: data.orders,
      invoices: data.invoices,
      payments: data.payments,
      caisseFloats: data.caisseFloats,
      stockMovements: data.stockMovements,
      depots: data.depots,
      stockEntries: data.stockEntries,
      users: data.users,
    });

    const pCount = Array.isArray(data.products) ? data.products.length : 0;
    const cCount = Array.isArray(data.clients) ? data.clients.length : 0;
    const oCount = Array.isArray(data.orders) ? data.orders.length : 0;
    const iCount = Array.isArray(data.invoices) ? data.invoices.length : 0;
    const payCount = Array.isArray(data.payments) ? data.payments.length : 0;

    setPendingRestore(null);
    showFeedback(
      'success',
      `Base vidée et remplacée uniquement par le Back Up : ${pCount} articles, ${cCount} clients, ${oCount} commandes, ${iCount} factures, ${payCount} règlements.`
    );
  };

  const caisseCount = Object.keys(caisseFloats || {}).length;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
              <Database size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">
                Back Up &amp; Restauration Complète
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Sauvegarde fichier APK/Android, Coffre-fort local &amp; Cloud
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            title="Fermer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/70 border-emerald-600/60 text-emerald-200'
                  : 'bg-rose-950/70 border-rose-600/60 text-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Current Database Overview */}
          <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <ShieldCheck size={15} className="text-emerald-400" />
                <span>Contenu actuel de votre base</span>
              </div>
              {lastBackupAt && (
                <span className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-md flex items-center gap-1 font-medium">
                  <Clock size={10} />
                  <span>Dernier Back Up : {lastBackupAt}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-[11px]">
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Articles</span>
                <strong className="text-white font-mono">{products.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Clients</span>
                <strong className="text-white font-mono">{clients.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Commandes</span>
                <strong className="text-white font-mono">{orders.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Factures</span>
                <strong className="text-emerald-400 font-mono">{invoices.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Règlements</span>
                <strong className="text-amber-400 font-mono">{payments.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Mouv. Stock</span>
                <strong className="text-slate-200 font-mono">{stockMovements.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Bons Entrée</span>
                <strong className="text-slate-200 font-mono">{stockEntries.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Dépôts</span>
                <strong className="text-slate-200 font-mono">{depots.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Utilisateurs</span>
                <strong className="text-slate-200 font-mono">{users.length}</strong>
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80">
                <span className="text-slate-400 block text-[10px]">Caisses</span>
                <strong className="text-slate-200 font-mono">{caisseCount}</strong>
              </div>
            </div>
          </div>

          {/* 1. BACK UP SECTION */}
          <div className="p-4 bg-gradient-to-br from-emerald-950/40 to-slate-950 rounded-xl border border-emerald-600/50 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20">
                <Download size={20} className="stroke-[2.5]" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-extrabold text-white">
                  1. Créer un Back Up complet (.JSON)
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  Enregistre toutes vos données dans <strong>Documents/ZitouniPDA</strong> (APK Android), votre dossier Téléchargements et le Coffre-fort interne.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleDownloadBackup(false)}
                disabled={isSaving}
                className="flex-1 min-w-[180px] py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 active:scale-98 transition-all cursor-pointer"
              >
                <Download size={15} className="stroke-[2.5]" />
                <span>{isSaving ? 'Enregistrement...' : 'Enregistrer Back Up (.JSON)'}</span>
              </button>
              <button
                onClick={() => void handleDownloadBackup(true)}
                disabled={isSaving}
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                title="Envoyer par WhatsApp, Email, Téléchargements ou Google Drive"
              >
                <Share2 size={14} />
                <span>Partager</span>
              </button>
              <button
                onClick={() => void handleCopyBackupJSON()}
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                title="Copier tout le Back Up JSON dans le presse-papiers"
              >
                <Copy size={14} />
                <span>Copier</span>
              </button>
            </div>

            {firebaseUser && (
              <button
                onClick={() => void handleCloudBackup()}
                disabled={isSaving}
                className="w-full py-2 px-3 bg-sky-950/60 hover:bg-sky-900/60 text-sky-300 text-[11px] font-bold rounded-xl border border-sky-600/40 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Cloud size={14} className="text-sky-400" />
                <span>
                  {cloudStatus === 'synced'
                    ? 'Forcer une sauvegarde complète vers Google Cloud'
                    : 'Sauvegarder sur Google Cloud'}
                </span>
              </button>
            )}
          </div>

          {/* 1B. LOCAL VAULT SNAPSHOTS */}
          {vaultSnapshots.length > 0 && (
            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <HardDrive size={14} />
                  <span>Coffre-fort Local sur cet appareil ({vaultSnapshots.length})</span>
                </div>
                <span className="text-[10px] text-slate-400">Hors-ligne garanti</span>
              </div>

              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {vaultSnapshots.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-slate-200 truncate">
                        {new Date(rec.createdAt).toLocaleString('fr-FR')} ·{' '}
                        <span className="text-emerald-400 font-mono">{rec.sizeKB} Ko</span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {rec.counts.products} art. · {rec.counts.clients} cli. · {rec.counts.invoices} fact. ·{' '}
                        {rec.counts.payments} règl.
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() =>
                          setPendingRestore({
                            fileName: `Coffre local (${new Date(rec.createdAt).toLocaleString('fr-FR')})`,
                            data: rec.payload,
                          })
                        }
                        className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded text-[10px] font-bold cursor-pointer"
                        title="Restaurer cette sauvegarde"
                      >
                        Restaurer
                      </button>
                      <button
                        onClick={() => void handleExportVaultRecord(rec, true)}
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 cursor-pointer"
                        title="Partager / Enregistrer ce fichier"
                      >
                        <Share2 size={12} />
                      </button>
                      <button
                        onClick={() => void handleDeleteVaultRecord(rec.id)}
                        className="p-1.5 bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 rounded border border-slate-700 cursor-pointer"
                        title="Supprimer du coffre local"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. RESTORE SECTION */}
          <div className="p-4 bg-gradient-to-br from-amber-950/30 to-slate-950 rounded-xl border border-amber-600/50 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/20">
                <RotateCcw size={20} className="stroke-[2.5]" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-extrabold text-white">
                  2. Restaurer la base en cas de perte
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  Vide entièrement la base actuelle et charge uniquement les données de votre fichier <code className="text-amber-300 font-mono">.json</code>, du Coffre-fort Local ou d’un texte collé (aucun cumul).
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,text/plain"
              onChange={handleSelectRestoreFile}
              className="hidden"
            />

            {!pendingRestore ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 active:scale-98 transition-all cursor-pointer"
                  >
                    <Upload size={15} className="stroke-[2.5]" />
                    <span>Choisir un fichier .JSON</span>
                  </button>
                  <button
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                    title="Coller un texte JSON sauvegardé"
                  >
                    <ClipboardPaste size={14} />
                    <span>Coller JSON</span>
                  </button>
                </div>

                {showPasteBox && (
                  <div className="p-2.5 bg-slate-900 border border-slate-700 rounded-xl space-y-2">
                    <textarea
                      value={pastedJson}
                      onChange={(e) => setPastedJson(e.target.value)}
                      rows={4}
                      placeholder='Collez ici le contenu complet du Back Up JSON...'
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleParsePastedJson}
                        disabled={!pastedJson.trim()}
                        className="flex-1 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs rounded-lg cursor-pointer"
                      >
                        Analyser ce JSON
                      </button>
                      <button
                        onClick={() => {
                          setShowPasteBox(false);
                          setPastedJson('');
                        }}
                        className="px-3 py-1.5 bg-slate-800 text-slate-300 text-xs font-bold rounded-lg cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-slate-900 rounded-xl border border-amber-500/70 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-200 min-w-0 flex-1">
                    <div className="font-bold text-amber-300 truncate">
                      Source prête : {pendingRestore.fileName}
                    </div>
                    {pendingRestore.data.exportDate && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Date du Back Up :{' '}
                        {new Date(pendingRestore.data.exportDate).toLocaleString('fr-FR')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px] bg-slate-950 p-2 rounded-lg border border-slate-800">
                  <div>
                    <span className="text-slate-400">Articles : </span>
                    <strong className="text-white font-mono">
                      {Array.isArray(pendingRestore.data.products) ? pendingRestore.data.products.length : 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Clients : </span>
                    <strong className="text-white font-mono">
                      {Array.isArray(pendingRestore.data.clients) ? pendingRestore.data.clients.length : 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Factures : </span>
                    <strong className="text-emerald-400 font-mono">
                      {Array.isArray(pendingRestore.data.invoices) ? pendingRestore.data.invoices.length : 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Commandes : </span>
                    <strong className="text-white font-mono">
                      {Array.isArray(pendingRestore.data.orders) ? pendingRestore.data.orders.length : 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Règlements : </span>
                    <strong className="text-amber-400 font-mono">
                      {Array.isArray(pendingRestore.data.payments) ? pendingRestore.data.payments.length : 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Dépôts : </span>
                    <strong className="text-white font-mono">
                      {Array.isArray(pendingRestore.data.depots) ? pendingRestore.data.depots.length : 0}
                    </strong>
                  </div>
                </div>

                <p className="text-[11px] text-amber-200/90 leading-relaxed">
                  <strong>Remplacement intégral (sans cumul) :</strong> toutes les données actuelles seront vidées puis remplacées uniquement par les données de ce Back Up :
                </p>

                <div className="flex gap-2">
                  <button
                    onClick={handleConfirmRestore}
                    className="flex-1 py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-lg cursor-pointer"
                  >
                    Confirmer la Restauration
                  </button>
                  <button
                    onClick={() => setPendingRestore(null)}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-lg border border-slate-700 cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
