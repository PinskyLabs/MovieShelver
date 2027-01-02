import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { COMMON_WORLD_LANGUAGES, dedupeLanguages } from '../utils/format';
import { BottomSheet } from './BottomSheet';

const ENGLISH = 'English';
const ENGLISH_KEY = ENGLISH.toLowerCase();

function normalizeForSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isEnglish(language: string): boolean {
  return language.trim().toLowerCase() === ENGLISH_KEY;
}

const SORTED_WORLD_LANGUAGES_NO_ENGLISH: readonly string[] = COMMON_WORLD_LANGUAGES.filter(
  (lang) => !isEnglish(lang)
).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

interface LanguageSelectProps {
  id?: string;
  label: string;
  sheetTitle?: string;
  value: string;
  onChange: (language: string) => void;
  titleLanguages?: string[];
  placeholder?: string;
  registerCloseHandler?: (handler: (() => boolean) | null) => void;
}

export function LanguageSelect({
  id = 'entry-language-select',
  label,
  sheetTitle,
  value,
  onChange,
  titleLanguages = [],
  placeholder = 'Select a language',
  registerCloseHandler,
}: LanguageSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [customMode, setCustomMode] = useState(false);
  const [customValue, setCustomValue] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const customInputRef = useRef<HTMLInputElement>(null);

  const blurActiveElement = useCallback(() => {
    searchInputRef.current?.blur();
    customInputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const closeSheet = useCallback(() => {
    blurActiveElement();
    setOpen(false);
    setSearch('');
    setCustomMode(false);
    setCustomValue('');
  }, [blurActiveElement]);

  // Let enclosing full-screen pages (e.g., RecordPage) close this sheet first on Android back button
  useEffect(() => {
    if (!registerCloseHandler) return undefined;
    const handler = () => {
      if (!open) return false;
      closeSheet();
      return true;
    };
    registerCloseHandler(handler);
    return () => {
      registerCloseHandler(null);
    };
  }, [open, closeSheet, registerCloseHandler]);

  // Focus custom input only after the user explicitly chooses "Other..."
  useEffect(() => {
    if (open && customMode) {
      const timer = window.setTimeout(() => customInputRef.current?.focus(), 40);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open, customMode]);

  const titleLanguagesWithoutEnglish = useMemo(() => {
    return dedupeLanguages(titleLanguages).filter((lang) => !isEnglish(lang));
  }, [titleLanguages]);

  const worldLanguagesWithoutEnglishOrTitle = useMemo(() => {
    const titleKeys = new Set(titleLanguagesWithoutEnglish.map((lang) => normalizeForSearch(lang)));
    return SORTED_WORLD_LANGUAGES_NO_ENGLISH.filter(
      (lang) => !titleKeys.has(normalizeForSearch(lang))
    );
  }, [titleLanguagesWithoutEnglish]);

  const query = search.trim();
  const normalizedQuery = normalizeForSearch(query);

  const showEnglish = useMemo(() => {
    if (!normalizedQuery) return true;
    return normalizeForSearch(ENGLISH).includes(normalizedQuery);
  }, [normalizedQuery]);

  const filteredTitleLanguages = useMemo(() => {
    if (!normalizedQuery) return titleLanguagesWithoutEnglish;
    return titleLanguagesWithoutEnglish.filter((lang) =>
      normalizeForSearch(lang).includes(normalizedQuery)
    );
  }, [titleLanguagesWithoutEnglish, normalizedQuery]);

  const filteredWorldLanguages = useMemo(() => {
    if (!normalizedQuery) return worldLanguagesWithoutEnglishOrTitle;
    return worldLanguagesWithoutEnglishOrTitle.filter((lang) =>
      normalizeForSearch(lang).includes(normalizedQuery)
    );
  }, [worldLanguagesWithoutEnglishOrTitle, normalizedQuery]);

  const totalMatches =
    (showEnglish ? 1 : 0) + filteredTitleLanguages.length + filteredWorldLanguages.length;

  const handleOpen = () => {
    blurActiveElement();
    setSearch('');
    setCustomMode(false);
    setCustomValue('');
    setOpen(true);
  };

  const handleSelect = (language: string) => {
    const cleaned = language.trim();
    if (!cleaned) return;
    blurActiveElement();
    onChange(cleaned);
    setOpen(false);
    setSearch('');
    setCustomMode(false);
    setCustomValue('');
  };

  const handleOpenOther = () => {
    setCustomValue(query);
    setCustomMode(true);
  };

  const handleSaveCustom = () => {
    const cleaned = customValue.trim();
    if (!cleaned) {
      closeSheet();
      return;
    }
    handleSelect(cleaned);
  };

  const isSelected = (lang: string) =>
    normalizeForSearch(value) === normalizeForSearch(lang);

  const resolvedTitle = sheetTitle ?? label.replace(/\s*\(language\)\s*$/i, '').trim();

  const renderLanguageRow = (lang: string, key: string) => {
    const selected = isSelected(lang);
    return (
      <button
        key={key}
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => handleSelect(lang)}
        className={`row-interactive flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] ${
          selected
            ? 'bg-accent/10 font-semibold text-accent dark:bg-accent-dark/15 dark:text-accent-dark'
            : 'text-ink dark:text-ink-dark'
        }`}
      >
        <span className="min-w-0 truncate">{lang}</span>
        {selected && <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden="true" />}
      </button>
    );
  };

  return (
    <div className="relative flex flex-col gap-2">
      <label
        htmlFor={id}
        className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
      >
        {label}
      </label>

      <div className="relative flex items-center">
        <button
          id={id}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={handleOpen}
          className="flex min-h-[50px] w-full items-center justify-between gap-2 rounded-2xl border border-hairline bg-surface px-4 text-left text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--control-focus-ring)] dark:border-hairline-dark dark:bg-surface-dark"
        >
          <span
            className={`min-w-0 truncate ${
              value
                ? 'font-medium text-ink dark:text-ink-dark'
                : 'text-ink-muted/65 dark:text-ink-muted-dark/55'
            }`}
          >
            {value || placeholder}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {value && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear language"
                onClick={(event) => {
                  event.stopPropagation();
                  onChange('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onChange('');
                  }
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
            <ChevronDown
              className="h-4 w-4 text-ink-muted dark:text-ink-muted-dark"
              aria-hidden="true"
            />
          </span>
        </button>
      </div>

      <BottomSheet
        open={open}
        onClose={closeSheet}
        title={resolvedTitle}
        zIndexClass="z-[70]"
        header={
          <div className="flex flex-col gap-3 px-4 pt-1 pb-3">
            {/* Sheet title + close button */}
            <div className="flex items-center justify-between gap-2 pl-1">
              <h2 className="font-display text-[20px] font-bold leading-tight tracking-tight text-ink dark:text-ink-dark">
                {resolvedTitle}
              </h2>
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Close"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--control-focus-ring)] dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
              >
                <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {/* Pinned search row (does NOT autofocus when sheet opens) */}
            {!customMode && (
              <div
                onClick={() => searchInputRef.current?.focus()}
                className="flex min-h-[46px] w-full cursor-text items-center gap-2.5 rounded-xl border border-hairline bg-canvas px-3.5 transition-colors focus-within:border-accent dark:border-hairline-dark dark:bg-canvas-dark dark:focus-within:border-accent-dark"
              >
                <Search
                  className="h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query) {
                      e.preventDefault();
                      const first = showEnglish
                        ? ENGLISH
                        : (filteredTitleLanguages[0] ?? filteredWorldLanguages[0] ?? query);
                      handleSelect(first);
                    }
                  }}
                  placeholder="Search languages"
                  aria-label="Search languages"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-h-[38px] min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-muted/65 focus:outline-none dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSearch('');
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
        }
      >
        {customMode ? (
          <div className="flex flex-col gap-3 pt-1">
            <label
              htmlFor={`${id}-custom-input`}
              className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
            >
              Custom language
            </label>
            <input
              id={`${id}-custom-input`}
              ref={customInputRef}
              type="text"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveCustom();
                }
              }}
              placeholder="Enter language name"
              enterKeyHint="done"
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-4 text-[15px] text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/50 dark:focus:border-accent-dark"
            />
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  blurActiveElement();
                  setCustomMode(false);
                }}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-surface-muted px-4 text-[15px] font-medium text-ink active:scale-[0.99] dark:bg-surface-muted-dark dark:text-ink-dark"
              >
                Back to list
              </button>
              <button
                type="button"
                disabled={!customValue.trim()}
                onClick={handleSaveCustom}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-semibold text-white active:scale-[0.99] disabled:opacity-45 dark:bg-accent-dark dark:text-[#141311]"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div role="listbox" aria-label={label} className="flex flex-col gap-0.5 pb-1">
            {/* 1. English ALWAYS first whenever it matches search */}
            {showEnglish && renderLanguageRow(ENGLISH, 'english-top')}

            {/* 2. Title's own languages (excluding English) */}
            {filteredTitleLanguages.length > 0 && (
              <div className={showEnglish ? 'mt-2 flex flex-col gap-0.5' : 'flex flex-col gap-0.5'}>
                <p className="px-3.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase dark:text-ink-muted-dark">
                  Title languages
                </p>
                {filteredTitleLanguages.map((lang) => renderLanguageRow(lang, `title-${lang}`))}
              </div>
            )}

            {/* 3. Common world languages in alphabetical order (excluding English and title languages) */}
            {filteredWorldLanguages.length > 0 && (
              <div
                className={
                  showEnglish || filteredTitleLanguages.length > 0
                    ? 'mt-2 flex flex-col gap-0.5'
                    : 'flex flex-col gap-0.5'
                }
              >
                <p className="px-3.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase dark:text-ink-muted-dark">
                  {filteredTitleLanguages.length > 0 ? 'Other languages' : 'All languages'}
                </p>
                {filteredWorldLanguages.map((lang) => renderLanguageRow(lang, `world-${lang}`))}
              </div>
            )}

            {/* Custom "Use 'xyz'" row when search matches no language */}
            {query && totalMatches === 0 && (
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => handleSelect(query)}
                className="row-interactive flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-semibold text-accent dark:text-accent-dark"
              >
                <span className="min-w-0 truncate">Use “{query}”</span>
                <span className="shrink-0 text-[12px] font-normal text-ink-muted dark:text-ink-muted-dark">
                  Custom
                </span>
              </button>
            )}

            {/* 4. "Other..." always at the bottom */}
            <div className="mt-2 border-t border-hairline pt-2 dark:border-hairline-dark">
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={handleOpenOther}
                className="row-interactive flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                <span>Other…</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
