interface InlineMarginNoteCardProps {
  bookId: number;
  bookName: string;
  bookShortName: string;
  noteKey: string;
  chapter: number;
  verse: number;
  body: string;
  isEditing: boolean;
  draft: string;
  onStartEdit: (key: string, body: string) => void;
  onCancelEdit: () => void;
  onCollapse: (key: string) => void;
  onChangeDraft: (value: string) => void;
  onSaveNote: (bookId: number, bookName: string, chapter: number, verse: number, body: string) => void;
}

export function InlineMarginNoteCard({
  bookId,
  bookName,
  bookShortName,
  noteKey,
  chapter,
  verse,
  body,
  isEditing,
  draft,
  onStartEdit,
  onCancelEdit,
  onCollapse,
  onChangeDraft,
  onSaveNote,
}: InlineMarginNoteCardProps) {
  return (
    <aside className="inline-margin-note">
      <div className="inline-margin-note__head">
        <span className="inline-margin-note__label">
          NOTE · {bookShortName.toUpperCase()} {chapter}:{verse}
        </span>
        <div className="inline-margin-note__actions">
          <button
            type="button"
            className="text-action"
            onClick={() => {
              if (isEditing) {
                onCancelEdit();
              } else {
                onStartEdit(noteKey, body);
              }
            }}
          >
            {isEditing ? 'Cancel' : 'Edit'}
          </button>
          <button type="button" className="text-action" onClick={() => onCollapse(noteKey)}>
            Hide
          </button>
        </div>
      </div>

      {isEditing ? (
        <div className="inline-margin-note__editor">
          <textarea
            className="editorial-textarea"
            rows={2}
            value={draft}
            onChange={(e) => onChangeDraft(e.target.value)}
          />
          <div className="inline-margin-note__save-row">
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={() => {
                onSaveNote(bookId, bookName, chapter, verse, '');
                onCancelEdit();
              }}
            >
              Delete
            </button>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact editorial-btn--primary"
              onClick={() => {
                onSaveNote(bookId, bookName, chapter, verse, draft);
                onCancelEdit();
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        <p className="inline-margin-note__body">{body}</p>
      )}
    </aside>
  );
}
