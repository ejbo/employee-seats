"use client";

/**
 * Client side of i18n: the root layout renders `<I18nProvider locale messages>` with the active locale's
 * dictionary only; components read it with `useT(ns?)` / `useFormat()` / `useLocale()`.
 * `useSetLocale()` writes the cookie and refreshes the server components in place (URL and client state stay).
 */
import { createContext, useCallback, useContext, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { htmlLang, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from "./config";
import { createTranslator, type At, type Dictionary, type Messages, type Namespace, type Translator } from "./core";
import { createFormat, type Format } from "./format";

interface I18nValue {
  locale: Locale;
  messages: Dictionary;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Dictionary; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(): I18nValue {
  const v = useContext(I18nContext);
  if (!v) throw new Error("i18n hooks must be used inside <I18nProvider> (rendered by the root layout)");
  return v;
}

export function useLocale(): Locale {
  return useI18n().locale;
}

export function useT(): Translator<Messages>;
export function useT<N extends Namespace>(ns: N): Translator<At<Messages, N>>;
export function useT(ns?: string): Translator<unknown> {
  const { locale, messages } = useI18n();
  return useMemo(() => createTranslator(locale, messages, ns), [locale, messages, ns]);
}

export function useFormat(): Format {
  const { locale } = useI18n();
  return useMemo(() => createFormat(locale), [locale]);
}

/** Remember the choice for a year, scoped to the app (its basePath when deployed under a subpath). */
export function writeLocaleCookie(locale: Locale): void {
  const path = process.env.NEXT_PUBLIC_BASE_PATH || "/";
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=${path}; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax${secure}`;
}

/** Switch language: cookie + `<html lang>` now, then re-render the server components and revalidate SWR caches. */
export function useSetLocale(): { setLocale: (locale: Locale) => void; pending: boolean } {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [pending, startTransition] = useTransition();
  const setLocale = useCallback(
    (locale: Locale) => {
      writeLocaleCookie(locale);
      document.documentElement.lang = htmlLang(locale);
      void mutate(() => true);
      startTransition(() => router.refresh());
    },
    [mutate, router],
  );
  return { setLocale, pending };
}
