/**
 * Locale-aware number / date formatting (`useFormat()` on the client, `getFormat()` on the server).
 * Dates are formatted in the runtime's time zone: format them in client components (the viewer's zone),
 * or pass `timeZone` when a server component must render one.
 */
import { intlLocale, type Locale } from "./config";

type DateInput = Date | string | number;

const toDate = (d: DateInput) => (d instanceof Date ? d : new Date(d));

export interface Format {
  readonly locale: Locale;
  /** 1234.5 → "1,234.5" */
  number(n: number, opts?: Intl.NumberFormatOptions): string;
  /** 0.42 → "42%" */
  percent(ratio: number, opts?: Intl.NumberFormatOptions): string;
  /** "2026年12月2日" / "Dec 2, 2026" */
  date(d: DateInput, opts?: Intl.DateTimeFormatOptions): string;
  /** "2026年12月2日 14:03" / "Dec 2, 2026, 2:03 PM" */
  dateTime(d: DateInput, opts?: Intl.DateTimeFormatOptions): string;
  /** "14:03" / "2:03 PM" */
  time(d: DateInput, opts?: Intl.DateTimeFormatOptions): string;
  /** "3 分钟前" / "3 minutes ago" (relative to `now`, default the current time) */
  relative(d: DateInput, now?: DateInput): string;
  /** ["A", "B", "C"] → "A、B和C" / "A, B, and C" */
  list(items: string[], type?: Intl.ListFormatType): string;
}

const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Infinity],
];

export function createFormat(locale: Locale): Format {
  const tag = intlLocale(locale);
  return {
    locale,
    number: (n, opts) => new Intl.NumberFormat(tag, opts).format(n),
    percent: (ratio, opts) => new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0, ...opts }).format(ratio),
    date: (d, opts = { dateStyle: "medium" }) => new Intl.DateTimeFormat(tag, opts).format(toDate(d)),
    dateTime: (d, opts = { dateStyle: "medium", timeStyle: "short" }) => new Intl.DateTimeFormat(tag, opts).format(toDate(d)),
    time: (d, opts = { timeStyle: "short" }) => new Intl.DateTimeFormat(tag, opts).format(toDate(d)),
    relative: (d, now = Date.now()) => {
      let value = (toDate(d).getTime() - toDate(now).getTime()) / 1000;
      const rtf = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
      for (const [unit, size] of RELATIVE_STEPS) {
        if (Math.abs(value) < size) return rtf.format(Math.round(value), unit);
        value /= size;
      }
      return rtf.format(Math.round(value), "year");
    },
    list: (items, type = "conjunction") => new Intl.ListFormat(tag, { type }).format(items),
  };
}
