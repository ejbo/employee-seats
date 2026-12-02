import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiClientError } from "@/lib/api-client";
import { negotiateLocale, resolveLocale } from "@/i18n/config";
import { createTranslator, lookup, type Dictionary, type Translator } from "@/i18n/core";
import { createFormat } from "@/i18n/format";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";

type Tree = { [k: string]: unknown };

const CLDR = ["zero", "one", "two", "few", "many", "other"];

/** Every leaf path → value. */
function leaves(tree: Tree, prefix = "", out = new Map<string, unknown>()): Map<string, unknown> {
  for (const [k, v] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(path, v);
    // A plural has only CLDR categories; an enum branch may have an `other` key too (labels.roomType.other).
    else if (v && typeof v === "object" && typeof (v as { other?: unknown }).other === "string" && Object.keys(v).every((c) => CLDR.includes(c))) out.set(path, v);
    else if (v && typeof v === "object") leaves(v as Tree, path, out);
  }
  return out;
}

const placeholders = (s: string) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const tags = (s: string) => [...s.matchAll(/<(\w+)>/g)].map((m) => m[1]).sort();
const forms = (v: unknown): string[] => (typeof v === "string" ? [v] : Object.values(v as Record<string, string>));

describe("dictionaries: zh ↔ en parity", () => {
  const zhLeaves = leaves(zh as unknown as Tree);
  const enLeaves = leaves(en as unknown as Tree);

  it("have exactly the same keys", () => {
    const missing = [...zhLeaves.keys()].filter((k) => !enLeaves.has(k));
    const extra = [...enLeaves.keys()].filter((k) => !zhLeaves.has(k));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  it("Chinese leaves are plain strings, no key contains a dot", () => {
    for (const [k, v] of zhLeaves) {
      expect(typeof v, k).toBe("string");
      expect(k.split(".").every((part) => part.length > 0), k).toBe(true);
    }
  });

  it("English plurals use CLDR categories and always have `other`", () => {
    for (const [k, v] of enLeaves) {
      if (typeof v === "string") continue;
      const cats = Object.keys(v as object);
      expect(cats, k).toContain("other");
      for (const c of cats) expect(["zero", "one", "two", "few", "many", "other"], k).toContain(c);
    }
  });

  it("English never invents a placeholder or tag the Chinese message lacks (except {count})", () => {
    for (const [k, zv] of zhLeaves) {
      const allowed = placeholders(zv as string);
      allowed.add("count");
      for (const form of forms(enLeaves.get(k))) {
        for (const p of placeholders(form)) expect(allowed.has(p), `${k}: {${p}}`).toBe(true);
        expect(tags(form), k).toEqual(tags(zv as string));
      }
    }
  });

  it("English copy is actually English", () => {
    for (const [k, v] of enLeaves) for (const form of forms(v)) expect(/[一-鿿]/.test(form), `${k}: ${form}`).toBe(false);
  });
});

describe("translator", () => {
  const tZh = createTranslator("zh", zh);
  const tEn = createTranslator("en", en);

  it("looks up namespaced keys", () => {
    expect(tZh("common.save")).toBe("保存");
    expect(tEn("common.save")).toBe("Save");
    const shell = createTranslator<(typeof zh)["shell"]>("en", en, "shell");
    expect(shell("nav.overview")).toBe("Overview");
  });

  it("interpolates params and formats numbers for the locale", () => {
    expect(tZh("shell.search.seat", { code: "A12" })).toBe("座位 A12");
    expect(tEn("admin.users.roleSet", { name: "Ada", role: "Admin" })).toBe("Ada is now Admin");
    expect(tEn("admin.audit.total", { count: 12345 })).toBe("12,345 records");
  });

  it("leaves a placeholder alone when the param is missing", () => {
    const t = createTranslator("en", { ...en, common: { ...en.common, saved: "Saved {what}" } } as Dictionary);
    expect(t("common.saved")).toBe("Saved {what}");
  });

  it("picks English plural forms by count", () => {
    expect(tEn("common.officeCount", { count: 1 })).toBe("1 office");
    expect(tEn("common.officeCount", { count: 0 })).toBe("0 offices");
    expect(tEn("common.officeCount", { count: 3 })).toBe("3 offices");
    expect(tZh("common.officeCount", { count: 1 })).toBe("1 个办公室");
  });

  it("uses `zero` for exactly zero when given", () => {
    const dict = { ...en, common: { ...en.common, floorCount: { zero: "No floors", one: "{count} floor", other: "{count} floors" } } } as Dictionary;
    const t = createTranslator("en", dict);
    expect(t("common.floorCount", { count: 0 })).toBe("No floors");
    expect(t("common.floorCount", { count: 2 })).toBe("2 floors");
  });

  it("rich: React nodes for placeholders and <tag> spans", () => {
    const html = renderToStaticMarkup(createElement("p", null, tEn.rich("auth.login.errorHint", { code: createElement("code", null, "X1") })));
    expect(html).toBe("<p>Try again. If it keeps failing, give your admin the error code <code>X1</code>.</p>");
    const dict = { ...en, common: { ...en.common, saved: "Press <kbd>{key}</kbd> to save" } } as Dictionary;
    const t = createTranslator("en", dict);
    const tagged = renderToStaticMarkup(createElement("p", null, t.rich("common.saved", { key: "S", kbd: (c) => createElement("kbd", null, c) })));
    expect(tagged).toBe("<p>Press <kbd>S</kbd> to save</p>");
    // Plain t() keeps the text of a tagged span.
    expect(t("common.saved", { key: "S" } as never)).toBe("Press S to save");
  });

  it("maybe: runtime keys, undefined when absent", () => {
    const t = createTranslator<(typeof zh)["admin"]["audit"]>("en", en, "admin.audit");
    expect(t.maybe("action.seat.assign")).toBe("Seat");
    expect(t.maybe("action.nope.nope")).toBeUndefined();
    expect(t.maybe("action.seat")).toBeUndefined();
    expect(t.maybe("action.toString")).toBeUndefined();
  });

  it("error: API codes from the dictionary, unknown codes with the code, others → fallback", () => {
    expect(tEn.error(new ApiClientError(403, "forbidden", null))).toBe("You don't have permission to do that");
    expect(tZh.error(new ApiClientError(409, "seat_occupied", null), "保存失败")).toBe("该座位已有人");
    expect(tEn.error(new ApiClientError(500, "weird_thing", null), "Couldn't save")).toBe("Couldn't save (weird_thing)");
    expect(tZh.error(new ApiClientError(500, "weird_thing", null), "保存失败")).toBe("保存失败（weird_thing）");
    expect(tEn.error(new TypeError("fetch failed"))).toBe("Something went wrong");
    expect(tEn.error("not_found")).toBe("It doesn't exist or was deleted");
    expect(tEn.error("toString", "X")).toBe("X (toString)");
  });

  it("a missing key falls back to the key itself", () => {
    const t = createTranslator("en", en) as unknown as (k: string) => string;
    expect(t("common.nope")).toBe("common.nope");
  });

  it("an enum with an `other` value is a branch, not a plural", () => {
    expect(tEn("labels.roomType.other")).toBe("Other");
    expect(tEn("labels.roomType.meeting")).toBe("Meeting room");
    expect(tZh("labels.roomType.other")).toBe("其他");
    expect(createTranslator("en", en, "labels.roomType").maybe("pantry")).toBe("Pantry");
  });

  it("every dictionary resolves the same message shape at runtime", () => {
    expect(typeof lookup(en, "errors.code.forbidden")).toBe("string");
    expect(lookup(en, "errors.code.forbidden.x")).toBeUndefined();
  });
});

describe("types (checked by pnpm typecheck)", () => {
  it("rejects unknown keys and missing params", () => {
    const t = createTranslator("zh", zh) as Translator;
    // @ts-expect-error unknown key
    void (() => t("common.nope"));
    // @ts-expect-error params required: the message has {code}
    void (() => t("shell.search.seat"));
    // @ts-expect-error wrong param name
    void (() => t("shell.search.seat", { seat: "A1" }));
    void (() => t("shell.search.seat", { code: "A1" }));
    void (() => t("common.save"));
    expect(true).toBe(true);
  });
});

describe("locale negotiation", () => {
  it.each([
    [null, "zh"],
    ["", "zh"],
    ["en-US,en;q=0.9", "en"],
    ["en-GB", "en"],
    ["zh-CN,zh;q=0.9,en;q=0.8", "zh"],
    ["zh-TW", "zh"],
    ["fr-FR,fr;q=0.9,en;q=0.8", "en"],
    ["ja,ko;q=0.8", "zh"],
    ["en;q=0.5,zh;q=0.8", "zh"],
    ["zh;q=0, en", "en"],
    ["*", "zh"],
  ] as const)("Accept-Language %j → %s", (header, want) => {
    expect(negotiateLocale(header)).toBe(want);
  });

  it("the cookie wins when valid", () => {
    expect(resolveLocale("en", "zh-CN")).toBe("en");
    expect(resolveLocale("zh", "en-US")).toBe("zh");
    expect(resolveLocale("fr", "en-US")).toBe("en");
    expect(resolveLocale(undefined, undefined)).toBe("zh");
  });
});

describe("format", () => {
  const d = new Date(Date.UTC(2026, 11, 2, 14, 3, 5));
  it("numbers, percents and lists follow the locale", () => {
    expect(createFormat("en").number(1234.5)).toBe("1,234.5");
    expect(createFormat("en").percent(0.42)).toBe("42%");
    expect(createFormat("en").list(["A", "B", "C"])).toBe("A, B, and C");
    expect(createFormat("zh").list(["甲", "乙", "丙"])).toBe("甲、乙和丙");
  });

  it("dates follow the locale", () => {
    expect(createFormat("en").date(d, { dateStyle: "medium", timeZone: "UTC" })).toBe("Dec 2, 2026");
    expect(createFormat("zh").date(d, { dateStyle: "medium", timeZone: "UTC" })).toBe("2026年12月2日");
    expect(createFormat("zh").dateTime(d.toISOString(), { dateStyle: "short", timeStyle: "medium", timeZone: "UTC", hourCycle: "h23" })).toBe("2026/12/2 14:03:05");
  });

  it("relative time", () => {
    expect(createFormat("en").relative(new Date(d.getTime() - 3 * 60_000), d)).toBe("3 minutes ago");
    expect(createFormat("zh").relative(new Date(d.getTime() - 24 * 3600_000), d)).toBe("昨天");
  });
});
