import { Fragment } from 'react';
import { bibleRepo } from '../../data/bibleRepository';
import type { CrossRefPreview, FootnoteEntity, OmittedVerseEntity } from '../../data/models';
import { IconClose } from '../Icons';

export interface ReferenceSheetState {
  bookId: number;
  bookName: string;
  bookShortName: string;
  chapterNumber: number;
  verseNumbers: number[];
  title: string;
  footnotes: FootnoteEntity[];
  xrefs: CrossRefPreview[];
  totalXrefs: number;
  omittedBanner?: { requestedVerse: number; omitted: OmittedVerseEntity };
}

interface ReferenceSheetProps {
  sheet: ReferenceSheetState;
  showAllXrefs: boolean;
  onShowAllXrefs: () => void;
  onJumpTo: (bookId: number, chapter: number, verse?: number, endVerse?: number) => void;
  onClose: () => void;
}

export function ReferenceSheet({
  sheet,
  showAllXrefs,
  onShowAllXrefs,
  onJumpTo,
  onClose,
}: ReferenceSheetProps) {
  const renderFootnoteBody = (bodyPlain: string) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    const regex = /\b(?:[1-3]\s+)?[A-Za-z][A-Za-z.]+\s+\d+:\d+(?:-\d+)?\b/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(bodyPlain)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <Fragment key={`t-${lastIndex}`}>{bodyPlain.slice(lastIndex, match.index)}</Fragment>,
        );
      }
      const refText = match[0];
      parts.push(
        <button
          key={`r-${match.index}`}
          type="button"
          className="footnote-ref-link"
          onClick={async () => {
            const parsed = await bibleRepo.parseReference(refText);
            if (parsed) {
              onClose();
              onJumpTo(parsed.book.id, parsed.chapter, parsed.verse);
            }
          }}
        >
          {refText}
        </button>,
      );
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < bodyPlain.length) {
      parts.push(<Fragment key={`t-${lastIndex}`}>{bodyPlain.slice(lastIndex)}</Fragment>);
    }
    return parts;
  };

  return (
    <aside className="floating-card anchored-ref-card" aria-label="Notes and References">
      <div className="floating-card__head">
        <div>
          <span className="floating-card__ref">Notes &amp; References</span>
          <span className="anchored-ref-card__sub"> · {sheet.title}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close notes and references"
          onClick={onClose}
        >
          <IconClose size={16} />
        </button>
      </div>

      {sheet.omittedBanner && (
        <div className="omitted-verse-banner">
          <strong>
            {sheet.bookShortName} {sheet.chapterNumber}:{sheet.omittedBanner.requestedVerse}{' '}
            omitted in early manuscripts
          </strong>
          <p>
            {sheet.footnotes.find((fn) => fn.id === sheet.omittedBanner?.omitted.footnoteId)
              ?.bodyPlain ??
              `Included as a manuscript footnote anchored at verse ${sheet.omittedBanner.omitted.anchorVerse}.`}
          </p>
        </div>
      )}

      {sheet.xrefs.length > 0 && (
        <div className="ref-section">
          <div className="ref-section__label">Cross-References ({sheet.totalXrefs})</div>
          <div className="ref-section__list">
            {(showAllXrefs ? sheet.xrefs : sheet.xrefs.slice(0, 6)).map((item) => (
              <button
                key={item.crossRef.id}
                type="button"
                className="ref-xref-item"
                onClick={() => {
                  if (item.crossRef.targetBookId && item.crossRef.targetStartChapter) {
                    const startV = item.crossRef.targetStartVerse ?? 1;
                    const sameChapter =
                      item.crossRef.targetEndChapter == null ||
                      item.crossRef.targetEndChapter === item.crossRef.targetStartChapter;
                    const endV = sameChapter
                      ? Math.max(startV, item.crossRef.targetEndVerse ?? startV)
                      : startV;
                    onClose();
                    onJumpTo(
                      item.crossRef.targetBookId,
                      item.crossRef.targetStartChapter,
                      startV,
                      endV,
                    );
                  }
                }}
              >
                <div className="ref-xref-item__top">
                  <strong>{item.crossRef.displayText}</strong>
                  <span className="ref-xref-item__jump">Jump →</span>
                </div>
                {item.summary && (
                  <div className="ref-xref-item__notes">
                    <p className="ref-xref-item__summary">
                      <span className="ref-xref-item__tag">Summary</span>
                      {item.summary.summary}
                    </p>
                    <p className="ref-xref-item__context">
                      <span className="ref-xref-item__tag">Context</span>
                      {item.summary.context}
                    </p>
                  </div>
                )}
              </button>
            ))}
          </div>
          {sheet.xrefs.length > 6 && !showAllXrefs && (
            <button type="button" className="text-action" onClick={onShowAllXrefs}>
              Show more ({sheet.xrefs.length - 6} more)
            </button>
          )}
        </div>
      )}

      {sheet.footnotes.length > 0 && (
        <div className="ref-section">
          <div className="ref-section__label">Textual &amp; Translation Notes</div>
          <div className="ref-section__list">
            {sheet.footnotes.map((fn) => (
              <div key={fn.id} className="ref-footnote-item">
                <span className="ref-footnote-item__caller">{fn.caller}</span>
                <span className="ref-footnote-item__body">
                  <strong className="ref-footnote-item__ref">{fn.refLabel}</strong> —{' '}
                  {renderFootnoteBody(fn.bodyPlain)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {sheet.footnotes.length === 0 && sheet.xrefs.length === 0 && !sheet.omittedBanner && (
        <p className="archive-empty">Loading references…</p>
      )}
    </aside>
  );
}
