import type { MiddlewareHandler } from "astro";
import { hasToastStatus } from "./toast-notifications.ts";

/** Marks a request that only prepares a page for a possible click. */
export const PREFETCH_HEADER = "X-Link-Prefetch";
const REVISION_COOKIE = "ptp-revision";

/**
 * Keeps private and old pages out of browser caches. It runs before `src/middleware.ts`, so it sees every response.
 *
 * Browsers reuse a page on Back only while the cookies are the same. Sign-out removes the session cookie, and every
 * write changes the revision cookie, so Back then asks the server again.
 */
export const onRequest: MiddlewareHandler = async (context, next) => {
  // The page would consume the toast message. Send no page, so that the click loads it and shows the message.
  if (context.request.headers.has(PREFETCH_HEADER) && hasToastStatus(context.cookies)) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const response = await next();
  if (context.request.method !== "GET" && context.request.method !== "HEAD") {
    context.cookies.set(REVISION_COOKIE, crypto.randomUUID(), {
      path: "/",
      sameSite: "lax",
      secure: context.url.protocol === "https:",
    });
  }
  if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "private, no-cache");
  response.headers.append("Vary", "Cookie");
  return response;
};
