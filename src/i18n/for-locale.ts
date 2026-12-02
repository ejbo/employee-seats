/**
 * Server-side translators for a locale the caller already holds — no request scope needed (unlike `getT()`
 * in ./server, which reads `cookies()` / `headers()`). For library code that gets the locale handed in
 * (AI providers, the assistant, MCP), and for route helpers that only have the Request's headers.
 */
import "server-only";
import { DEFAULT_LOCALE, LOCALE_COOKIE, resolveLocale, type Locale } from "./config";
import { createTranslator, type At, type Messages, type Namespace, type Translator } from "./core";
import { zh } from "./messages/zh";
import { en } from "./messages/en";

/** The locale a request asked for, from its own headers: the `seats-locale` cookie, else Accept-Language (same answer as `getLocale()`). */
export function localeFromHeaders(headers: Pick<Headers, "get"> | null | undefined): Locale {
  const cookie = headers?.get("cookie") ?? "";
  const value = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${LOCALE_COOKIE}=`))
    ?.slice(LOCALE_COOKIE.length + 1);
  return resolveLocale(value, headers?.get("accept-language"));
}

export function translatorFor(locale?: Locale): Translator<Messages>;
export function translatorFor<N extends Namespace>(locale: Locale | undefined, ns: N): Translator<At<Messages, N>>;
/** A translator for a known locale (default: the default locale). */
export function translatorFor(locale: Locale = DEFAULT_LOCALE, ns?: string): Translator<unknown> {
  return createTranslator(locale, locale === "en" ? en : zh, ns);
}

/** Shorthand: the whole-dictionary translator for the locale a request's headers ask for. */
export function translatorForHeaders(headers: Pick<Headers, "get"> | null | undefined): Translator<Messages> {
  return translatorFor(localeFromHeaders(headers));
}
