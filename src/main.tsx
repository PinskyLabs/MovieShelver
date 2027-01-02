import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { CONFIG } from './config';
import App from './App.tsx';
import './index.css';

// Sync bottom bar & FAB size tokens from src/config.ts into CSS custom properties
if (typeof document !== 'undefined') {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--bottom-bar-height', `${CONFIG.BOTTOM_BAR_HEIGHT}px`);
  rootStyle.setProperty('--bottom-bar-icon-size', `${CONFIG.BOTTOM_BAR_ICON_SIZE}px`);
  rootStyle.setProperty('--bottom-bar-label-size', `${CONFIG.BOTTOM_BAR_LABEL_SIZE}px`);
  rootStyle.setProperty('--bottom-bar-gap', `${CONFIG.BOTTOM_BAR_GAP}px`);
  rootStyle.setProperty('--bottom-bar-pill-width', `${CONFIG.BOTTOM_BAR_PILL_WIDTH}px`);
  rootStyle.setProperty('--bottom-bar-pill-height', `${CONFIG.BOTTOM_BAR_PILL_HEIGHT}px`);
  rootStyle.setProperty('--bottom-bar-badge-size', `${CONFIG.BOTTOM_BAR_BADGE_SIZE}px`);
  rootStyle.setProperty('--bottom-bar-badge-font-size', `${CONFIG.BOTTOM_BAR_BADGE_FONT_SIZE}px`);
  rootStyle.setProperty('--fab-height', `${CONFIG.FAB_HEIGHT}px`);
  rootStyle.setProperty('--fab-gap', `${CONFIG.FAB_GAP_ABOVE_BAR}px`);
  rootStyle.setProperty('--top-bar-settings-icon-size', `${CONFIG.TOP_BAR_SETTINGS_ICON_SIZE}px`);
  rootStyle.setProperty('--top-bar-settings-size', `${CONFIG.TOP_BAR_SETTINGS_BUTTON_SIZE}px`);
}

// Register PWA service worker for offline caching
if (typeof window !== 'undefined') {
  registerSW({
    immediate: true,
    onRegisteredSW() {
      // Ready for offline use
    },
    onRegisterError() {
      // Ignore registration issues in restricted preview frames
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
