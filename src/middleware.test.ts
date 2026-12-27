// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { onRequest } from "@/middleware";

// The real Supabase client runs here. Only the network and the server secrets are fake.
vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "publishable-key" }));

const USER_ID = "00000000-0000-4000-8000-000000000001";
const COOKIE = "sb-supabase-auth-token";

type AuthMode = "ok" | "bad_signature" | "revoked" | "error_500" | "dropped";

let authMode: AuthMode;
let calls: string[];

function base64Url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function accessToken(name: string, subject = USER_ID): string {
  return `${base64Url({ alg: "HS256", typ: "JWT" })}.${base64Url({ sub: subject, name })}.c2lnbmF0dXJl`;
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

function sessionCookie(value: unknown): string {
  return `${COOKIE}=base64-${base64Url(value)}`;
}

const fakeSupabase: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const headers = new Headers(init?.headers);
  if (url.pathname === "/auth/v1/token") {
    calls.push("refresh");
    return Response.json(session("refreshed", 3600));
  }
  if (url.pathname === "/auth/v1/user") {
    calls.push(`user:${tokenName(headers)}`);
    await Promise.resolve();
    if (authMode === "dropped") throw new TypeError("connection lost");
    if (authMode === "error_500") return Response.json({ message: "unavailable" }, { status: 500 });
    if (authMode === "bad_signature") return Response.json({ error_code: "bad_jwt" }, { status: 403 });
    if (authMode === "revoked") return Response.json({ error_code: "session_not_found" }, { status: 403 });
    return Response.json({ id: USER_ID, email: "verified@example.test" });
  }
  calls.push(`read:${tokenName(headers)}`);
  return Response.json([]);
};

beforeEach(() => {
  authMode = "ok";
  calls = [];
  vi.stubGlobal("fetch", fakeSupabase);
});

async function request(pathname: string, cookie = "", method = "GET") {
  const url = new URL(pathname, "http://app.test");
  const cookies = new Map<string, string>();
  const locals = {} as App.Locals;
  const context = {
    request: new Request(url, { method, headers: { Cookie: cookie } }),
    url,
    locals,
    cookies: { set: (name: string, value: string) => cookies.set(name, value) },
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  };
  // Stands in for a page that reads user data.
  const next = vi.fn(async () => {
    await locals.supabase?.from("workouts").select("id");
    return new Response("private page");
  });
  const response = (await onRequest(context as never, next)) as Response;
  return { response, body: await response.text(), location: response.headers.get("Location"), cookies, locals, next };
}

test("checks the session once and before any read", async () => {
  const { body, locals } = await request("/dashboard", sessionCookie(session("current", 3600)));
  expect(body).toBe("private page");
  expect(locals.user?.email).toBe("verified@example.test");
  expect(calls).toEqual(["user:current", "read:current"]);
});

test("does not check the session on routes that do not use the user", async () => {
  for (const pathname of ["/", "/missing-page", "/dashboards"]) {
    const { locals } = await request(pathname, sessionCookie(session("current", 3600)));
    expect(locals.user).toBeNull();
  }
  // A new Supabase client refreshes an expired session in the background. A page that does not wait for this would
  // lose the new cookies.
  const { cookies } = await request("/", sessionCookie(session("current", -10)));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(cookies.size).toBe(0);
  expect(calls).toEqual([]);
});

test("sends a signed-in user from the sign-in page to the dashboard", async () => {
  expect((await request("/auth/signin", sessionCookie(session("current", 3600)))).location).toBe("/dashboard");
  expect((await request("/auth/signin")).body).toBe("private page");
});

test("blocks a request without a session and makes no call", async () => {
  const { location, next } = await request("/dashboard");
  expect(location).toBe("/auth/signin");
  expect(next).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
});

test.each<AuthMode>(["bad_signature", "revoked", "error_500", "dropped"])(
  "reads no data and returns no page when the Auth result is %s",
  async (mode) => {
    authMode = mode;
    const cookie = sessionCookie(session("current", 3600));
    const { location, body, cookies, next } = await request("/dashboard", cookie);
    expect(location).toBe("/auth/signin");
    expect(body).toBe("");
    expect(next).not.toHaveBeenCalled();
    // Only a session that Auth reports as ended is removed. An outage must not sign the user out.
    expect(cookies.get(COOKIE)).toBe(mode === "revoked" ? "" : undefined);

    const api = await request("/api/workouts/planned", cookie, "PUT");
    expect(api.locals.user).toBeNull();
  },
);

test("refreshes an expired token once, then uses the new token for the check and the reads", async () => {
  const { body, cookies } = await request("/dashboard", sessionCookie(session("current", -10)));
  expect(body).toBe("private page");
  expect(calls).toEqual(["refresh", "user:refreshed", "read:refreshed"]);
  expect(cookies.get(COOKIE)).toContain("base64-");
});
