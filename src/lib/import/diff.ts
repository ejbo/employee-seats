/**
 * 导入差异计算（纯函数，可测试）：把表格行 + 当前快照 → 逐行变更 / 错误 / 警告 / 汇总 / 哈希。
 * 错误 = 整体阻断（全有或全无）；警告 = 允许但要让人看见。
 * 错误 / 警告的 `message` 用传入的翻译器（路由传请求语言的 `getT("import")`），缺省中文；`code` 不随语言变。
 */
import { accountMatchKey, canonicalPersonName, normalizeSeatCode } from "@/lib/employee-key";
import { createTranslator, type At, type Messages, type TranslatorFor } from "@/i18n/core";
import { createFormat } from "@/i18n/format";
import { zh } from "@/i18n/messages/zh";
import { DEPARTURE_RE } from "./aliases";
import type { ParsedSeatRow, SeatRowField } from "./parse";

export { DEPARTURE_RE };

/** Translator for `import.*` messages. */
export type ImportT = TranslatorFor<"import">;

let zhT: ImportT | null = null;
/** Chinese (the default when a caller has no request locale, e.g. the assistant). */
export function defaultImportT(): ImportT {
  return (zhT ??= createTranslator<At<Messages, "import">>("zh", zh, "import"));
}

export type ImportMode = "merge" | "replace";

export interface SnapshotSeat {
  id: string;
  code: string;
  floorId: string;
  floorName: string;
  status: "ACTIVE" | "RESERVED" | "DISABLED";
  employeeId: string | null;
}
export interface SnapshotEmployee {
  id: string;
  employeeKey: string;
  employeeNo: string;
  name: string;
  departmentName: string | null;
  team: string;
  title: string;
  email: string;
  phone: string;
  note: string;
  isActive: boolean;
  seat: { id: string; code: string; floorName: string; officeId: string } | null;
}
export interface ImportSnapshot {
  officeId: string;
  seats: SnapshotSeat[];
  employees: SnapshotEmployee[];
  departmentNames: string[];
}

export interface ImportIssue {
  rowNo: number;
  code: string;
  message: string;
  seatCode?: string;
  employeeNo?: string;
}

export type EmployeeAction = "create" | "update" | "reactivate" | "deactivate" | "unchanged" | "none";
export type SeatAction = "assign" | "move" | "unassign" | "unchanged" | "none";

export interface RowChange {
  rowNo: number;
  employeeNo: string;
  employeeKey: string | null;
  name: string;
  employee: EmployeeAction;
  /** 会被更新的字段（显示名在 `import.field.*`） */
  fields: SeatRowField[];
  seat: SeatAction;
  seatId: string | null;
  seatCode: string | null;
  from: { seatId: string; code: string; floorName: string; crossOffice: boolean } | null;
  displaced: { employeeId: string; employeeNo: string; name: string } | null;
}

export interface UnassignChange {
  seatId: string;
  code: string;
  floorName: string;
  employeeId: string;
  employeeNo: string;
  name: string;
  reason: "not_in_sheet" | "blank_seat" | "deactivated" | "displaced" | "empty_seat";
}

export interface ImportSummary {
  rows: number;
  created: number;
  updated: number;
  reactivated: number;
  deactivated: number;
  assigned: number;
  moved: number;
  unassigned: number;
  unchanged: number;
  newDepartments: string[];
}

export interface ImportDiff {
  mode: ImportMode;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  changes: RowChange[];
  unassigns: UnassignChange[];
  summary: ImportSummary;
  hash: string;
}

/** FNV-1a 32 位，够用来判断“预览之后数据有没有变”。 */
export function stableHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function computeImportDiff(input: { rows: ParsedSeatRow[]; mode: ImportMode; snapshot: ImportSnapshot; actorIsAdmin: boolean; t?: ImportT }): ImportDiff {
  const { rows, mode, snapshot, actorIsAdmin } = input;
  const t = input.t ?? defaultImportT();
  const list = (items: string[]) => createFormat(t.locale).list(items);
  /** Row numbers verbatim (no thousands separator). */
  const n = (rowNo: number | undefined) => String(rowNo ?? "");
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const changes: RowChange[] = [];
  const unassigns: UnassignChange[] = [];

  const seatsByCode = new Map<string, SnapshotSeat[]>();
  for (const s of snapshot.seats) {
    const code = normalizeSeatCode(s.code);
    const list = seatsByCode.get(code) ?? [];
    list.push(s);
    seatsByCode.set(code, list);
  }
  const empByKey = new Map(snapshot.employees.map((e) => [e.employeeKey, e]));
  const empById = new Map(snapshot.employees.map((e) => [e.id, e]));
  const knownDepts = new Set(snapshot.departmentNames.map((d) => d.trim()));
  const newDepartments = new Set<string>();

  const seenKeys = new Map<string, number>();
  const seenRowNos = new Set<number>();
  const seatClaims = new Map<string, number>();
  /** 表内明确给了新座位的员工（用来判断被挤出的人是否只是换了位置） */
  const keysWithSeatInSheet = new Set<string>();
  const deactivatedKeys = new Set<string>();
  const targetSeatIds = new Set<string>();

  const err = (rowNo: number, code: string, message: string, extra: Partial<ImportIssue> = {}) => errors.push({ rowNo, code, message, ...extra });
  const warn = (rowNo: number, code: string, message: string, extra: Partial<ImportIssue> = {}) => warnings.push({ rowNo, code, message, ...extra });

  for (const row of rows) {
    if (seenRowNos.has(row.rowNo)) { err(row.rowNo, "duplicate_row_number", t("issue.duplicate_row_number", { row: n(row.rowNo) })); continue; }
    seenRowNos.add(row.rowNo);
    const employeeNo = row.employeeNo.replace(/\s+/g, "");
    const key = accountMatchKey(employeeNo);
    const name = row.name.trim();
    const code = normalizeSeatCode(row.seatCode);
    const floor = row.floor.trim();
    const departure = DEPARTURE_RE.test(row.status);
    if (!employeeNo && !name && !code) continue;

    // ── 座位解析 ──────────────────────────────────────────────────────────
    let target: SnapshotSeat | null = null;
    let seatError = false;
    if (code) {
      let cands = seatsByCode.get(code) ?? [];
      if (floor) cands = cands.filter((s) => canonicalPersonName(s.floorName) === canonicalPersonName(floor));
      if (cands.length === 0) {
        err(row.rowNo, "unknown_seat", floor ? t("issue.unknown_seat_on_floor", { floor, seat: code }) : t("issue.unknown_seat", { seat: code }), { seatCode: code });
        seatError = true;
      } else if (cands.length > 1) {
        err(row.rowNo, "ambiguous_seat", t("issue.ambiguous_seat", { seat: code, floors: list(cands.map((c) => c.floorName)) }), { seatCode: code });
        seatError = true;
      } else {
        target = cands[0];
        if (target.status !== "ACTIVE") {
          err(row.rowNo, "seat_disabled", t(target.status === "RESERVED" ? "issue.seat_reserved" : "issue.seat_disabled", { seat: code }), { seatCode: code });
          seatError = true;
        } else if (seatClaims.has(target.id)) {
          err(row.rowNo, "duplicate_seat", t("issue.duplicate_seat", { seat: code, row: n(seatClaims.get(target.id)) }), { seatCode: code });
          seatError = true;
        } else seatClaims.set(target.id, row.rowNo);
      }
    }

    // ── 「清空座位」行：只有座位编号，没有工号和姓名 ─────────────────────
    if (!key && !name) {
      if (target && !seatError) {
        if (mode === "replace" || true) {
          const occ = target.employeeId ? empById.get(target.employeeId) : null;
          if (occ) unassigns.push({ seatId: target.id, code: target.code, floorName: target.floorName, employeeId: occ.id, employeeNo: occ.employeeNo, name: occ.name, reason: "empty_seat" });
        }
      } else if (!code) {
        err(row.rowNo, "missing_employee_no", t("issue.missing_employee_no"));
      }
      continue;
    }
    if (!key) {
      err(row.rowNo, "missing_employee_no", t("issue.missing_employee_no_named", { name }), { seatCode: code || undefined });
      continue;
    }
    if (seenKeys.has(key)) {
      err(row.rowNo, "duplicate_employee", t("issue.duplicate_employee", { no: employeeNo, row: n(seenKeys.get(key)) }), { employeeNo });
      continue;
    }
    seenKeys.set(key, row.rowNo);

    // ── 员工 ──────────────────────────────────────────────────────────────
    const emp = empByKey.get(key);
    let employee: EmployeeAction = "none";
    const fields: SeatRowField[] = [];
    if (row.department && !knownDepts.has(row.department)) newDepartments.add(row.department);
    if (!emp) {
      if (!name) {
        err(row.rowNo, "missing_name", t("issue.missing_name", { no: employeeNo }), { employeeNo });
        continue;
      }
      employee = departure ? "none" : "create";
      if (departure) warn(row.rowNo, "departure_unknown", t("issue.departure_unknown", { no: employeeNo }), { employeeNo });
    } else {
      if (departure) {
        employee = emp.isActive ? "deactivate" : "unchanged";
        deactivatedKeys.add(key);
      } else {
        const compare: [SeatRowField, string, string][] = [
          ["name", name, emp.name],
          ["department", row.department, emp.departmentName ?? ""],
          ["team", row.team, emp.team],
          ["title", row.title, emp.title],
          ["email", row.email, emp.email],
          ["phone", row.phone, emp.phone],
          ["note", row.note, emp.note],
        ];
        for (const [f, next, cur] of compare) if (next && next !== cur) fields.push(f);
        if (name && canonicalPersonName(name) !== canonicalPersonName(emp.name)) {
          warn(row.rowNo, "name_changed", t("issue.name_changed", { no: employeeNo, from: emp.name, to: name }), { employeeNo });
        }
        if (!emp.isActive) {
          employee = "reactivate";
          warn(row.rowNo, "reactivated", t("issue.reactivated", { name: emp.name, no: employeeNo }), { employeeNo });
        } else employee = fields.length ? "update" : "unchanged";
      }
    }

    // ── 座位动作 ──────────────────────────────────────────────────────────
    let seat: SeatAction = "none";
    let from: RowChange["from"] = null;
    let displaced: RowChange["displaced"] = null;
    const cur = emp?.seat ?? null;
    if (departure) {
      if (cur) {
        seat = "unassign";
        unassigns.push({ seatId: cur.id, code: cur.code, floorName: cur.floorName, employeeId: emp!.id, employeeNo: emp!.employeeNo, name: emp!.name, reason: "deactivated" });
      }
    } else if (target && !seatError) {
      keysWithSeatInSheet.add(key);
      targetSeatIds.add(target.id);
      if (cur && cur.id === target.id) seat = "unchanged";
      else {
        if (cur) {
          const crossOffice = cur.officeId !== snapshot.officeId;
          if (crossOffice && !actorIsAdmin) {
            err(row.rowNo, "cross_office_move_forbidden", t("issue.cross_office_move_forbidden", { name: emp!.name, floor: cur.floorName, seat: cur.code }), { employeeNo });
            continue;
          }
          if (crossOffice) warn(row.rowNo, "cross_office_move", t("issue.cross_office_move", { name: emp!.name, floor: cur.floorName, seat: cur.code }), { employeeNo });
          from = { seatId: cur.id, code: cur.code, floorName: cur.floorName, crossOffice };
          seat = "move";
        } else seat = "assign";
        if (target.employeeId && target.employeeId !== emp?.id) {
          const occ = empById.get(target.employeeId);
          if (occ) displaced = { employeeId: occ.id, employeeNo: occ.employeeNo, name: occ.name };
        }
      }
    } else if (!code && mode === "replace" && cur && cur.officeId === snapshot.officeId) {
      seat = "unassign";
      unassigns.push({ seatId: cur.id, code: cur.code, floorName: cur.floorName, employeeId: emp!.id, employeeNo: emp!.employeeNo, name: emp!.name, reason: "blank_seat" });
    }

    changes.push({ rowNo: row.rowNo, employeeNo, employeeKey: key, name: name || emp?.name || "", employee, fields, seat, seatId: target && !seatError ? target.id : null, seatCode: target && !seatError ? target.code : code || null, from, displaced });
  }

  // 被挤出且表里没给新座位的人 → 变为未落座（警告）
  for (const ch of changes) {
    if (!ch.displaced) continue;
    const occ = empById.get(ch.displaced.employeeId);
    const occKey = occ?.employeeKey;
    if (occKey && (keysWithSeatInSheet.has(occKey) || deactivatedKeys.has(occKey))) {
      ch.displaced = null; // 对方在表里另有安排
      continue;
    }
    warn(ch.rowNo, "displaced", t("issue.displaced", { seat: ch.seatCode ?? "", name: ch.displaced.name, no: ch.displaced.employeeNo }), { seatCode: ch.seatCode ?? undefined });
    if (occ) unassigns.push({ seatId: ch.seatId!, code: ch.seatCode!, floorName: "", employeeId: occ.id, employeeNo: occ.employeeNo, name: occ.name, reason: "displaced" });
  }

  // 全量替换：本办公室里不在表内的占用者全部释放
  if (mode === "replace") {
    for (const s of snapshot.seats) {
      if (!s.employeeId || targetSeatIds.has(s.id)) continue;
      const occ = empById.get(s.employeeId);
      if (!occ || seenKeys.has(occ.employeeKey)) continue;
      if (unassigns.some((u) => u.seatId === s.id)) continue;
      unassigns.push({ seatId: s.id, code: s.code, floorName: s.floorName, employeeId: occ.id, employeeNo: occ.employeeNo, name: occ.name, reason: "not_in_sheet" });
    }
  }

  const summary: ImportSummary = {
    rows: rows.length,
    created: changes.filter((c) => c.employee === "create").length,
    updated: changes.filter((c) => c.employee === "update").length,
    reactivated: changes.filter((c) => c.employee === "reactivate").length,
    deactivated: changes.filter((c) => c.employee === "deactivate").length,
    assigned: changes.filter((c) => c.seat === "assign").length,
    moved: changes.filter((c) => c.seat === "move").length,
    unassigned: unassigns.length,
    unchanged: changes.filter((c) => c.employee === "unchanged" && (c.seat === "unchanged" || c.seat === "none")).length,
    newDepartments: Array.from(newDepartments).sort(),
  };
  for (const d of summary.newDepartments) warnings.push({ rowNo: 0, code: "new_department", message: t("issue.new_department", { name: d }) });

  const hash = stableHash(
    JSON.stringify({
      mode,
      rows,
      state: {
        seats: [...snapshot.seats].sort((a, b) => a.id.localeCompare(b.id)),
        employees: [...snapshot.employees].sort((a, b) => a.id.localeCompare(b.id)),
        departmentNames: [...snapshot.departmentNames].sort(),
      },
      officeId: snapshot.officeId,
      changes: changes.map((c) => [c.rowNo, c.employeeKey, c.employee, c.fields, c.seat, c.seatId, c.from?.seatId ?? null, c.displaced?.employeeId ?? null]),
      unassigns: unassigns.map((u) => [u.seatId, u.employeeId, u.reason]).sort(),
    }),
  );

  return { mode, errors, warnings, changes, unassigns, summary, hash };
}
