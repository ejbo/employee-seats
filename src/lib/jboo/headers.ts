/**
 * Response headers for framing (pure, import-free: src/proxy.ts uses it).
 *
 * Jboo's web version shows the app in an <iframe>; the desktop app uses a
 * top-level WebContentsView and needs nothing. `frame-ancestors` lets exactly
 * this app, the configured Jboo origin and the FRAME_ANCESTORS origins frame us.
 * There is deliberately no X-Frame-Options anywhere in the app: browsers that
 * know frame-ancestors ignore it, but an older one would apply it and refuse
 * the frame.
 */

const ORIGIN_RE = /^https?:\/\/(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;

/**
 * FRAME_ANCESTORS → CSP sources: space- or comma-separated `http(s)://host[:port]`
 * origins (a leading `*.` wildcard label is allowed, as CSP allows it); a path or
 * trailing slash is dropped; anything else is ignored.
 */
export function parseFrameAncestors(raw: string | null | undefined): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").split(/[\s,]+/)) {
    const v = part.trim().toLowerCase();
    if (!v) continue;
    const m = /^(https?:\/\/[^/?#]+)/.exec(v);
    const origin = m?.[1];
    if (origin && ORIGIN_RE.test(origin) && !out.includes(origin)) out.push(origin);
  }
  return out;
}

function jbooOrigin(jbooUrl: string | null | undefined, appId: string | null | undefined): string | null {
  if (!jbooUrl?.trim() || !appId?.trim()) return null;
  try {
    const u = new URL(jbooUrl.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * `frame-ancestors 'self' <jboo origin> <FRAME_ANCESTORS…>`, or null when
 * neither Jboo nor FRAME_ANCESTORS is configured (no header at all, as before).
 */
export function frameAncestorsCsp(
  jbooUrl: string | null | undefined,
  appId: string | null | undefined,
  extra?: string | null,
): string | null {
  const sources = [jbooOrigin(jbooUrl, appId), ...parseFrameAncestors(extra)].filter((s): s is string => Boolean(s));
  const unique = sources.filter((s, i) => sources.indexOf(s) === i);
  return unique.length ? `frame-ancestors 'self' ${unique.join(" ")}` : null;
}
