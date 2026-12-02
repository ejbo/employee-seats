/**
 * Request-bound i18n for server components, `generateMetadata` and route handlers.
 * The locale comes from the `seats-locale` cookie, else Accept-Language (see ./config).
 */
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, resolveLocale, type Locale } from "./config";
import { createTranslator, type At, type Dictionary, type Messages, type Namespace, type Translator } from "./core";
import { createFormat, type Format } from "./format";
import { zh } from "./messages/zh";
import { en } from "./messages/en";

const DICTIONARIES: Record<Locale, Dictionary> = { zh, en };

/** The whole dictionary of one locale (the root layout hands it to the client provider). */
export function messagesFor(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** This request's locale (memoized per request). */
export const getLocale = cache(async (): Promise<Locale> => {
  const [jar, hdrs] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(LOCALE_COOKIE)?.value, hdrs.get("accept-language"));
});

export async function getT(): Promise<Translator<Messages>>;
export async function getT<N extends Namespace>(ns: N): Promise<Translator<At<Messages, N>>>;
export async function getT(ns?: string): Promise<Translator<unknown>> {
  const locale = await getLocale();
  return createTranslator(locale, messagesFor(locale), ns);
}

export async function getFormat(): Promise<Format> {
  return createFormat(await getLocale());
}
