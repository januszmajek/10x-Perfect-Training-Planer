import { PREFETCH_HEADER } from "./page-cache";

const HOVER_DELAY_MS = 150;
const MAX_AGE_MS = 3_000;
// Hovers that nobody clicks still cost a full page load. A press on a link always prefetches.
const MAX_HOVERS_PER_PAGE = 2;
// After this time a click stops waiting for its prefetch and loads the page normally.
const MAX_WAIT_MS = 5_000;

interface PrefetchedPage {
  cookies: string;
  receivedAt: number | null;
  controller: AbortController;
  html: Promise<string | null>;
}

function withoutHash(url: URL): string {
  return `${url.origin}${url.pathname}${url.search}`;
}

/** Returns the memory key of a page link, or null when the link must not be prefetched. */
function prefetchKey(anchor: HTMLAnchorElement): string | null {
  const url = new URL(anchor.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return null;
  if (withoutHash(url) === withoutHash(new URL(location.href))) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  return anchor.dataset.astroReload === undefined ? withoutHash(url) : null;
}

function isSlowConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  return connection?.saveData === true || connection?.effectiveType?.includes("2g") === true;
}

function linkOf(event: Event): HTMLAnchorElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
}

/** The normal loader waits for new stylesheets, so it must handle a page that has any. */
function hasNewStylesheet(page: Document): boolean {
  return [...page.querySelectorAll('link[rel="stylesheet"]')].some(
    (link) => !document.querySelector(`link[rel="stylesheet"][href="${CSS.escape(link.getAttribute("href") ?? "")}"]`),
  );
}

/**
 * Loads a page into memory when the user points at its link, and gives it to the ClientRouter on click through the
 * documented `astro:before-preparation` event. In any other case the ClientRouter loads the page normally.
 *
 * A page is used once, for at most 3 seconds, and only if no cookie changed. Sign-in, sign-out, toast messages and
 * writes, also in other tabs, all change a cookie (see `page-cache.ts`).
 */
export function startLinkPrefetch(): void {
  const pages = new Map<string, PrefetchedPage>();
  let hoverTimer = 0;
  let hovers = 0;

  function isUsable(page: PrefetchedPage) {
    const age = page.receivedAt === null ? 0 : Date.now() - page.receivedAt;
    return age < MAX_AGE_MS && page.cookies === document.cookie;
  }

  /** Returns true when it sends a request. */
  function prefetch(anchor: HTMLAnchorElement): boolean {
    const key = prefetchKey(anchor);
    if (!key || !navigator.onLine || isSlowConnection()) return false;
    const existing = pages.get(key);
    if (existing && isUsable(existing)) return false;
    existing?.controller.abort();

    const controller = new AbortController();
    const page: PrefetchedPage = {
      cookies: document.cookie,
      receivedAt: null,
      controller,
      html: fetch(key, { headers: { [PREFETCH_HEADER]: "1" }, cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          // A redirect can come from a lost session or changed data, so the click must ask again.
          const html = response.status === 200 && !response.redirected ? await response.text() : null;
          page.receivedAt = Date.now();
          return html;
        })
        .catch(() => {
          page.receivedAt = 0;
          return null;
        }),
    };
    pages.set(key, page);
    return true;
  }

  function prefetchSoon(event: Event) {
    window.clearTimeout(hoverTimer);
    const anchor = linkOf(event);
    if (!anchor || hovers >= MAX_HOVERS_PER_PAGE) return;
    hoverTimer = window.setTimeout(() => {
      if (prefetch(anchor)) hovers += 1;
    }, HOVER_DELAY_MS);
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
    window.clearTimeout(hoverTimer);
    hovers = 0;
    pages.delete(key);
    for (const { controller } of pages.values()) controller.abort();
    pages.clear();
    if (!page || !isUsable(page)) return;

    const stop = () => {
      page.controller.abort();
    };
    event.signal.addEventListener("abort", stop);
    const loadNormally = event.loader;
    event.loader = async () => {
      const timeout = window.setTimeout(stop, MAX_WAIT_MS);
      const html = await page.html;
      window.clearTimeout(timeout);
      const newDocument = html === null ? null : new DOMParser().parseFromString(html, "text/html");
      if (!newDocument || page.cookies !== document.cookie || hasNewStylesheet(newDocument)) {
        await loadNormally();
        return;
      }
      event.newDocument = newDocument;
    };
  });
}
