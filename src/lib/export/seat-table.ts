/**
 * The seat-table workbook (pure: rows in, .xlsx bytes out) in the translator's language.
 * Headers come from the `export` namespace; the ones the importer understands stay among its aliases,
 * so an exported file imports back as is in either language (tests/export-seat-table.test.ts).
 */
import ExcelJS from "exceljs";
import type { Translator } from "@/i18n/core";
import type { SeatState } from "@/lib/map/types";

export interface SeatTableRow {
  region: string;
  city: string;
  office: string;
  floor: string;
  zone: string;
  code: string;
  state: SeatState;
  employeeNo: string;
  name: string;
  department: string;
  team: string;
  title: string;
  email: string;
  phone: string;
  note: string;
  updatedAt: Date;
}

type Column = Exclude<keyof SeatTableRow, "state"> | "status";

const COLUMNS: { key: Column; width: number }[] = [
  { key: "region", width: 14 },
  { key: "city", width: 10 },
  { key: "office", width: 18 },
  { key: "floor", width: 10 },
  { key: "zone", width: 14 },
  { key: "code", width: 12 },
  { key: "status", width: 10 },
  { key: "employeeNo", width: 12 },
  { key: "name", width: 12 },
  { key: "department", width: 14 },
  { key: "team", width: 14 },
  { key: "title", width: 14 },
  { key: "email", width: 26 },
  { key: "phone", width: 14 },
  { key: "note", width: 24 },
  { key: "updatedAt", width: 20 },
];

/** Column letter of the last column, for the auto filter. */
const LAST_COLUMN = String.fromCharCode(64 + COLUMNS.length);

/** `t` = the whole-dictionary translator (`getT()`): headers from `export`, seat states from `labels.seatState`. */
export async function seatTableWorkbook(rows: SeatTableRow[], t: Translator): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t("export.sheet"), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = COLUMNS.map(({ key, width }) => ({ header: t(`export.column.${key}`), key, width }));
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F4" } };
  });
  for (const { state, ...row } of rows) ws.addRow({ ...row, status: t(`labels.seatState.${state}`) });
  ws.getColumn("updatedAt").numFmt = "yyyy-mm-dd hh:mm";
  ws.autoFilter = { from: "A1", to: `${LAST_COLUMN}${Math.max(1, rows.length + 1)}` };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
