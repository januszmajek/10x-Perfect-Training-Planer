import { defineMiddleware } from "astro:middleware";
import { PREFETCH_HEADER } from "@/lib/link-prefetch";
import { createClient } from "@/lib/supabase";
import { hasToastStatus } from "@/lib/toast-notifications";

const PROTECTED_ROUTES = ["/dashboard", "/history", "/account", "/api/account", "/workouts", "/api/workouts"];
const AUTH_ENTRY_ROUTES = new Set(["/auth/signin", "/auth/signup"]);

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function isWorkoutApiPath(pathname: string): boolean {
  return pathname === "/api/workouts" || pathname.startsWith("/api/workouts/");
}

export const onRequest = defineMiddleware(async (context, next) => {
  // The page would consume the toast message. Send no page, so that the click loads it and shows the message.
  if (context.request.headers.has(PREFETCH_HEADER) && hasToastStatus(context.cookies)) {
    return new Response(null, { status: 204 });
  }

  const supabase = createClient(context.request.headers, context.cookies);
  context.locals.supabase = supabase;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    context.locals.user = user ?? null;
  } else {
    context.locals.user = null;
  }

  if (isProtectedPath(context.url.pathname)) {
    if (!context.locals.user && !isWorkoutApiPath(context.url.pathname)) {
      return context.redirect("/auth/signin");
    }
  }

  if (context.locals.user && AUTH_ENTRY_ROUTES.has(context.url.pathname)) {
    return context.redirect("/dashboard");
  }

  const response = await next();
  // Without this, Back can show private pages from the browser cache after sign-out.
  if (context.locals.user) response.headers.set("Cache-Control", "private, no-store");
  return response;
});
