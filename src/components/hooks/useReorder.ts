import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

interface Drag {
  pointerId: number;
  from: number;
  to: number;
  startY: number;
  lastY: number;
  startScroll: number;
  rows: HTMLElement[];
  /** The middle of each row when the drag started. */
  centers: number[];
  step: number;
  scroller: HTMLElement | null;
  frame: number;
}

const SETTLE = "transform 200ms var(--ease-out)";
const EDGE_PX = 56;

function resetRow(row: HTMLElement) {
  row.style.transition = "none";
  row.style.transform = "";
  row.style.zIndex = "";
  row.removeAttribute("data-dragging");
}

function glideHome(row: HTMLElement, distance: number) {
  row.style.transform = `translateY(${distance}px)`;
  // Without this read, the browser would join both positions and show no movement.
  row.getBoundingClientRect();
  row.style.transition = SETTLE;
  row.style.transform = "";
}

/** Sorts the rows of a list by dragging a handle, or with the arrow keys on the handle. Rows must have the same height. */
export function useReorder(onMove: (from: number, to: number) => void) {
  const listRef = useRef<HTMLOListElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const focusRef = useRef<number | null>(null);

  useEffect(() => {
    // A moved row loses the focus, and the next arrow key must still reach it.
    if (focusRef.current === null) return;
    const row = listRef.current?.querySelectorAll<HTMLElement>("[data-reorder-row]")[focusRef.current];
    row?.querySelector<HTMLElement>("[data-reorder-handle]")?.focus();
    focusRef.current = null;
  });

  useEffect(
    () => () => {
      if (dragRef.current) window.cancelAnimationFrame(dragRef.current.frame);
    },
    [],
  );

  function place() {
    const drag = dragRef.current;
    if (!drag) return;
    const distance = drag.lastY - drag.startY + (drag.scroller?.scrollTop ?? 0) - drag.startScroll;
    const center = drag.centers[drag.from] + distance;
    drag.to = drag.centers.reduce(
      (best, value, index) => (Math.abs(value - center) < Math.abs(drag.centers[best] - center) ? index : best),
      drag.from,
    );
    drag.rows.forEach((row, index) => {
      if (index === drag.from) {
        row.style.transform = `translateY(${distance}px) scale(1.02)`;
        return;
      }
      const shift =
        index > drag.from && index <= drag.to ? -drag.step : index < drag.from && index >= drag.to ? drag.step : 0;
      row.style.transform = `translateY(${shift}px)`;
    });
  }

  function scrollAtEdge() {
    const drag = dragRef.current;
    if (!drag?.scroller) return;
    const { top, bottom } = drag.scroller.getBoundingClientRect();
    const speed = drag.lastY < top + EDGE_PX ? -6 : drag.lastY > bottom - EDGE_PX ? 6 : 0;
    if (speed !== 0) {
      drag.scroller.scrollTop += speed;
      place();
    }
    drag.frame = window.requestAnimationFrame(scrollAtEdge);
  }

  function start(event: PointerEvent<HTMLElement>, from: number) {
    const list = listRef.current;
    if (!list || dragRef.current || !event.isPrimary || event.button !== 0) return;
    const rows = [...list.querySelectorAll<HTMLElement>("[data-reorder-row]")];
    if (rows.length < 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const boxes = rows.map((row) => row.getBoundingClientRect());
    const scroller = list.closest<HTMLElement>("[data-scroller]");
    dragRef.current = {
      pointerId: event.pointerId,
      from,
      to: from,
      startY: event.clientY,
      lastY: event.clientY,
      startScroll: scroller?.scrollTop ?? 0,
      rows,
      centers: boxes.map(({ top, height }) => top + height / 2),
      step: boxes[1].top - boxes[0].top,
      scroller,
      frame: window.requestAnimationFrame(scrollAtEdge),
    };
    rows.forEach((row, index) => {
      row.style.transition = index === from ? "none" : SETTLE;
      row.style.zIndex = index === from ? "1" : "";
      row.toggleAttribute("data-dragging", index === from);
    });
  }

  function move(event: PointerEvent<HTMLElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current.lastY = event.clientY;
    place();
  }

  function end(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    window.cancelAnimationFrame(drag.frame);
    dragRef.current = null;
    const to = event.type === "pointerup" ? drag.to : drag.from;
    const dropped = drag.rows[drag.from];
    const from = dropped.getBoundingClientRect().top;
    drag.rows.forEach(resetRow);
    if (to !== drag.from) onMove(drag.from, to);
    // The list has its new order in the next frame. The row then glides from the finger to its place.
    window.requestAnimationFrame(() => {
      const distance = from - dropped.getBoundingClientRect().top;
      glideHome(dropped, distance);
    });
  }

  return {
    listRef,
    handleProps: (index: number, count: number) => ({
      "data-reorder-handle": true,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        start(event, index);
      },
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : index;
        if (to === index) return;
        event.preventDefault();
        if (to < 0 || to >= count) return;
        focusRef.current = to;
        onMove(index, to);
      },
    }),
  };
}
