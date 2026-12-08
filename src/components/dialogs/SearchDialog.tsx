import type { SearchScopeFilter } from '../../data/models';
import { ScriptureSearchPanel } from '../ScriptureSearchPanel';
import { ModalDialog } from './ModalDialog';

/* ---------------- Search Scripture Dialog ---------------- */

interface SearchDialogProps {
  open: boolean;
  initialQuery?: string;
  currentBookId: number;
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
