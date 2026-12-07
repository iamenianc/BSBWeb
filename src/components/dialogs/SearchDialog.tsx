import type { SearchScopeFilter } from '../../data/models';
import { ScriptureSearchPanel } from '../ScriptureSearchPanel';
import { ModalDialog } from './ModalDialog';

/* ---------------- Search Scripture Dialog ---------------- */

interface SearchDialogProps {
  open: boolean;
  initialQuery?: string;
  currentBookId: number;
  currentBookShortName: string;
  scope: SearchScopeFilter;
  onChangeScope: (scope: SearchScopeFilter) => void;
  onOpenResult: (bookId: number, chapter: number, verse: number) => void;
  onOpenBookDetails?: (bookId: number) => void;
  onClose: () => void;
}

export function SearchDialog({
  open,
  initialQuery,
  currentBookId,
  currentBookShortName,
  scope,
  onChangeScope,
  onOpenResult,
  onOpenBookDetails,
  onClose,
}: SearchDialogProps) {
  return (
    <ModalDialog
      open={open}
      title="Search Scripture"
      onClose={onClose}
      wide
      className="editorial-dialog--search"
    >
      <ScriptureSearchPanel
        active={open}
        variant="dialog"
        initialQuery={initialQuery}
        currentBookId={currentBookId}
        currentBookShortName={currentBookShortName}
        scope={scope}
        onChangeScope={onChangeScope}
        onOpenResult={(bookId, chapter, verse) => {
          onOpenResult(bookId, chapter, verse);
          onClose();
        }}
        onOpenBookDetails={onOpenBookDetails}
      />
    </ModalDialog>
  );
}
