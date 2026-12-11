import { useCallback, useEffect, useState } from 'react';

export interface OfflineStatusEventDetail {
  offlineReady?: boolean;
  needRefresh?: boolean;
}

export const OFFLINE_EVENT_NAME = 'mosaico:pwa-status';

let swUpdateCallback: ((reloadPage?: boolean) => Promise<void>) | null = null;
let cachedOfflineReady = false;
let cachedNeedRefresh = false;

export function setPwaSwHooks(hooks: {
  offlineReady?: boolean;
  needRefresh?: boolean;
  updateSW?: (reloadPage?: boolean) => Promise<void>;
}) {
  if (typeof hooks.offlineReady === 'boolean') {
    cachedOfflineReady = hooks.offlineReady;
  }
  if (typeof hooks.needRefresh === 'boolean') {
    cachedNeedRefresh = hooks.needRefresh;
  }
  if (hooks.updateSW) {
    swUpdateCallback = hooks.updateSW;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<OfflineStatusEventDetail>(OFFLINE_EVENT_NAME, {
        detail: {
          offlineReady: cachedOfflineReady,
          needRefresh: cachedNeedRefresh,
        },
      }),
    );
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useOfflineState() {
  const isOnline = useOnlineStatus();
  const [offlineReady, setOfflineReady] = useState<boolean>(() => cachedOfflineReady);
  const [needRefresh, setNeedRefresh] = useState<boolean>(() => cachedNeedRefresh);

  const probeCacheReady = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (window.electronAPI?.isElectron || window.location.protocol === 'file:') {
      setOfflineReady(true);
      return;
    }
    try {
      const hasController = Boolean(navigator.serviceWorker?.controller);
      let hasWorkboxCache = false;
      if ('caches' in window) {
        const keys = await caches.keys();
        hasWorkboxCache = keys.some(
          (k) => k.includes('workbox') || k.includes('precache') || k.includes('mosaico'),
        );
      }
      if (hasController || hasWorkboxCache || cachedOfflineReady) {
        cachedOfflineReady = true;
        setOfflineReady(true);
      }
    } catch {
      // Ignore restricted Cache Storage access
    }
  }, []);

  useEffect(() => {
    void probeCacheReady();

    const onStatus = (e: Event) => {
      const detail = (e as CustomEvent<OfflineStatusEventDetail>).detail;
      if (typeof detail?.offlineReady === 'boolean') {
        setOfflineReady(detail.offlineReady);
      }
      if (typeof detail?.needRefresh === 'boolean') {
        setNeedRefresh(detail.needRefresh);
      }
    };

    const onControllerChange = () => {
      setOfflineReady(true);
    };

    window.addEventListener(OFFLINE_EVENT_NAME, onStatus);
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    return () => {
      window.removeEventListener(OFFLINE_EVENT_NAME, onStatus);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, [probeCacheReady]);

  const applyUpdate = useCallback(async () => {
    if (swUpdateCallback) {
      await swUpdateCallback(true);
    } else {
      window.location.reload();
    }
  }, []);

  return {
    isOnline,
    offlineReady,
    needRefresh,
    applyUpdate,
    recheckCache: probeCacheReady,
  };
}
