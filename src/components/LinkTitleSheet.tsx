import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { fetchEntryDetails } from '../api/suggestions';
import type { EntryDetails, EntryType, Suggestion } from '../types';
import { getTypeLabel } from '../utils/summary';
import { BottomSheet } from './BottomSheet';
import { TitlePicker } from './TitlePicker';

interface LinkTitleSheetProps {
  open: boolean;
  type: EntryType;
  initialTitle: string;
  isDark: boolean;
  isOnline: boolean;
  zIndexClass?: string;
  onClose: () => void;
  onPick: (suggestion: Suggestion, details: EntryDetails | null) => Promise<void>;
}

export function LinkTitleSheet({
  open,
  type,
  initialTitle,
  isDark,
  isOnline,
  zIndexClass = 'z-[70]',
  onClose,
  onPick,
}: LinkTitleSheetProps) {
  const [query, setQuery] = useState(initialTitle);
  const [saving, setSaving] = useState(false);

  const handleSelectSuggestion = async (suggestion: Suggestion) => {
    if (saving) return;
    setSaving(true);
    try {
      const resolvedExternalId =
        suggestion.source === 'omdb'
          ? suggestion.imdbId ?? suggestion.externalId
          : suggestion.externalId;

      let details: EntryDetails | null = null;
      try {
        details = await fetchEntryDetails(
          type,
          resolvedExternalId,
          suggestion.title,
          undefined,
          suggestion.releaseYear,
          {
            imdbId: suggestion.imdbId,
            olWorkKey: suggestion.olWorkKey,
            author: suggestion.creator,
          }
        );
      } catch {
        details = null;
      }

      await onPick(suggestion, details);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const placeholder =
    type === 'movie'
      ? 'Search a movie title…'
      : type === 'tv'
        ? 'Search a TV series title…'
        : 'Search a book title…';

  const header = (
    <div className="flex items-center justify-between px-3 pb-2">
      <button
        type="button"
        onClick={onClose}
        disabled={saving}
        aria-label="Close"
        className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-50 dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      <h2 className="font-display text-[17px] font-semibold tracking-tight text-ink dark:text-ink-dark">
        Link to the right {getTypeLabel(type).toLowerCase()}
      </h2>
      <div className="w-11" aria-hidden="true" />
    </div>
  );

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Link to the right title"
      fullHeight
      header={header}
      zIndexClass={zIndexClass}
    >
      <div className="flex flex-col gap-4 pb-6">
        <p className="text-[13px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark">
          Pick the matching title below. Your rating, date, remarks, and other personal notes will
          stay untouched.
        </p>

        {saving ? (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-hairline bg-surface px-4 py-8 text-[14px] text-ink-muted dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-muted-dark">
            <Loader2 className="h-4 w-4 animate-spin text-accent dark:text-accent-dark" />
            <span>Saving linked details…</span>
          </div>
        ) : (
          <TitlePicker
            inputId="link-title-picker-input"
            label="Search"
            type={type}
            title={query}
            source="manual"
            externalId=""
            placeholder={placeholder}
            isDark={isDark}
            isOnline={isOnline}
            autoFocus
            immediateInitialSearch={Boolean(initialTitle.trim())}
            onTitleChange={setQuery}
            onSelectSuggestion={(item) => void handleSelectSuggestion(item)}
            onClearMatch={() => {}}
          />
        )}
      </div>
    </BottomSheet>
  );
}
