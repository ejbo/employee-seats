import "server-only";
import ExcelJS from "exceljs";
import { TEMPLATE_FIELDS } from "./parse";
import type { ImportT } from "./diff";

export interface TemplateSeat {
  code: string;
  floorName: string;
  status: string;
  occupant: string | null;
}

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.alignment = { vertical: "middle" };
  row.height = 22;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F4" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFD2D2D8" } } };
  });
}

/**
 * 导入模板（当前语言）：表 1 座位表（带座位编号下拉），表 2 座位清单，表 3 说明。
 * 表头 = `import.field.*`，任何语言的表头都能被 parse 认出来（见 aliases.ts）。
 */
export async function buildImportTemplate(office: { name: string }, seats: TemplateSeat[], opts: { t: ImportT; creator: string }): Promise<Buffer> {
  const { t } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = opts.creator;
  const ws = wb.addWorksheet(t("template.sheet"), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = TEMPLATE_FIELDS.map((f) => ({
    header: t(`field.${f}`),
    key: f,
    width: f === "email" ? 26 : f === "note" ? 24 : f === "name" ? 12 : 14,
  }));
  styleHeader(ws.getRow(1));

  const listName = t("template.seatList");
  const list = wb.addWorksheet(listName, { views: [{ state: "frozen", ySplit: 1 }] });
  list.columns = [
    { header: t("field.seatCode"), key: "code", width: 14 },
    { header: t("field.floor"), key: "floor", width: 12 },
    { header: t("field.status"), key: "status", width: 10 },
    { header: t("template.occupant"), key: "occupant", width: 16 },
  ];
  styleHeader(list.getRow(1));
  for (const s of seats) list.addRow({ code: s.code, floor: s.floorName, status: s.status, occupant: s.occupant ?? "" });

  if (seats.length > 0) {
    // Quoted: sheet names may contain spaces ("Seat list").
    const ref = `'${listName.replace(/'/g, "''")}'!$A$2:$A$${seats.length + 1}`;
    for (let r = 2; r <= 1500; r++) {
      ws.getCell(r, 1).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [ref],
        showErrorMessage: false,
        promptTitle: t("template.promptTitle"),
        prompt: t("template.prompt"),
      };
    }
  }

  const help = wb.addWorksheet(t("template.help"));
  help.columns = [{ width: 100 }];
  const lines = [
    t("template.office", { name: office.name }),
    "",
    t("template.rulesTitle"),
    t("template.rule1"),
    t("template.rule2"),
    t("template.rule3"),
    t("template.rule4"),
    t("template.rule5"),
    t("template.rule6"),
    t("template.rule7"),
  ];
  for (const l of lines) help.addRow([l]);
  help.getRow(1).font = { bold: true };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
