import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA service worker for offline caching in production builds
if (import.meta.env.PROD && typeof window !== 'undefined') {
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
