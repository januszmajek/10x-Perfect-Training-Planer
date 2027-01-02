import { useRef, type MouseEvent, type PointerEvent } from "react";
import { EASE_OUT, prefersReducedMotion } from "@/components/hooks/useLaneMotion";

const LOCK_PX = 10;
/** The part of the width after which a slow swipe also counts. */
const COMMIT_RATIO = 0.35;
/** Pixels for each millisecond. */
const FLICK_SPEED = 0.45;

interface Swipe {
  pointerId: number;
  startX: number;
  startY: number;
  base: number;
  x: number;
  lastX: number;
  lastTime: number;
  speed: number;
  locked: boolean;
}

interface Options {
  enabled: boolean;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
}

/**
 * A horizontal swipe on a lane. The surface follows the finger 1:1. The release commits on distance or on speed, and a
 * flick back always cancels. Every swipe also has a button.
 */
export function useLaneSwipe({ enabled, onSwipeLeft, onSwipeRight }: Options) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<Swipe | null>(null);
  const swiped = useRef(false);
  const committing = useRef(false);

  function show(x: number) {
    const surface = surfaceRef.current;
    if (!surface) return;
    surface.style.transform = x === 0 ? "" : `translateX(${x}px)`;
    const track = surface.parentElement;
    if (!track) return;
    if (x === 0) delete track.dataset.swipe;
    else track.dataset.swipe = x < 0 ? "left" : "right";
    track.toggleAttribute("data-armed", Math.abs(x) > surface.offsetWidth * COMMIT_RATIO);
  }

  function slide(from: number, to: number, speed: number, onEnd: () => void) {
    const surface = surfaceRef.current;
    if (!surface || typeof surface.animate !== "function" || prefersReducedMotion()) {
      show(0);
      onEnd();
      return;
    }
    // A fast flick finishes fast, so the lane leaves the finger at about the same speed.
    const duration = Math.min(Math.max(Math.abs(to - from) / Math.max(speed, 1), 110), 220);
    const animation = surface.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
      duration,
      easing: EASE_OUT,
      fill: "forwards",
    });
    animation.onfinish = () => {
      animation.cancel();
      show(0);
      onEnd();
    };
  }

  function end(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const current = swipe.current;
    if (current?.pointerId !== event.pointerId) return;
    swipe.current = null;
    if (!current.locked) return;
    // The click of this release comes before the timer. A later click from the keyboard must work.
    window.setTimeout(() => {
      swiped.current = false;
    });
    const width = surfaceRef.current?.offsetWidth ?? 1;
    // A finger that rested before the release has no speed.
    const speed = event.timeStamp - current.lastTime > 50 ? 0 : current.speed;
    const forward = Math.sign(speed) === Math.sign(current.x);
    const flicked = forward && Math.abs(speed) > FLICK_SPEED;
    const flickedBack = !forward && Math.abs(speed) > FLICK_SPEED / 4;
    const commits = !cancelled && !flickedBack && (flicked || Math.abs(current.x) > width * COMMIT_RATIO);
    if (!commits) {
      slide(current.x, 0, 0, () => undefined);
      return;
    }
    committing.current = true;
    slide(current.x, Math.sign(current.x) * width, Math.abs(speed), () => {
      committing.current = false;
      if (current.x < 0) onSwipeLeft();
      else onSwipeRight();
    });
  }

  const swipeProps = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      swiped.current = false;
      if (!enabled || event.button !== 0 || swipe.current || committing.current) return;
      if (event.target instanceof Element && event.target.closest("[data-handle], [data-no-swipe], input")) return;
      const surface = surfaceRef.current;
      if (!surface) return;
      // Catch a lane that is still on its way back.
      const transform = getComputedStyle(surface).transform;
      const base = transform === "none" || transform === "" ? 0 : new DOMMatrixReadOnly(transform).m41;
      swipe.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        base,
        x: base,
        lastX: event.clientX,
        lastTime: event.timeStamp,
        speed: 0,
        locked: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = swipe.current;
      if (current?.pointerId !== event.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.locked) {
        if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx)) {
          swipe.current = null;
          return;
        }
        if (Math.abs(dx) < LOCK_PX) return;
        current.locked = true;
        // The lane starts from its place, not with a jump of the lock distance.
        current.startX = event.clientX;
        swiped.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        for (const animation of surfaceRef.current?.getAnimations() ?? []) animation.cancel();
        show(current.base);
        return;
      }
      current.speed = (event.clientX - current.lastX) / Math.max(event.timeStamp - current.lastTime, 8);
      current.lastX = event.clientX;
      current.lastTime = event.timeStamp;
      current.x = current.base + dx;
      show(current.x);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      end(event, false);
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      end(event, true);
    },
    // The release of a swipe is not a tap on the button under the finger.
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!swiped.current) return;
      swiped.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };

  return { surfaceRef, swipeProps };
}
