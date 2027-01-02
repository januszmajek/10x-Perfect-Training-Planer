import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Sits beside the title, for example a button. */
  action?: ReactNode;
  /** Stays in reach under the scrolling content. */
  footer?: ReactNode;
  children: ReactNode;
}

interface Drag {
  pointerId: number;
  startY: number;
  /** Where the panel was when the finger caught it. A sheet can be caught while it still moves. */
  offset: number;
  y: number;
  velocity: number;
  movedAt: number;
}

/** Longer than the transition of `.sheet-panel`. A transition that never ran sends no end event. */
const CLOSE_LIMIT_MS = 320;
const FLICK_PX_PER_MS = 0.11;

/** A modal sheet from the bottom edge. Drag its header down, press Escape, or tap outside to close it. */
export function Sheet({ open, onClose, ...content }: Props) {
  const titleId = useId();
  const [present, setPresent] = useState(open);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [shown, setShown] = useState(content);
  // The content stays as it was during the closing movement, even when the parent already shows something else.
  if (open && !present) setPresent(true);
  if (open && (Object.keys(content) as (keyof typeof content)[]).some((key) => content[key] !== shown[key])) {
    setShown(content);
  }
  const { title, action, footer, children } = shown;

  function place(offset: number | null, tracking = false) {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) return;
    panel.style.transitionProperty = tracking ? "none" : "";
    scrim.style.transitionProperty = tracking ? "none" : "";
    panel.style.transform = offset === null ? "" : `translateY(${offset}px)`;
    scrim.style.opacity = offset === null ? "" : String(1 - Math.max(0, offset) / panel.offsetHeight);
  }

  useEffect(() => {
    // The way out is faster than the way in: the user has already decided.
    for (const element of [panelRef.current, scrimRef.current]) {
      if (element) element.style.transitionDuration = open ? "" : "280ms";
    }
    const dialog = dialogRef.current;
    if (!dialog || !present) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        // A focused search field would open the keyboard over the sheet.
        titleRef.current?.focus({ preventScroll: true });
      }
      if (panelRef.current) panelRef.current.style.opacity = "";
      place(null);
      return;
    }

    if (prefersReducedMotion()) {
      if (panelRef.current) panelRef.current.style.opacity = "0";
      if (scrimRef.current) scrimRef.current.style.opacity = "0";
    } else {
      place(panelRef.current?.offsetHeight ?? 0);
    }
    const timer = window.setTimeout(() => {
      dialog.close();
      setPresent(false);
    }, CLOSE_LIMIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, present]);

  useEffect(() => {
    if (!open) return;
    const root = document.body;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  if (!present) return null;

  function startDrag(event: PointerEvent<HTMLElement>) {
    const panel = panelRef.current;
    if (!panel || dragRef.current || !event.isPrimary || event.button !== 0) return;
    if ((event.target as Element).closest("button, a, input")) return;
    const offset = new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      offset,
      y: offset,
      velocity: 0,
      movedAt: event.timeStamp,
    };
    place(offset, true);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    const raw = drag.offset + event.clientY - drag.startY;
    // There is nothing above the sheet, so it gives way only a little.
    const y = raw < 0 ? raw * 0.15 : raw;
    drag.velocity = (y - drag.y) / Math.max(event.timeStamp - drag.movedAt, 8);
    drag.y = y;
    drag.movedAt = event.timeStamp;
    place(y, true);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const height = panelRef.current?.offsetHeight ?? 1;
    const velocity = event.timeStamp - drag.movedAt > 50 ? 0 : drag.velocity;
    const dismissed =
      event.type !== "pointercancel" &&
      velocity > -FLICK_PX_PER_MS &&
      (velocity > FLICK_PX_PER_MS || drag.y > height * 0.4);
    // Turn the transition on before the target changes, so the panel leaves from where the finger left it.
    place(drag.y);
    panelRef.current?.getBoundingClientRect();
    if (dismissed) onClose();
    else place(null);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="text-foreground fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // A browser can close a dialog without a cancel event that the page can stop.
        if (event.target === event.currentTarget && open) onClose();
      }}
    >
      <div ref={scrimRef} aria-hidden="true" className="sheet-scrim bg-scrim absolute inset-0" onClick={onClose} />
      <div
        ref={panelRef}
        className="sheet-panel bg-popover absolute inset-x-0 bottom-0 mx-auto flex max-h-[calc(100dvh-2.5rem-env(safe-area-inset-top))] max-w-lg flex-col rounded-t-[1.75rem]"
      >
        <header
          className="shrink-0 cursor-grab touch-none px-5 pt-2.5 pb-3 select-none active:cursor-grabbing"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span aria-hidden="true" className="bg-input mx-auto block h-1 w-9 rounded-full" />
          <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
            <h2
              ref={titleRef}
              id={titleId}
              tabIndex={-1}
              className="min-w-0 text-xl leading-tight font-medium tracking-tight wrap-break-word outline-none"
            >
              {title}
            </h2>
            {action}
          </div>
        </header>
        <div data-scroller className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
          {children}
        </div>
        {footer && (
          <footer className="border-border shrink-0 border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
