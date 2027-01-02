import { useRef, type PointerEvent, type RefObject } from "react";

const START_PX = 6;
const CLOSE_RATIO = 0.3;
/** Pixels per millisecond. A short flick is enough to close. */
const CLOSE_VELOCITY = 0.5;

interface Drag {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
}

/** Drags a bottom sheet down by its header. The close button stays the way without a gesture. */
export function useSheetDrag(dialogRef: RefObject<HTMLDialogElement | null>, onClose: () => void, enabled = true) {
  const drag = useRef<Drag | null>(null);

  function end(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const current = drag.current;
    const dialog = dialogRef.current;
    if (!current || !dialog || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) return;
    const offset = current.lastY - current.startY;
    const isOld = event.timeStamp - current.lastTime > 80;
    const velocity = isOld ? 0 : current.velocity;
    // Without the inline values, the transition of the style sheet goes on from the place of the finger.
    dialog.style.transition = "";
    dialog.getBoundingClientRect();
    dialog.style.transform = "";
    if (cancelled || velocity < -0.1) return;
    if (velocity > CLOSE_VELOCITY || offset > dialog.offsetHeight * CLOSE_RATIO) onClose();
  }

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!enabled || drag.current || event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest("button, a, input")) return;
      drag.current = {
        pointerId: event.pointerId,
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: event.timeStamp,
        velocity: 0,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = drag.current;
      const dialog = dialogRef.current;
      if (!current || !dialog || current.pointerId !== event.pointerId) return;
      const elapsed = event.timeStamp - current.lastTime;
      if (elapsed > 0) current.velocity = (event.clientY - current.lastY) / elapsed;
      current.lastY = event.clientY;
      current.lastTime = event.timeStamp;
      const offset = current.lastY - current.startY;
      if (!current.moved && Math.abs(offset) < START_PX) return;
      current.moved = true;
      dialog.style.transition = "none";
      // The sheet cannot go higher than its open place.
      dialog.style.transform = `translateY(${offset > 0 ? offset : 0}px)`;
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      end(event, false);
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      end(event, true);
    },
  };
}
