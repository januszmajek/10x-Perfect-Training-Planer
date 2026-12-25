import { defineMiddleware } from "astro:middleware";
import { createClient } from "@/lib/supabase";

const PROTECTED_ROUTES = ["/dashboard", "/history", "/account", "/api/account", "/workouts", "/api/workouts"];
const AUTH_ENTRY_ROUTES = new Set(["/auth/signin", "/auth/signup"]);

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function isWorkoutApiPath(pathname: string): boolean {
  return pathname === "/api/workouts" || pathname.startsWith("/api/workouts/");
}

/** Only these routes read `locals.user` and `locals.supabase`. The `/api/auth` routes create their own client. */
function needsSession(pathname: string): boolean {
  return isProtectedPath(pathname) || AUTH_ENTRY_ROUTES.has(pathname);
}

export const onRequest = defineMiddleware(async (context, next) => {
  // Do not create a client that nothing waits for. It refreshes an expired session in the background, and the new
  // cookies would be lost.
  const supabase = needsSession(context.url.pathname) ? createClient(context.request.headers, context.cookies) : null;
  context.locals.supabase = supabase;
  context.locals.user = null;

  if (supabase) {
    // This is the only Auth server check of a request.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    context.locals.user = user;
  }

  if (isProtectedPath(context.url.pathname)) {
    if (!context.locals.user && !isWorkoutApiPath(context.url.pathname)) {
      return context.redirect("/auth/signin");
    }
  }

  if (context.locals.user && AUTH_ENTRY_ROUTES.has(context.url.pathname)) {
    return context.redirect("/dashboard");
  }

  return next();
});
