import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { fetchEntryDetails } from '../api/suggestions';
import type { EntryDetails, EntrySource, EntryType, Suggestion } from '../types';
import { normalizePosterUrl } from '../utils/format';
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
  onSelectLinkedDetails: (details: EntryDetails, pickedTitle: string) => Promise<void>;
}

export function LinkTitleSheet({
  open,
  type,
  initialTitle,
  isDark,
  isOnline,
  zIndexClass = 'z-[70]',
  onClose,
  onSelectLinkedDetails,
}: LinkTitleSheetProps) {
  const [query, setQuery] = useState(initialTitle);
  const [source, setSource] = useState<EntrySource>('manual');
  const [externalId, setExternalId] = useState('');
  const [posterUrl, setPosterUrl] = useState<string | undefined>(undefined);
  const [releaseYear, setReleaseYear] = useState<string | undefined>(undefined);
  const [creator, setCreator] = useState<string | undefined>(undefined);
  const [pickedMeta, setPickedMeta] = useState<{
    coverId?: number;
    coverEditionKey?: string;
    isbn?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const immediateSearchRef = useRef<boolean>(true);
  const skipNextSearchRef = useRef<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setQuery(initialTitle);
    setSource('manual');
    setExternalId('');
    setPosterUrl(undefined);
    setReleaseYear(undefined);
    setCreator(undefined);
    setPickedMeta({});
    setSaving(false);
    setError(null);
    immediateSearchRef.current = Boolean(initialTitle.trim());
    skipNextSearchRef.current = false;
  }, [open, initialTitle, type]);

  const handleSelectSuggestion = async (item: Suggestion) => {
    const resolvedExternalId =
      item.source === 'omdb' ? item.imdbId ?? item.externalId : item.externalId;

    setQuery(item.title);
    setSource(item.source);
    setExternalId(resolvedExternalId);
    setPosterUrl(normalizePosterUrl(item.posterUrl));
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
    setPickedMeta({
      coverId: item.coverId,
      coverEditionKey: item.coverEditionKey,
      isbn: item.isbn,
    });
    setSaving(true);
    setError(null);

    try {
      const fetched = await fetchEntryDetails(
        type,
        resolvedExternalId,
        item.title,
        undefined,
        item.releaseYear,
        {
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          author: item.creator,
        }
      );

      const merged: EntryDetails = {
        ...fetched,
        title: fetched?.title ?? item.title,
        metaTitle: fetched?.metaTitle ?? fetched?.title ?? item.title,
        source: item.source,
        externalId: fetched?.externalId ?? resolvedExternalId,
        posterUrl: normalizePosterUrl(fetched?.posterUrl ?? item.posterUrl),
        releaseYear: fetched?.releaseYear ?? item.releaseYear,
        creator: fetched?.creator ?? item.creator,
        runtimeMinutes: fetched?.runtimeMinutes ?? item.runtimeMinutes,
        totalSeasons: fetched?.totalSeasons ?? item.totalSeasons,
        totalEpisodes: fetched?.totalEpisodes ?? item.totalEpisodes,
        pageCount: fetched?.pageCount ?? item.pageCount,
        languages:
          fetched?.languages && fetched.languages.length > 0 ? fetched.languages : item.languages,
        imdbId: fetched?.imdbId ?? item.imdbId,
        olWorkKey: fetched?.olWorkKey ?? item.olWorkKey,
        coverId: fetched?.coverId ?? item.coverId,
        coverEditionKey: fetched?.coverEditionKey ?? item.coverEditionKey,
        isbn: fetched?.isbn ?? item.isbn,
      };

      await onSelectLinkedDetails(merged, item.title);
      onClose();
    } catch {
      setError('Could not save that linked title. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const placeholder =
    type === 'movie'
      ? 'Search movies'
      : type === 'tv'
        ? 'Search TV series'
        : 'Search books';

  const header = (
    <div className="flex items-center justify-between px-4 pb-2">
      <h2 className="font-display text-[20px] font-semibold tracking-tight text-ink dark:text-ink-dark">
        Link to the right title
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Link to the right title"
      fullHeight
      header={header}
      zIndexClass={zIndexClass}
    >
      <div className="flex flex-col gap-4 pb-6">
        <p className="text-[13.5px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark">
          Pick the exact match below to attach its cover, description, and details. Your rating,
          date, and notes will stay untouched.
        </p>

        {saving && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-surface-muted/60 px-3.5 py-3 text-[13px] font-medium text-ink dark:bg-surface-muted-dark/60 dark:text-ink-dark">
            <Loader2 className="h-4 w-4 animate-spin text-accent dark:text-accent-dark" />
            <span>Saving linked details…</span>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-[#F6ECE9] px-3.5 py-2.5 text-[13px] font-medium text-[#8E3830] dark:bg-[#332321] dark:text-[#EDABA5]">
            {error}
          </p>
        )}

        <TitlePicker
          inputId="link-title-picker-input"
          label="Search"
          type={type}
          title={query}
          source={source}
          externalId={externalId}
          posterUrl={posterUrl}
          releaseYear={releaseYear}
          creator={creator}
          bookMeta={pickedMeta}
          placeholder={placeholder}
          isDark={isDark}
          isOnline={isOnline}
          autoFocus={open}
          immediateSearchRef={immediateSearchRef}
          skipNextSearchRef={skipNextSearchRef}
          loadingMatchDetails={saving}
          onTitleChange={(next) => {
            setQuery(next);
            setSource('manual');
            setExternalId('');
            setError(null);
          }}
          onSelectSuggestion={(suggestion) => {
            void handleSelectSuggestion(suggestion);
          }}
          onClearMatch={() => {
            setSource('manual');
            setExternalId('');
            setPosterUrl(undefined);
            setReleaseYear(undefined);
            setCreator(undefined);
            setPickedMeta({});
          }}
        />
      </div>
    </BottomSheet>
  );
}
