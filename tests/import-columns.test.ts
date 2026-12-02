import { describe, expect, it } from "vitest";
import { columnLetter, detectColumns, hasBlockingProblems, mappingProblems, parsePastedTable, sanitizeColumns, tableToRows } from "@/lib/import/parse";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";

describe("detectColumns", () => {
  it("maps known aliases and ignores unknown or repeated headers", () => {
    expect(detectColumns(["工位号", "人员编号", "姓名", "Name", "部门"])).toEqual(["seatCode", null, "name", null, "department"]);
  });
});

describe("tableToRows with a manual mapping", () => {
  const table = [
    ["位置编码", "人员编号", "姓名", "备注栏"],
    ["A01", "10001", "张三", "靠窗"],
    ["", "", "", ""],
    ["A02", "10002", "李四", ""],
  ];

  it("auto mode leaves misnamed columns unmapped and reports them", () => {
    const r = tableToRows(table);
    expect(r.headers).toEqual(["位置编码", "人员编号", "姓名", "备注栏"]);
    expect(r.columns).toEqual([null, null, "name", null]);
    expect(r.unknownHeaders).toEqual(["位置编码", "人员编号", "备注栏"]);
    expect(mappingProblems(r.columns)).toMatchObject({ missingKey: true, missingEmployeeNo: true });
    expect(r.sample).toHaveLength(2);
  });

  it("applies the given mapping, keeps sheet row numbers and skips blank rows", () => {
    const r = tableToRows(table, { columns: ["seatCode", "employeeNo", "name", "note"] });
    expect(r.unknownHeaders).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ rowNo: 2, seatCode: "A01", employeeNo: "10001", name: "张三", note: "靠窗" });
    expect(r.rows[1]).toMatchObject({ rowNo: 4, seatCode: "A02", employeeNo: "10002" });
    expect(hasBlockingProblems(mappingProblems(r.columns))).toBe(false);
  });

  it("treats the first row as data when headerRow is false", () => {
    const r = parsePastedTable("A01\t10001\t张三\nA02\t10002\t李四", { headerRow: false, columns: ["seatCode", "employeeNo", "name"] });
    expect(r.headers).toEqual(["A", "B", "C"]);
    expect(r.rows.map((x) => [x.rowNo, x.seatCode, x.name])).toEqual([
      [1, "A01", "张三"],
      [2, "A02", "李四"],
    ]);
  });

  it("without a header row and without a mapping nothing is imported", () => {
    const r = parsePastedTable("A01\t10001", { headerRow: false });
    expect(r.columns).toEqual([null, null]);
    expect(r.rows).toHaveLength(0);
    expect(r.sample).toEqual([["A01", "10001"]]);
  });
});

describe("sanitizeColumns", () => {
  it("drops unknown fields and pads / truncates to the table width", () => {
    expect(sanitizeColumns(["seatCode", "bogus", 3], 4)).toEqual(["seatCode", null, null, null]);
    expect(sanitizeColumns(["name", "employeeNo", "note"], 2)).toEqual(["name", "employeeNo"]);
    expect(sanitizeColumns("seatCode", 2)).toBeNull();
  });
});

describe("mappingProblems", () => {
  it("flags duplicates and a missing key column", () => {
    const p = mappingProblems(["name", "name", null]);
    expect(p.duplicates).toEqual(["name"]);
    expect(p.missingKey).toBe(true);
    expect(hasBlockingProblems(p)).toBe(true);
  });
  it("a seat-only sheet is allowed but has no employee numbers", () => {
    const p = mappingProblems(["seatCode", null]);
    expect(p).toEqual({ duplicates: [], missingKey: false, missingEmployeeNo: true });
    expect(hasBlockingProblems(p)).toBe(false);
  });
});

describe("helpers", () => {
  it("columnLetter follows spreadsheet naming", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });
  it("every blocking diff error code has a fix hint in both languages", () => {
    for (const code of ["unknown_seat", "ambiguous_seat", "seat_disabled", "duplicate_seat", "missing_employee_no", "duplicate_employee", "missing_name", "cross_office_move_forbidden"]) {
      expect((zh.import.fix as Record<string, string>)[code], code).toBeTruthy();
      expect((en.import.fix as Record<string, string>)[code], code).toBeTruthy();
    }
  });
  it("English headers (with or without dots / spaces) map like the Chinese ones", () => {
    expect(detectColumns(["Seat", "Employee ID", "Name", "Floor", "Status"])).toEqual(["seatCode", "employeeNo", "name", "floor", "status"]);
    expect(detectColumns(["Seat #", "Employee No.", "Dept"])).toEqual(["seatCode", "employeeNo", "department"]);
    expect(detectColumns(["Seat code", "Emp ID", "Employee ID"])).toEqual(["seatCode", "employeeNo", null]);
  });
});
