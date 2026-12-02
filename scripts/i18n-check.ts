/**
 * i18n ratchet: counts string literals / JSX text containing CJK characters in src/ (outside src/i18n/),
 * per directory, and compares them with the committed baseline (src/i18n/cjk-baseline.json).
 *
 *   pnpm i18n:check            check (exit 1 when a directory went up, or went down without lowering the baseline)
 *   pnpm i18n:check --update   rewrite the baseline to the current counts
 *   pnpm i18n:check --list <dir-or-file>   print every counted literal under a path (to find what is left)
 *
 * Comments never count. A literal is exempt when its line, or the line above, carries an `i18n-exempt` comment,
 * and a whole file is exempt with an `i18n-exempt-file` comment — only for data that is not UI copy
 * (import header aliases, sample datasets, parsing patterns), always with a reason.
 * The same logic backs tests/i18n-ratchet.test.ts.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

// Run from the repo root (pnpm scripts and vitest both do).
const ROOT = process.cwd();
export const BASELINE_FILE = path.join(ROOT, "src/i18n/cjk-baseline.json");

/** Han, CJK punctuation (、。「」), full-width forms (（），：), kana. */
const CJK = /[　-〿぀-ヿ㐀-䶿一-鿿豈-﫿＀-￯]/;

export interface CjkHit {
  file: string;
  line: number;
  text: string;
}

function walkFiles(dir: string, out: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

function isExcluded(rel: string): boolean {
  return rel.startsWith("src/i18n/") || /(^|\/)(__tests__|__fixtures__|fixtures)\//.test(rel) || /\.(test|spec)\.tsx?$/.test(rel);
}

/** Every CJK-bearing string literal / template / JSX text in one source file. */
export function scanSource(rel: string, source: string): CjkHit[] {
  if (source.includes("i18n-exempt-file")) return [];
  const sf = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split("\n");
  const hits: CjkHit[] = [];
  const exempt = (line: number) => lines[line]?.includes("i18n-exempt") || (line > 0 && lines[line - 1]?.includes("i18n-exempt"));
  const record = (node: ts.Node, text: string) => {
    if (!CJK.test(text)) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    if (exempt(line)) return;
    hits.push({ file: rel, line: line + 1, text: text.trim().replace(/\s+/g, " ").slice(0, 80) });
  };
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) {
      record(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      record(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(""));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

export function scanRepo(root = ROOT): CjkHit[] {
  const files = walkFiles(path.join(root, "src"), []);
  const hits: CjkHit[] = [];
  for (const full of files) {
    const rel = path.relative(root, full).split(path.sep).join("/");
    if (isExcluded(rel)) continue;
    hits.push(...scanSource(rel, readFileSync(full, "utf8")));
  }
  return hits;
}

export type Counts = Record<string, number>;

export function countByDir(hits: CjkHit[]): Counts {
  const counts: Counts = {};
  for (const h of hits) {
    const dir = path.posix.dirname(h.file);
    counts[dir] = (counts[dir] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function readBaseline(file = BASELINE_FILE): Counts {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Counts;
  } catch {
    return {};
  }
}

export function writeBaseline(counts: Counts, file = BASELINE_FILE): void {
  writeFileSync(file, `${JSON.stringify(counts, null, 2)}\n`);
}

export interface RatchetResult {
  /** Directories with more CJK literals than the baseline allows (a directory missing from the baseline allows 0). */
  increased: { dir: string; baseline: number; now: number }[];
  /** Directories now below the baseline: lower it with `pnpm i18n:check --update`. */
  decreased: { dir: string; baseline: number; now: number }[];
}

export function compareCounts(baseline: Counts, now: Counts): RatchetResult {
  const dirs = new Set([...Object.keys(baseline), ...Object.keys(now)]);
  const increased: RatchetResult["increased"] = [];
  const decreased: RatchetResult["decreased"] = [];
  for (const dir of [...dirs].sort()) {
    const b = baseline[dir] ?? 0;
    const n = now[dir] ?? 0;
    if (n > b) increased.push({ dir, baseline: b, now: n });
    else if (n < b) decreased.push({ dir, baseline: b, now: n });
  }
  return { increased, decreased };
}

export function describeRatchet(r: RatchetResult): string {
  const out: string[] = [];
  if (r.increased.length) {
    out.push("CJK string literals went up (move UI copy into src/i18n/messages — see CLAUDE.md › i18n):");
    for (const d of r.increased) out.push(`  ${d.dir}: ${d.baseline} → ${d.now}   (pnpm i18n:check --list ${d.dir})`);
  }
  if (r.decreased.length) {
    out.push("CJK string literals went down — lower the baseline with `pnpm i18n:check --update`:");
    for (const d of r.decreased) out.push(`  ${d.dir}: ${d.baseline} → ${d.now}`);
  }
  return out.join("\n");
}

function main(argv: string[]) {
  const hits = scanRepo();
  const listAt = argv.indexOf("--list");
  if (listAt >= 0) {
    const prefix = (argv[listAt + 1] ?? "src").replace(/\/$/, "");
    for (const h of hits.filter((x) => x.file === prefix || x.file.startsWith(`${prefix}/`))) console.log(`${h.file}:${h.line}  ${h.text}`);
    return;
  }
  const now = countByDir(hits);
  if (argv.includes("--update")) {
    writeBaseline(now);
    const total = Object.values(now).reduce((a, b) => a + b, 0);
    console.log(`Baseline updated: ${total} CJK literals in ${Object.keys(now).length} directories → ${path.relative(ROOT, BASELINE_FILE)}`);
    return;
  }
  const result = compareCounts(readBaseline(), now);
  if (result.increased.length || result.decreased.length) {
    console.error(describeRatchet(result));
    process.exit(1);
  }
  const total = Object.values(now).reduce((a, b) => a + b, 0);
  console.log(`i18n ratchet OK: ${total} CJK literals left in ${Object.keys(now).length} directories.`);
}

if (/i18n-check\.ts$/.test(process.argv[1] ?? "")) main(process.argv.slice(2));
