import { z } from "zod";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseQuery } from "@/lib/api";
import { buildImportTemplate } from "@/lib/import/template";
import { compareSeatCodes } from "@/lib/employee-key";
import { localizeDemoEmployeeName, localizeDemoOffice } from "@/lib/demo/i18n";
import { getLocale, getT } from "@/i18n/server";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const { officeId } = parseQuery(req, z.object({ officeId: z.string().min(1) }));
    const gate = await gateApi({ office: officeId, need: "MANAGER" });
    if (!gate.ok) return gate.response;
    const rawOffice = await prisma.office.findUnique({ where: { id: officeId }, select: { name: true, description: true } });
    if (!rawOffice) throw new ApiError(404, "not_found");
    const locale = await getLocale();
    const office = localizeDemoOffice(rawOffice, locale);
    const seats = await prisma.seat.findMany({
      where: { officeId },
      select: { code: true, status: true, floor: { select: { name: true, sortOrder: true } }, employee: { select: { name: true, employeeKey: true, email: true } } },
    });
    seats.sort((a, b) => a.floor.sortOrder - b.floor.sortOrder || compareSeatCodes(a.code, b.code));
    // The template speaks the request's language (headers, sheet names, instructions); either language parses back.
    const t = await getT();
    const tImport = await getT("import");
    const buffer = await buildImportTemplate(
      office,
      seats.map((s) => ({ code: s.code, floorName: s.floor.name, status: t(`labels.seatStatus.${s.status}`), occupant: s.employee ? localizeDemoEmployeeName(s.employee, locale) : null })),
      { t: tImport, creator: t("common.appName") },
    );
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(tImport("template.filename", { office: office.name }))}`,
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
