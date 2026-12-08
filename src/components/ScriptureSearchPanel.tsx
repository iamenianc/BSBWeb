import { useEffect, useMemo, useState, type RefObject } from 'react';
import { bibleRepo } from '../data/bibleRepository';
import type { BookEntity, SearchResultItem, SearchScopeFilter } from '../data/models';
import type { SearchSortMode } from '../data/searchRanking';
import { IconSearch } from './Icons';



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

export interface ScriptureSearchPanelProps {
  active: boolean;
  variant?: 'dialog' | 'inline';
  inputRef?: RefObject<HTMLInputElement | null>;
  initialQuery?: string;
  currentBookId: number;
  scope: SearchScopeFilter;
  onChangeScope: (scope: SearchScopeFilter) => void;
  onOpenResult: (bookId: number, chapter: number, verse: number) => void;
  onOpenBookDetails?: (bookId: number) => void;
}

export function ScriptureSearchPanel({
  active,
  variant = 'dialog',
  inputRef,
  initialQuery,
  currentBookId,
  scope,
  onChangeScope,
  onOpenResult,
  onOpenBookDetails,
}: ScriptureSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [bookMatches, setBookMatches] = useState<BookEntity[]>([]);
  const [referenceMatch, setReferenceMatch] = useState<SearchResultItem | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [matchedTerms, setMatchedTerms] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<SearchSortMode>('relevance');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const isInline = variant === 'inline';
  const effectiveScope: SearchScopeFilter = scope === 'CURRENT_BOOK' ? 'ALL' : scope;

  useEffect(() => {
    if (active && initialQuery !== undefined) {
      setQuery(initialQuery);
    }
  }, [active, initialQuery]);

  useEffect(() => {
    if (!active) return;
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
          effectiveScope,
          currentBookId,
          { sort: sortMode },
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
  }, [active, query, effectiveScope, currentBookId, sortMode]);

  const matchSummary = useMemo(() => {
    const parts: string[] = [];
    if (referenceMatch) parts.push('1 passage');
    if (bookMatches.length > 0) {
      parts.push(`${bookMatches.length} ${bookMatches.length === 1 ? 'book' : 'books'}`);
    }
    if (results.length > 0 || parts.length === 0) {
      parts.push(
        `${results.length}${results.length === 150 ? '+' : ''} ${results.length === 1 ? 'match' : 'matches'}`,
      );
    }
    return parts.join(' · ');
  }, [referenceMatch, bookMatches.length, results.length]);

  const placeholder =
    effectiveScope === 'OT'
      ? 'Search OT…'
      : effectiveScope === 'NT'
        ? 'Search NT…'
        : 'Search Scripture…';

  const hasQueryResults = searching || searchError || query.trim().length >= 2;
  const scopeOptions: Array<['OT' | 'NT', string]> = [
    ['OT', 'OT'],
    ['NT', 'NT'],
  ];

  // OT/NT behave as independent toggles: selecting both means ALL,
  // deselecting the last one returns to ALL.
  const selectedTestaments = {
    ot: effectiveScope === 'OT' || effectiveScope === 'BOTH',
    nt: effectiveScope === 'NT' || effectiveScope === 'BOTH',
  };
  const toggleScope = (testament: 'OT' | 'NT') => {
    const next = { ...selectedTestaments };
    if (testament === 'OT') {
      next.ot = !next.ot;
    } else {
      next.nt = !next.nt;
    }
    onChangeScope(next.ot && next.nt ? 'BOTH' : next.ot ? 'OT' : next.nt ? 'NT' : 'ALL');
  };

  return (
    <div className={isInline ? 'home-search-inline' : undefined}>
      <div className="search-controls">
        {isInline ? (
          <div className="home-search-band__field">
            <IconSearch size={16} className="home-search-band__icon" />
            <input
              ref={inputRef}
              type="search"
              className="home-search-band__input"
              aria-label="Search Scripture"
              placeholder={placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (query) {
                    setQuery('');
                  } else {
                    e.currentTarget.blur();
                  }
                }
              }}
            />
            {query ? (
              <button
                type="button"
                className="text-action home-search-band__clear"
                onClick={() => {
                  setQuery('');
                  inputRef?.current?.focus();
                }}
              >
                Clear
              </button>
            ) : (
              <kbd className="home-search-band__kbd" aria-hidden="true">
                /
              </kbd>
            )}
          </div>
        ) : (
          <input
            ref={inputRef}
            type="search"
            className="editorial-input"
            aria-label="Search scripture"
            data-autofocus="true"
            autoFocus
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}

        <div className="search-scope-row">
          <div className="segmented-group" role="group" aria-label="Search scope">
            {scopeOptions.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={selectedTestaments[key === 'OT' ? 'ot' : 'nt']}
                className={`editorial-btn editorial-btn--compact ${selectedTestaments[key === 'OT' ? 'ot' : 'nt'] ? 'is-active' : ''}`}
                onClick={() => toggleScope(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {hasQueryResults && (
        <div className="search-meta search-meta--split">
          <span>
            {searching ? 'Searching…' : searchError ? searchError : matchSummary}
          </span>
          {!searching && !searchError && elapsedMs != null && query.trim().length >= 2 && (
            <span className="search-meta__timing">{elapsedMs} ms</span>
          )}
        </div>
      )}

      {hasQueryResults && (
        <div className="search-sort-row" role="group" aria-label="Sort search results">
          <span className="search-sort-row__label">Sort</span>
          <button
            type="button"
            aria-pressed={sortMode === 'relevance'}
            className={`editorial-btn editorial-btn--compact ${sortMode === 'relevance' ? 'is-active' : ''}`}
            onClick={() => setSortMode('relevance')}
          >
            Relevance
          </button>
          <button
            type="button"
            aria-pressed={sortMode === 'canon'}
            className={`editorial-btn editorial-btn--compact ${sortMode === 'canon' ? 'is-active' : ''}`}
            onClick={() => setSortMode('canon')}
          >
            Canon order
          </button>
        </div>
      )}

      {hasQueryResults && (
        <div className={`search-results${isInline ? ' home-search-band__results' : ''}`}>
          {referenceMatch && (
            <button
              key={`ref-${referenceMatch.bookId}-${referenceMatch.chapterNumber}-${referenceMatch.verseNumber}`}
              type="button"
              className="search-result-row search-result-row--passage"
              onClick={() =>
                onOpenResult(
                  referenceMatch.bookId,
                  referenceMatch.chapterNumber,
                  referenceMatch.verseNumber,
                )
              }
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
                onClick={() => onOpenResult(book.id, 1, 1)}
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
              onClick={() => onOpenResult(item.bookId, item.chapterNumber, item.verseNumber)}
            >
              <span className="search-result-row__ref">{item.referenceLabel}</span>
              <span className="search-result-row__text">
                {highlightMatchedText(item.text, matchedTerms)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
