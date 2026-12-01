import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { normalizeJbooUrl, resolveJbooConfig } from "@/lib/jboo/config";
import { frameAncestorsCsp } from "@/lib/jboo/headers";
import { buildAuthCookies, embeddableCookies } from "@/lib/auth/cookies";

describe("resolveJbooConfig", () => {
  it("is off unless both JBOO_URL and JBOO_APP_ID are set", () => {
    expect(resolveJbooConfig({})).toBeNull();
    expect(resolveJbooConfig({ JBOO_URL: "https://jboo.example.com" })).toBeNull();
    expect(resolveJbooConfig({ JBOO_APP_ID: "app_1" })).toBeNull();
    expect(resolveJbooConfig({ JBOO_URL: "not a url", JBOO_APP_ID: "app_1" })).toBeNull();
  });

  it("normalizes the address (issuer = no trailing slash) and derives the SDK and origin", () => {
    expect(resolveJbooConfig({ JBOO_URL: "https://jboo.example.com/", JBOO_APP_ID: " app_1 " })).toEqual({
      url: "https://jboo.example.com",
      origin: "https://jboo.example.com",
      appId: "app_1",
      secretKey: null,
      sdkUrl: "https://jboo.example.com/sdk/v1/jboo-app.js",
    });
    const sub = resolveJbooConfig({ JBOO_URL: "https://example.com/jboo//", JBOO_APP_ID: "a", JBOO_SECRET_KEY: "jboo_sk_x" });
    expect(sub).toMatchObject({ url: "https://example.com/jboo", origin: "https://example.com", secretKey: "jboo_sk_x" });
  });

  it("refuses odd addresses", () => {
    expect(normalizeJbooUrl("ftp://jboo.example.com")).toBeNull();
    expect(normalizeJbooUrl("https://jboo.example.com/?x=1")).toBeNull();
    expect(normalizeJbooUrl("https://user:pw@jboo.example.com")).toBeNull();
    expect(normalizeJbooUrl("http://localhost:5426")).toBe("http://localhost:5426");
  });
});

describe("frame-ancestors", () => {
  it("lets only this app and the Jboo origin frame it, when Jboo is configured", () => {
    expect(frameAncestorsCsp("https://jboo.example.com/some/path", "app_1")).toBe("frame-ancestors 'self' https://jboo.example.com");
    expect(frameAncestorsCsp("http://localhost:5426", "app_1")).toBe("frame-ancestors 'self' http://localhost:5426");
  });

  it("sends no header at all without Jboo", () => {
    expect(frameAncestorsCsp(undefined, undefined)).toBeNull();
    expect(frameAncestorsCsp("https://jboo.example.com", "")).toBeNull();
    expect(frameAncestorsCsp("", "app_1")).toBeNull();
    expect(frameAncestorsCsp("javascript:alert(1)", "app_1")).toBeNull();
  });
});

describe("proxy: Content-Security-Policy on pages", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function headersFor(env: Record<string, string>) {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    vi.resetModules();
    const { proxy } = await import("@/proxy");
    const res = proxy(new NextRequest("http://localhost:3000/offices/x?y=1"));
    return res.headers;
  }

  it("adds frame-ancestors when Jboo is on", async () => {
    const h = await headersFor({ JBOO_URL: "https://jboo.example.com", JBOO_APP_ID: "app_1" });
    expect(h.get("content-security-policy")).toBe("frame-ancestors 'self' https://jboo.example.com");
    expect(h.get("x-frame-options")).toBeNull();
  });

  it("adds nothing when Jboo is off", async () => {
    const h = await headersFor({ JBOO_URL: "", JBOO_APP_ID: "" });
    expect(h.get("content-security-policy")).toBeNull();
    expect(h.get("x-frame-options")).toBeNull();
  });
});

describe("auth cookies with Jboo", () => {
  it("are unchanged without Jboo (no SameSite/Partitioned overrides, seats.* names)", () => {
    const c = buildAuthCookies({ basePath: "/seats", secure: true });
    expect(c.sessionToken).toEqual({ name: "__Secure-seats.session-token", options: { path: "/seats" } });
    expect(c.csrfToken.options).toEqual({ path: "/seats/api/auth" });
  });

  it("survive a cross-site iframe when Jboo frames the app: SameSite=None; Secure; Partitioned, own names", () => {
    const c = buildAuthCookies({ basePath: "/seats", secure: true, embeddable: true });
    expect(c.sessionToken).toEqual({
      name: "__Secure-seats-p.session-token",
      options: { path: "/seats", sameSite: "none", secure: true, partitioned: true },
    });
    for (const def of Object.values(c)) {
      expect(def.options).toMatchObject({ sameSite: "none", secure: true, partitioned: true });
      expect(def.name.startsWith("__Secure-seats-p.")).toBe(true);
    }
    // Paths keep the subpath scoping.
    expect(c.state.options.path).toBe("/seats/api/auth");
    // The chunk reader's prefix rule still holds.
    for (const def of [c.callbackUrl, c.csrfToken, c.state, c.pkceCodeVerifier, c.nonce]) {
      expect(def.name.startsWith(c.sessionToken.name)).toBe(false);
    }
  });

  it("root http deploy (loopback dev): names without __Secure-, attributes still set", () => {
    const c = buildAuthCookies({ basePath: "", secure: false, embeddable: true });
    expect(c.sessionToken).toEqual({
      name: "seats-p.session-token",
      options: { path: "/", sameSite: "none", secure: true, partitioned: true },
    });
  });

  it("go iframe-friendly only with Jboo on and where Secure cookies can be set", () => {
    expect(embeddableCookies({ jboo: false, authUrl: "https://seats.example.com" })).toBe(false);
    expect(embeddableCookies({ jboo: true, authUrl: "https://seats.example.com" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "https://www.example.com/seats/api/auth" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "http://localhost:3225" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "http://seats.localhost:3225" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "http://127.0.0.1:3225" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "http://[::1]:3225" })).toBe(true);
    expect(embeddableCookies({ jboo: true, authUrl: "http://10.0.0.5:3000" })).toBe(false);
    expect(embeddableCookies({ jboo: true, authUrl: "" })).toBe(false);
    expect(embeddableCookies({ jboo: true, authUrl: "garbage" })).toBe(false);
  });
});
