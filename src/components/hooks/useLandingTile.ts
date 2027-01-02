import { useLayoutEffect, useRef } from "react";
import { EASE_OUT, prefersReducedMotion } from "@/components/hooks/useLaneMotion";

const FLIGHT_MS = 340;

/**
 * Shows where a chosen exercise went: a number tile flies from its button to its lane. The lane has
 * `data-landing={exerciseId}` and the button has `data-takeoff={exerciseId}`.
 */
export function useLandingTile() {
  const takeoff = useRef<{ exerciseId: string; from: DOMRect } | null>(null);

  function prepare(exerciseId: string) {
    const button = document.querySelector(`[data-takeoff="${exerciseId}"]`);
    if (button) takeoff.current = { exerciseId, from: button.getBoundingClientRect() };
  }

  useLayoutEffect(() => {
    const current = takeoff.current;
    if (!current) return;
    takeoff.current = null;
    const lane = [...document.querySelectorAll<HTMLElement>(`[data-landing="${current.exerciseId}"]`)].find(
      (element) => element.getClientRects().length > 0,
    );
    if (!lane || typeof lane.animate !== "function") return;
    if (!lane.closest("[data-dock]")) lane.scrollIntoView({ block: "nearest" });
    if (prefersReducedMotion()) {
      lane.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease" });
      return;
    }
    const to = lane.getBoundingClientRect();
    const tile = document.createElement("div");
    tile.setAttribute("aria-hidden", "true");
    tile.className = "landing-tile type-numeral";
    tile.textContent = lane.dataset.number ?? "";
    tile.style.left = `${to.left}px`;
    tile.style.top = `${to.top + to.height / 2 - 20}px`;
    document.body.append(tile);
    const x = current.from.left - to.left;
    const y = current.from.top + current.from.height / 2 - (to.top + to.height / 2);
    tile
      .animate([{ transform: `translate(${x}px, ${y}px) scale(1)` }, { transform: "translate(0, 0) scale(0.9)" }], {
        duration: FLIGHT_MS,
        easing: "cubic-bezier(0.77, 0, 0.175, 1)",
      })
      .finished.catch(() => undefined)
      .finally(() => {
        tile.remove();
      });
    lane.animate(
      [
        { opacity: 0, transform: "scale(0.96)" },
        { opacity: 1, transform: "none" },
      ],
      { delay: FLIGHT_MS - 60, duration: 180, easing: EASE_OUT, fill: "backwards" },
    );
  });

  return prepare;
}
