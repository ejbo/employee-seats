/**
 * 把粘贴文本 / CSV / XLSX 解析成座位表行。
 *   - 默认第一行是表头，列按别名匹配（中英文都行、顺序无关），也可手动指定列对应（见 columns.ts）
 *   - CSV 先按 utf-8，失败回退 gbk（老 Excel 导出）
 *   - XLSX 用 jszip 读第一张工作表（不依赖 SheetJS）
 */
import JSZip from "jszip";
import { tableToRows, type ParseResult, type TableOptions } from "./columns";

export * from "./columns";

/** A file the parser can't use; routes turn `code` into `import.request.*` text in the request's locale. */
export class ImportFileError extends Error {
  constructor(
    public readonly code: "unsupported_format" | "no_worksheet",
    public readonly filename = "",
  ) {
    super(code === "unsupported_format" ? `Unsupported file format: ${filename} (.csv / .xlsx only)` : "No worksheet in the .xlsx");
    this.name = "ImportFileError";
  }
}

/** RFC-4180 风格 CSV：引号、双引号转义、引号内换行。 */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === "," || ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function decodeText(buf: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("gbk").decode(buf);
  }
}

export function parseCsv(buf: Uint8Array, opts?: TableOptions): ParseResult {
  return tableToRows(parseCsvText(decodeText(buf)), opts);
}

/** 粘贴的表格文本（默认第一行表头，制表符或逗号分隔）。 */
export function parsePastedTable(text: string, opts?: TableOptions): ParseResult {
  return tableToRows(parseCsvText(text.replace(/^﻿/, "")), opts);
}

// ── XLSX（jszip）─────────────────────────────────────────────────────────────
function decodeXmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function textContent(xmlFragment: string): string {
  const cleaned = xmlFragment.replace(/<rPh\b[\s\S]*?<\/rPh>|<phoneticPr\b[^>]*\/?>/g, "");
  let out = "";
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) out += decodeXmlEntities(m[1]);
  return out;
}

function colRefToIndex(ref: string): number {
  let idx = 0;
  for (const ch of ref) {
    if (ch < "A" || ch > "Z") break;
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

async function firstSheetXml(zip: JSZip): Promise<string> {
  const workbook = await zip.file("xl/workbook.xml")?.async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  if (workbook && rels) {
    const sheetMatch = /<sheet\s[^>]*r:id="([^"]+)"/.exec(workbook);
    if (sheetMatch) {
      const relMatch =
        new RegExp(`<Relationship\\s[^>]*Id="${sheetMatch[1]}"[^>]*Target="([^"]+)"`).exec(rels) ??
        new RegExp(`<Relationship\\s[^>]*Target="([^"]+)"[^>]*Id="${sheetMatch[1]}"`).exec(rels);
      if (relMatch) {
        const target = relMatch[1].replace(/^\//, "").replace(/^xl\//, "");
        const file = zip.file(`xl/${target}`);
        if (file) return file.async("string");
      }
    }
  }
  const fallback = zip.file("xl/worksheets/sheet1.xml");
  if (!fallback) throw new ImportFileError("no_worksheet");
  return fallback.async("string");
}

export async function parseXlsx(buf: Uint8Array, opts?: TableOptions): Promise<ParseResult> {
  const zip = await JSZip.loadAsync(buf);
  const sharedXml = (await zip.file("xl/sharedStrings.xml")?.async("string")) ?? "";
  const shared: string[] = [];
  {
    const re = /<si>([\s\S]*?)<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sharedXml))) shared.push(textContent(m[1]));
  }
  const sheetXml = await firstSheetXml(zip);
  const rows: string[][] = [];
  const rowRe = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(sheetXml))) {
    const cells: string[] = [];
    const cellRe = /<c\s([^>]*?)\/>|<c\s([^>]*?)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1]))) {
      const attrs = cellMatch[1] ?? cellMatch[2] ?? "";
      const body = cellMatch[3] ?? "";
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const col = ref ? colRefToIndex(ref) : cells.length;
      const type = /t="([^"]+)"/.exec(attrs)?.[1];
      let value = "";
      if (type === "s") {
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
        value = shared[parseInt(v, 10)] ?? "";
      } else if (type === "inlineStr") value = textContent(body);
      else value = decodeXmlEntities(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      cells[col] = value;
    }
    rows.push(Array.from(cells, (c) => c ?? ""));
  }
  return tableToRows(rows, opts);
}

/** 按扩展名分发；只支持 .csv / .xlsx。 */
export async function parseUpload(filename: string, buf: Uint8Array, opts?: TableOptions): Promise<ParseResult> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return parseCsv(buf, opts);
  if (lower.endsWith(".xlsx")) return parseXlsx(buf, opts);
  throw new ImportFileError("unsupported_format", filename);
}
