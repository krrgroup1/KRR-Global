import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Ensure newly deployed PWA builds on Vercel/Netlify activate promptly without stale cached bundles
if ((import.meta as any).env?.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let reloading = false;
  const SW_RELOAD_KEY = 'krr_sw_reloaded_for_update';

  const checkUpdates = () => {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const reg of registrations) {
          reg.update().catch(() => {});
        }
      })
      .catch(() => {});
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    if (sessionStorage.getItem(SW_RELOAD_KEY) === '1') return;
    reloading = true;
    sessionStorage.setItem(SW_RELOAD_KEY, '1');
    window.location.reload();
  });

  window.addEventListener('load', () => {
    sessionStorage.removeItem(SW_RELOAD_KEY);
    checkUpdates();
    window.setInterval(checkUpdates, 10 * 60 * 1000);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkUpdates();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
