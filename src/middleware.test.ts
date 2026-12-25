// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { loadForVerifiedUser, startSessionCheck } from "@/lib/request-session";
import { onRequest } from "@/middleware";

// The real Supabase client runs here. Only the network and the server secrets are fake.
vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "publishable-key" }));

const USER_ID = "00000000-0000-4000-8000-000000000001";
const COOKIE = "sb-supabase-auth-token";

type AuthMode = "ok" | "bad_signature" | "revoked" | "error_500" | "dropped";

let authMode: AuthMode;
let calls: string[];
let authAnswer: Promise<undefined>;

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
    await authAnswer;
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
  authAnswer = Promise.resolve(undefined);
  vi.stubGlobal("fetch", fakeSupabase);
});

type Page = (locals: App.Locals) => Promise<Response>;

const page: Page = async (locals) => {
  const loaded = await loadForVerifiedUser(locals, async (client) => await client.from("workouts").select("id"));
  return loaded ? new Response(`private page of ${loaded.user.email}`) : new Response("no user");
};

/** A page that forgets the check and sends what it reads. */
const carelessPage: Page = async (locals) => {
  await locals.supabase?.from("workouts").select("id");
  return new Response("private page");
};

const PRIVATE_PAGE = "private page of verified@example.test";

async function request(pathname: string, cookie = "", method = "GET", render = page) {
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
  const next = vi.fn(() => render(locals));
  const response = (await onRequest(context as never, next)) as Response;
  return { response, body: await response.text(), location: response.headers.get("Location"), cookies, locals, next };
}

test("checks the session once and starts the reads before Auth answers, but holds the page until then", async () => {
  const { promise, resolve: answer } = Promise.withResolvers<undefined>();
  authAnswer = promise;
  let sent = false;
  const pending = request("/dashboard", sessionCookie(session("current", 3600))).finally(() => (sent = true));

  await vi.waitFor(() => {
    expect(calls).toEqual(["user:current", "read:current"]);
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sent).toBe(false);

  answer(undefined);
  const { body, locals } = await pending;
  expect(body).toBe(PRIVATE_PAGE);
  expect(locals.user?.email).toBe("verified@example.test");
  expect(calls).toHaveLength(2);
});

test.each([
  ["/api/workouts/planned", "PUT"],
  ["/api/workouts/planned", "GET"],
  ["/api/account/ai-key", "POST"],
  ["/dashboard", "POST"],
])("waits for Auth before it runs %s %s", async (pathname, method) => {
  const { promise, resolve: answer } = Promise.withResolvers<undefined>();
  authAnswer = promise;
  const pending = request(pathname, sessionCookie(session("current", 3600)), method);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls).toEqual(["user:current"]);
  answer(undefined);
  expect((await pending).body).toBe(PRIVATE_PAGE);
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
  expect((await request("/auth/signin")).body).toBe("no user");
});

test("blocks a request without a session and makes no call", async () => {
  const { location, next } = await request("/dashboard");
  expect(location).toBe("/auth/signin");
  expect(next).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
});

test.each<AuthMode>(["bad_signature", "revoked", "error_500", "dropped"])(
  "returns no page and runs no write when the Auth result is %s",
  async (mode) => {
    authMode = mode;
    const cookie = sessionCookie(session("current", 3600));
    for (const render of [page, carelessPage]) {
      const { location, body } = await request("/dashboard", cookie, "GET", render);
      expect(location).toBe("/auth/signin");
      expect(body).toBe("");
    }
    const { cookies } = await request("/dashboard", cookie);
    // Only a session that Auth reports as ended is removed. An outage must not sign the user out.
    expect(cookies.get(COOKIE)).toBe(mode === "revoked" ? "" : undefined);

    const api = await request("/api/workouts/planned", cookie, "PUT");
    expect(api.locals.user).toBeNull();
    expect(api.body).toBe("no user");
  },
);

test("does not trust the user in the cookie or a token of another user", async () => {
  TOKENS.other = accessToken("other", "00000000-0000-4000-8000-000000000002");
  const { location, body } = await request("/dashboard", sessionCookie(session("other", 3600)));
  expect(location).toBe("/auth/signin");
  expect(body).toBe("");
});

test("sends damaged sessions to the sign-in page", async () => {
  const noJwt = { ...session("current", 3600), access_token: "not-a-jwt" };
  expect((await request("/dashboard", sessionCookie(noJwt))).location).toBe("/auth/signin");
  expect(calls).toEqual([]);

  const getUser = vi.fn(() => Promise.resolve({ data: { user: null } }));
  const auth = { getSession: () => Promise.reject(new Error("no refresh token")), getUser };
  expect(await startSessionCheck({ auth } as never)).toBeNull();
  expect(getUser).toHaveBeenCalledOnce();
});

test("does not wait for a slow read when Auth rejects the session, and hides its error", async () => {
  authMode = "revoked";
  const slowPage: Page = async (locals) => {
    const loaded = await loadForVerifiedUser(locals, () => new Promise<never>(() => undefined));
    return new Response(loaded ? "private page" : "no user");
  };
  const failingPage: Page = async (locals) => {
    const loaded = await loadForVerifiedUser(locals, () => Promise.reject(new Error("read failed")));
    return new Response(loaded ? "private page" : "no user");
  };
  for (const render of [slowPage, failingPage]) {
    const { location } = await request("/dashboard", sessionCookie(session("current", 3600)), "GET", render);
    expect(location).toBe("/auth/signin");
  }
});

test("refreshes an expired token once, then uses the new token for the check and the reads", async () => {
  const { body, cookies } = await request("/dashboard", sessionCookie(session("current", -10)));
  expect(body).toBe(PRIVATE_PAGE);
  expect(calls).toEqual(["refresh", "user:refreshed", "read:refreshed"]);
  expect(cookies.get(COOKIE)).toContain("base64-");
});
