import "server-only";
import { prisma } from "@/lib/db";
import {
  localizeDemoDepartmentName,
  localizeDemoEmployee,
  localizeDemoOffice,
  localizeDemoSeatNote,
  localizeDemoZoneName,
} from "@/lib/demo/i18n";
import { isDemoOfficeDescription } from "@/lib/demo/marker";
import { compareSeatCodes } from "@/lib/employee-key";
import { seatState } from "@/lib/map/types";
import type { Translator } from "@/i18n/core";
import { getT } from "@/i18n/server";
import { seatTableWorkbook } from "./seat-table";

/** 座位表导出：按办公室或楼层；表头 / 状态 / 文件名用 `t` 的语言（缺省 = 这次请求的语言）。 */
export async function buildSeatTableXlsx(filter: { officeId?: string; floorId?: string }, translator?: Translator): Promise<{ buffer: Buffer; filename: string }> {
  const t = translator ?? (await getT());
  const locale = t.locale;
  const seats = await prisma.seat.findMany({
    where: filter.floorId ? { floorId: filter.floorId } : filter.officeId ? { officeId: filter.officeId } : {},
    select: {
      id: true,
      code: true,
      status: true,
      employeeId: true,
      note: true,
      updatedAt: true,
      zone: { select: { id: true, name: true } },
      floor: { select: { name: true, sortOrder: true, office: { select: { name: true, city: true, region: true, description: true } } } },
      employee: { select: { employeeNo: true, employeeKey: true, name: true, team: true, title: true, email: true, phone: true, department: { select: { name: true } } } },
    },
  });
  seats.sort((a, b) => a.floor.sortOrder - b.floor.sortOrder || a.floor.name.localeCompare(b.floor.name) || compareSeatCodes(a.code, b.code));

  const buffer = await seatTableWorkbook(
    seats.map((s) => {
      const isDemo = isDemoOfficeDescription(s.floor.office.description);
      const office = localizeDemoOffice(s.floor.office, locale);
      const emp = s.employee ? localizeDemoEmployee(s.employee, locale) : null;
      return {
        region: office.region,
        city: office.city,
        office: office.name,
        floor: s.floor.name,
        zone: s.zone ? (isDemo || s.zone.id.startsWith("demo-") ? localizeDemoZoneName(s.zone.name, locale) : s.zone.name) : "",
        code: s.code,
        state: seatState(s),
        employeeNo: emp?.employeeNo ?? "",
        name: emp?.name ?? "",
        department: s.employee?.department ? localizeDemoDepartmentName(s.employee.department.name, locale) : "",
        team: emp?.team ?? "",
        title: emp?.title ?? "",
        email: emp?.email ?? "",
        phone: emp?.phone ?? "",
        note: isDemo || s.id.startsWith("demo-") ? localizeDemoSeatNote(s.note, locale) : s.note,
        updatedAt: s.updatedAt,
      };
    }),
    t,
  );

  const first = seats[0];
  const firstOffice = first ? localizeDemoOffice(first.floor.office, locale) : null;
  const name = first && firstOffice ? `${firstOffice.name}${filter.floorId ? `-${first.floor.name}` : ""}` : null;
  return { buffer, filename: `${name ? t("export.file", { name }) : t("export.sheet")}.xlsx` };
}
