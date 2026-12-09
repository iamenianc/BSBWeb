import { useLayoutEffect, useRef, useState } from 'react';
import { IconClose } from '../Icons';

export interface SectionSummaryAnchor {
  left: number;
  top: number;
  bottom: number;
}

export interface ActiveSectionSummary {
  blockId: number;
  bookName: string;
  heading: string;
  range: string;
  summary: string;
  anchor: SectionSummaryAnchor;
}

interface SectionSummaryBarProps {
  sectionSummary: ActiveSectionSummary;
  onClose: () => void;
}

export function SectionSummaryBar({ sectionSummary, onClose }: SectionSummaryBarProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const EDGE_PAD = 12;
    const GAP = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = el.getBoundingClientRect();
    const cardW = rect.width || Math.min(440, vw - EDGE_PAD * 2);
    const cardH = rect.height || 120;

    const { anchor } = sectionSummary;
    const left = Math.max(EDGE_PAD, Math.min(vw - cardW - EDGE_PAD, anchor.left));

    let top = anchor.bottom + GAP;
    if (top + cardH > vh - EDGE_PAD) {
      const aboveTop = anchor.top - cardH - GAP;
      if (aboveTop >= EDGE_PAD) {
        top = aboveTop;
      } else {
        top = Math.max(EDGE_PAD, vh - cardH - EDGE_PAD);
      }
    }

    setCoords({ left: Math.round(left), top: Math.round(top) });
  }, [sectionSummary]);

  return (
    <aside
      ref={cardRef}
      id={`section-summary-${sectionSummary.blockId}`}
      className="floating-card section-summary-bar"
      role="note"
      aria-label={`Section summary: ${sectionSummary.heading}`}
      style={
        coords
          ? { left: `${coords.left}px`, top: `${coords.top}px`, bottom: 'auto', transform: 'none' }
          : {
              left: `${Math.max(12, Math.round(sectionSummary.anchor.left))}px`,
              top: `${Math.round(sectionSummary.anchor.bottom + 8)}px`,
              bottom: 'auto',
              transform: 'none',
              visibility: 'hidden',
            }
      }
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
      <p className="section-summary-bar__attribution">
        AI-generated study summary — not part of the Bible text.
      </p>
    </aside>
  );
}
