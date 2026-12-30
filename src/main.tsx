import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initSavedTextSize } from './utils/accessibilityPrefs.ts';

initSavedTextSize();

declare const __KRR_BUILD_ID__: string;

// Ensure newly deployed builds on GitHub Pages, Vercel, and Netlify activate immediately without breaking offline PWA launch
if ((import.meta as any).env?.PROD && typeof window !== 'undefined') {
  const currentBuildId = typeof __KRR_BUILD_ID__ === 'string' ? __KRR_BUILD_ID__ : '';
  const SW_RELOAD_KEY = 'krr_sw_reloaded_for_update';
  const VERSION_RELOAD_KEY = 'krr_version_reloaded_build';
  let reloading = false;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.update().catch(() => {});
      })
      .catch(() => {
        // Ignore registration errors in restricted browser contexts
      });
  }

  const refreshServiceWorkersAndCaches = async (): Promise<void> => {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(registrations.map((reg) => reg.update().catch(() => {})));
    }
    if ('caches' in window) {
      const cacheNames = await caches.keys().catch(() => []);
      // Only clear runtime HTML cache; Workbox cleanupOutdatedCaches manages revisioned precache safely
      await Promise.all(
        cacheNames
          .filter((name) => name === 'krr-html-pages')
          .map((name) => caches.delete(name).catch(() => false))
      );
    }
  };

  const forceFreshReload = async (reasonKey: string, value: string): Promise<void> => {
    if (reloading) return;
    if (sessionStorage.getItem(reasonKey) === value) return;
    reloading = true;
    sessionStorage.setItem(reasonKey, value);
    await refreshServiceWorkersAndCaches();
    window.location.reload();
  };

  const checkLiveBuildVersion = async (): Promise<void> => {
    if (!currentBuildId) return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = await res.json();
      const remoteBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
      if (remoteBuildId && remoteBuildId !== currentBuildId) {
        await forceFreshReload(VERSION_RELOAD_KEY, remoteBuildId);
      } else if (remoteBuildId && remoteBuildId === currentBuildId) {
        sessionStorage.removeItem(VERSION_RELOAD_KEY);
      }
    } catch {
      // Ignore transient offline errors
    }
  };

  // Recover automatically if an older cached tab tries to load a replaced hashed chunk after a deploy
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void forceFreshReload(VERSION_RELOAD_KEY, `preload-${Date.now()}`);
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      if (sessionStorage.getItem(SW_RELOAD_KEY) === '1') return;
      reloading = true;
      sessionStorage.setItem(SW_RELOAD_KEY, '1');
      window.location.reload();
    });
  }

  const runUpdateChecks = () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            reg.update().catch(() => {});
          }
        })
        .catch(() => {});
    }
    void checkLiveBuildVersion();
  };

  // Check immediately on boot, on tab refocus, and periodically
  runUpdateChecks();
  window.addEventListener('load', () => {
    sessionStorage.removeItem(SW_RELOAD_KEY);
    runUpdateChecks();
    window.setInterval(runUpdateChecks, 5 * 60 * 1000);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      runUpdateChecks();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
