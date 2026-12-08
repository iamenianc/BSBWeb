import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { IconClose } from '../Icons';

export function useMediaMatches(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    setMatches(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/* ---------------- Native Modal Dialog Wrapper (Modern Web Guidance) ---------------- */

interface ModalDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function ModalDialog({ open, title, onClose, wide, className, children }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const handleClosed = useCallback(() => {
    if (ref.current) ref.current.returnValue = '';
    onClose();
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && prev.isConnected) {
      requestAnimationFrame(() => prev.focus());
    }
  }, [onClose]);

  // The native 'close' event is not a reliable signal: engines may skip it for
  // form method=dialog submits, Escape dismissal, or programmatic close().
  // Watching the open attribute catches every closing path in every engine.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let wasOpen = el.open;
    const observer = new MutationObserver(() => {
      const nowOpen = el.open;
      if (wasOpen && !nowOpen) {
        wasOpen = false;
        handleClosed();
      } else if (!wasOpen && nowOpen) {
        wasOpen = true;
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, [handleClosed]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      el.showModal();
      // Always present the dialog from the top, never a retained scroll offset
      el.querySelector<HTMLElement>('.editorial-dialog__body')?.scrollTo({ top: 0 });
      const autoTarget = el.querySelector<HTMLElement>('[data-autofocus], [autofocus]');
      if (autoTarget) {
        requestAnimationFrame(() => autoTarget.focus());
      } else {
        requestAnimationFrame(() => el.focus());
      }
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without native closedby="any"
  useEffect(() => {
    const el = ref.current;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) el.close();
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`editorial-dialog ${wide ? 'editorial-dialog--wide' : ''} ${className ?? ''}`.trim()}
      aria-labelledby={titleId}
      closedby="any"
    >
      <header className="editorial-dialog__header">
        <h2 id={titleId} className="editorial-dialog__title">
          {title}
        </h2>
        <form method="dialog">
          <button type="submit" className="icon-btn" aria-label={`Close ${title}`}>
            <IconClose size={18} />
          </button>
        </form>
      </header>
      <div className="editorial-dialog__body">{children}</div>
    </dialog>
  );
}
