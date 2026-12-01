/**
 * Who a Jboo launch token is for, asked of Jboo itself (pure apart from the
 * injected fetch; unit-tested).
 *
 * Inside Jboo the page gets a launch token from the SDK and posts it to our
 * `jboo-launch` login method, which calls
 *
 *   GET {JBOO}/api/platform/v1/apps/{APP_ID}/me   Authorization: Bearer <token>
 *
 * Why this rather than checking the JWT locally against Jboo's JWKS: this call
 * happens once per sign-in (the Auth.js session takes over afterwards), so its
 * latency does not matter, and in exchange Jboo makes every check itself —
 * signature, `typ`, `iss`, expiry, and `aud` (the path names the app, a token for
 * another app is refused with 403 wrong_app) — plus whether the person still
 * exists. No key-rotation cache or crypto to get wrong, and nothing to configure
 * beyond JBOO_URL + JBOO_APP_ID. Answers are kept until the token's `expires_at`,
 * as APPS.md asks, so a page that retries does not ask twice.
 */

/** What `/me` answers, trimmed to what we use. */
export interface JbooMe {
  /** Pairwise, stable within this app; the same `sub` as Sign in with Jboo. */
  sub: string;
  name: string | null;
  picture: string | null;
  /** `owned` | `free` | `developer` (launch tokens); `none` = may open nothing. */
  ent: string;
  /** Unix seconds. */
  expiresAt: number;
}

export type LaunchTokenRefusal =
  /** Not shaped like a JWT: never sent to Jboo. */
  | "malformed"
  /** Jboo: 401 invalid_token (bad signature, revoked, unknown person…). */
  | "invalid_token"
  /** Jboo: 403 wrong_app — a token made for another app. */
  | "wrong_app"
  /** `exp` / `expires_at` already passed. */
  | "expired"
  /** A Sign in with Jboo access token, not a launch token. */
  | "not_launch"
  /** A widget token on someone else's profile: it names the profile's owner, not the viewer. */
  | "read_only"
  /** `ent: none`. */
  | "no_access"
  /** Network error, timeout, 5xx or an answer we cannot read. */
  | "unreachable";

export type LaunchTokenResult = { ok: true; me: JbooMe } | { ok: false; reason: LaunchTokenRefusal };

export interface LaunchTokenExchangerOptions {
  jbooUrl: string;
  appId: string;
  fetch?: typeof fetch;
  now?: () => number;
  /** Most answers kept at once (default 2000). */
  cacheSize?: number;
  timeoutMs?: number;
}

const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 8192;

/** The unverified payload of a JWT, or null. Only ever used to refuse early, never to trust. */
export function peekJwtClaims(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function createLaunchTokenExchanger(opts: LaunchTokenExchangerOptions) {
  const base = opts.jbooUrl.replace(/\/+$/, "");
  const endpoint = `${base}/api/platform/v1/apps/${encodeURIComponent(opts.appId)}/me`;
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const cacheSize = opts.cacheSize ?? 2000;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const kept = new Map<string, JbooMe>();

  function remember(token: string, me: JbooMe) {
    if (kept.size >= cacheSize) {
      // Drop expired answers first, then the oldest.
      const t = now();
      for (const [k, v] of kept) if (v.expiresAt * 1000 <= t) kept.delete(k);
      while (kept.size >= cacheSize) kept.delete(kept.keys().next().value as string);
    }
    kept.set(token, me);
  }

  return async function exchange(token: unknown): Promise<LaunchTokenResult> {
    if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH || !JWT_RE.test(token)) {
      return { ok: false, reason: "malformed" };
    }
    const t = now();
    const cached = kept.get(token);
    if (cached) {
      if (cached.expiresAt * 1000 > t) return { ok: true, me: cached };
      kept.delete(token);
      return { ok: false, reason: "expired" };
    }
    const peek = peekJwtClaims(token);
    if (!peek) return { ok: false, reason: "malformed" };
    if (typeof peek.exp === "number" && peek.exp * 1000 <= t) return { ok: false, reason: "expired" };

    let res: Response;
    try {
      res = await doFetch(endpoint, {
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return { ok: false, reason: "unreachable" };
    }
    let body: Record<string, unknown> | null = null;
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }
    if (res.status === 401) return { ok: false, reason: "invalid_token" };
    if (res.status === 403) return { ok: false, reason: body?.code === "wrong_app" ? "wrong_app" : "invalid_token" };
    if (!res.ok || !body) {
      const refused = res.status >= 400 && res.status < 500 && res.status !== 429;
      return { ok: false, reason: refused ? "invalid_token" : "unreachable" };
    }

    const sub = str(body.sub);
    const expiresAt = typeof body.expires_at === "number" ? body.expires_at : null;
    if (!sub || expiresAt === null) return { ok: false, reason: "unreachable" };
    if (body.via !== "launch") return { ok: false, reason: "not_launch" };
    if (body.read_only === true) return { ok: false, reason: "read_only" };
    const ent = str(body.ent) ?? "none";
    if (ent === "none") return { ok: false, reason: "no_access" };
    if (expiresAt * 1000 <= now()) return { ok: false, reason: "expired" };

    const me: JbooMe = { sub, name: str(body.name), picture: str(body.picture), ent, expiresAt };
    remember(token, me);
    return { ok: true, me };
  };
}

export type LaunchTokenExchanger = ReturnType<typeof createLaunchTokenExchanger>;
