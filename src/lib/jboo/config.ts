/**
 * Jboo integration settings, resolved from env (pure; unit-tested).
 *
 * Jboo is on only when both `JBOO_URL` and `JBOO_APP_ID` are set. Everything
 * Jboo-related (the SDK tag, frame-ancestors, the iframe-friendly cookies, the
 * two login methods, /.well-known/jboo-app.txt) hangs off this one value, so an
 * install without them behaves exactly as before.
 */
export interface JbooEnvInput {
  JBOO_URL?: string;
  JBOO_APP_ID?: string;
  JBOO_SECRET_KEY?: string;
}

export interface JbooConfig {
  /** The Jboo instance, no trailing slash. Equals the OIDC `issuer` and the launch tokens' `iss`. */
  url: string;
  /** Its origin, for `frame-ancestors` and postMessage checks. */
  origin: string;
  /** The app id: OIDC client id and launch tokens' `aud`. */
  appId: string;
  /** `jboo_sk_…`: makes Sign in with Jboo a confidential client. Absent ⇒ public client (PKCE only). */
  secretKey: string | null;
  /** The app SDK, major-version pinned. */
  sdkUrl: string;
}

/** `https://jboo.example.com/` → `https://jboo.example.com`; null when not an http(s) URL. */
export function normalizeJbooUrl(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.search || u.hash) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

export function resolveJbooConfig(e: JbooEnvInput): JbooConfig | null {
  const url = normalizeJbooUrl(e.JBOO_URL);
  const appId = e.JBOO_APP_ID?.trim();
  if (!url || !appId) return null;
  const secret = e.JBOO_SECRET_KEY?.trim();
  return {
    url,
    origin: new URL(url).origin,
    appId,
    secretKey: secret ? secret : null,
    sdkUrl: `${url}/sdk/v1/jboo-app.js`,
  };
}
