import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

/** The strong ease-out of the design tokens (`--ease-out` in global.css). */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const SETTLE_MS = 240;
const DRAG_START_PX = 4;
const SCROLL_EDGE_PX = 72;

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface Drag {
  pointerId: number;
  from: number;
  target: number;
  startY: number;
  lastY: number;
  startScroll: number;
  scroller: Element;
  rows: HTMLElement[];
  tops: number[];
  heights: number[];
  active: boolean;
  frame: number;
}

function findScroller(element: Element): Element {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return document.scrollingElement ?? document.documentElement;
}

interface Options {
  /** A lane cannot go above this index. */
  firstIndex?: number;
  onMove: (from: number, to: number) => void;
}

/**
 * Moves the lanes of a list. Each lane has a `data-lane` ID. A reorder by any cause slides the lanes from the place where
 * they are on the screen now, so a new change can interrupt a running one. Only `transform` changes during a drag.
 */
export function useLaneMotion({ firstIndex = 0, onMove }: Options) {
  const listRef = useRef<HTMLOListElement>(null);
  const before = useRef<Map<string, number> | null>(null);
  const drag = useRef<Drag | null>(null);

  function getRows(): HTMLElement[] {
    return [...(listRef.current?.querySelectorAll<HTMLElement>(":scope > [data-lane]") ?? [])];
  }

  /** Call this before a change of the order. The next render then slides the lanes to their new places. */
  function capture() {
    before.current = new Map(getRows().map((row) => [row.dataset.lane ?? "", row.getBoundingClientRect().top]));
  }

  function settle() {
    const tops = before.current;
    before.current = null;
    if (!tops || prefersReducedMotion()) return;
    for (const row of getRows()) {
      if (typeof row.animate !== "function") return;
      for (const animation of row.getAnimations()) if (animation.id === "lane") animation.cancel();
      const top = tops.get(row.dataset.lane ?? "");
      const delta = top === undefined ? 0 : top - row.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      const animation = row.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
        duration: SETTLE_MS,
        easing: EASE_OUT,
      });
      animation.id = "lane";
    }
  }

  useLayoutEffect(settle);

  function track(current: Drag) {
    const { from, rows, tops, heights } = current;
    const offset = current.lastY - current.startY + current.scroller.scrollTop - current.startScroll;
    const highest = tops[firstIndex] - tops[from];
    const lowest = tops[rows.length - 1] + heights[rows.length - 1] - tops[from] - heights[from];
    // Past an end, the lane follows the finger with resistance.
    const y =
      offset < highest
        ? highest + (offset - highest) * 0.2
        : offset > lowest
          ? lowest + (offset - lowest) * 0.2
          : offset;
    rows[from].style.transform = `translateY(${y}px)`;

    const center = tops[from] + y + heights[from] / 2;
    let target = from;
    for (let index = rows.length - 1; index > from && target === from; index -= 1) {
      if (center > tops[index] + heights[index] / 2) target = index;
    }
    for (let index = firstIndex; index < from && target === from; index += 1) {
      if (center < tops[index] + heights[index] / 2) target = index;
    }
    if (target === current.target) return;
    current.target = target;
    rows.forEach((row, index) => {
      if (index === from) return;
      const shift =
        index > from && index <= target ? -heights[from] : index < from && index >= target ? heights[from] : 0;
      row.style.transition = prefersReducedMotion() ? "none" : `transform 180ms ${EASE_OUT}`;
      row.style.transform = shift === 0 ? "" : `translateY(${shift}px)`;
    });
  }

  function scrollAtEdges() {
    const current = drag.current;
    if (!current?.active) return;
    const { scroller, lastY } = current;
    const isPage = scroller === document.scrollingElement;
    const box = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const speed = lastY < box.top + SCROLL_EDGE_PX ? -8 : lastY > box.bottom - SCROLL_EDGE_PX ? 8 : 0;
    if (speed !== 0) {
      scroller.scrollTop += speed;
      track(current);
    }
    current.frame = window.requestAnimationFrame(scrollAtEdges);
  }

  function endDrag(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    drag.current = null;
    window.cancelAnimationFrame(current.frame);
    if (!current.active) return;
    capture();
    delete current.rows[current.from].dataset.lifted;
    for (const row of current.rows) {
      row.style.transform = "";
      row.style.transition = "";
    }
    // A cancelled gesture is not a release: the lane returns to its place.
    if (!cancelled && current.target !== current.from) onMove(current.from, current.target);
    window.requestAnimationFrame(settle);
  }

  function getHandleProps(index: number) {
    return {
      "data-handle": "",
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const rows = getRows();
        const scroller = findScroller(event.currentTarget);
        const boxes = rows.map((row) => row.getBoundingClientRect());
        drag.current = {
          pointerId: event.pointerId,
          from: index,
          target: index,
          startY: event.clientY,
          lastY: event.clientY,
          startScroll: scroller.scrollTop,
          scroller,
          rows,
          tops: boxes.map(({ top }) => top),
          heights: boxes.map(({ height }) => height),
          active: false,
          frame: 0,
        };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const current = drag.current;
        if (current?.pointerId !== event.pointerId) return;
        current.lastY = event.clientY;
        if (!current.active) {
          if (Math.abs(event.clientY - current.startY) < DRAG_START_PX) return;
          current.active = true;
          current.startY = event.clientY;
          current.rows[current.from].dataset.lifted = "";
          current.frame = window.requestAnimationFrame(scrollAtEdges);
        }
        track(current);
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        endDrag(event, false);
      },
      onPointerCancel: (event: PointerEvent<HTMLElement>) => {
        endDrag(event, true);
      },
      // No motion here: an animation makes the keyboard feel slow.
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        const target = index + step;
        if (step === 0 || target < firstIndex || target >= getRows().length) return;
        event.preventDefault();
        const id = event.currentTarget.closest<HTMLElement>("[data-lane]")?.dataset.lane;
        onMove(index, target);
        // A key can repeat fast, so the lanes do not slide after it.
        before.current = null;
        // React can move the focused element in the document, and then it loses the focus.
        window.requestAnimationFrame(() => {
          listRef.current?.querySelector<HTMLElement>(`[data-lane="${id}"] [data-handle]`)?.focus();
        });
      },
    };
  }

  return { listRef, capture, getHandleProps };
}
