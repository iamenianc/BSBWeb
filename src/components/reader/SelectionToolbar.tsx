import type { RefObject } from 'react';
import type {
  ActiveTextSelection,
  CopyFormat,
  HighlightColorKey,
  HighlightStyleKey,
} from '../../data/models';
import type { BsbPalette } from '../../theme/palettes';
import type { RangeEdge } from './selectionRange';
import {
  IconArchive,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconNote,
  IconTrash,
} from '../Icons';

interface SelectionToolbarProps {
  activeSelection: ActiveTextSelection;
  palette: BsbPalette;
  highlightStyle: HighlightStyleKey;
  isBookmarked: boolean;
  copyFormat: CopyFormat;
  copyFormatOpen: boolean;
  noteOpen: boolean;
  noteDraft: string;
  noteTextareaRef: RefObject<HTMLTextAreaElement | null>;
  onSelectWholeVerse: () => void;
  onAdjustSelection: (edge: RangeEdge, delta: number) => void;
  onClearSelection: () => void;
  onChangeHighlightStyle: (style: HighlightStyleKey) => void;
  onApplyHighlight: (color: HighlightColorKey, style: HighlightStyleKey) => void;
  onRemoveHighlight: (id: number) => void;
  onToggleNote: () => void;
  onChangeNoteDraft: (val: string) => void;
  onSaveNote: () => void;
  onToggleBookmark: () => void;
  onCopySelection: () => void;
  onToggleCopyFormatMenu: () => void;
  onSelectCopyFormat: (fmt: CopyFormat) => void;
}

export function SelectionToolbar({
  activeSelection,
  palette,
  highlightStyle,
  isBookmarked,
  copyFormat,
  copyFormatOpen,
  noteOpen,
  noteDraft,
  noteTextareaRef,
  onSelectWholeVerse,
  onAdjustSelection,
  onClearSelection,
  onChangeHighlightStyle,
  onApplyHighlight,
  onRemoveHighlight,
  onToggleNote,
  onChangeNoteDraft,
  onSaveNote,
  onToggleBookmark,
  onCopySelection,
  onToggleCopyFormatMenu,
  onSelectCopyFormat,
}: SelectionToolbarProps) {
  return (
    <aside className="floating-card selection-bar" aria-label="Verse actions">
      <div className="floating-card__head">
        <div className="selection-bar__meta">
          <span className="floating-card__ref">{activeSelection.referenceLabel}</span>
          <button type="button" className="text-action" onClick={onSelectWholeVerse}>
            Select full verse
          </button>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Clear selection"
          onClick={onClearSelection}
        >
          <IconClose size={16} />
        </button>
      </div>

      <div className="selection-bar__fine" role="group" aria-label="Fine-tune selection">
        {(['start', 'end'] as const).map((edge) => (
          <div key={edge} className="selection-bar__fine-group">
            <span className="selection-bar__fine-label">{edge === 'start' ? 'Start' : 'End'}</span>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              aria-label={`Move ${edge} one word earlier`}
              onClick={() => onAdjustSelection(edge, -1)}
            >
              ‹ word
            </button>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              aria-label={`Move ${edge} one word later`}
              onClick={() => onAdjustSelection(edge, 1)}
            >
              word ›
            </button>
          </div>
        ))}
      </div>

      <div className="selection-bar__row">
        <div className="swatch-row" role="group" aria-label="Highlight colors and styles">
          {(['OCHRE', 'SAGE', 'SLATE', 'ROSE'] as HighlightColorKey[]).map((key) => {
            const p = palette.highlights[key];
            return (
              <button
                key={key}
                type="button"
                className="swatch-btn"
                title={`Highlight ${p.label}`}
                aria-label={`Highlight ${p.label}`}
                style={{ backgroundColor: p.swatch }}
                onClick={() => onApplyHighlight(key, highlightStyle)}
              />
            );
          })}

          <div className="segmented-group" role="group" aria-label="Highlight style">
            {(
              [
                { key: 'WASH', label: 'Marker' },
                { key: 'UNDERLINE', label: 'Underline' },
                { key: 'LEFT_BAR', label: 'Bar' },
              ] as const
            ).map((st) => (
              <button
                key={st.key}
                type="button"
                className={`editorial-btn editorial-btn--compact ${highlightStyle === st.key ? 'is-active' : ''}`}
                onClick={() => onChangeHighlightStyle(st.key)}
              >
                {st.label}
              </button>
            ))}
          </div>

          {activeSelection.existingHighlightId != null && (
            <button
              type="button"
              className="icon-btn"
              title="Remove highlight"
              aria-label="Remove highlight"
              onClick={() => onRemoveHighlight(activeSelection.existingHighlightId!)}
            >
              <IconTrash size={15} />
            </button>
          )}
        </div>

        <div className="selection-bar__actions">
          <button
            type="button"
            className={`editorial-btn editorial-btn--compact ${noteOpen ? 'is-active' : ''}`}
            onClick={onToggleNote}
          >
            <IconNote size={14} />
            <span>Note</span>
          </button>
          <button
            type="button"
            className={`editorial-btn editorial-btn--compact ${isBookmarked ? 'is-active' : ''}`}
            onClick={onToggleBookmark}
          >
            <IconArchive size={14} />
            <span>{isBookmarked ? 'Saved' : 'Bookmark'}</span>
          </button>
          <div className="copy-format-wrap">
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={onCopySelection}
            >
              <IconCopy size={14} />
              <span>Copy</span>
            </button>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact copy-format-caret"
              aria-label="Copy format options"
              aria-expanded={copyFormatOpen}
              onClick={onToggleCopyFormatMenu}
            >
              <IconChevronDown size={12} />
            </button>
            {copyFormatOpen && (
              <div className="copy-format-menu" role="menu">
                {(
                  [
                    { key: 'PLAIN_PROSE', label: 'Text only' },
                    { key: 'WITH_CITATION', label: 'With citation' },
                    { key: 'WITH_VERSE_NUMBERS', label: 'With verse numbers' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={copyFormat === opt.key}
                    className={`copy-format-menu__item ${copyFormat === opt.key ? 'is-active' : ''}`}
                    onClick={() => onSelectCopyFormat(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {noteOpen && (
        <div className="note-editor">
          <textarea
            ref={noteTextareaRef}
            className="editorial-textarea"
            aria-label={`Margin note for ${activeSelection.referenceLabel}`}
            rows={3}
            placeholder={`Margin note for ${activeSelection.referenceLabel}…`}
            value={noteDraft}
            onChange={(e) => onChangeNoteDraft(e.target.value)}
          />
          <div className="note-editor__actions">
            <button
              type="button"
              className="editorial-btn editorial-btn--primary"
              onClick={onSaveNote}
            >
              Save Note
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
