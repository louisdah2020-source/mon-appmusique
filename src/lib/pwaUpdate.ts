import {registerSW} from 'virtual:pwa-register';

export type UpdateCheckResult = 'available' | 'up-to-date' | 'unsupported';

type Listener = (updateReady: boolean) => void;

let swRegistration: ServiceWorkerRegistration | undefined;
let updateReady = false;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<Listener>();

function notifyListeners() {
  listeners.forEach((cb) => cb(updateReady));
}

export function initPWAUpdater(): void {
  if (typeof window === 'undefined' || updateSWFn) return;

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateReady = true;
      notifyListeners();
    },
    onRegisteredSW(_swUrl, registration) {
      swRegistration = registration;
      if (!registration) return;

      const checkSilently = () => {
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      };

      window.addEventListener('online', checkSilently);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkSilently();
        }
      });
    },
  });
}

export function subscribePWAUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(updateReady);
  return () => {
    listeners.delete(listener);
  };
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (updateReady) return 'available';
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }

  try {
    const reg =
      swRegistration || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      return 'unsupported';
    }
    swRegistration = reg;

    if (reg.waiting) {
      updateReady = true;
      notifyListeners();
      return 'available';
    }

    await reg.update();

    if (reg.waiting) {
      updateReady = true;
      notifyListeners();
      return 'available';
    }

    const installing = reg.installing;
    if (installing) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(resolve, 4000);
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' ||
            installing.state === 'redundant'
          ) {
            window.clearTimeout(timeout);
            resolve();
          }
        });
      });

      if (reg.waiting) {
        updateReady = true;
        notifyListeners();
        return 'available';
      }
    }

    return 'up-to-date';
  } catch {
    return 'up-to-date';
  }
}

export async function applyAppUpdate(): Promise<void> {
  if (updateSWFn) {
    await updateSWFn(true);
    return;
  }
  window.location.reload();
}
