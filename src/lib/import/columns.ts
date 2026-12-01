/**
 * 座位表的列：字段、别名、自动识别与手动对应、二维表 → 行（纯函数，客户端也可用；文件解析在 parse.ts）。
 */
export interface ParsedSeatRow {
  /** 表格里的行号（表头为第 1 行） */
  rowNo: number;
  seatCode: string;
  employeeNo: string;
  name: string;
  department: string;
  team: string;
  title: string;
  email: string;
  phone: string;
  note: string;
  floor: string;
  status: string;
}

export type SeatRowField = Exclude<keyof ParsedSeatRow, "rowNo">;

export const COLUMN_ALIASES: Record<SeatRowField, ReadonlySet<string>> = {
  seatCode: new Set(["seat", "seatcode", "seat_code", "seatno", "seat_no", "座位编号", "座位号", "座位", "工位", "工位号", "工位编号", "位置"]),
  employeeNo: new Set(["employeeno", "employee_no", "account", "account_number", "accountnumber", "uid", "id", "工号", "员工号", "员工编号", "账号"]),
  name: new Set(["name", "姓名", "员工姓名", "员工", "人员", "名字"]),
  department: new Set(["department", "dept", "部门", "所属部门", "一级部门", "事业部"]),
  team: new Set(["team", "group", "团队", "小组", "二级部门", "科室", "组"]),
  title: new Set(["title", "position", "职位", "岗位", "职务"]),
  email: new Set(["email", "mail", "邮箱", "邮件", "电子邮箱"]),
  phone: new Set(["phone", "tel", "mobile", "电话", "手机", "手机号", "联系电话"]),
  note: new Set(["note", "notes", "remark", "remarks", "comment", "备注", "说明"]),
  floor: new Set(["floor", "楼层", "层", "楼"]),
  status: new Set(["status", "state", "状态", "在职状态"]),
};

export const HEADER_LABELS: Record<SeatRowField, string> = {
  seatCode: "座位编号",
  employeeNo: "工号",
  name: "姓名",
  department: "部门",
  note: "备注",
  floor: "楼层",
  team: "团队",
  title: "职位",
  email: "邮箱",
  phone: "电话",
  status: "状态",
};

/** 模板列顺序 */
export const TEMPLATE_FIELDS: SeatRowField[] = ["seatCode", "employeeNo", "name", "department", "note", "floor", "team", "title", "email", "phone", "status"];

const EMPTY: Omit<ParsedSeatRow, "rowNo"> = {
  seatCode: "",
  employeeNo: "",
  name: "",
  department: "",
  team: "",
  title: "",
  email: "",
  phone: "",
  note: "",
  floor: "",
  status: "",
};

export interface ParseResult {
  rows: ParsedSeatRow[];
  /** 表头里被识别的字段 */
  matched: SeatRowField[];
  /** 没识别出来的表头 */
  unknownHeaders: string[];
  /** 原始表头（第一行不是表头时为「列 A / 列 B …」） */
  headers: string[];
  /** 实际使用的列对应：第 i 列 → 字段（null = 忽略） */
  columns: ColumnMapping;
  /** 前几行原始数据，供手动对应列时参考 */
  sample: string[][];
}

/** 每一列对应到哪个字段；null = 忽略这一列。 */
export type ColumnMapping = (SeatRowField | null)[];

export interface TableOptions {
  /** 手动指定的列对应（缺省按表头别名自动识别） */
  columns?: ColumnMapping | null;
  /** 第一行是否为表头（默认是） */
  headerRow?: boolean;
}

const SAMPLE_ROWS = 5;

function normalizeHeader(h: string): string {
  return h.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "").replace(/-/g, "_").replace(/[（(].*?[)）]/g, "");
}

export function headerField(header: string): SeatRowField | null {
  const norm = normalizeHeader(header);
  for (const key of Object.keys(COLUMN_ALIASES) as SeatRowField[]) if (COLUMN_ALIASES[key].has(norm)) return key;
  return null;
}

/** 按表头别名自动识别；同一字段出现多次时只取第一列，其余忽略。 */
export function detectColumns(headers: string[]): ColumnMapping {
  const used = new Set<SeatRowField>();
  return headers.map((h) => {
    const f = headerField(h ?? "");
    if (!f || used.has(f)) return null;
    used.add(f);
    return f;
  });
}

/** Excel 风格列名：0 → A，26 → AA */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const FIELD_SET = new Set<string>(TEMPLATE_FIELDS);

/** 校验客户端传来的列对应：非法字段视为忽略，长度补齐 / 截断到列数。 */
export function sanitizeColumns(input: unknown, width: number): ColumnMapping | null {
  if (!Array.isArray(input)) return null;
  const out: ColumnMapping = [];
  for (let i = 0; i < width; i++) {
    const v: unknown = input[i];
    out.push(typeof v === "string" && FIELD_SET.has(v) ? (v as SeatRowField) : null);
  }
  return out;
}

export interface MappingProblems {
  /** 被多列同时选中的字段 */
  duplicates: SeatRowField[];
  /** 既没有工号也没有座位编号：什么都导不进去 */
  missingKey: boolean;
  /** 没有工号列：只能做「清空座位」 */
  missingEmployeeNo: boolean;
}

export function mappingProblems(columns: ColumnMapping): MappingProblems {
  const count = new Map<SeatRowField, number>();
  for (const f of columns) if (f) count.set(f, (count.get(f) ?? 0) + 1);
  const duplicates = TEMPLATE_FIELDS.filter((f) => (count.get(f) ?? 0) > 1);
  const hasEmp = count.has("employeeNo");
  return { duplicates, missingKey: !hasEmp && !count.has("seatCode"), missingEmployeeNo: !hasEmp };
}

export function hasBlockingProblems(p: MappingProblems): boolean {
  return p.duplicates.length > 0 || p.missingKey;
}

function cellText(v: unknown): string {
  return (v ?? "").toString().normalize("NFKC").trim();
}

/** 二维表 → 座位表行。列对应缺省时按表头自动识别。 */
export function tableToRows(table: string[][], opts: TableOptions = {}): ParseResult {
  const headerRow = opts.headerRow ?? true;
  const width = table.reduce((m, r) => Math.max(m, r.length), 0);
  if (!table.length || width === 0) return { rows: [], matched: [], unknownHeaders: [], headers: [], columns: [], sample: [] };
  const headers = headerRow
    ? Array.from({ length: width }, (_, i) => (table[0][i] ?? "").toString().trim())
    : Array.from({ length: width }, (_, i) => `列 ${columnLetter(i)}`);
  const columns = sanitizeColumns(opts.columns, width) ?? (headerRow ? detectColumns(headers) : headers.map(() => null));
  const matched = Array.from(new Set(columns.filter((f): f is SeatRowField => f !== null)));
  const unknownHeaders = headerRow ? headers.filter((h, i) => h && columns[i] === null) : [];
  const body = headerRow ? table.slice(1) : table;
  const offset = headerRow ? 2 : 1;
  const rows: ParsedSeatRow[] = [];
  const sample: string[][] = [];
  body.forEach((cells, i) => {
    if (!cells.some((c) => cellText(c))) return;
    if (sample.length < SAMPLE_ROWS) sample.push(Array.from({ length: width }, (_, j) => cellText(cells[j])));
    const row: ParsedSeatRow = { rowNo: i + offset, ...EMPTY };
    cells.forEach((value, idx) => {
      const f = columns[idx];
      if (f) row[f] = cellText(value);
    });
    if (row.seatCode || row.employeeNo || row.name) rows.push(row);
  });
  return { rows, matched, unknownHeaders, headers, columns, sample };
}

