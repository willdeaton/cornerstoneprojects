'use client';

import { useEffect } from 'react';
import { useEnterTransition } from './useEnterTransition';

/**
 * A panel that slides in from the right and sits over the page — for looking
 * at one thing in detail without leaving the list you were working down.
 *
 * The page behind it stays where it was: scroll locked, filters kept, nothing
 * re-rendered. Closing it is Escape, the scrim, or the ×. Like `Modal`, it stays
 * mounted through its exit transition and never prints.
 */
export function Drawer({
  open,
  onClose,
  title,
  eyebrow,
  actions,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  /** A small line above the title — the customer, say. */
  eyebrow?: React.ReactNode;
  /** Controls beside the close button. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { render, state } = useEnterTransition(open, 200);

  useEffect(() => {
    if (!render) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    // Restored rather than cleared: the panel can open over a modal (a crew
    // card), and closing it must not unlock the page under the modal.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [render, onClose]);

  if (!render) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end" onMouseDown={onClose}>
      <div
        aria-hidden
        data-state={state}
        className="anim-scrim fixed inset-0 bg-brand-ink/40 backdrop-blur-[2px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        data-state={state}
        className="anim-drawer relative flex h-full w-full max-w-[36rem] flex-col border-l border-surface-line bg-white shadow-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-surface-line px-5 py-4">
          <div className="min-w-0">
            {eyebrow && (
              <p className="truncate text-xs font-semibold uppercase tracking-wide text-brand-gray">
                {eyebrow}
              </p>
            )}
            <h3 className="brand-heading mt-0.5 text-lg leading-tight text-brand-ink">{title}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            <button
              onClick={onClose}
              className="-mr-1.5 rounded-lg p-1.5 text-brand-gray transition-[background-color,color,transform] duration-150 ease-out hover:bg-black/[0.05] hover:text-brand-ink active:scale-95"
              aria-label="Close"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  );
}
