import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { CONFIG } from '../config';
import type { ThemeMode } from '../types';
import { BottomSheet } from './BottomSheet';

export type FeedbackMode = 'bug' | 'idea';

interface FeedbackSheetProps {
  mode: FeedbackMode | null;
  theme: ThemeMode;
  todayISO: string;
  onClose: () => void;
}

const MIN_MESSAGE_LENGTH = 10;
const MAX_MESSAGE_LENGTH = 2000;
const COOLDOWN_MS = 30_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface SavedContact {
  name: string;
  email: string;
}

function loadSavedContact(): SavedContact {
  try {
    const raw = localStorage.getItem(CONFIG.FEEDBACK_CONTACT_STORAGE_KEY);
    if (!raw) return { name: '', email: '' };
    const parsed = JSON.parse(raw) as Partial<SavedContact>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
    };
  } catch {
    return { name: '', email: '' };
  }
}

function saveContact(contact: SavedContact): void {
  try {
    localStorage.setItem(CONFIG.FEEDBACK_CONTACT_STORAGE_KEY, JSON.stringify(contact));
  } catch {
    // Ignore storage errors
  }
}

function getDraftKey(mode: FeedbackMode): string {
  return mode === 'bug'
    ? CONFIG.FEEDBACK_DRAFT_BUG_STORAGE_KEY
    : CONFIG.FEEDBACK_DRAFT_IDEA_STORAGE_KEY;
}

function loadDraft(mode: FeedbackMode): string {
  try {
    return localStorage.getItem(getDraftKey(mode)) ?? '';
  } catch {
    return '';
  }
}

function saveDraft(mode: FeedbackMode, text: string): void {
  try {
    const key = getDraftKey(mode);
    if (text.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, text);
    }
  } catch {
    // Ignore storage errors
  }
}

function getRemainingCooldownSeconds(): number {
  try {
    const raw = localStorage.getItem(CONFIG.FEEDBACK_LAST_SENT_STORAGE_KEY);
    if (!raw) return 0;
    const lastSent = Number(raw);
    if (!Number.isFinite(lastSent) || lastSent <= 0) return 0;
    const remaining = COOLDOWN_MS - (Date.now() - lastSent);
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  } catch {
    return 0;
  }
}

function markFeedbackSent(): void {
  try {
    localStorage.setItem(CONFIG.FEEDBACK_LAST_SENT_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

export function FeedbackSheet({ mode, theme, todayISO, onClose }: FeedbackSheetProps) {
  const isBug = mode === 'bug';
  const hasKey = Boolean(CONFIG.WEB3FORMS_KEY);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [botcheck, setBotcheck] = useState('');
  const [includeDeviceInfo, setIncludeDeviceInfo] = useState(true);
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [touchedSubmit, setTouchedSubmit] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // Hydrate persisted contact & draft whenever the sheet opens
  useEffect(() => {
    if (!mode) return;
    const saved = loadSavedContact();
    setName(saved.name);
    setEmail(saved.email);
    setMessage(loadDraft(mode));
    setBotcheck('');
    setIncludeDeviceInfo(true);
    setStatus('idle');
    setErrorMessage(null);
    setTouchedSubmit(false);
    setCooldownSeconds(getRemainingCooldownSeconds());
  }, [mode]);

  // Countdown timer for 30s submission cooldown
  useEffect(() => {
    if (!mode || cooldownSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds(getRemainingCooldownSeconds());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, cooldownSeconds > 0]);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const trimmedMessage = message.trim();

  const validationErrors = useMemo(() => {
    const errors: { name?: string; email?: string; message?: string } = {};
    if (trimmedName.length === 0) {
      errors.name = 'Please enter your name.';
    }
    if (trimmedEmail.length === 0) {
      errors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (trimmedMessage.length < MIN_MESSAGE_LENGTH) {
      errors.message = `Please write at least ${MIN_MESSAGE_LENGTH} characters.`;
    } else if (message.length > MAX_MESSAGE_LENGTH) {
      errors.message = `Please keep your message under ${MAX_MESSAGE_LENGTH} characters.`;
    }
    return errors;
  }, [trimmedName, trimmedEmail, trimmedMessage, message.length]);

  const isValid =
    !validationErrors.name && !validationErrors.email && !validationErrors.message;

  const handleNameChange = (value: string) => {
    setName(value);
    saveContact({ name: value, email });
  };

  const handleEmailChange = (value: string) => {
    setEmail(value);
    saveContact({ name, email: value });
  };

  const handleMessageChange = (value: string) => {
    const clipped = value.slice(0, MAX_MESSAGE_LENGTH);
    setMessage(clipped);
    if (mode) {
      saveDraft(mode, clipped);
    }
  };

  const submitFeedback = async () => {
    if (!mode || !hasKey || status === 'sending') return;
    setTouchedSubmit(true);
    setErrorMessage(null);

    if (!isValid) return;

    const activeCooldown = getRemainingCooldownSeconds();
    if (activeCooldown > 0) {
      setCooldownSeconds(activeCooldown);
      return;
    }

    setStatus('sending');
    saveContact({ name: trimmedName, email: trimmedEmail });

    const payload: Record<string, string> = {
      access_key: CONFIG.WEB3FORMS_KEY,
      subject: isBug ? '[MovieShelver] Bug report' : '[MovieShelver] Suggestion',
      from_name: 'MovieShelver app',
      name: trimmedName,
      email: trimmedEmail,
      message: trimmedMessage,
      botcheck,
    };

    if (isBug && includeDeviceInfo) {
      const platform = Capacitor.isNativePlatform() ? 'Android' : 'web';
      const screenSize =
        typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : 'unknown';
      const userAgent =
        typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
      payload.app_version = CONFIG.APP_VERSION;
      payload.platform = platform;
      payload.user_agent = userAgent;
      payload.screen_size = screenSize;
      payload.theme = theme;
      payload.current_date = todayISO;
    }

    try {
      const response = await fetch(CONFIG.WEB3FORMS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!response.ok || (data && data.success === false)) {
        throw new Error(data?.message || 'Submission failed');
      }

      saveDraft(mode, '');
      setMessage('');
      markFeedbackSent();
      setCooldownSeconds(getRemainingCooldownSeconds());
      setStatus('success');
    } catch {
      setStatus('error');
      setErrorMessage("Couldn't send. Check your connection and try again.");
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitFeedback();
  };

  const title = isBug ? 'Spotted a bug?' : 'Got an idea?';
  const subtitle = isBug
    ? 'Tell me what went wrong'
    : 'Suggest a feature or a change';

  return (
    <BottomSheet
      open={mode !== null}
      onClose={onClose}
      title={title}
      fullHeight
      zIndexClass="z-[60]"
      header={
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-1 pb-3.5 dark:border-hairline-dark">
          <div className="min-w-0">
            <h2 className="font-display text-[24px] font-semibold leading-tight tracking-tight text-ink dark:text-ink-dark">
              {title}
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-muted-dark">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback form"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink active:scale-95 dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      }
    >
      {status === 'success' ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center py-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent dark:bg-accent-dark-soft dark:text-accent-dark">
            <CheckCircle2 className="h-8 w-8" strokeWidth={2} aria-hidden="true" />
          </span>
          <h3 className="mt-5 font-display text-[22px] font-semibold text-ink dark:text-ink-dark">
            {isBug ? 'Thanks! Your bug report is on its way.' : 'Thanks for the idea!'}
          </h3>
          <p className="mt-2 max-w-[280px] text-[14px] leading-[1.5] text-ink-muted dark:text-ink-muted-dark">
            Your note has been sent. I’ll reply to {trimmedEmail} if I need any extra details.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-7 flex min-h-[48px] min-w-[140px] items-center justify-center rounded-xl bg-accent px-6 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover active:scale-[0.98] dark:bg-accent-dark dark:text-[#121C1A]"
          >
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 pt-3">
          {!hasKey && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-[13px] leading-[1.45] text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Feedback is not set up in this build.</span>
            </div>
          )}

          {/* Hidden honeypot field */}
          <input
            type="text"
            name="botcheck"
            value={botcheck}
            onChange={(e) => setBotcheck(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />

          {/* Your name */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="feedback-name"
              className="text-[13px] font-semibold text-ink dark:text-ink-dark"
            >
              Your name
            </label>
            <input
              id="feedback-name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Jane Doe"
              disabled={status === 'sending'}
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-[15px] text-ink placeholder:text-ink-muted/65 focus:border-accent focus:outline-none disabled:opacity-60 dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark"
            />
            {touchedSubmit && validationErrors.name && (
              <p className="text-[12px] text-[#B84336] dark:text-[#EE877B]">
                {validationErrors.name}
              </p>
            )}
          </div>

          {/* Your email */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="feedback-email"
              className="text-[13px] font-semibold text-ink dark:text-ink-dark"
            >
              Your email
            </label>
            <input
              id="feedback-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => handleEmailChange(e.target.value)}
              placeholder="you@example.com"
              disabled={status === 'sending'}
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-[15px] text-ink placeholder:text-ink-muted/65 focus:border-accent focus:outline-none disabled:opacity-60 dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark"
            />
            {touchedSubmit && validationErrors.email && (
              <p className="text-[12px] text-[#B84336] dark:text-[#EE877B]">
                {validationErrors.email}
              </p>
            )}
          </div>

          {/* Message */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="feedback-message"
                className="text-[13px] font-semibold text-ink dark:text-ink-dark"
              >
                {isBug ? 'What happened?' : 'Your idea'}
              </label>
              <span
                className={`text-[12px] tabular-nums ${
                  message.length > MAX_MESSAGE_LENGTH - 100
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-ink-muted dark:text-ink-muted-dark'
                }`}
              >
                {message.length} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>
            <textarea
              id="feedback-message"
              required
              rows={5}
              minLength={MIN_MESSAGE_LENGTH}
              maxLength={MAX_MESSAGE_LENGTH}
              value={message}
              onChange={(e) => handleMessageChange(e.target.value)}
              placeholder={
                isBug
                  ? 'What did you do, what did you expect, and what happened instead?'
                  : 'What would make MovieShelver better for you?'
              }
              disabled={status === 'sending'}
              className="min-h-[132px] w-full resize-y rounded-xl border border-hairline bg-canvas px-3.5 py-3 text-[15px] leading-[1.5] text-ink placeholder:text-ink-muted/65 focus:border-accent focus:outline-none disabled:opacity-60 dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark"
            />
            {touchedSubmit && validationErrors.message && (
              <p className="text-[12px] text-[#B84336] dark:text-[#EE877B]">
                {validationErrors.message}
              </p>
            )}
          </div>

          {/* Include app & device info toggle (Bug reports only) */}
          {isBug && (
            <button
              type="button"
              role="switch"
              aria-checked={includeDeviceInfo}
              onClick={() => setIncludeDeviceInfo((prev) => !prev)}
              disabled={status === 'sending'}
              className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 disabled:opacity-60 dark:border-hairline-dark dark:bg-canvas-dark dark:hover:bg-surface-muted-dark/50"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-ink dark:text-ink-dark">
                  Include app and device info
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Version, platform, screen size, theme & date only
                </p>
              </div>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 ${
                  includeDeviceInfo
                    ? 'bg-accent dark:bg-accent-dark'
                    : 'bg-[#D5CFC4] dark:bg-[#3A352E]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    includeDeviceInfo ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          )}

          {/* Privacy note */}
          <p className="text-[12px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark">
            Your name and email are only used to reply to you.
          </p>

          {/* Network/submit error */}
          {status === 'error' && errorMessage && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C2594E]/35 bg-[#FDF1EF] px-3.5 py-3 text-[13px] text-[#9E382D] dark:border-[#E58A80]/35 dark:bg-[#2F1A18] dark:text-[#F09A90]"
            >
              <span className="min-w-0 flex-1">{errorMessage}</span>
              <button
                type="button"
                onClick={() => void submitFeedback()}
                className="shrink-0 rounded-lg bg-[#C2594E] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#AA493F] dark:bg-[#E58A80] dark:text-[#23100E]"
              >
                Retry
              </button>
            </div>
          )}

          {/* Submit button */}
          <button
            type="submit"
            disabled={!hasKey || status === 'sending' || cooldownSeconds > 0}
            className="mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[15px] font-semibold text-white shadow-[0_3px_12px_rgba(58,102,96,0.22)] transition-colors hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-none"
          >
            {status === 'sending' && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>
              {status === 'sending'
                ? 'Sending…'
                : cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s to send again`
                  : isBug
                    ? 'Send bug report'
                    : 'Send idea'}
            </span>
          </button>
        </form>
      )}
    </BottomSheet>
  );
}
