import { describe, expect, it, vi } from "vitest";
import { createLaunchTokenExchanger, peekJwtClaims } from "@/lib/jboo/launch-token";

const JBOO = "https://jboo.example.com";
const APP = "app_123";
const NOW = 1_800_000_000_000; // ms
const nowSec = NOW / 1000;

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "RS256", typ: "jbo-launch+jwt", kid: "k1" })}.${b64(claims)}.c2lnbmF0dXJl`;
}

const TOKEN = jwt({ sub: "sub-alice", aud: APP, iss: JBOO, exp: nowSec + 600 });

function reply(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

const me = (over: Record<string, unknown> = {}) => ({
  sub: "sub-alice",
  name: "Alice",
  picture: null,
  ent: "owned",
  via: "launch",
  expires_at: nowSec + 600,
  scopes: ["openid"],
  ...over,
});

function exchanger(fetchImpl: ReturnType<typeof vi.fn>, now = () => NOW) {
  return createLaunchTokenExchanger({ jbooUrl: `${JBOO}/`, appId: APP, fetch: fetchImpl as unknown as typeof fetch, now });
}

describe("launch token exchange (GET /apps/{id}/me)", () => {
  it("accepts a token Jboo vouches for, asking the app-scoped endpoint with the bearer token", async () => {
    const f = reply(200, me());
    const result = await exchanger(f)(TOKEN);
    expect(result).toEqual({
      ok: true,
      me: { sub: "sub-alice", name: "Alice", picture: null, ent: "owned", expiresAt: nowSec + 600 },
    });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${JBOO}/api/platform/v1/apps/${APP}/me`);
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("accepts every entitlement of a free app (owned, free, developer)", async () => {
    for (const ent of ["owned", "free", "developer"]) {
      expect((await exchanger(reply(200, me({ ent })))(TOKEN)).ok).toBe(true);
    }
  });

  it("keeps the answer until expires_at, then refuses the token without asking again", async () => {
    let now = NOW;
    const f = reply(200, me());
    const exchange = exchanger(f, () => now);
    expect((await exchange(TOKEN)).ok).toBe(true);
    expect((await exchange(TOKEN)).ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    now = NOW + 601_000;
    expect(await exchange(TOKEN)).toEqual({ ok: false, reason: "expired" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("rejects what Jboo rejects: 401 invalid_token", async () => {
    const f = reply(401, { error: "That token is not valid", code: "invalid_token" });
    expect(await exchanger(f)(TOKEN)).toEqual({ ok: false, reason: "invalid_token" });
  });

  it("rejects a token made for another app: 403 wrong_app", async () => {
    const f = reply(403, { error: "That token was made for another app.", code: "wrong_app" });
    expect(await exchanger(f)(TOKEN)).toEqual({ ok: false, reason: "wrong_app" });
  });

  it("refuses an expired token before calling Jboo", async () => {
    const f = reply(200, me());
    const old = jwt({ sub: "sub-alice", aud: APP, iss: JBOO, exp: nowSec - 1 });
    expect(await exchanger(f)(old)).toEqual({ ok: false, reason: "expired" });
    expect(f).not.toHaveBeenCalled();
  });

  it("refuses an answer whose expires_at has passed", async () => {
    const f = reply(200, me({ expires_at: nowSec - 5 }));
    expect(await exchanger(f)(TOKEN)).toEqual({ ok: false, reason: "expired" });
  });

  it("never sends something that is not a JWT", async () => {
    const f = reply(200, me());
    for (const bad of ["", "abc", "a.b", "a.b.c.d", "a b.c.d", 42, null, undefined, "x".repeat(9000)]) {
      expect(await exchanger(f)(bad)).toEqual({ ok: false, reason: "malformed" });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("takes only launch tokens: not a Sign in with Jboo access token, not a read-only widget token", async () => {
    expect(await exchanger(reply(200, me({ via: "sign-in" })))(TOKEN)).toEqual({ ok: false, reason: "not_launch" });
    expect(await exchanger(reply(200, me({ read_only: true })))(TOKEN)).toEqual({ ok: false, reason: "read_only" });
    expect(await exchanger(reply(200, me({ ent: "none" })))(TOKEN)).toEqual({ ok: false, reason: "no_access" });
  });

  it("reports Jboo being down (network error, 5xx, 429, unreadable answer) as unreachable", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await exchanger(down)(TOKEN)).toEqual({ ok: false, reason: "unreachable" });
    expect(await exchanger(reply(502, { error: "bad gateway" }))(TOKEN)).toEqual({ ok: false, reason: "unreachable" });
    expect(await exchanger(reply(429, { code: "rate_limited" }))(TOKEN)).toEqual({ ok: false, reason: "unreachable" });
    expect(await exchanger(reply(200, { hello: "world" }))(TOKEN)).toEqual({ ok: false, reason: "unreachable" });
  });

  it("does not cache refusals", async () => {
    const f = reply(401, { code: "invalid_token" });
    const exchange = exchanger(f);
    await exchange(TOKEN);
    await exchange(TOKEN);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("peekJwtClaims", () => {
  it("reads the payload without trusting it", () => {
    expect(peekJwtClaims(TOKEN)).toMatchObject({ sub: "sub-alice", aud: APP });
    expect(peekJwtClaims("a.%%%.c")).toBeNull();
  });
});
