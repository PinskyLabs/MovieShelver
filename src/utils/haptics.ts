import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * Triggers a light tactile pulse for long-press recognition:
 * Capacitor Haptics light impact on Android, navigator.vibrate(15) on web,
 * silently skipped wherever unsupported.
 */
export function triggerLightHaptic(): void {
  if (Capacitor.isNativePlatform()) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    return;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(15);
    } catch {
      // Ignore browsers that block or disallow vibration
    }
  }
}
