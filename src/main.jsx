import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { ThemeProvider } from './theme.jsx'
import { isChromeExtensionPage } from './utils/extension.js'
import './themes.css'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>,
)

function dismissAppSplash() {
  const splash = document.getElementById('app-splash');
  if (!splash) return;
  splash.classList.add('app-splash--hide');
  window.setTimeout(() => {
    try { splash.remove(); } catch {}
  }, 220);
}

// Keep the branded splash visible briefly so launch doesn't flash past it on fast loads.
const splashShownAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
const SPLASH_MIN_MS = 1100;
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - splashShownAt;
    const wait = Math.max(0, SPLASH_MIN_MS - elapsed);
    window.setTimeout(dismissAppSplash, wait);
  });
});

// Register service worker only in production to avoid dev issues
if (import.meta.env && import.meta.env.PROD && !isChromeExtensionPage() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/';
    navigator.serviceWorker.register(base + 'sw.js').catch(() => {});
  });
}
