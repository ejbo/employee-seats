import { describe, expect, it } from "vitest";
import { createTranslator, type Translator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";
import { seatTableWorkbook, type SeatTableRow } from "@/lib/export/seat-table";
import { parseXlsx } from "@/lib/import/parse";
import { DEPARTURE_RE } from "@/lib/import/diff";

const tZh: Translator = createTranslator("zh", zh);
const tEn: Translator = createTranslator("en", en);

const base: Omit<SeatTableRow, "code" | "state" | "employeeNo" | "name" | "department"> = {
  region: "East",
  city: "Shanghai",
  office: "HQ",
  floor: "3F",
  zone: "North",
  team: "",
  title: "",
  email: "",
  phone: "",
  note: "",
  updatedAt: new Date("2026-11-30T08:00:00Z"),
};

const rows: SeatTableRow[] = [
  { ...base, code: "A01", state: "occupied", employeeNo: "10001", name: "Ada Lovelace", department: "Platform", team: "Infra", title: "Engineer", email: "ada@example.com", phone: "123", note: "window" },
  { ...base, code: "A02", state: "free", employeeNo: "", name: "", department: "" },
  { ...base, code: "A03", state: "reserved", employeeNo: "", name: "", department: "" },
  { ...base, code: "A04", state: "disabled", employeeNo: "", name: "", department: "" },
];

describe("seat-table export", () => {
  it("writes headers and seat states in the request's language", async () => {
    const zhParsed = await parseXlsx(await seatTableWorkbook(rows, tZh));
    const enParsed = await parseXlsx(await seatTableWorkbook(rows, tEn));
    expect(zhParsed.headers).toEqual(["区域", "城市", "办公室", "楼层", "区域", "座位编号", "状态", "工号", "姓名", "部门", "团队", "职位", "邮箱", "电话", "备注", "更新时间"]);
    expect(enParsed.headers).toEqual(["Region", "City", "Office", "Floor", "Zone", "Seat code", "Status", "Employee no", "Name", "Department", "Team", "Title", "Email", "Phone", "Note", "Updated"]);
    expect(zhParsed.rows.map((r) => r.status)).toEqual(["已用", "空闲", "预留", "停用"]);
    expect(enParsed.rows.map((r) => r.status)).toEqual(["Occupied", "Free", "Reserved", "Disabled"]);
  });

  it("an English export imports back as is", async () => {
    const parsed = await parseXlsx(await seatTableWorkbook(rows, tEn));
    expect(new Set(parsed.matched)).toEqual(new Set(["floor", "seatCode", "status", "employeeNo", "name", "department", "team", "title", "email", "phone", "note"]));
    expect(parsed.unknownHeaders).toEqual(["Region", "City", "Office", "Zone", "Updated"]);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0]).toMatchObject({ seatCode: "A01", employeeNo: "10001", name: "Ada Lovelace", department: "Platform", team: "Infra", title: "Engineer", email: "ada@example.com", phone: "123", note: "window", floor: "3F" });
    expect(parsed.rows.slice(1).map((r) => [r.seatCode, r.employeeNo])).toEqual([["A02", ""], ["A03", ""], ["A04", ""]]);
    // English seat states never read as "this person left".
    for (const r of parsed.rows) expect(DEPARTURE_RE.test(r.status), r.status).toBe(false);
  });

  it("a Chinese export imports back as is", async () => {
    const parsed = await parseXlsx(await seatTableWorkbook(rows, tZh));
    expect(new Set(parsed.matched)).toEqual(new Set(["floor", "seatCode", "status", "employeeNo", "name", "department", "team", "title", "email", "phone", "note"]));
    expect(parsed.rows[0]).toMatchObject({ seatCode: "A01", employeeNo: "10001", name: "Ada Lovelace", floor: "3F" });
  });
});
