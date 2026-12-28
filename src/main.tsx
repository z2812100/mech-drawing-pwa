import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { runGeometrySelfCheck } from './geometry/scenes';

// Expose built-in descriptive geometry self-check on window & log in dev
const selfCheck = runGeometrySelfCheck();
if (import.meta.env.DEV) {
  console.info(
    `[机械制图几何引擎自检] ${selfCheck.ok ? '全部通过 ✓' : '存在异常 ✗'}\n` +
      selfCheck.report.join('\n')
  );
}
(window as unknown as { __mechGeometrySelfCheck?: typeof runGeometrySelfCheck }).__mechGeometrySelfCheck =
  runGeometrySelfCheck;

// Register offline Service Worker for iPad standalone PWA support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
