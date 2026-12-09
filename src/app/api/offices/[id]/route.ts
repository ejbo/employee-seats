import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi, loadOfficeCapabilities } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { getOfficeSummary } from "@/lib/offices/queries";
import { officePatchSchema } from "@/lib/offices/schema";
import { demoForbidden } from "@/lib/demo/guest";
import { canonicalizeDemoOfficePatch, localizeDemoOffice } from "@/lib/demo/i18n";
import { isDemoOfficeDescription } from "@/lib/demo/marker";
import { guestOfficeAccess } from "@/lib/demo/mode";
import { getLocale } from "@/i18n/server";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const office = await getOfficeSummary(id);
    if (!office) throw new ApiError(404, "not_found");
    const viewer = await loadOfficeCapabilities(gate.actor, id);
    return NextResponse.json({ office, viewer });
  } catch (e) {
    return apiError(e);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ role: "ADMIN" });
    if (!gate.ok) return gate.response;
    const rawPatch = await parseBody(req, officePatchSchema);
    const before = await prisma.office.findUnique({ where: { id } });
    if (!before) throw new ApiError(404, "not_found");
    // 演示访客只能改自己建的办公室（示例办公室的名称、描述是重置时认它们的依据）。
    if (gate.actor.guest && guestOfficeAccess(before, gate.actor.id) !== "own") throw demoForbidden();
    const patch = isDemoOfficeDescription(before.description) ? canonicalizeDemoOfficePatch(rawPatch) : rawPatch;
    const office = await prisma.office.update({ where: { id }, data: patch });
    await writeAudit(prisma, gate.actor, {
      action: "office.update",
      targetType: "office",
      targetId: id,
      officeId: id,
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, (before as Record<string, unknown>)[k]])),
      after: patch,
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `修改办公室 ${office.name}`,
    });
    return NextResponse.json({ office: localizeDemoOffice(office, await getLocale()) });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ role: "ADMIN" });
    if (!gate.ok) return gate.response;
    const office = await prisma.office.findUnique({ where: { id } });
    if (!office) throw new ApiError(404, "not_found");
    if (gate.actor.guest && guestOfficeAccess(office, gate.actor.id) !== "own") throw demoForbidden();
    const seated = await prisma.seat.count({ where: { officeId: id, employeeId: { not: null } } });
    if (seated > 0) throw new ApiError(409, "office_has_seated", { seated });
    await prisma.office.delete({ where: { id } });
    await writeAudit(prisma, gate.actor, {
      action: "office.delete",
      targetType: "office",
      targetId: id,
      officeId: id,
      before: { region: office.region, city: office.city, name: office.name },
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `删除办公室 ${[office.region, office.city, office.name].filter(Boolean).join(" / ")}`,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
