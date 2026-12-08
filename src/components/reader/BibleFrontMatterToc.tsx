import { memo } from 'react';
import type { BibleTocPayload } from '../../data/models';

interface BibleFrontMatterTocProps {
  toc: BibleTocPayload;
  onNavigate: (bookId: number, chapter: number, verse?: number) => void;
  // Selecting a book title anchors the TOC page at that book's start
  // (staying in the TOC); chapter/section buttons navigate to read.
  onAnchorBook: (bookId: number) => void;
}

export const BibleFrontMatterToc = memo(function BibleFrontMatterToc({
  toc,
  onNavigate,
  onAnchorBook,
}: BibleFrontMatterTocProps) {
  let lastTestament = '';

  return (
    <section
      className="bible-toc"
      aria-label="Table of Contents"
      data-front-matter-toc="true"
    >
      <header className="bible-toc__masthead">
        <p className="bible-toc__eyebrow">Berean Standard Bible</p>
        <h1 className="bible-toc__title">Table of Contents</h1>
        <div className="book-masthead__rule" aria-hidden="true">
          <span className="book-masthead__line" />
          <span className="book-masthead__star">✦</span>
          <span className="book-masthead__line" />
        </div>
      </header>

      {toc.books.map((book) => {
        const showTestament = book.testament !== lastTestament;
        lastTestament = book.testament;
        const testamentLabel =
          book.testament === 'OT' ? 'The Old Testament' : 'The New Testament';

        return (
          <div key={book.id} data-toc-book={book.id} className="bible-toc__book">
            {showTestament && (
              <div className="bible-toc__testament">{testamentLabel}</div>
            )}

            <h2 className="bible-toc__book-title">
              <button
                type="button"
                className="bible-toc__book-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onAnchorBook(book.id);
                }}
              >
                {book.name}
              </button>
            </h2>

            {book.chapters.map((ch) => (
              <div
                key={`${book.id}:${ch.c}`}
                data-toc-book={book.id}
                data-toc-chapter={ch.c}
                className="bible-toc__chapter"
              >
                <div className="bible-toc__chapter-head">
                  <button
                    type="button"
                    className="bible-toc__chapter-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate(book.id, ch.c, 1);
                    }}
                  >
                    {book.id === 19 ? `Psalm ${ch.c}` : `${book.name} ${ch.c}`}
                  </button>
                </div>

                <div className="bible-toc__sections">
                  {ch.s.map((sec) => (
                    <div
                      key={sec.b}
                      className={`bible-toc__section ${sec.lv === 2 ? 'is-sub' : ''}`}
                    >
                      <button
                        type="button"
                        className="bible-toc__section-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate(book.id, ch.c, sec.v);
                        }}
                      >
                        <span className="bible-toc__section-title">{sec.t}</span>
                        <span className="bible-toc__section-range">{sec.r}</span>
                      </button>
                      {sec.m && <p className="bible-toc__section-summary">{sec.m}</p>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
});
