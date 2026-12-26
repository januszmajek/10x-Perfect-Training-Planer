import assert from "node:assert/strict";
import test from "node:test";
import type { APIContext } from "astro";
import { onRequest, PREFETCH_HEADER } from "./page-cache.ts";

async function request({
  method = "GET",
  prefetch = false,
  toast = false,
  response = new Response("page"),
}: { method?: string; prefetch?: boolean; toast?: boolean; response?: Response } = {}) {
  const url = new URL("https://app.test/dashboard");
  const setCookies: string[] = [];
  let rendered = false;
  const context = {
    request: new Request(url, { method, headers: prefetch ? { [PREFETCH_HEADER]: "1" } : {} }),
    url,
    cookies: { has: () => toast, set: (name: string) => setCookies.push(name) },
  } as unknown as APIContext;
  const result = await onRequest(context, () => {
    rendered = true;
    return Promise.resolve(response);
  });
  assert.ok(result instanceof Response);
  return { result, rendered, setCookies };
}

void test("browsers can reuse a page on Back only with the same cookies", async () => {
  const { result, setCookies } = await request();
  assert.equal(result.headers.get("Cache-Control"), "private, no-cache");
  assert.equal(result.headers.get("Vary"), "Cookie");
  assert.deepEqual(setCookies, []);
});

void test("a stricter cache rule of a page stays", async () => {
  const response = new Response("sign in", { headers: { "Cache-Control": "no-store" } });
  const { result } = await request({ response });
  assert.equal(result.headers.get("Cache-Control"), "no-store");
});

void test("every write makes older pages invalid, also when it reports a failure", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const { setCookies } = await request({ method, response: new Response(null, { status: 500 }) });
    assert.deepEqual(setCookies, ["ptp-revision"]);
  }
});

void test("a prefetch never renders a page that would consume a toast message", async () => {
  const waiting = await request({ prefetch: true, toast: true });
  assert.equal(waiting.result.status, 204);
  assert.equal(waiting.rendered, false);
  assert.equal((await request({ prefetch: true })).rendered, true);
  assert.equal((await request({ toast: true })).rendered, true);
});
