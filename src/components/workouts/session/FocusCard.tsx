import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/utils";

interface Props {
  /** The side from which the exercise comes in. */
  from: "left" | "right";
  leftLabel: string;
  rightLabel: string;
  onSwipeLeft: () => void;
  /** Null when there is nothing to change places with. */
  onSwipeRight: (() => void) | null;
  children: ReactNode;
}

interface Drag {
  pointerId: number;
  startX: number;
  offset: number;
  x: number;
  velocity: number;
  movedAt: number;
  tracking: boolean;
}

const START_PX = 10;
const COMMIT_PX = 96;
const FLICK_PX_PER_MS = 0.45;
const EXIT_MS = 160;

/** The current exercise. Each swipe does the same as one of the buttons below it. */
export function FocusCard({ from, leftLabel, rightLabel, onSwipeLeft, onSwipeRight, children }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLSpanElement>(null);
  const rightRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const exitRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      // A button can answer first while the card still leaves. Its choice wins.
      if (exitRef.current !== null) window.clearTimeout(exitRef.current);
    },
    [],
  );

  function place(x: number | null) {
    const card = cardRef.current;
    if (!card) return;
    card.style.transition = x === null ? "" : "none";
    card.style.transform = x === null ? "" : `translateX(${x}px)`;
    if (leftRef.current) leftRef.current.style.opacity = String(Math.min(1, Math.max(0, -(x ?? 0)) / COMMIT_PX));
    if (rightRef.current) rightRef.current.style.opacity = String(Math.min(1, Math.max(0, x ?? 0) / COMMIT_PX));
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (dragRef.current || exitRef.current !== null || !event.isPrimary || event.button !== 0 || !cardRef.current)
      return;
    const offset = new DOMMatrixReadOnly(getComputedStyle(cardRef.current).transform).m41;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      offset,
      x: offset,
      velocity: 0,
      movedAt: event.timeStamp,
      tracking: false,
    };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.tracking) {
      if (Math.abs(distance) < START_PX) return;
      drag.tracking = true;
      // The card starts under the finger, without the distance that showed the direction.
      drag.startX = event.clientX;
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const raw = drag.offset + distance;
    const x = raw > 0 && !onSwipeRight ? raw * 0.15 : raw;
    drag.velocity = (x - drag.x) / Math.max(event.timeStamp - drag.movedAt, 8);
    drag.x = x;
    drag.movedAt = event.timeStamp;
    place(x);
  }

  function end(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.tracking) return;
    const velocity = event.timeStamp - drag.movedAt > 50 ? 0 : drag.velocity;
    const flicked = Math.sign(velocity) === Math.sign(drag.x) && Math.abs(velocity) > FLICK_PX_PER_MS;
    const flickedBack = Math.sign(velocity) === -Math.sign(drag.x) && Math.abs(velocity) > FLICK_PX_PER_MS;
    const action = drag.x < 0 ? onSwipeLeft : onSwipeRight;
    const committed =
      event.type !== "pointercancel" && !flickedBack && (flicked || Math.abs(drag.x) >= COMMIT_PX) && action !== null;
    const card = cardRef.current;
    if (!committed || !card) {
      place(null);
      return;
    }
    card.style.transition = `transform ${EXIT_MS}ms linear, opacity ${EXIT_MS}ms linear`;
    if (!prefersReducedMotion()) card.style.transform = `translateX(${drag.x + Math.sign(drag.x) * 180}px)`;
    card.style.opacity = "0";
    exitRef.current = window.setTimeout(() => {
      exitRef.current = null;
      action();
    }, EXIT_MS);
  }

  return (
    <div
      className="relative flex flex-1 touch-pan-y flex-col justify-center py-4 select-none"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span
        ref={rightRef}
        aria-hidden="true"
        className="text-primary pointer-events-none absolute left-0 text-lg font-medium opacity-0"
      >
        {rightLabel}
      </span>
      <span
        ref={leftRef}
        aria-hidden="true"
        className="text-primary pointer-events-none absolute right-0 text-lg font-medium opacity-0"
      >
        {leftLabel}
      </span>
      <div ref={cardRef} data-from={from} className="focus-card">
        {children}
      </div>
    </div>
  );
}
