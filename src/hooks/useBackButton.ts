import { useEffect, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/**
 * Registers the Android hardware back button listener via Capacitor.
 * The handler returns true if it consumed the back press (e.g. closed a sheet or navigated back),
 * or false to exit the app.
 */
export function useBackButton(handler: () => boolean): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let removed = false;
    let cleanup: (() => void) | undefined;

    void CapApp.addListener('backButton', () => {
      const handled = handlerRef.current();
      if (!handled) {
        void CapApp.exitApp();
      }
    }).then((listener) => {
      if (removed) {
        void listener.remove();
      } else {
        cleanup = () => {
          void listener.remove();
        };
      }
    });

    return () => {
      removed = true;
      cleanup?.();
    };
  }, []);
}
