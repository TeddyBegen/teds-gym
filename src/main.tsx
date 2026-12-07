import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';
import { autoSnapshot, ensurePersistent } from './lib/backup';
import { applyTheme, savedTheme } from './lib/settings';

applyTheme(savedTheme());

registerSW({ immediate: true });

// Ask the browser not to evict our data, and keep a daily in-app snapshot.
void ensurePersistent();
void autoSnapshot().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
