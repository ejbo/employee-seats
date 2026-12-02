/**
 * Translator core, shared by server (`./server`) and client (`./client`). Never imports a dictionary:
 * the caller hands in the active locale's messages, so the browser only ever receives one locale.
 *
 * Messages: `{name}` placeholders (numbers are formatted for the locale; pass a string to keep it verbatim),
 * `<tag>…</tag>` spans for `t.rich`, and plural objects (`{ one, other }`, optional `zero` = exactly 0) chosen
 * by the `count` param with `Intl.PluralRules`. Chinese never needs plural objects; English may use them.
 */
import { createElement, Fragment, type ReactNode } from "react";
import { ApiClientError } from "@/lib/api-client";
import { intlLocale, type Locale } from "./config";
import type { Messages } from "./messages/zh";

export type { Messages };

// ── Types ────────────────────────────────────────────────────────────────────

export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";
export type Plural = Partial<Record<PluralCategory, string>> & { other: string };
export type Message = string | Plural;

/** A dictionary for another language: exactly the Chinese keys (missing / extra keys fail typecheck); a leaf may be a plural. */
export type Translation<T> = { -readonly [K in keyof T]: T[K] extends string ? Message : Translation<T[K]> };
/** One locale's whole dictionary as the runtime sees it (Chinese satisfies it too). */
export type Dictionary = Translation<Messages>;

type Join<P extends string, K extends string> = P extends "" ? K : `${P}.${K}`;
/** Every leaf key under T, dotted. */
export type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? Join<P, K> : Leaves<T[K], Join<P, K>>;
}[keyof T & string];
/** Every non-leaf path under T (valid `useT(ns)` / `getT(ns)` arguments). */
export type Branches<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? never : Join<P, K> | Branches<T[K], Join<P, K>>;
}[keyof T & string];
/** The node at a dotted path. */
export type At<T, P extends string> = P extends `${infer H}.${infer R}`
  ? H extends keyof T
    ? At<T[H], R>
    : never
  : P extends keyof T
    ? T[P]
    : never;

export type Namespace = Branches<Messages>;
export type MessageKey = Leaves<Messages>;
/** The translator `useT(ns)` / `getT(ns)` return — for helpers that take one as a parameter. */
export type TranslatorFor<N extends Namespace> = Translator<At<Messages, N>>;

type ParamNames<S> = S extends `${string}{${infer P}}${infer R}` ? P | ParamNames<R> : never;
export type ParamValue = string | number;
type Params<S> = { [K in ParamNames<S>]: ParamValue } & { count?: number };
/** Params are required exactly when the Chinese message has `{placeholders}`; `count` is always allowed (English plurals). */
type Args<S> = [ParamNames<S>] extends [never] ? [params?: { count?: number }] : [params: Params<S>];

export type RichValue = ReactNode | ((chunks: ReactNode) => ReactNode);

export interface Translator<T = Messages> {
  /** `t("key")`, `t("key", { name })` — keys relative to the namespace the translator was made for. */
  <K extends Leaves<T>>(key: K, ...args: Args<At<T, K>>): string;
  /** Like `t`, but `{name}` may be a React node and `<b>…</b>` spans call `values.b(chunks)`. */
  rich<K extends Leaves<T>>(key: K, values: Record<string, RichValue>): ReactNode;
  /** A key only known at runtime (an API action / enum value); `undefined` when the dictionary has no such key. */
  maybe(key: string, params?: Record<string, ParamValue>): string | undefined;
  /**
   * User-facing text for a failed request: an `ApiClientError` (or a bare code string) → `errors.code.<code>`;
   * unknown codes → "<fallback> (<code>)"; anything else → the fallback (default `errors.fallback`).
   */
  error(err: unknown, fallback?: string): string;
  readonly locale: Locale;
}

// ── Runtime ──────────────────────────────────────────────────────────────────

const pluralRules = new Map<Locale, Intl.PluralRules>();
const numberFormats = new Map<Locale, Intl.NumberFormat>();

function rulesFor(locale: Locale): Intl.PluralRules {
  let r = pluralRules.get(locale);
  if (!r) pluralRules.set(locale, (r = new Intl.PluralRules(intlLocale(locale))));
  return r;
}

function numbersFor(locale: Locale): Intl.NumberFormat {
  let f = numberFormats.get(locale);
  if (!f) numberFormats.set(locale, (f = new Intl.NumberFormat(intlLocale(locale))));
  return f;
}

export function lookup(tree: unknown, path: string): unknown {
  let node = tree;
  for (const part of path.split(".")) {
    if (node !== null && typeof node === "object" && Object.prototype.hasOwnProperty.call(node, part)) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return node;
}

const PLURAL_CATEGORIES = new Set<string>(["zero", "one", "two", "few", "many", "other"]);

/** A plural message: only CLDR categories, `other` a string (an enum branch may have an `other` key too: `labels.roomType.other`). */
function isPlural(v: unknown): v is Plural {
  return v !== null && typeof v === "object" && typeof (v as Plural).other === "string" && Object.keys(v).every((k) => PLURAL_CATEGORIES.has(k));
}

/** The template for a message: a string as is, a plural object by `count`. */
export function pickTemplate(locale: Locale, msg: Message, count: unknown): string {
  if (typeof msg === "string") return msg;
  if (typeof count !== "number") return msg.other;
  if (count === 0 && msg.zero !== undefined) return msg.zero;
  return msg[rulesFor(locale).select(count) as PluralCategory] ?? msg.other;
}

function formatValue(locale: Locale, v: unknown): string {
  return typeof v === "number" ? numbersFor(locale).format(v) : String(v);
}

const PLACEHOLDER = /\{(\w+)\}/g;
const TAG = /<(\w+)>([\s\S]*?)<\/\1>/g;

/** Fill `{name}` placeholders; `<tag>…</tag>` spans keep only their text (use `t.rich` to render them). */
export function interpolate(locale: Locale, template: string, params?: Record<string, unknown>): string {
  return template
    .replace(TAG, (_m, _tag: string, inner: string) => inner)
    .replace(PLACEHOLDER, (m, name: string) => (params && name in params && params[name] !== undefined ? formatValue(locale, params[name]) : m));
}

function richParts(locale: Locale, template: string, values: Record<string, RichValue>): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /<(\w+)>([\s\S]*?)<\/\1>|\{(\w+)\}/g;
  let last = 0;
  for (let m = re.exec(template); m; m = re.exec(template)) {
    if (m.index > last) parts.push(template.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) {
      const inner = createElement(Fragment, null, ...richParts(locale, m[2], values));
      const v = values[m[1]];
      parts.push(typeof v === "function" ? v(inner) : inner);
    } else {
      const name = m[3];
      const v = values[name];
      if (v === undefined) parts.push(m[0]);
      else if (typeof v === "function") parts.push(v(name));
      else parts.push(typeof v === "number" ? numbersFor(locale).format(v) : v);
    }
  }
  if (last < template.length) parts.push(template.slice(last));
  return parts;
}

function warnMissing(key: string) {
  if (process.env.NODE_ENV !== "production") console.warn(`[i18n] missing message: ${key}`);
}

/**
 * A translator over `messages` (the whole dictionary of one locale), scoped to `ns` when given
 * (`createTranslator("en", en, "shell")("search.placeholder")`).
 */
export function createTranslator<T = Messages>(locale: Locale, messages: Dictionary, ns?: string): Translator<T> {
  const base = ns ? lookup(messages, ns) : messages;
  const full = (key: string) => (ns ? `${ns}.${key}` : key);

  const resolve = (key: string): Message | undefined => {
    const v = lookup(base, key);
    return typeof v === "string" || isPlural(v) ? v : undefined;
  };

  const t = (key: string, params?: Record<string, unknown>): string => {
    const msg = resolve(key);
    if (msg === undefined) {
      warnMissing(full(key));
      return full(key);
    }
    return interpolate(locale, pickTemplate(locale, msg, params?.count), params);
  };

  const rich = (key: string, values: Record<string, RichValue>): ReactNode => {
    const msg = resolve(key);
    if (msg === undefined) {
      warnMissing(full(key));
      return full(key);
    }
    return createElement(Fragment, null, ...richParts(locale, pickTemplate(locale, msg, values.count), values));
  };

  const maybe = (key: string, params?: Record<string, ParamValue>): string | undefined => {
    const msg = resolve(key);
    return msg === undefined ? undefined : interpolate(locale, pickTemplate(locale, msg, params?.count), params);
  };

  const error = (err: unknown, fallback?: string): string => {
    const generic = lookup(messages, "errors.fallback");
    const fb = fallback ?? (typeof generic === "string" ? generic : "Error");
    const code = typeof err === "string" ? err : err instanceof ApiClientError ? err.code : undefined;
    if (!code) return fb;
    const known = lookup(messages, `errors.code.${code}`);
    if (typeof known === "string") return known;
    const withCode = lookup(messages, "errors.withCode");
    return typeof withCode === "string" ? interpolate(locale, withCode, { message: fb, code }) : `${fb} (${code})`;
  };

  return Object.assign(t, { rich, maybe, error, locale }) as unknown as Translator<T>;
}
