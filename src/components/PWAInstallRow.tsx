import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallRow() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowIOSGuide(true);
          }
        }}
        className="flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-left shadow-[0_1px_4px_rgba(31,29,26,0.04)] transition-colors hover:bg-surface-muted/60 active:scale-[0.99] dark:bg-surface-dark dark:hover:bg-surface-muted-dark/60"
      >
        <div className="flex items-center gap-3">
          <Download
            className="h-[18px] w-[18px] text-accent dark:text-accent-dark"
            aria-hidden="true"
          />
          <div>
            <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
              {isInstallable ? 'Install MovieShelver' : 'Add to Home Screen'}
            </p>
            <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
              {isInstallable
                ? 'Install as an offline app on this device'
                : 'View Safari install steps for iPhone or iPad'}
            </p>
          </div>
        </div>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Add to Home Screen"
        >
          <button
            type="button"
            aria-label="Close instructions"
            onClick={() => setShowIOSGuide(false)}
            className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px] cursor-default"
          />
          <div className="animate-fade-in relative z-10 w-full max-w-[360px] rounded-[24px] bg-surface p-6 text-ink shadow-xl dark:bg-surface-dark dark:text-ink-dark">
            <h3 className="font-display text-[20px] font-semibold">Add to Home Screen</h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
              <li>
                Tap the <strong className="text-ink dark:text-ink-dark">Share</strong> button in
                Safari.
              </li>
              <li>
                Scroll down and choose{' '}
                <strong className="text-ink dark:text-ink-dark">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-ink dark:text-ink-dark">Add</strong> to keep
                MovieShelver ready offline.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-6 min-h-[48px] w-full rounded-xl bg-accent px-4 text-[14px] font-semibold text-white dark:bg-accent-dark dark:text-[#121C1A]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
