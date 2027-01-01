import { defineMiddleware } from "astro:middleware";
import { setLanguageCookie } from "@/lib/account-language";
import { isLocale, LANGUAGE_COOKIE, resolveLocale } from "@/lib/i18n/locale";
import { hasPageRead, startPageRead, type StartedPageRead } from "@/lib/page-reads";
import { createClient } from "@/lib/supabase";

const PROTECTED_ROUTES = [
  "/dashboard",
  "/history",
  "/account",
  "/api/account",
  "/workouts",
  "/api/workouts",
  "/api/exercises",
];
const AUTH_ENTRY_ROUTES = new Set(["/auth/signin", "/auth/signup"]);

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** These routes answer a request without a session with a JSON error and not with a redirect. */
function isJsonApiPath(pathname: string): boolean {
  return ["/api/workouts", "/api/exercises"].some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** Only these routes read `locals.user` and `locals.supabase`. The `/api/auth` routes create their own client. */
function needsSession(pathname: string): boolean {
  return isProtectedPath(pathname) || AUTH_ENTRY_ROUTES.has(pathname);
}

type RequestClient = NonNullable<ReturnType<typeof createClient>>;

/**
 * Asks the Auth server for the user. For a page load, the reads of the page start at the same time. They stay in the
 * middleware until the Auth server confirms their user. For any other answer, they are cancelled.
 */
async function resolveUser(
  supabase: RequestClient,
  request: Request,
  url: URL,
): Promise<Pick<App.Locals, "user" | "pageRead">> {
  let pageRead: StartedPageRead | null = null;
  if (request.method === "GET" && hasPageRead(url.pathname)) {
    // This waits for the refresh of an expired token, so the reads never use a token that is being replaced.
    // A damaged session throws. `getUser` below handles it.
    const session = await supabase.auth.getSession().catch(() => null);
    // The refresh failed, and `getUser` would only repeat it.
    if (session?.error) return { user: null, pageRead: null };
    const accessToken = session?.data.session?.access_token;
    if (accessToken) pageRead = startPageRead(url.pathname, url, accessToken);
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (pageRead && pageRead.userId === user?.id) return { user, pageRead };
    pageRead?.cancel();
    return { user, pageRead: null };
  } catch (error) {
    pageRead?.cancel();
    throw error;
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  // Do not create a client that nothing waits for. It refreshes an expired session in the background, and the new
  // cookies would be lost.
  const supabase = needsSession(context.url.pathname) ? createClient(context.request.headers, context.cookies) : null;
  context.locals.supabase = supabase;
  context.locals.user = null;
  context.locals.pageRead = null;

  if (supabase) {
    // This is the only Auth server check of a request. No page or API route runs before it ends.
    const { user, pageRead } = await resolveUser(supabase, context.request, context.url);
    context.locals.user = user;
    context.locals.pageRead = pageRead;
  }

  // Supabase returns null for a user that was created without metadata.
  const metadata = context.locals.user?.user_metadata as { language?: unknown } | null | undefined;
  const account = metadata?.language;
  // A static page is made at build time, without a request from a visitor.
  if (context.isPrerendered) {
    context.locals.locale = "en";
  } else {
    const cookie = context.cookies.get(LANGUAGE_COOKIE)?.value;
    context.locals.locale = resolveLocale({
      account,
      cookie,
      acceptLanguage: context.request.headers.get("Accept-Language"),
    });
    // The sign-out, the sign-in page, and the landing page do not know the account, so the device remembers its language.
    if (isLocale(account) && account !== cookie) {
      setLanguageCookie(context.cookies, account, context.url.protocol === "https:");
    }
  }

  if (isProtectedPath(context.url.pathname)) {
    if (!context.locals.user && !isJsonApiPath(context.url.pathname)) {
      return context.redirect("/auth/signin");
    }
  }

  if (context.locals.user && AUTH_ENTRY_ROUTES.has(context.url.pathname)) {
    return context.redirect("/dashboard");
  }

  return next();
});
