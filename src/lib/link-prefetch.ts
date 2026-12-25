/** Marks a request that only prepares a page. The server must not consume one-time data for it. */
export const PREFETCH_HEADER = "X-Link-Prefetch";

const HOVER_DELAY_MS = 80;
const MAX_AGE_MS = 10_000;
// After this time a click stops waiting for its prefetch and loads the page itself.
const MAX_WAIT_MS = 5_000;
const REVISION_COOKIE = "ptp-revision";

interface PrefetchedPage {
  startedAt: number;
  cookies: string;
  controller: AbortController;
  response: Promise<Response | null>;
}

/** Returns the memory key of a page link, or null when the link must not be prefetched. */
function prefetchKey(anchor: HTMLAnchorElement): string | null {
  const url = new URL(anchor.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return null;
  if (url.pathname === location.pathname && url.search === location.search) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  if (anchor.dataset.astroReload !== undefined) return null;
  return withoutHash(url);
}

function withoutHash(url: URL): string {
  return `${url.origin}${url.pathname}${url.search}`;
}

function isSlowConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  return connection?.saveData === true || connection?.effectiveType?.includes("2g") === true;
}

function linkOf(event: Event): HTMLAnchorElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
}

/**
 * Loads a page into memory when the user points at its link, and gives that response to the ClientRouter on click.
 *
 * A prefetched page is used once, for at most 10 seconds, and only when no data could have changed since it started:
 * - Every navigation (sign-in and sign-out included) and every write request in this tab clears the memory.
 * - Any cookie change makes it invalid. This covers the session, toast messages, and writes in other tabs, which
 *   change the revision cookie.
 */
export function startLinkPrefetch(): void {
  const pages = new Map<string, PrefetchedPage>();
  const nativeFetch = window.fetch.bind(window);
  let pendingWrites = 0;
  let hoverTimer = 0;
  let handover: Response | null = null;

  function clear() {
    window.clearTimeout(hoverTimer);
    for (const { controller } of pages.values()) controller.abort();
    pages.clear();
  }

  function markDataChanged() {
    clear();
    document.cookie = `${REVISION_COOKIE}=${Math.random()}; Path=/; Max-Age=60; SameSite=Lax`;
  }

  function isFresh(page: PrefetchedPage) {
    return Date.now() - page.startedAt < MAX_AGE_MS && page.cookies === document.cookie;
  }

  function prefetch(anchor: HTMLAnchorElement) {
    const key = prefetchKey(anchor);
    if (!key || pendingWrites > 0 || !navigator.onLine || isSlowConnection()) return;
    const existing = pages.get(key);
    if (existing && isFresh(existing)) return;
    existing?.controller.abort();

    const controller = new AbortController();
    pages.set(key, {
      startedAt: Date.now(),
      cookies: document.cookie,
      controller,
      response: nativeFetch(key, { headers: { [PREFETCH_HEADER]: "1" }, signal: controller.signal })
        .then(async (response) => {
          // A redirect can come from a lost session or changed data, so the click must ask again.
          if (response.status !== 200 || response.redirected) return null;
          // Read the full page now. A connection that drops halfway must not break the click.
          await response.clone().arrayBuffer();
          return response;
        })
        .catch(() => null),
    });
  }

  window.fetch = async (input, init) => {
    if (handover) {
      const response = handover;
      handover = null;
      return response;
    }
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (method === "GET" || method === "HEAD") return nativeFetch(input, init);

    pendingWrites += 1;
    markDataChanged();
    try {
      return await nativeFetch(input, init);
    } finally {
      pendingWrites -= 1;
      markDataChanged();
    }
  };

  function prefetchSoon(event: Event) {
    window.clearTimeout(hoverTimer);
    const anchor = linkOf(event);
    if (anchor) {
      hoverTimer = window.setTimeout(() => {
        prefetch(anchor);
      }, HOVER_DELAY_MS);
    }
  }

  document.addEventListener("mouseover", prefetchSoon, { passive: true });
  document.addEventListener("focusin", prefetchSoon, { passive: true });
  document.addEventListener("focusout", () => {
    window.clearTimeout(hoverTimer);
  });
  document.addEventListener(
    "mousedown",
    (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = linkOf(event);
      if (anchor) prefetch(anchor);
    },
    { passive: true },
  );

  document.addEventListener("astro:before-preparation", (event) => {
    const key = withoutHash(event.to);
    const page = event.sourceElement instanceof HTMLAnchorElement && !event.formData ? pages.get(key) : undefined;
    const usable = page !== undefined && isFresh(page);
    if (usable) pages.delete(key);
    clear();
    if (!usable) return;

    const { controller, cookies } = page;
    event.signal.addEventListener("abort", () => {
      controller.abort();
    });
    const load = event.loader;
    event.loader = async () => {
      const timeout = window.setTimeout(() => {
        controller.abort();
      }, MAX_WAIT_MS);
      const response = await page.response;
      window.clearTimeout(timeout);
      // Astro's loader calls fetch before it first waits, so only that call can take this response.
      handover = cookies === document.cookie ? response : null;
      const loaded = load();
      handover = null;
      await loaded;
    };
  });
}
