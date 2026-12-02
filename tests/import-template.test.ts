import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("server-only", () => ({}));

import { buildImportTemplate } from "@/lib/import/template";
import { DEPARTURE_RE } from "@/lib/import/aliases";
import { parseXlsx, TEMPLATE_FIELDS } from "@/lib/import/parse";
import { createTranslator, type At, type Dictionary, type Messages } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";

const tFor = (locale: "zh" | "en", dict: Dictionary) => createTranslator<At<Messages, "import">>(locale, dict, "import");
const seats = [
  { code: "A01", floorName: "3F", status: "Active", occupant: null },
  { code: "A02", floorName: "3F", status: "Active", occupant: "Alex Chen" },
];

async function withRow(buf: Buffer, values: string[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  wb.worksheets[0].getRow(2).values = values;
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("roster template", () => {
  for (const [locale, dict] of [["zh", zh], ["en", en]] as const) {
    it(`${locale}: headers, sheets and instructions are in ${locale}; the sheet parses back`, async () => {
      const t = tFor(locale, dict);
      const buf = await buildImportTemplate({ name: "HQ" }, seats, { t, creator: "Seat Map" });

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      expect(wb.worksheets.map((w) => w.name)).toEqual([t("template.sheet"), t("template.seatList"), t("template.help")]);
      const headers = (wb.worksheets[0].getRow(1).values as unknown[]).slice(1);
      expect(headers).toEqual(TEMPLATE_FIELDS.map((f) => t(`field.${f}`)));
      // The seat dropdown points at the seat list sheet, quoted (English has a space in its name).
      expect(wb.worksheets[0].getCell("A2").dataValidation.formulae).toEqual([`'${t("template.seatList")}'!$A$2:$A$3`]);
      const help = wb.worksheets[2].getColumn(1).values.filter((v): v is string => typeof v === "string");
      if (locale === "en") expect(help.join("\n")).not.toMatch(/[一-鿿]/);
      expect(help[0]).toBe(t("template.office", { name: "HQ" }));

      // Untouched template: every column recognized, nothing to import.
      const empty = await parseXlsx(new Uint8Array(buf));
      expect(empty.matched).toEqual(TEMPLATE_FIELDS);
      expect(empty.unknownHeaders).toEqual([]);
      expect(empty.rows).toEqual([]);

      // Filled in: the row comes back field by field.
      const filled = await parseXlsx(await withRow(buf, ["A01", "00123456", "Alex Chen", "Engineering", "Window", "3F", "Core", "Engineer", "alex@example.com", "555-0100", "Left"]));
      expect(filled.rows).toEqual([
        { rowNo: 2, seatCode: "A01", employeeNo: "00123456", name: "Alex Chen", department: "Engineering", note: "Window", floor: "3F", team: "Core", title: "Engineer", email: "alex@example.com", phone: "555-0100", status: "Left" },
      ]);
    });
  }

  it("the status word each template's instructions mention means “left”", () => {
    expect(DEPARTURE_RE.test("Left")).toBe(true);
    expect(en.import.template.rule5).toContain("Left");
    expect(DEPARTURE_RE.test("离职")).toBe(true);
    expect(zh.import.template.rule5).toContain("离职");
  });
});
