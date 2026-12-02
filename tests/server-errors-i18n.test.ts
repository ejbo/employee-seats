/**
 * Server errors reach the UI as codes (`{ error: code }`), translated by `t.error` in the viewer's language.
 * Every code the core routes / libs throw must have text in both dictionaries, and none may carry a
 * Chinese `message` that would bypass the translation.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";

const ROOT = process.cwd();
/** Routes and libs the app's own screens call (assistant / AI / import keep their own messages). */
const SCOPE = [
  "src/lib/floors",
  "src/lib/seats",
  "src/lib/offices",
  "src/lib/auth",
  "src/lib/export",
  "src/lib/permissions-admin.ts",
  "src/app/api/floors",
  "src/app/api/offices",
  "src/app/api/departments",
  "src/app/api/exports",
  "src/app/api/admin/demo",
];

function files(rel: string): string[] {
  const full = path.join(ROOT, rel);
  if (rel.endsWith(".ts")) return [full];
  return readdirSync(full, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(rel, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(full, e.name)] : []));
}

const sources = SCOPE.flatMap(files).map((f) => ({ file: path.relative(ROOT, f), text: readFileSync(f, "utf8") }));
const thrown = new Set(sources.flatMap(({ text }) => [...text.matchAll(/new ApiError\(\d+, "([a-z_]+)"/g)].map((m) => m[1])));

describe("server error codes", () => {
  it("finds the codes the routes throw", () => {
    for (const code of ["seat_code_required", "seat_wrong_floor", "zone_wrong_floor", "file_required", "unknown_object_type", "version_conflict"]) expect(thrown).toContain(code);
  });

  it("every code has text in both languages", () => {
    const zhCodes: Record<string, string> = zh.errors.code;
    const enCodes: Record<string, unknown> = en.errors.code;
    for (const code of thrown) {
      expect(zhCodes[code], `zh errors.code.${code}`).toBeTruthy();
      expect(enCodes[code], `en errors.code.${code}`).toBeTruthy();
    }
  });

  it("t.error turns a code from the wire into the viewer's language", () => {
    const err = new ApiClientError(400, "seat_wrong_floor", { error: "seat_wrong_floor" });
    expect(createTranslator("zh", zh).error(err)).toBe("座位不属于本楼层");
    expect(createTranslator("en", en).error(err)).toBe("That seat isn't on this floor");
    expect(createTranslator("en", en).error("file_required")).toBe("Choose a file");
  });

  it("no error carries a Chinese message past the translation", () => {
    for (const { file, text } of sources) {
      for (const m of text.matchAll(/new ApiError\([^;]*?message:\s*["`]([^"`]*)/g)) expect(/[一-鿿]/.test(m[1]), `${file}: ${m[1]}`).toBe(false);
    }
  });
});
