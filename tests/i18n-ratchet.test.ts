import { describe, expect, it } from "vitest";
import { compareCounts, countByDir, describeRatchet, readBaseline, scanRepo, scanSource } from "../scripts/i18n-check";

describe("CJK scanner", () => {
  it("counts string literals, templates and JSX text, never comments", () => {
    const src = [
      `// 注释不算`,
      `/** 文档注释也不算 */`,
      `const a = "保存";`,
      "const b = `共 ${n} 条`;",
      `const c = "Save";`,
      `const d = <p title="标题">正文 {x}</p>;`,
      `const e = /米|公尺/;`,
      `const f = "、";`,
    ].join("\n");
    const hits = scanSource("src/x.tsx", src);
    expect(hits.map((h) => h.text)).toEqual(["保存", "共 条", "标题", "正文", "、"]);
    expect(hits.map((h) => h.line)).toEqual([3, 4, 6, 6, 8]);
  });

  it("honours i18n-exempt on the line or the line above, and i18n-exempt-file", () => {
    const src = [`const a = "保存"; // i18n-exempt: header alias`, `// i18n-exempt: sample data`, `const b = "示例";`, `const c = "计数";`].join("\n");
    expect(scanSource("src/x.ts", src).map((h) => h.text)).toEqual(["计数"]);
    expect(scanSource("src/x.ts", `/* i18n-exempt-file: dataset */\nconst a = "保存";`)).toEqual([]);
  });

  it("groups by directory", () => {
    expect(
      countByDir([
        { file: "src/a/x.ts", line: 1, text: "" },
        { file: "src/a/y.ts", line: 1, text: "" },
        { file: "src/b/z.ts", line: 1, text: "" },
      ]),
    ).toEqual({ "src/a": 2, "src/b": 1 });
  });

  it("flags directories that went up (new directories allow 0) and ones that went down", () => {
    const r = compareCounts({ "src/a": 2, "src/b": 5 }, { "src/a": 3, "src/b": 1, "src/c": 1 });
    expect(r.increased).toEqual([
      { dir: "src/a", baseline: 2, now: 3 },
      { dir: "src/c", baseline: 0, now: 1 },
    ]);
    expect(r.decreased).toEqual([{ dir: "src/b", baseline: 5, now: 1 }]);
  });
});

describe("i18n ratchet", () => {
  it("no directory has more CJK literals than src/i18n/cjk-baseline.json allows, and the baseline is current", () => {
    const result = compareCounts(readBaseline(), countByDir(scanRepo()));
    expect(describeRatchet(result)).toBe("");
  });
});
