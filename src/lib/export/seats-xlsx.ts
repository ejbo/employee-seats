import "server-only";
import { prisma } from "@/lib/db";
import { compareSeatCodes } from "@/lib/employee-key";
import { seatState } from "@/lib/map/types";
import type { Translator } from "@/i18n/core";
import { getT } from "@/i18n/server";
import { seatTableWorkbook } from "./seat-table";

/** 座位表导出：按办公室或楼层；表头 / 状态 / 文件名用 `t` 的语言（缺省 = 这次请求的语言）。 */
export async function buildSeatTableXlsx(filter: { officeId?: string; floorId?: string }, translator?: Translator): Promise<{ buffer: Buffer; filename: string }> {
  const t = translator ?? (await getT());
  const seats = await prisma.seat.findMany({
    where: filter.floorId ? { floorId: filter.floorId } : filter.officeId ? { officeId: filter.officeId } : {},
    select: {
      code: true,
      status: true,
      employeeId: true,
      note: true,
      updatedAt: true,
      zone: { select: { name: true } },
      floor: { select: { name: true, sortOrder: true, office: { select: { name: true, city: true, region: true } } } },
      employee: { select: { employeeNo: true, name: true, team: true, title: true, email: true, phone: true, department: { select: { name: true } } } },
    },
  });
  seats.sort((a, b) => a.floor.sortOrder - b.floor.sortOrder || a.floor.name.localeCompare(b.floor.name) || compareSeatCodes(a.code, b.code));

  const buffer = await seatTableWorkbook(
    seats.map((s) => ({
      region: s.floor.office.region,
      city: s.floor.office.city,
      office: s.floor.office.name,
      floor: s.floor.name,
      zone: s.zone?.name ?? "",
      code: s.code,
      state: seatState(s),
      employeeNo: s.employee?.employeeNo ?? "",
      name: s.employee?.name ?? "",
      department: s.employee?.department?.name ?? "",
      team: s.employee?.team ?? "",
      title: s.employee?.title ?? "",
      email: s.employee?.email ?? "",
      phone: s.employee?.phone ?? "",
      note: s.note,
      updatedAt: s.updatedAt,
    })),
    t,
  );

  const first = seats[0];
  const name = first ? `${first.floor.office.name}${filter.floorId ? `-${first.floor.name}` : ""}` : null;
  return { buffer, filename: `${name ? t("export.file", { name }) : t("export.sheet")}.xlsx` };
}
