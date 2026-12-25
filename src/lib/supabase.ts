import { createServerClient, parseCookieHeader } from "@supabase/ssr";
import { createClient as createTokenClient } from "@supabase/supabase-js";
import type { AstroCookies } from "astro";
import { SUPABASE_URL, SUPABASE_KEY } from "astro:env/server";
import type { Database } from "@/types/database.types";

export function createClient(requestHeaders: Headers, cookies: AstroCookies) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return null;
  }
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return parseCookieHeader(requestHeaders.get("Cookie") ?? "").map(({ name, value }) => ({
          name,
          value: value ?? "",
        }));
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookies.set(name, value, options);
        });
      },
    },
  });
}

/**
 * A client for reads that start before the Auth server confirms the session. It can only do what is safe then:
 * - It sends GET requests only. PostgREST runs them in a read-only transaction, and RLS limits them to the token owner.
 * - It has one fixed token and no session, so it cannot refresh a token or change a cookie.
 * - After `signal` aborts, it stops its running requests and sends no new ones.
 */
export function createEarlyReadClient(accessToken: string, signal: AbortSignal) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return null;
  }
  return createTokenClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
    accessToken: () => Promise.resolve(accessToken),
    global: {
      fetch: async (input, init) => {
        if (init?.method !== "GET") throw new Error("Only GET requests can start before the session check.");
        return await fetch(input, { ...init, signal });
      },
    },
  });
}
