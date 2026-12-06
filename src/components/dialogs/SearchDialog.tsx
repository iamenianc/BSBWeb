import { useEffect, useMemo, useState } from 'react';
import { bibleRepo } from '../../data/bibleRepository';
import type { BookEntity, SearchResultItem, SearchScopeFilter } from '../../data/models';
import { ModalDialog } from './ModalDialog';

/* ---------------- Search Scripture Dialog ---------------- */

interface SearchDialogProps {
  open: boolean;
  currentBookId: number;
  currentBookShortName: string;
  scope: SearchScopeFilter;
  onChangeScope: (scope: SearchScopeFilter) => void;
  onOpenResult: (bookId: number, chapter: number, verse: number) => void;
  onOpenBookDetails?: (bookId: number) => void;
  onClose: () => void;
}

const SEARCH_GENRES = ['Law', 'History', 'Wisdom', 'Prophets', 'Gospels', 'Epistles'] as const;

function highlightMatchedText(text: string, terms: string[]): React.ReactNode {
  const cleanTerms = terms.map((t) => t.trim()).filter((t) => t.length >= 2);
  if (cleanTerms.length === 0) return text;
  const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="search-hit-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function SearchDialog({
  open,
  currentBookId,
  currentBookShortName,
  scope,
  onChangeScope,
  onOpenResult,
  onOpenBookDetails,
  onClose,
}: SearchDialogProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [bookMatches, setBookMatches] = useState<BookEntity[]>([]);
  const [referenceMatch, setReferenceMatch] = useState<SearchResultItem | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [matchedTerms, setMatchedTerms] = useState<string[]>([]);
  const [caseSensitiveLord, setCaseSensitiveLord] = useState(false);
  const [genreFilter, setGenreFilter] = useState<string | null>(null);
  const [genresOpen, setGenresOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setBookMatches([]);
      setReferenceMatch(null);
      setElapsedMs(null);
      setMatchedTerms([]);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const res = await bibleRepo.searchDetailed(
          trimmed,
          scope,
          currentBookId,
          { caseSensitiveLord, genre: genreFilter },
          150,
        );
        if (!cancelled) {
          setResults(res.items);
          setBookMatches(res.bookMatches);
          setReferenceMatch(res.referenceMatch);
          setElapsedMs(res.elapsedMs);
          setMatchedTerms(res.terms);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setBookMatches([]);
          setReferenceMatch(null);
          setElapsedMs(null);
          setMatchedTerms([]);
          setSearchError('Could not load search index.');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, scope, currentBookId, caseSensitiveLord, genreFilter]);

  const matchSummary = useMemo(() => {
    const parts: string[] = [];
    if (referenceMatch) parts.push('1 passage');
    if (bookMatches.length > 0) {
      parts.push(`${bookMatches.length} ${bookMatches.length === 1 ? 'book' : 'books'}`);
    }
    if (results.length > 0 || parts.length === 0) {
      parts.push(`${results.length}${results.length === 150 ? '+' : ''} ${results.length === 1 ? 'match' : 'matches'}`);
    }
    return parts.join(' · ');
  }, [referenceMatch, bookMatches.length, results.length]);

  return (
    <ModalDialog open={open} title="Search Scripture" onClose={onClose} wide>
      <div className="search-controls">
        <input
          type="search"
          className="editorial-input"
          aria-label="Search scripture"
          data-autofocus="true"
          autoFocus
          placeholder={
            scope === 'CURRENT_BOOK'
              ? `Search words or "exact phrases" in ${currentBookShortName}…`
              : scope === 'OT'
                ? 'Search words or "exact phrases" in the Old Testament…'
                : scope === 'NT'
                  ? 'Search words or "exact phrases" in the New Testament…'
                  : 'Search words or "exact phrases" across all 66 books…'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="search-scope-row">
          <div className="segmented-group" role="group" aria-label="Search scope">
            {(
              [
                ['ALL', 'All'],
                ['OT', 'OT'],
                ['NT', 'NT'],
                ['CURRENT_BOOK', currentBookShortName],
              ] as Array<[SearchScopeFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={scope === key}
                className={`editorial-btn editorial-btn--compact ${scope === key ? 'is-active' : ''}`}
                onClick={() => onChangeScope(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={caseSensitiveLord}
            className={`editorial-btn editorial-btn--compact ${caseSensitiveLord ? 'is-active' : ''}`}
            onClick={() => setCaseSensitiveLord((v) => !v)}
            title="Match uppercase LORD (YHWH) vs Lord"
          >
            LORD Case
          </button>

          <button
            type="button"
            className={`editorial-btn editorial-btn--compact ${genresOpen || genreFilter ? 'is-active' : ''}`}
            onClick={() => setGenresOpen((v) => !v)}
          >
            {genreFilter ? `Genre: ${genreFilter}` : 'Genre'}
          </button>
        </div>
        {genresOpen && (
          <div className="search-genre-row">
            {SEARCH_GENRES.map((g) => (
              <button
                key={g}
                type="button"
                className={`editorial-btn editorial-btn--compact ${genreFilter === g ? 'is-active' : ''}`}
                onClick={() => setGenreFilter((cur) => (cur === g ? null : g))}
              >
                {g}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="search-meta search-meta--split">
        <span>
          {searching
            ? 'Searching…'
            : searchError
              ? searchError
              : query.trim().length >= 2
                ? matchSummary
                : scope === 'CURRENT_BOOK'
                  ? `Type at least 2 characters to search ${currentBookShortName} offline.`
                  : scope === 'OT'
                    ? 'Type at least 2 characters to search the Old Testament offline.'
                    : scope === 'NT'
                      ? 'Type at least 2 characters to search the New Testament offline.'
                      : 'Type at least 2 characters to search the offline BSB corpus.'}
        </span>
        {!searching && !searchError && elapsedMs != null && query.trim().length >= 2 && (
          <span className="search-meta__timing">{elapsedMs} ms offline</span>
        )}
      </div>

      <div className="search-results">
        {referenceMatch && (
          <button
            key={`ref-${referenceMatch.bookId}-${referenceMatch.chapterNumber}-${referenceMatch.verseNumber}`}
            type="button"
            className="search-result-row search-result-row--passage"
            onClick={() => {
              onOpenResult(
                referenceMatch.bookId,
                referenceMatch.chapterNumber,
                referenceMatch.verseNumber,
              );
              onClose();
            }}
          >
            <span className="search-result-row__ref">
              Passage · {referenceMatch.referenceLabel}
            </span>
            <span className="search-result-row__text">{referenceMatch.text}</span>
          </button>
        )}

        {bookMatches.map((book) => (
          <div key={`book-${book.id}`} className="search-book-row">
            <button
              type="button"
              className="search-book-row__main"
              onClick={() => {
                onOpenResult(book.id, 1, 1);
                onClose();
              }}
            >
              <span className="search-result-row__ref">
                Book · {book.testament === 'OT' ? 'Old Testament' : 'New Testament'}
              </span>
              <span className="search-result-row__text">
                <strong>{book.name}</strong> · {book.genre} · {book.chapterCount}{' '}
                {book.chapterCount === 1 ? 'chapter' : 'chapters'}
              </span>
            </button>
            {onOpenBookDetails && (
              <button
                type="button"
                className="editorial-btn editorial-btn--compact"
                onClick={() => onOpenBookDetails(book.id)}
              >
                Chapters
              </button>
            )}
          </div>
        ))}

        {results.map((item) => (
          <button
            key={`${item.bookId}-${item.chapterNumber}-${item.verseNumber}`}
            type="button"
            className="search-result-row"
            onClick={() => {
              onOpenResult(item.bookId, item.chapterNumber, item.verseNumber);
              onClose();
            }}
          >
            <span className="search-result-row__ref">{item.referenceLabel}</span>
            <span className="search-result-row__text">
              {highlightMatchedText(item.text, matchedTerms)}
            </span>
          </button>
        ))}
      </div>
    </ModalDialog>
  );
}

