import { type MutableRefObject, useEffect } from 'react';
import type { ReaderNavHandle } from '../components/ScrollReader';
import type { ActiveTextSelection, ReaderSettings } from '../data/models';
import type { AppView } from './useBibleNavigation';

interface UseAppKeyboardShortcutsOptions {
  activeView: AppView;
  anyDialogOpen: boolean;
  activeSelection: ActiveTextSelection | null;
  historyMenuOpen: boolean;
  chromeRevealed: boolean;
  readingMode: ReaderSettings['readingMode'];
  fontSizeSp: number;
  readerNavRef: MutableRefObject<ReaderNavHandle | null>;
  onOpenSearchShortcut: () => void;
  onOpenSearchFromKey: () => void;
  onOpenBooks: () => void;
  onOpenSettings: () => void;
  onOpenArchive: () => void;
  onDismissSelection: () => void;
  onDismissHistoryMenu: () => void;
  onDismissChrome: () => void;
  onOpenHome: () => void;
  onToggleReadingMode: () => void;
  onStepChapter: (delta: 1 | -1, edge: 'start') => void;
  onStepFontSize: (nextSize: number) => void;
}

export function useAppKeyboardShortcuts({
  activeView,
  anyDialogOpen,
  activeSelection,
  historyMenuOpen,
  chromeRevealed,
  readingMode,
  fontSizeSp,
  readerNavRef,
  onOpenSearchShortcut,
  onOpenSearchFromKey,
  onOpenBooks,
  onOpenSettings,
  onOpenArchive,
  onDismissSelection,
  onDismissHistoryMenu,
  onDismissChrome,
  onOpenHome,
  onToggleReadingMode,
  onStepChapter,
  onStepFontSize,
}: UseAppKeyboardShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearchShortcut();
        return;
      }

      if (e.isComposing) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) {
        return;
      }
      if (anyDialogOpen) return;

      const k = e.key;
      const lower = k.toLowerCase();

      if (k === 'Escape') {
        if (activeSelection) onDismissSelection();
        else if (historyMenuOpen) onDismissHistoryMenu();
        else if (chromeRevealed) onDismissChrome();
      } else if (k === '/') {
        e.preventDefault();
        onOpenSearchFromKey();
      } else if (lower === 'b' || lower === 'g') {
        e.preventDefault();
        onOpenBooks();
      } else if (lower === 't') {
        e.preventDefault();
        onOpenSettings();
      } else if (lower === 'a') {
        e.preventDefault();
        onOpenArchive();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (k === '+' || k === '=')) {
        e.preventDefault();
        onStepFontSize(fontSizeSp + 1);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && k === '-') {
        e.preventDefault();
        onStepFontSize(fontSizeSp - 1);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && k === '0') {
        e.preventDefault();
        onStepFontSize(19);
      } else if (activeView === 'HOME') {
        return;
      } else if (lower === 'h') {
        e.preventDefault();
        onOpenHome();
      } else if (lower === 'm') {
        e.preventDefault();
        onToggleReadingMode();
      } else if (k === '[') {
        e.preventDefault();
        onStepChapter(-1, 'start');
      } else if (k === ']') {
        e.preventDefault();
        onStepChapter(1, 'start');
      } else if (
        readingMode === 'PAGINATED' &&
        (k === 'ArrowRight' ||
          k === 'PageDown' ||
          (k === ' ' &&
            !e.shiftKey &&
            tag !== 'BUTTON' &&
            tag !== 'A' &&
            targetEl?.getAttribute('role') !== 'tab'))
      ) {
        e.preventDefault();
        readerNavRef.current?.nextPage();
      } else if (
        readingMode === 'PAGINATED' &&
        (k === 'ArrowLeft' ||
          k === 'PageUp' ||
          (k === ' ' &&
            e.shiftKey &&
            tag !== 'BUTTON' &&
            tag !== 'A' &&
            targetEl?.getAttribute('role') !== 'tab'))
      ) {
        e.preventDefault();
        readerNavRef.current?.prevPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    anyDialogOpen,
    activeSelection,
    historyMenuOpen,
    chromeRevealed,
    readingMode,
    fontSizeSp,
    readerNavRef,
    onOpenSearchShortcut,
    onOpenSearchFromKey,
    onOpenBooks,
    onOpenSettings,
    onOpenArchive,
    onDismissSelection,
    onDismissHistoryMenu,
    onDismissChrome,
    onOpenHome,
    onToggleReadingMode,
    onStepChapter,
    onStepFontSize,
  ]);
}
