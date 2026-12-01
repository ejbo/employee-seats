/**
 * Response headers for Jboo framing (pure, import-free: src/proxy.ts uses it).
 *
 * Jboo's web version shows the app in an <iframe>; the desktop app uses a
 * top-level WebContentsView and needs nothing. `frame-ancestors` lets exactly
 * this app and the configured Jboo origin frame us. There is deliberately no
 * X-Frame-Options anywhere in the app: browsers that know frame-ancestors ignore
 * it, but an older one would apply it and refuse the frame.
 */

/** `frame-ancestors 'self' <jboo origin>`, or null when Jboo is not configured (no header at all, as before). */
export function frameAncestorsCsp(jbooUrl: string | null | undefined, appId: string | null | undefined): string | null {
  if (!jbooUrl?.trim() || !appId?.trim()) return null;
  let origin: string;
  try {
    const u = new URL(jbooUrl.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    origin = u.origin;
  } catch {
    return null;
  }
  return `frame-ancestors 'self' ${origin}`;
}
