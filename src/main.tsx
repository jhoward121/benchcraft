import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Auto-recover if a long-open browser tab requests a lazy JS/CSS chunk from an older deployment
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'bc_chunk_reload_ts';
    const now = Date.now();
    const prev = Number(sessionStorage.getItem(key) || '0');
    if (now - prev > 15_000) {
      event.preventDefault();
      sessionStorage.setItem(key, String(now));
      window.location.reload();
    }
  } catch {
    // Ignore storage access restrictions
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
