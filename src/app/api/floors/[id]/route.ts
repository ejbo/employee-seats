import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi, loadOfficeCapabilities } from "@/lib/auth/guards";
import { loadFloorPageData } from "@/lib/floors/scene";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { floorPatchSchema } from "@/lib/offices/schema";
import { demoForbidden } from "@/lib/demo/guest";
import { guestMayManageFloor, guestOfficeAccess } from "@/lib/demo/mode";

type Ctx = { params: Promise<{ id: string }> };

/** 演示访客：示例楼层不能改名 / 删除，其他账号的办公室里的楼层也不行（见 demo/mode.ts）。 */
async function assertGuestMayManageFloor(guestId: string, floor: { officeId: string; name: string }): Promise<void> {
  const office = await prisma.office.findUnique({
    where: { id: floor.officeId },
    select: { createdById: true, description: true, region: true, city: true, name: true },
  });
  if (!office || !guestMayManageFloor(guestOfficeAccess(office, guestId), office, floor.name)) throw demoForbidden();
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const before = await prisma.floor.findUnique({ where: { id } });
    if (!before) throw new ApiError(404, "not_found");
    const gate = await gateApi({ office: before.officeId, need: "MANAGER" });
    if (!gate.ok) return gate.response;
    if (gate.actor.guest) await assertGuestMayManageFloor(gate.actor.id, before);
    const patch = await parseBody(req, floorPatchSchema);
    if (patch.name && patch.name !== before.name) {
      const dup = await prisma.floor.findUnique({ where: { officeId_name: { officeId: before.officeId, name: patch.name } } });
      if (dup) throw new ApiError(409, "floor_exists");
    }
    const floor = await prisma.floor.update({ where: { id }, data: patch });
    await writeAudit(prisma, gate.actor, {
      action: "floor.update",
      targetType: "floor",
      targetId: id,
      officeId: before.officeId,
      floorId: id,
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, (before as Record<string, unknown>)[k]])),
      after: patch,
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `修改楼层 ${floor.name}`,
    });
    return NextResponse.json({ floor });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const floor = await prisma.floor.findUnique({ where: { id } });
    if (!floor) throw new ApiError(404, "not_found");
    const gate = await gateApi({ role: "ADMIN" });
    if (!gate.ok) return gate.response;
    if (gate.actor.guest) await assertGuestMayManageFloor(gate.actor.id, floor);
    const seated = await prisma.seat.count({ where: { floorId: id, employeeId: { not: null } } });
    if (seated > 0) throw new ApiError(409, "floor_has_seated", { seated });
    await prisma.floor.delete({ where: { id } });
    await writeAudit(prisma, gate.actor, {
      action: "floor.delete",
      targetType: "floor",
      targetId: id,
      officeId: floor.officeId,
      floorId: id,
      before: { name: floor.name },
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `删除楼层 ${floor.name}`,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const data = await loadFloorPageData(id);
    if (!data) throw new ApiError(404, "not_found");
    const viewer = await loadOfficeCapabilities(gate.actor, data.office.id);
    return NextResponse.json({ ...data, viewer });
  } catch (e) {
    return apiError(e);
  }
}
