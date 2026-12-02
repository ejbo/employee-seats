/**
 * Locales, the locale cookie and Accept-Language negotiation. Shared by server and client (no dependencies).
 * No URL prefixes: the locale lives in a cookie; without one, the browser's Accept-Language decides.
 */

export const LOCALES = ["zh", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "zh";

/** Set by the 中 / EN switch (client side); read by the root layout and `getLocale()`. */
export const LOCALE_COOKIE = "seats-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language in its own script, for the 中 / EN switch (never translated). */
export const LOCALE_SHORT_NAMES: Record<Locale, string> = { zh: "中", en: "EN" };

export function isLocale(v: unknown): v is Locale {
  return v === "zh" || v === "en";
}

/** `<html lang>` value. */
export function htmlLang(locale: Locale): string {
  return locale === "zh" ? "zh-CN" : "en";
}

/** BCP 47 tag handed to `Intl.*`. */
export function intlLocale(locale: Locale): string {
  return locale === "zh" ? "zh-CN" : "en-US";
}

/**
 * First visit (no cookie): the most preferred language we support wins — `en*` → English, `zh*` → Chinese;
 * nothing we support (or no header) → Chinese. Ties keep header order; `q=0` means "not acceptable".
 */
export function negotiateLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const prefs = acceptLanguage
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const q = qParam ? Number(qParam.slice(2)) : 1;
      return { lang: tag.trim().toLowerCase().split("-")[0], q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((p) => p.lang && p.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const p of prefs) {
    if (p.lang === "en") return "en";
    if (p.lang === "zh") return "zh";
  }
  return DEFAULT_LOCALE;
}

/** The cookie wins when it holds a supported locale; otherwise negotiate. */
export function resolveLocale(cookieValue: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  return isLocale(cookieValue) ? cookieValue : negotiateLocale(acceptLanguage);
}
