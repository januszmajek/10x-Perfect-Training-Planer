// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { loadPageData } from "@/lib/page-reads";
import { createEarlyReadClient } from "@/lib/supabase";
import { onRequest } from "@/middleware";

// The real Supabase clients and the real page reads run here. Only the network and the server secrets are fake.
vi.mock("astro:env/server", () => ({
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_KEY: "publishable-key",
  AI_KEY_ENCRYPTION_KEY_V1: undefined,
  OPENROUTER_MODEL: undefined,
}));

const USER_ID = "00000000-0000-4000-8000-000000000001";
const COOKIE = "sb-supabase-auth-token";
const PAGES = ["/dashboard", "/account", "/workouts/new", "/workouts/edit", "/history", "/history?muscle=chest"];
const PRIVATE_PAGE = "private page of verified@example.test";

type AuthMode = "ok" | "bad_signature" | "revoked" | "error_500" | "dropped" | "other_user";
type ReadMode = "ok" | "error_500" | "dropped" | "never";

interface Call {
  name: string;
  method: string;
  signal: AbortSignal | null;
}

let authMode: AuthMode;
let readMode: ReadMode;
let refreshFails: boolean;
let calls: Call[];
let authAnswer: Promise<undefined>;
let refreshAnswer: Promise<undefined>;
let userMetadata: Record<string, unknown> | null;

function base64Url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function accessToken(name: string): string {
  return `${base64Url({ alg: "HS256", typ: "JWT" })}.${base64Url({ sub: USER_ID, name })}.c2lnbmF0dXJl`;
}

const TOKENS: Record<string, string> = { current: accessToken("current"), refreshed: accessToken("refreshed") };

function tokenName(headers: Headers): string {
  const token = headers.get("Authorization")?.replace("Bearer ", "");
  return Object.keys(TOKENS).find((name) => TOKENS[name] === token) ?? "unknown";
}

function session(name: string, expiresInSeconds: number) {
  return {
    access_token: TOKENS[name],
    refresh_token: `${name}-refresh`,
    token_type: "bearer",
    expires_in: expiresInSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user: { id: USER_ID, email: "cookie@example.test" },
  };
}

function sessionCookie(value: unknown = session("current", 3600)): string {
  return `${COOKIE}=base64-${base64Url(value)}`;
}

/** Enough data to make every page continue to its last read. */
function rowsFor(url: URL): unknown[] {
  const select = url.searchParams.get("select") ?? "";
  const workout = { id: "00000000-0000-4000-8000-000000000002", completed_at: "2026-09-01T12:00:00.000Z" };
  if (url.pathname.endsWith("/exercise_muscle_groups")) return [{ muscle_groups: { code: "chest", name: "Chest" } }];
  if (url.pathname.endsWith("/workouts") && select.startsWith("id,completed_at")) return [workout];
  if (url.pathname.endsWith("/workouts") && select.startsWith("id,origin")) {
    return [{ ...workout, origin: "ai", created_at: workout.completed_at, workout_exercises: [] }];
  }
  if (!url.pathname.endsWith("/exercises")) return [];
  const chest = { name: "Chest", category: "upper_body", recovery_hours: 48 };
  const tags = [{ muscle_group_code: "chest", role: "primary", muscle_groups: chest }];
  return [{ id: USER_ID, name: "Bench Press", equipment: "barbell", exercise_muscle_groups: tags }];
}

const fakeSupabase: typeof fetch = async (input, init) => {
  // The real fetch sends nothing after an abort. The Supabase client tries a dropped read again a second later, so
  // that try can come during a later test.
  init?.signal?.throwIfAborted();
  const url = new URL(input instanceof Request ? input.url : input);
  const token = tokenName(new Headers(init?.headers));
  const call = { method: init?.method ?? "GET", signal: init?.signal ?? null };
  if (url.pathname === "/auth/v1/token") {
    calls.push({ name: "refresh", ...call });
    await refreshAnswer;
    if (refreshFails) return Response.json({ error_code: "refresh_token_not_found" }, { status: 400 });
    return Response.json(session("refreshed", 3600));
  }
  if (url.pathname === "/auth/v1/user") {
    calls.push({ name: `user:${token}`, ...call });
    await authAnswer;
    if (authMode === "dropped") throw new TypeError("connection lost");
    if (authMode === "error_500") return Response.json({ message: "unavailable" }, { status: 500 });
    if (authMode === "bad_signature") return Response.json({ error_code: "bad_jwt" }, { status: 403 });
    if (authMode === "revoked") return Response.json({ error_code: "session_not_found" }, { status: 403 });
    const id = authMode === "other_user" ? "00000000-0000-4000-8000-000000000009" : USER_ID;
    return Response.json({ id, email: "verified@example.test", user_metadata: userMetadata });
  }
  calls.push({ name: `read:${token}`, ...call });
  if (readMode === "never") await new Promise(() => undefined);
  if (readMode === "dropped") throw new TypeError("secret detail");
  if (readMode === "error_500") return Response.json({ message: "secret detail" }, { status: 500 });
  return Response.json(rowsFor(url));
};

beforeEach(() => {
  authMode = "ok";
  readMode = "ok";
  refreshFails = false;
  calls = [];
  authAnswer = Promise.resolve(undefined);
  refreshAnswer = Promise.resolve(undefined);
  userMetadata = {};
  vi.stubGlobal("fetch", fakeSupabase);
});

const names = () => calls.map(({ name }) => name);
const reads = () => calls.filter(({ name }) => name.startsWith("read"));
interface RequestExtra {
  acceptLanguage?: string;
  isPrerendered?: boolean;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function request(path: string, cookie = "", method = "GET", extra: RequestExtra = {}) {
  const url = new URL(path, "http://app.test");
  const cookies = new Map<string, string>();
  const locals = {} as App.Locals;
  const context = {
    request: new Request(url, {
      method,
      headers: { Cookie: cookie, "Accept-Language": extra.acceptLanguage ?? "" },
    }),
    isPrerendered: extra.isPrerendered ?? false,
    url,
    locals,
    cookies: {
      get: (name: string) => {
        const value = cookie
          .split("; ")
          .find((entry) => entry.startsWith(`${name}=`))
          ?.slice(name.length + 1);
        return value === undefined ? undefined : { value };
      },
      set: (name: string, value: string) => cookies.set(name, value),
    },
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  };
  // Stands in for a page. It sends a cookie, a header, and user data.
  const next = vi.fn(async () => {
    const { supabase, user, pageRead } = locals;
    if (!supabase || !user) return new Response("no user");
    cookies.set("page", "ran");
    const path = (pageRead?.path ?? "/dashboard") as "/history";
    const data = await loadPageData(path, pageRead, supabase, user.id, url);
    const history = await data.history;
    return new Response(`private page of ${user.email}`, { headers: { "X-Page": JSON.stringify({ data, history }) } });
  });
  const response = (await onRequest(context as never, next)) as Response;
  return { response, body: await response.text(), location: response.headers.get("Location"), cookies, locals, next };
}

test.each(PAGES)("starts only the reads of %s before Auth answers, and runs the page after it", async (path) => {
  const { promise, resolve: answer } = Promise.withResolvers<undefined>();
  authAnswer = promise;
  let sent = false;
  const pending = request(path, sessionCookie()).finally(() => (sent = true));

  await vi.waitFor(() => {
    expect(reads().length).toBeGreaterThan(0);
  });
  await settle();
  expect(sent).toBe(false);
  expect(names().filter((name) => name.startsWith("user"))).toEqual(["user:current"]);
  const early = reads().length;

  answer(undefined);
  const { body, next } = await pending;
  expect(body).toBe(PRIVATE_PAGE);
  expect(next).toHaveBeenCalledOnce();
  expect(reads()).toHaveLength(early);
  // PostgREST runs a GET request in a read-only transaction.
  expect(new Set(reads().map(({ method }) => method))).toEqual(new Set(["GET"]));
  expect(new Set(reads().map(({ name }) => name))).toEqual(new Set(["read:current"]));
});

test.each([
  ["/api/workouts/planned", "PUT"],
  ["/api/workouts/history", "GET"],
  ["/api/exercises/custom", "POST"],
  ["/api/account/ai-key", "POST"],
  ["/dashboard", "POST"],
  ["/dashboard", "HEAD"],
  ["/workouts/unknown", "GET"],
  ["/auth/signin", "GET"],
])("starts no read before Auth answers for %s %s", async (path, method) => {
  const { promise, resolve: answer } = Promise.withResolvers<undefined>();
  authAnswer = promise;
  const pending = request(path, sessionCookie(), method);
  await settle();
  expect(names()).toEqual(["user:current"]);
  answer(undefined);
  const { locals } = await pending;
  expect(locals.user?.email).toBe("verified@example.test");
  expect(locals.pageRead).toBeNull();
});

const FAILURES = (["bad_signature", "revoked", "error_500", "dropped"] as const).flatMap((auth) =>
  (["ok", "error_500", "dropped", "never"] as const).map((read) => [auth, read] as const),
);

test.each(FAILURES)("lets nothing escape when Auth answers %s and the reads answer %s", async (auth, read) => {
  authMode = auth;
  readMode = read;
  const output = (["log", "info", "warn", "error"] as const).map((level) =>
    vi.spyOn(globalThis.console, level).mockImplementation(() => undefined),
  );
  for (const path of PAGES) {
    calls = [];
    const { promise, resolve: answer } = Promise.withResolvers<undefined>();
    authAnswer = promise;
    const pending = request(path, sessionCookie());
    // The reads get time to finish before Auth rejects the session.
    await settle();
    expect(reads().length).toBeGreaterThan(0);
    answer(undefined);

    const { response, body, cookies, locals, next } = await pending;
    expect(response.status).toBe(302);
    expect([...response.headers]).toEqual([["location", "/auth/signin"]]);
    expect(body).toBe("");
    expect(next).not.toHaveBeenCalled();
    expect(locals.user).toBeNull();
    expect(locals.pageRead).toBeNull();
    // Only a session that Auth reports as ended is removed. An outage must not sign the user out.
    expect([...cookies]).toEqual(auth === "revoked" ? [[COOKIE, ""]] : []);
    expect(reads().every(({ method, signal }) => method === "GET" && signal?.aborted)).toBe(true);
    // No read starts after the rejection.
    const count = calls.length;
    await settle();
    expect(calls).toHaveLength(count);
  }
  // The Auth client itself logs a lost connection to the Auth server. Nothing may log a discarded read.
  const logged = output.flatMap((spy) => spy.mock.calls.flat().map(String));
  expect(logged.filter((line) => line !== "TypeError: connection lost")).toEqual([]);
  vi.restoreAllMocks();
});

test("sends nothing while Auth does not answer", async () => {
  authAnswer = new Promise(() => undefined);
  const sent = vi.fn();
  void request("/workouts/new", sessionCookie()).then(sent, sent);
  await settle();
  await settle();
  expect(reads().length).toBeGreaterThan(0);
  expect(sent).not.toHaveBeenCalled();
});

test("drops the early reads and reads again when Auth confirms another user than the token names", async () => {
  authMode = "other_user";
  const { locals } = await request("/dashboard", sessionCookie());
  expect(locals.pageRead).toBeNull();
  expect(locals.user?.id).toBe("00000000-0000-4000-8000-000000000009");
  // The page reads the plan, the catalogue, and the recovery. The first set is for the wrong user.
  expect(reads().map(({ signal }) => signal?.aborted ?? false)).toEqual([true, true, true, false, false, false]);
});

test("waits for a token refresh, then uses only the new token and sends the new cookies", async () => {
  // The Supabase client also refreshes a token in its last 90 seconds.
  for (const expiresIn of [-10, 60]) {
    calls = [];
    const { promise, resolve: answer } = Promise.withResolvers<undefined>();
    refreshAnswer = promise;
    const pending = request("/workouts/new", sessionCookie(session("current", expiresIn)));
    await settle();
    expect(names()).toEqual(["refresh"]);
    answer(undefined);
    const { body, cookies } = await pending;
    expect(body).toBe(PRIVATE_PAGE);
    expect(names().filter((name) => name === "refresh")).toHaveLength(1);
    expect(new Set(names().slice(1))).toEqual(new Set(["user:refreshed", "read:refreshed"]));
    expect(cookies.get(COOKIE)).toContain("base64-");
  }
});

test("starts no read when the refresh fails", async () => {
  refreshFails = true;
  const { location, cookies, next } = await request("/dashboard", sessionCookie(session("current", -10)));
  expect(location).toBe("/auth/signin");
  expect(next).not.toHaveBeenCalled();
  expect(names()).toEqual(["refresh"]);
  expect(cookies.get(COOKIE)).toBe("");
});

test("the early client cannot write, use the session, or continue after a cancel", async () => {
  const controller = new AbortController();
  const client = createEarlyReadClient(TOKENS.current, controller.signal);
  if (!client) throw new Error("no client");

  await client.from("workouts").delete().eq("id", USER_ID);
  await client.from("ai_provider_keys").upsert({} as never);
  await client.rpc("get_exercise_completion_profile");
  expect(calls).toEqual([]);
  expect(() => client.auth.getSession()).toThrow();

  await client.from("workouts").select("id");
  expect(names()).toEqual(["read:current"]);
  controller.abort();
  expect((await client.from("workouts").select("id")).error).not.toBeNull();
});

test("opens at most 6 connections, and a lower limit changes only the time", async () => {
  // Cloudflare Workers lets 6 connections wait for response headers. It queues the next ones.
  const run = async (path: string, limit: number) => {
    let open = 0;
    let peak = 0;
    const queue: (() => void)[] = [];
    vi.stubGlobal("fetch", (async (input, init) => {
      while (open >= limit) await new Promise<void>((resolve) => queue.push(resolve));
      peak = Math.max(peak, ++open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      try {
        return await fakeSupabase(input, init);
      } finally {
        open--;
        queue.shift()?.();
      }
    }) satisfies typeof fetch);
    const { response, body } = await request(path, sessionCookie());
    return { peak, result: [response.status, response.headers.get("X-Page"), body] };
  };
  const peaks: Record<string, number> = {};
  for (const path of PAGES) {
    const unlimited = await run(path, Infinity);
    peaks[path] = unlimited.peak;
    for (const limit of [6, 5, 1]) {
      const limited = await run(path, limit);
      expect(limited.peak).toBeLessThanOrEqual(limit);
      expect(limited.result).toEqual(unlimited.result);
    }
  }
  expect(peaks).toEqual({
    "/dashboard": 4,
    "/account": 2,
    "/workouts/new": 6,
    "/workouts/edit": 4,
    "/history": 3,
    "/history?muscle=chest": 3,
  });
});

test("lets the JSON routes answer a request without a session", async () => {
  for (const pathname of ["/api/workouts/planned", "/api/exercises/custom"]) {
    const { body, location } = await request(pathname, "", "POST");
    expect(location).toBeNull();
    expect(body).toBe("no user");
  }
});

test("does not check the session on routes that do not use the user", async () => {
  for (const pathname of ["/", "/missing-page", "/dashboards"]) {
    const { locals } = await request(pathname, sessionCookie());
    expect(locals.user).toBeNull();
  }
  // A new Supabase client refreshes an expired session in the background. A page that does not wait for this would
  // lose the new cookies.
  const { cookies } = await request("/", sessionCookie(session("current", -10)));
  await settle();
  expect(cookies.size).toBe(0);
  expect(calls).toEqual([]);
});

test("sends a signed-in user from the sign-in page to the dashboard", async () => {
  expect((await request("/auth/signin", sessionCookie())).location).toBe("/dashboard");
  expect((await request("/auth/signin")).body).toBe("no user");
});

test("blocks a request without a usable session", async () => {
  expect((await request("/dashboard")).location).toBe("/auth/signin");
  expect(calls).toEqual([]);

  authMode = "bad_signature";
  const damaged = { ...session("current", 3600), access_token: "not-a-jwt" };
  const { location, next } = await request("/dashboard", sessionCookie(damaged));
  expect(location).toBe("/auth/signin");
  expect(next).not.toHaveBeenCalled();
  expect(names()).toEqual(["user:unknown"]);
});

test("takes the language of the account before the device cookie, with no extra Auth call", async () => {
  userMetadata = { language: "pl" };
  const cookie = `${sessionCookie()}; ptp-language=en`;
  expect((await request("/account", cookie, "GET", { acceptLanguage: "en" })).locals.locale).toBe("pl");
  expect(names().filter((name) => name.startsWith("user"))).toEqual(["user:current"]);
});

test("keeps the device cookie equal to the account language", async () => {
  userMetadata = { language: "pl" };
  expect((await request("/account", `${sessionCookie()}; ptp-language=en`)).cookies.get("ptp-language")).toBe("pl");
  expect((await request("/account", sessionCookie())).cookies.get("ptp-language")).toBe("pl");
  expect((await request("/account", `${sessionCookie()}; ptp-language=pl`)).cookies.has("ptp-language")).toBe(false);
  userMetadata = {};
  expect((await request("/account", `${sessionCookie()}; ptp-language=en`)).cookies.has("ptp-language")).toBe(false);
});

test("ignores an invalid account language", async () => {
  userMetadata = { language: "<script>" };
  expect((await request("/account", `${sessionCookie()}; ptp-language=pl`)).locals.locale).toBe("pl");
  expect((await request("/account", sessionCookie(), "GET", { acceptLanguage: "pl" })).locals.locale).toBe("pl");
  expect((await request("/account", sessionCookie())).locals.locale).toBe("en");
});

test("accepts a user without metadata", async () => {
  userMetadata = null;
  expect((await request("/account", `${sessionCookie()}; ptp-language=pl`)).locals.locale).toBe("pl");
});

test("takes the cookie and then the browser language without a user", async () => {
  expect((await request("/", "ptp-language=pl", "GET", { acceptLanguage: "en" })).locals.locale).toBe("pl");
  expect((await request("/auth/signin", "", "GET", { acceptLanguage: "pl-PL" })).locals.locale).toBe("pl");
  expect(calls).toEqual([]);
});

test("reads no cookie or header for a static page", async () => {
  const { locals } = await request("/", "ptp-language=pl", "GET", { acceptLanguage: "pl", isPrerendered: true });
  expect(locals.locale).toBe("en");
});
