import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';

export interface OfflineReadinessState {
  swRegistered: boolean;
  offlineReady: boolean;
  storagePersisted: boolean;
  cachedAssetsCount: number;
  lastChecked: string | null;
}

const LEGACY_SHELL_CACHE = 'zitouni-offline-shell-v1';
const RELOAD_GUARD_KEY = 'zitouni_pwa_last_reload';
const UPDATE_CHECK_COOLDOWN_MS = 3000;

let currentState: OfflineReadinessState = {
  swRegistered: false,
  offlineReady: false,
  storagePersisted: false,
  cachedAssetsCount: 0,
  lastChecked: null,
};

const listeners = new Set<(state: OfflineReadinessState) => void>();
let swInitialized = false;
let swRegistrationRef: ServiceWorkerRegistration | undefined;
let updateSWRef: ((reloadPage?: boolean) => Promise<void>) | undefined;
let reloadTriggered = false;
let lastUpdateCheckAt = 0;

function notifyListeners() {
  const snapshot = { ...currentState };
  listeners.forEach((fn) => fn(snapshot));
}

function safeReloadForUpdate(): void {
  if (reloadTriggered || typeof window === 'undefined') return;
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (Date.now() - lastReload < 5000) {
      return;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Ignore sessionStorage restrictions
  }
  reloadTriggered = true;
  window.location.reload();
}

async function purgeLegacyShellCache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await window.caches.delete(LEGACY_SHELL_CACHE);
  } catch {
    // Ignore cache deletion error
  }
}

async function clearAllAppCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.allSettled(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Ignore cache deletion error
  }
}

export async function forceHardUpdateApp(): Promise<void> {
  if (typeof window === 'undefined') return;
  await clearAllAppCaches();
  if ('serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (import.meta.env.DEV) {
        await Promise.allSettled(registrations.map((reg) => reg.unregister()));
      } else {
        for (const reg of registrations) {
          try {
            await reg.update();
          } catch {
            // Ignore update error
          }
          activateWaitingWorker(reg);
        }
      }
    } catch {
      // Ignore SW errors
    }
  }
  window.location.reload();
}

function activateWaitingWorker(registration?: ServiceWorkerRegistration): boolean {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  } catch {
    return false;
  }
}

async function getActiveRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (swRegistrationRef) return swRegistrationRef;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) swRegistrationRef = reg;
    return reg;
  } catch {
    return undefined;
  }
}

export async function checkForPWAUpdate(force = false): Promise<'updated' | 'uptodate' | 'offline'> {
  if (typeof window === 'undefined' || import.meta.env.DEV) return 'uptodate';
  if (!navigator.onLine) return 'offline';

  const now = Date.now();
  if (!force && now - lastUpdateCheckAt < UPDATE_CHECK_COOLDOWN_MS) {
    return 'uptodate';
  }
  lastUpdateCheckAt = now;

  try {
    const reg = await getActiveRegistration();
    if (!reg) return 'uptodate';

    if (activateWaitingWorker(reg)) {
      return 'updated';
    }

    await reg.update();

    if (activateWaitingWorker(reg) || reg.installing) {
      return 'updated';
    }
  } catch {
    // Ignore transient network errors while checking for updates
  }
  return 'uptodate';
}

async function countCachedEntries(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const cacheNames = await window.caches.keys();
    let total = 0;
    for (const name of cacheNames) {
      if (name === LEGACY_SHELL_CACHE) continue;
      const cache = await window.caches.open(name);
      const keys = await cache.keys();
      total += keys.length;
    }
    return total;
  } catch {
    return 0;
  }
}

export async function refreshOfflineCache(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (import.meta.env.DEV) {
    currentState.lastChecked = new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    notifyListeners();
    return;
  }

  await purgeLegacyShellCache();
  await checkForPWAUpdate(true);

  if (!import.meta.env.DEV && navigator.onLine) {
    try {
      await fetch('/', { cache: 'no-store' });
    } catch {
      // Ignore network error
    }
  }

  // Request persistent storage on Android Chrome so OS doesn't evict offline data
  if (navigator.storage && navigator.storage.persist) {
    try {
      const persisted = await navigator.storage.persist();
      currentState.storagePersisted = persisted;
    } catch {
      // Ignore error
    }
  }

  const count = await countCachedEntries();
  currentState.cachedAssetsCount = count;
  if (
    count > 0 ||
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller))
  ) {
    currentState.swRegistered = true;
    currentState.offlineReady = true;
  }
  currentState.lastChecked = new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  notifyListeners();
}

export function initOfflinePWA(): void {
  if (swInitialized || typeof window === 'undefined') return;
  swInitialized = true;

  // Inside native Capacitor APK, assets are bundled locally in the APK: skip Service Worker caching
  if (Capacitor.isNativePlatform()) {
    currentState.offlineReady = true;
    notifyListeners();
    return;
  }

  // In development mode, unregister any stale service worker and clear caches so Dev URL stays live
  if (import.meta.env.DEV) {
    void clearAllAppCaches();
    if ('serviceWorker' in navigator) {
      const hadStaleController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker
        .getRegistrations()
        .then(async (registrations) => {
          if (registrations.length > 0) {
            await Promise.allSettled(registrations.map((reg) => reg.unregister()));
            if (hadStaleController) {
              safeReloadForUpdate();
            }
          }
        })
        .catch(() => {});
    }
    return;
  }

  void purgeLegacyShellCache();

  if ('serviceWorker' in navigator) {
    const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);
    let hasActivatedController = hadControllerAtBoot;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hasActivatedController) {
        safeReloadForUpdate();
      } else {
        hasActivatedController = true;
      }
    });
  }

  try {
    updateSWRef = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSWRef?.(true);
        activateWaitingWorker(swRegistrationRef);
      },
      onOfflineReady() {
        currentState.swRegistered = true;
        currentState.offlineReady = true;
        void refreshOfflineCache();
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistrationRef = registration;
        currentState.swRegistered = true;
        currentState.offlineReady = true;

        if (registration) {
          activateWaitingWorker(registration);

          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                activateWaitingWorker(registration);
              }
            });
          });
        }

        void checkForPWAUpdate(true);
        void refreshOfflineCache();
      },
      onRegisterError() {
        void refreshOfflineCache();
      },
    });
  } catch {
    // Fallback if virtual module fails in constrained iframe
  }

  // Re-check for a newer deployed version whenever the installed PWA is reopened or focused
  const handleReopenCheck = () => {
    if (document.visibilityState === 'visible') {
      void checkForPWAUpdate(false);
    }
  };

  document.addEventListener('visibilitychange', handleReopenCheck);
  window.addEventListener('focus', () => {
    void checkForPWAUpdate(false);
  });
  window.addEventListener('pageshow', (event) => {
    void checkForPWAUpdate(event.persisted);
  });
  window.addEventListener('online', () => {
    void checkForPWAUpdate(true);
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void checkForPWAUpdate(false);
    }
  }, 60 * 1000);

  // Request persistent local storage immediately for Android reliability
  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage
      .persisted()
      .then((alreadyPersisted) => {
        if (alreadyPersisted) {
          currentState.storagePersisted = true;
          notifyListeners();
        } else if (navigator.storage.persist) {
          return navigator.storage.persist().then((granted) => {
            currentState.storagePersisted = granted;
            notifyListeners();
          });
        }
      })
      .catch(() => {});
  }

  setTimeout(() => {
    void refreshOfflineCache();
  }, 1200);
}

export function useOfflineReadiness() {
  const [state, setState] = useState<OfflineReadinessState>(currentState);

  useEffect(() => {
    initOfflinePWA();
    listeners.add(setState);
    if (!import.meta.env.DEV) {
      void refreshOfflineCache();
    }
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return {
    ...state,
    refreshOfflineCache,
    checkForPWAUpdate,
    forceHardUpdateApp,
  };
}
