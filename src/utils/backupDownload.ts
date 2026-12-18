import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share as CapacitorShare } from '@capacitor/share';
import type {
  AppUser,
  CaisseFloat,
  Client,
  Depot,
  Invoice,
  Order,
  PDAConfig,
  Payment,
  Product,
  StockEntry,
  StockMovement,
} from '../types';

export interface BackupSnapshotPayload {
  appName?: string;
  version?: string;
  creator?: string;
  exportDate?: string;
  config?: Partial<PDAConfig>;
  products?: Product[];
  clients?: Client[];
  orders?: Order[];
  invoices?: Invoice[];
  payments?: Payment[];
  caisseFloats?: Record<string, CaisseFloat>;
  stockMovements?: StockMovement[];
  depots?: Depot[];
  stockEntries?: StockEntry[];
  users?: AppUser[];
}

export interface InternalBackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  sizeKB: number;
  counts: {
    products: number;
    clients: number;
    orders: number;
    invoices: number;
    payments: number;
  };
  payload: BackupSnapshotPayload;
}

export type SaveFileMethod =
  | 'capacitor-documents'
  | 'capacitor-data'
  | 'capacitor-share'
  | 'file-picker'
  | 'web-share'
  | 'blob-download'
  | 'data-uri-download'
  | 'vault-only';

export interface SaveFileResult {
  ok: boolean;
  cancelled?: boolean;
  method: SaveFileMethod;
  fileName: string;
  savedPath?: string;
  error?: string;
}

const VAULT_DB_NAME = 'zitouni_pda_backup_vault_v1';
const VAULT_STORE_NAME = 'snapshots';
const VAULT_LS_KEY = 'stockpda_v3_clean_vault_snapshots';
const MAX_VAULT_ITEMS = 5;

function openVaultDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(VAULT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readVaultLocalFallback(): InternalBackupRecord[] {
  try {
    const raw = localStorage.getItem(VAULT_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeVaultLocalFallback(records: InternalBackupRecord[]): void {
  try {
    localStorage.setItem(VAULT_LS_KEY, JSON.stringify(records.slice(0, 2)));
  } catch {
    // If quota exceeded with 2, try storing only the latest 1
    try {
      if (records.length > 0) {
        localStorage.setItem(VAULT_LS_KEY, JSON.stringify([records[0]]));
      }
    } catch {
      // Ignore quota restriction — IndexedDB holds full snapshots
    }
  }
}

export async function saveBackupToLocalVault(
  fileName: string,
  payload: BackupSnapshotPayload
): Promise<InternalBackupRecord> {
  const jsonCompact = JSON.stringify(payload);
  const record: InternalBackupRecord = {
    id: `bkp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fileName,
    createdAt: payload.exportDate || new Date().toISOString(),
    sizeKB: Math.max(1, Math.round(new Blob([jsonCompact]).size / 1024)),
    counts: {
      products: Array.isArray(payload.products) ? payload.products.length : 0,
      clients: Array.isArray(payload.clients) ? payload.clients.length : 0,
      orders: Array.isArray(payload.orders) ? payload.orders.length : 0,
      invoices: Array.isArray(payload.invoices) ? payload.invoices.length : 0,
      payments: Array.isArray(payload.payments) ? payload.payments.length : 0,
    },
    payload,
  };

  // Update localStorage fallback synchronously first
  const existingLs = readVaultLocalFallback().filter((r) => r.id !== record.id);
  writeVaultLocalFallback([record, ...existingLs]);

  // Also persist in IndexedDB (much higher storage limit on Android APK & Chrome PWA)
  const db = await openVaultDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
        const store = tx.objectStore(VAULT_STORE_NAME);
        store.put(record);
        const getAllReq = store.getAll();
        getAllReq.onsuccess = () => {
          const all = (getAllReq.result as InternalBackupRecord[] | undefined) || [];
          if (all.length > MAX_VAULT_ITEMS) {
            const sorted = [...all].sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            for (const old of sorted.slice(MAX_VAULT_ITEMS)) {
              store.delete(old.id);
            }
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore IDB transaction error
    } finally {
      db.close();
    }
  }

  return record;
}

export async function listLocalVaultBackups(): Promise<InternalBackupRecord[]> {
  const lsList = readVaultLocalFallback();
  const db = await openVaultDB();
  if (!db) {
    return lsList.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  try {
    const idbList = await new Promise<InternalBackupRecord[]>((resolve) => {
      const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as InternalBackupRecord[]) || []);
      req.onerror = () => resolve([]);
    });

    const mergedMap = new Map<string, InternalBackupRecord>();
    for (const item of lsList) mergedMap.set(item.id, item);
    for (const item of idbList) mergedMap.set(item.id, item);

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch {
    return lsList;
  } finally {
    db.close();
  }
}

export async function deleteLocalVaultBackup(id: string): Promise<void> {
  const filtered = readVaultLocalFallback().filter((r) => r.id !== id);
  writeVaultLocalFallback(filtered);

  const db = await openVaultDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(VAULT_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore
    } finally {
      db.close();
    }
  }
}

function isAndroidWebViewUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\bwv\b/i.test(ua) || (/Android/i.test(ua) && /Version\/[\d.]+/i.test(ua));
}

function triggerBrowserDownloadUrl(href: string, fileName: string, shouldRevokeAfterDelay: boolean) {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (shouldRevokeAfterDelay) {
    // Keep object URL alive for 60s so Android Chrome / DownloadManager finishes reading the blob
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(href);
      } catch {
        // Ignore revoke error
      }
    }, 60_000);
  }
}

interface SaveFilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: SaveFilePickerAcceptType[];
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export async function saveTextFileCrossPlatform(options: {
  fileName: string;
  content: string;
  mimeType: string;
  shareTitle?: string;
  shareText?: string;
  preferShare?: boolean;
}): Promise<SaveFileResult> {
  const {
    fileName,
    content,
    mimeType,
    shareTitle = 'Sauvegarde ZitouniPDA',
    shareText = 'Fichier exporté depuis ZitouniPDA',
    preferShare = false,
  } = options;

  // 1. NATIVE CAPACITOR ANDROID / IOS APK PATH
  if (Capacitor.isNativePlatform()) {
    // Always write a shareable copy in Cache first (works on every Android version with zero storage permission)
    let cacheUri: string | undefined;
    try {
      await Filesystem.writeFile({
        path: fileName,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      const uriRes = await Filesystem.getUri({
        path: fileName,
        directory: Directory.Cache,
      });
      cacheUri = uriRes.uri;
    } catch {
      cacheUri = undefined;
    }

    // Also keep a persistent internal backup copy inside app Data/Backups
    let internalSaved = false;
    try {
      await Filesystem.writeFile({
        path: `ZitouniPDA_Backups/${fileName}`,
        data: content,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      internalSaved = true;
    } catch {
      internalSaved = false;
    }

    if (preferShare && cacheUri) {
      try {
        await CapacitorShare.share({
          title: shareTitle,
          text: shareText,
          files: [cacheUri],
          url: cacheUri,
          dialogTitle: shareTitle,
        });
        return {
          ok: true,
          method: 'capacitor-share',
          fileName,
          savedPath: cacheUri,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/cancel/i.test(msg)) {
          return {
            ok: false,
            cancelled: true,
            method: 'capacitor-share',
            fileName,
            error: 'Partage annulé.',
          };
        }
        // Otherwise fall through to Documents write
      }
    }

    // First try saving directly to Android public Download/ZitouniPDA/ folder via native MediaStore bridge
    if (
      !preferShare &&
      fileName.toLowerCase().endsWith('.json') &&
      typeof window !== 'undefined' &&
      window.ZitouniAndroid?.saveBackupToDownloads
    ) {
      try {
        const nativeRes = window.ZitouniAndroid.saveBackupToDownloads(fileName, content);
        if (nativeRes.startsWith('OK:')) {
          return {
            ok: true,
            method: 'capacitor-documents',
            fileName,
            savedPath: nativeRes.slice(3),
          };
        }
      } catch {
        // Fall through to Capacitor Filesystem Documents/Share
      }
    }

    // Try public Documents/ZitouniPDA folder
    try {
      try {
        const perm = await Filesystem.checkPermissions();
        if (perm.publicStorage === 'prompt' || perm.publicStorage === 'prompt-with-rationale') {
          await Filesystem.requestPermissions();
        }
      } catch {
        // Android 11+ ignores legacy publicStorage prompt for app-owned files; continue safely
      }

      const docsPath = `ZitouniPDA/${fileName}`;
      await Filesystem.writeFile({
        path: docsPath,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });

      return {
        ok: true,
        method: 'capacitor-documents',
        fileName,
        savedPath: `Documents/${docsPath}`,
      };
    } catch {
      // If Documents write fails on strict Android OEM ROM, open native Share sheet from Cache so user can save to Downloads/Drive
      if (cacheUri) {
        try {
          await CapacitorShare.share({
            title: shareTitle,
            text: shareText,
            files: [cacheUri],
            url: cacheUri,
            dialogTitle: 'Enregistrer ou partager la sauvegarde',
          });
          return {
            ok: true,
            method: 'capacitor-share',
            fileName,
            savedPath: cacheUri,
          };
        } catch {
          // If user dismissed share sheet but internal Data backup succeeded, report internal Data backup
        }
      }

      if (internalSaved) {
        return {
          ok: true,
          method: 'capacitor-data',
          fileName,
          savedPath: `Stockage App/ZitouniPDA_Backups/${fileName}`,
        };
      }
    }
  }

  // 2. WEB SHARE WITH FILE (when user explicitly requested Share on mobile browser / PWA)
  if (preferShare && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    try {
      const file = new File([content], fileName, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          files: [file],
        });
        return {
          ok: true,
          method: 'web-share',
          fileName,
        };
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          cancelled: true,
          method: 'web-share',
          fileName,
          error: 'Partage annulé.',
        };
      }
      // Fall through to standard file save
    }
  }

  // 3. FILE SYSTEM ACCESS API (Desktop Chrome / Edge / Supported top-level standalone PWA)
  const pickerWin = typeof window !== 'undefined' ? (window as SaveFilePickerWindow) : null;
  if (
    pickerWin &&
    typeof pickerWin.showSaveFilePicker === 'function' &&
    window.self === window.top &&
    !preferShare
  ) {
    try {
      const ext = fileName.includes('.') ? '.' + fileName.split('.').pop() : '.json';
      const baseMime = mimeType.split(';')[0] || 'application/octet-stream';
      const handle = await pickerWin.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'Fichier ZitouniPDA',
            accept: { [baseMime]: [ext] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([content], { type: mimeType }));
      await writable.close();
      return {
        ok: true,
        method: 'file-picker',
        fileName,
      };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          cancelled: true,
          method: 'file-picker',
          fileName,
          error: 'Enregistrement annulé.',
        };
      }
      // SecurityError or unsupported on mobile Chrome -> fall through cleanly
    }
  }

  // 4. STANDARD WEB / PWA DOWNLOAD (with deferred URL.revokeObjectURL to avoid Android download truncation)
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    triggerBrowserDownloadUrl(url, fileName, true);

    // If running inside a generic Android WebView wrapper (not Capacitor), blob: anchors can be ignored:
    // offer navigator.share or data-URI fallback for small payloads too.
    if (isAndroidWebViewUserAgent()) {
      if (typeof navigator !== 'undefined' && typeof File !== 'undefined') {
        try {
          const file = new File([content], fileName, { type: mimeType });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: shareTitle,
              text: shareText,
              files: [file],
            });
            return { ok: true, method: 'web-share', fileName };
          }
        } catch {
          // Ignore share error
        }
      }
      if (content.length < 1_500_000) {
        const dataUri = `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`;
        triggerBrowserDownloadUrl(dataUri, fileName, false);
        return { ok: true, method: 'data-uri-download', fileName };
      }
    }

    return {
      ok: true,
      method: 'blob-download',
      fileName,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      method: 'vault-only',
      fileName,
      error: err instanceof Error ? err.message : 'Téléchargement bloqué sur ce navigateur.',
    };
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function exitNativeOrBrowserApp(): Promise<{ exitedNatively: boolean }> {
  try {
    if (Capacitor.isNativePlatform()) {
      await CapacitorApp.exitApp();
      return { exitedNatively: true };
    }
  } catch {
    // Ignore native exit failure
  }

  try {
    const navWithApp = navigator as Navigator & { app?: { exitApp?: () => void } };
    if (navWithApp.app && typeof navWithApp.app.exitApp === 'function') {
      navWithApp.app.exitApp();
      return { exitedNatively: true };
    }
  } catch {
    // Ignore
  }

  try {
    window.close();
  } catch {
    // Browser blocks window.close() on tabs not opened via script; UI screen handles fallback cleanly
  }

  return { exitedNatively: false };
}
