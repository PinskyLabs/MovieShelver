import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { COMMON_WORLD_LANGUAGES, dedupeLanguages } from '../utils/format';

interface LanguageSelectProps {
  id?: string;
  label: string;
  value: string;
  onChange: (language: string) => void;
  titleLanguages?: string[];
  placeholder?: string;
}

export function LanguageSelect({
  id = 'entry-language-select',
  label,
  value,
  onChange,
  titleLanguages = [],
  placeholder = 'Select or type a language',
}: LanguageSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearch('');
    }
  }, [open]);

  const orderedTitleLanguages = useMemo(
    () => dedupeLanguages(titleLanguages),
    [titleLanguages]
  );

  const otherLanguages = useMemo(() => {
    const titleSet = new Set(orderedTitleLanguages.map((lang) => lang.toLowerCase()));
    return COMMON_WORLD_LANGUAGES.filter((lang) => !titleSet.has(lang.toLowerCase()));
  }, [orderedTitleLanguages]);

  const query = search.trim();
  const queryLower = query.toLowerCase();

  const filteredTitleLanguages = useMemo(
    () =>
      queryLower
        ? orderedTitleLanguages.filter((lang) => lang.toLowerCase().includes(queryLower))
        : orderedTitleLanguages,
    [orderedTitleLanguages, queryLower]
  );

  const filteredOtherLanguages = useMemo(
    () =>
      queryLower
        ? otherLanguages.filter((lang) => lang.toLowerCase().includes(queryLower))
        : otherLanguages,
    [otherLanguages, queryLower]
  );

  const exactMatchExists = useMemo(() => {
    if (!queryLower) return true;
    return (
      orderedTitleLanguages.some((l) => l.toLowerCase() === queryLower) ||
      otherLanguages.some((l) => l.toLowerCase() === queryLower)
    );
  }, [orderedTitleLanguages, otherLanguages, queryLower]);

  const handleSelect = (language: string) => {
    onChange(language.trim());
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex flex-col gap-2">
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
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex min-h-[50px] w-full items-center justify-between gap-2 rounded-2xl border border-hairline bg-surface px-4 text-left text-[15px] transition-colors focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:focus:border-accent-dark"
        >
          <span
            className={`truncate ${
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
              className={`h-4 w-4 text-ink-muted transition-transform duration-150 dark:text-ink-muted-dark ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="mt-1 overflow-hidden rounded-2xl border border-hairline bg-surface shadow-[0_12px_32px_rgba(31,29,26,0.14)] dark:border-hairline-dark dark:bg-surface-dark dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
        >
          {/* Search / custom input */}
          <div className="flex items-center gap-2 border-b border-hairline px-3 py-2.5 dark:border-hairline-dark">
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
                  handleSelect(
                    filteredTitleLanguages[0] ?? filteredOtherLanguages[0] ?? query
                  );
                }
              }}
              placeholder="Search or type a custom language…"
              className="min-h-[34px] w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted/60 focus:outline-none dark:text-ink-dark dark:placeholder:text-ink-muted-dark/50"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="max-h-[240px] overflow-y-auto overscroll-contain py-1">
            {/* Custom language option */}
            {query && !exactMatchExists && (
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => handleSelect(query)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2 text-left text-[14px] font-medium text-accent transition-colors hover:bg-surface-muted/70 dark:text-accent-dark dark:hover:bg-surface-muted-dark/70"
              >
                <span>Use “{query}”</span>
                <span className="text-[12px] font-normal text-ink-muted dark:text-ink-muted-dark">
                  Custom
                </span>
              </button>
            )}

            {/* Title's own languages first */}
            {filteredTitleLanguages.length > 0 && (
              <div>
                <p className="px-4 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase dark:text-ink-muted-dark">
                  Original / Title Languages
                </p>
                {filteredTitleLanguages.map((lang) => {
                  const selected = value.toLowerCase() === lang.toLowerCase();
                  return (
                    <button
                      key={`title-${lang}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelect(lang)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2 text-left text-[14px] transition-colors hover:bg-surface-muted/70 dark:hover:bg-surface-muted-dark/70 ${
                        selected
                          ? 'bg-accent/10 font-semibold text-accent dark:bg-accent-dark/15 dark:text-accent-dark'
                          : 'text-ink dark:text-ink-dark'
                      }`}
                    >
                      <span>{lang}</span>
                      {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Common world languages */}
            {filteredOtherLanguages.length > 0 && (
              <div>
                <p className="px-4 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase dark:text-ink-muted-dark">
                  {filteredTitleLanguages.length > 0 ? 'Other Languages' : 'Languages'}
                </p>
                {filteredOtherLanguages.map((lang) => {
                  const selected = value.toLowerCase() === lang.toLowerCase();
                  return (
                    <button
                      key={`world-${lang}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelect(lang)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2 text-left text-[14px] transition-colors hover:bg-surface-muted/70 dark:hover:bg-surface-muted-dark/70 ${
                        selected
                          ? 'bg-accent/10 font-semibold text-accent dark:bg-accent-dark/15 dark:text-accent-dark'
                          : 'text-ink dark:text-ink-dark'
                      }`}
                    >
                      <span>{lang}</span>
                      {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredTitleLanguages.length === 0 &&
              filteredOtherLanguages.length === 0 &&
              !query && (
                <p className="px-4 py-3 text-[13px] text-ink-muted dark:text-ink-muted-dark">
                  Start typing to add a language.
                </p>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
