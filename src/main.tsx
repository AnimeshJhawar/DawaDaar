import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import './styles.css';
import App from './ui/App';
import { applyTheme } from './ui/theme';

applyTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// A new version that arrives in the first moments after opening (before anyone has started working)
// is shown straight away, so a returning visitor does not see yesterday's build.
// On a first visit there is no old version, so the service worker taking control needs no reload.
const openedAt = Date.now();
const hadOldVersion = !!navigator.serviceWorker?.controller;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (hadOldVersion && Date.now() - openedAt < 20000) location.reload();
});
