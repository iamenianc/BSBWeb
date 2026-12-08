import { type Dispatch, type MutableRefObject, type SetStateAction, useCallback, useRef } from 'react';
import type {
  ActiveTextSelection,
  BookContent,
  BookmarkItem,
  CopyFormat,
  HighlightColorKey,
  HighlightItem,
  HighlightStyleKey,
  MarginNoteItem,
  ReaderSettings,
  WebUserArchive,
} from '../data/models';
import {
  adjustRange,
  orderRange,
  type RangeEdge,
  type WordPos,
  type WordRange,
} from '../components/reader/selectionRange';

export type UndoAction =
  | { kind: 'highlight'; label: string; item: HighlightItem }
  | { kind: 'note'; label: string; item: MarginNoteItem }
  | { kind: 'bookmark'; label: string; item: BookmarkItem };

interface UseReaderAnnotationsOptions {
  archive: WebUserArchive;
  bookContent: BookContent | null;
  bookContentRef: MutableRefObject<BookContent | null>;
  loadedBooksRef: MutableRefObject<BookContent[]>;
  activeSelection: ActiveTextSelection | null;
  activeSelectionRef: MutableRefObject<ActiveTextSelection | null>;
  setActiveSelection: Dispatch<SetStateAction<ActiveTextSelection | null>>;
  updateSettings: (updater: (prev: ReaderSettings) => ReaderSettings) => void;
  upsertHighlight: (params: {
    bookId: number;
    bookName: string;
    chapterNumber: number;
    startVerse: number;
    endVerse: number;
    startWordIdx: number;
    endWordIdx: number;
    colorKey: HighlightColorKey;
    styleKey: HighlightStyleKey;
    exactQuote: string;
    existingHighlightId?: number;
  }) => HighlightItem | null;
  removeHighlight: (id: number) => HighlightItem | null;
  saveNote: (
    bookId: number,
    bookName: string,
    chapterNumber: number,
    verseNumber: number,
    body: string,
  ) => MarginNoteItem | null;
  toggleBookmark: (
    bookId: number,
    bookName: string,
    chapterNumber: number,
    verseNumber: number,
  ) => void;
  onToast: (message: string) => void;
  onPendingUndo: (action: UndoAction) => void;
}

export function useReaderAnnotations({
  archive,
  bookContent,
  bookContentRef,
  loadedBooksRef,
  activeSelection,
  activeSelectionRef,
  setActiveSelection,
  updateSettings,
  upsertHighlight,
  removeHighlight,
  saveNote,
  toggleBookmark,
  onToast,
  onPendingUndo,
}: UseReaderAnnotationsOptions) {
  const highlightsRef = useRef(archive.highlights);
  highlightsRef.current = archive.highlights;

  const handleSelectVerseWord = useCallback(
    (targetBookId: number, targetChapter: number, verse: number, wordIdx: number) => {
      const targetBook =
        loadedBooksRef.current.find((b) => b.book.id === targetBookId) ??
        (bookContentRef.current?.book.id === targetBookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const curSel = activeSelectionRef.current;
      if (
        curSel &&
        curSel.bookId === targetBook.book.id &&
        curSel.chapterNumber === targetChapter &&
        curSel.startVerse === verse &&
        curSel.endVerse === verse &&
        curSel.startWordIdx === wordIdx &&
        curSel.endWordIdx === wordIdx
      ) {
        setActiveSelection(null);
        return;
      }

      const existingHl = highlightsRef.current.find(
        (h) =>
          h.bookId === targetBook.book.id &&
          h.chapterNumber === targetChapter &&
          verse >= h.verseNumber &&
          verse <= Math.max(h.verseNumber, h.endVerse) &&
          wordIdx >= (verse === h.verseNumber ? h.startWordIdx : 0) &&
          wordIdx <= (verse === Math.max(h.verseNumber, h.endVerse) ? h.endWordIdx : 100_000),
      );

      const sv = existingHl ? existingHl.verseNumber : verse;
      const ev = existingHl ? Math.max(existingHl.verseNumber, existingHl.endVerse) : verse;
      const sw = existingHl ? existingHl.startWordIdx : wordIdx;
      const ew = existingHl
        ? Math.min(existingHl.endWordIdx, Math.max(0, targetBook.wordCountForVerse(targetChapter, ev) - 1))
        : wordIdx;

      const exactQuote = targetBook.extractWordRangeQuote(targetChapter, sv, sw, ev, ew);
      setActiveSelection({
        bookId: targetBook.book.id,
        bookName: targetBook.book.name,
        bookShortName: targetBook.book.shortName,
        chapterNumber: targetChapter,
        startVerse: sv,
        endVerse: ev,
        startWordIdx: sw,
        endWordIdx: ew,
        exactQuote,
        referenceLabel:
          ev > sv
            ? `${targetBook.book.shortName} ${targetChapter}:${sv}–${ev}`
            : `${targetBook.book.shortName} ${targetChapter}:${sv}`,
        existingHighlightId: existingHl?.id,
      });
    },
    [bookContentRef, loadedBooksRef],
  );

  const handleSelectVerse = useCallback(
    (targetBookId: number, targetChapter: number, verse: number) => {
      const targetBook =
        loadedBooksRef.current.find((b) => b.book.id === targetBookId) ??
        (bookContentRef.current?.book.id === targetBookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const lastWord = Math.max(0, targetBook.wordCountForVerse(targetChapter, verse) - 1);
      const exactQuote = targetBook.extractWordRangeQuote(targetChapter, verse, 0, verse, lastWord);
      const existingHl = highlightsRef.current.find(
        (h) =>
          h.bookId === targetBook.book.id &&
          h.chapterNumber === targetChapter &&
          verse >= h.verseNumber &&
          verse <= Math.max(h.verseNumber, h.endVerse),
      );
      setActiveSelection({
        bookId: targetBook.book.id,
        bookName: targetBook.book.name,
        bookShortName: targetBook.book.shortName,
        chapterNumber: targetChapter,
        startVerse: verse,
        endVerse: verse,
        startWordIdx: 0,
        endWordIdx: lastWord,
        exactQuote,
        referenceLabel: `${targetBook.book.shortName} ${targetChapter}:${verse}`,
        existingHighlightId: existingHl?.id,
      });
    },
    [bookContentRef, loadedBooksRef],
  );

  const handleSelectWholeVerse = useCallback(() => {
    if (!activeSelection) return;
    const targetBook =
      loadedBooksRef.current.find((b) => b.book.id === activeSelection.bookId) ?? bookContent;
    if (!targetBook) return;
    const lastWord = Math.max(
      0,
      targetBook.wordCountForVerse(activeSelection.chapterNumber, activeSelection.endVerse) - 1,
    );
    const exactQuote = targetBook.extractWordRangeQuote(
      activeSelection.chapterNumber,
      activeSelection.startVerse,
      0,
      activeSelection.endVerse,
      lastWord,
    );
    setActiveSelection({
      ...activeSelection,
      startWordIdx: 0,
      endWordIdx: lastWord,
      exactQuote,
    });
  }, [bookContent, activeSelection, loadedBooksRef]);

  const applyRange = useCallback(
    (
      targetBook: BookContent,
      chapter: number,
      range: WordRange,
      existingHighlightId: number | undefined,
    ) => {
      const sv = range.start.verse;
      const ev = range.end.verse;
      setActiveSelection({
        bookId: targetBook.book.id,
        bookName: targetBook.book.name,
        bookShortName: targetBook.book.shortName,
        chapterNumber: chapter,
        startVerse: sv,
        endVerse: ev,
        startWordIdx: range.start.word,
        endWordIdx: range.end.word,
        exactQuote: targetBook.extractWordRangeQuote(
          chapter,
          sv,
          range.start.word,
          ev,
          range.end.word,
        ),
        referenceLabel:
          ev > sv
            ? `${targetBook.book.shortName} ${chapter}:${sv}–${ev}`
            : `${targetBook.book.shortName} ${chapter}:${sv}`,
        existingHighlightId,
      });
    },
    [setActiveSelection],
  );

  /** Drag selection: select every word between two points in the same chapter. */
  const handleSelectWordRange = useCallback(
    (
      targetBookId: number,
      targetChapter: number,
      a: WordPos,
      b: WordPos,
    ) => {
      const targetBook =
        loadedBooksRef.current.find((bk) => bk.book.id === targetBookId) ??
        (bookContentRef.current?.book.id === targetBookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const cur = activeSelectionRef.current;
      const sameChapter =
        cur != null && cur.bookId === targetBookId && cur.chapterNumber === targetChapter;
      applyRange(targetBook, targetChapter, orderRange(a, b), sameChapter ? cur.existingHighlightId : undefined);
    },
    [applyRange, bookContentRef, loadedBooksRef, activeSelectionRef],
  );

  /** Fine tuning: move the start or end of the current selection by whole words. */
  const handleAdjustSelection = useCallback(
    (edge: RangeEdge, delta: number) => {
      const sel = activeSelectionRef.current;
      if (!sel) return;
      const targetBook =
        loadedBooksRef.current.find((bk) => bk.book.id === sel.bookId) ??
        (bookContentRef.current?.book.id === sel.bookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const next = adjustRange(
        targetBook,
        sel.chapterNumber,
        {
          start: { verse: sel.startVerse, word: sel.startWordIdx },
          end: { verse: sel.endVerse, word: sel.endWordIdx },
        },
        edge,
        delta,
      );
      applyRange(targetBook, sel.chapterNumber, next, sel.existingHighlightId);
    },
    [applyRange, bookContentRef, loadedBooksRef, activeSelectionRef],
  );

  const handleApplyHighlight = useCallback(
    (color: HighlightColorKey, style: HighlightStyleKey) => {
      if (!activeSelection) return;
      updateSettings((s) => ({ ...s, lastHighlightStyle: style }));
      const removed = upsertHighlight({
        bookId: activeSelection.bookId,
        bookName: activeSelection.bookName,
        chapterNumber: activeSelection.chapterNumber,
        startVerse: activeSelection.startVerse,
        endVerse: activeSelection.endVerse,
        startWordIdx: activeSelection.startWordIdx,
        endWordIdx: activeSelection.endWordIdx,
        colorKey: color,
        styleKey: style,
        exactQuote: activeSelection.exactQuote,
        existingHighlightId: activeSelection.existingHighlightId,
      });
      setActiveSelection(null);
      if (removed) {
        onPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
      } else {
        onToast(`Highlighted ${activeSelection.referenceLabel}`);
      }
    },
    [activeSelection, updateSettings, upsertHighlight, onPendingUndo, onToast],
  );

  const handleCopySelection = useCallback(() => {
    if (!activeSelection) return;
    const copyFormat = archive.settings.copyFormat;
    const formatted =
      copyFormat === 'WITH_CITATION'
        ? `"${activeSelection.exactQuote}" — ${activeSelection.referenceLabel} (BSB)`
        : copyFormat === 'WITH_VERSE_NUMBERS'
          ? `${activeSelection.startVerse} ${activeSelection.exactQuote}`
          : activeSelection.exactQuote;
    navigator.clipboard?.writeText(formatted).catch(() => {});
    onToast(`Copied ${activeSelection.referenceLabel}`);
  }, [activeSelection, archive.settings.copyFormat, onToast]);

  const handleClearSelection = useCallback(() => setActiveSelection(null), []);

  const handleRemoveHighlightFromReader = useCallback(
    (id: number) => {
      const removed = removeHighlight(id);
      setActiveSelection(null);
      if (removed) onPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
    },
    [removeHighlight, onPendingUndo],
  );

  const handleSaveNoteFromSelection = useCallback(
    (body: string) => {
      const sel = activeSelectionRef.current;
      if (!sel) return;
      const removed = saveNote(sel.bookId, sel.bookName, sel.chapterNumber, sel.startVerse, body);
      if (removed) onPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
      else onToast(`Saved note on ${sel.referenceLabel}`);
    },
    [saveNote, onPendingUndo, onToast],
  );

  const handleSaveNoteForVerse = useCallback(
    (bId: number, bName: string, ch: number, v: number, body: string) => {
      const removed = saveNote(bId, bName, ch, v, body);
      if (removed) onPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
      else onToast(`Saved note on ${bName} ${ch}:${v}`);
    },
    [saveNote, onPendingUndo, onToast],
  );

  const handleToggleBookmarkFromSelection = useCallback(() => {
    const sel = activeSelectionRef.current;
    if (!sel) return;
    const wasBookmarked = archive.bookmarks.some(
      (b) =>
        b.bookId === sel.bookId &&
        b.chapterNumber === sel.chapterNumber &&
        b.verseNumber === sel.startVerse,
    );
    toggleBookmark(sel.bookId, sel.bookName, sel.chapterNumber, sel.startVerse);
    onToast(
      wasBookmarked ? `Removed bookmark ${sel.referenceLabel}` : `Bookmarked ${sel.referenceLabel}`,
    );
  }, [archive.bookmarks, toggleBookmark, onToast]);

  const handleUpdateCopyFormat = useCallback(
    (fmt: CopyFormat) => updateSettings((s) => ({ ...s, copyFormat: fmt })),
    [updateSettings],
  );

  return {
    activeSelection,
    activeSelectionRef,
    setActiveSelection,
    handleSelectVerseWord,
    handleSelectVerse,
    handleSelectWholeVerse,
    handleSelectWordRange,
    handleAdjustSelection,
    handleApplyHighlight,
    handleCopySelection,
    handleClearSelection,
    handleRemoveHighlightFromReader,
    handleSaveNoteFromSelection,
    handleSaveNoteForVerse,
    handleToggleBookmarkFromSelection,
    handleUpdateCopyFormat,
  };
}
