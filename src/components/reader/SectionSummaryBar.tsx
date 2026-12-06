import { useRef } from 'react';
import { IconClose } from '../Icons';

export interface ActiveSectionSummary {
  blockId: number;
  bookName: string;
  heading: string;
  range: string;
  summary: string;
}

interface SectionSummaryBarProps {
  sectionSummary: ActiveSectionSummary;
  onClose: () => void;
}

export function SectionSummaryBar({ sectionSummary, onClose }: SectionSummaryBarProps) {
  const touchStartYRef = useRef<number | null>(null);

  return (
    <aside
      id={`section-summary-${sectionSummary.blockId}`}
      className="floating-card section-summary-bar"
      role="note"
      aria-label={`Section summary: ${sectionSummary.heading}`}
      onTouchStart={(e) => {
        if (e.touches.length === 1) {
          touchStartYRef.current = e.touches[0]?.clientY ?? null;
        }
      }}
      onTouchEnd={(e) => {
        const startY = touchStartYRef.current;
        touchStartYRef.current = null;
        const endY = e.changedTouches[0]?.clientY;
        if (startY != null && endY != null && endY - startY >= 36) {
          onClose();
        }
      }}
    >
      <div className="section-summary-bar__header">
        <div className="section-summary-bar__title-group">
          <h3 className="section-summary-bar__heading">{sectionSummary.heading}</h3>
          <span className="section-summary-bar__range">
            {sectionSummary.bookName} {sectionSummary.range}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close section summary"
          onClick={onClose}
        >
          <IconClose size={15} />
        </button>
      </div>
      <p className="section-summary-bar__body">{sectionSummary.summary}</p>
    </aside>
  );
}
