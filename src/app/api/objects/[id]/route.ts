import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { isAdmin } from "@/lib/permissions";
import { objectTypePatchSchema } from "@/lib/objects/schema";
import { canEditObject, toSummary } from "@/lib/objects/summary";
import type { Prisma } from "@prisma/client";

/** 修改自定义物件：管理员可改全部（含启用 / 停用）；创建者可改自己建的物件的名称、分类、尺寸与部件。 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await gateApi();
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, objectTypePatchSchema);
    const existing = await prisma.objectType.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "not_found");
    if (!canEditObject(gate.actor, existing)) throw new ApiError(403, "forbidden");
    if (input.isActive !== undefined && !isAdmin(gate.actor.role)) throw new ApiError(403, "forbidden");
    const row = await prisma.objectType.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.w !== undefined ? { w: input.w } : {}),
        ...(input.d !== undefined ? { d: input.d } : {}),
        ...(input.h !== undefined ? { h: input.h } : {}),
        ...(input.spec !== undefined ? { spec: { ...input.spec, id: existing.key } as unknown as Prisma.InputJsonValue } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.thumbnailKey !== undefined ? { thumbnailKey: input.thumbnailKey } : {}),
      },
    });
    // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
    const what = input.isActive === false ? "（停用）" : input.isActive === true ? "（启用）" : input.spec ? `（${input.spec.parts.length} 个部件）` : "";
    // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
    await writeAudit(prisma, gate.actor, { action: "object.update", targetType: "objectType", targetId: id, summary: `更新自定义物件「${row.name}」${what}` });
    return NextResponse.json({ object: toSummary(row, gate.actor) });
  } catch (e) {
    return apiError(e);
  }
}

interface DecorLike {
  elements?: Array<{ kind?: string; typeId?: string | null }>;
}

/**
 * 删除自定义物件（管理员任意；其他人包括演示访客只能删自己建的）。楼层上还有它的实例时返回
 * 409 object_in_use（带楼层清单）；?force=1 则在同一事务里把这些实例从各楼层 decor 中移除（楼层 version +1）
 * 再删 —— 会改动别人的楼层，所以只有管理员（非访客）可以强制。
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await gateApi();
    if (!gate.ok) return gate.response;
    const force = new URL(req.url).searchParams.get("force") === "1";
    const existing = await prisma.objectType.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "not_found");
    if (!canEditObject(gate.actor, existing)) throw new ApiError(403, "forbidden");
    const mayForce = isAdmin(gate.actor.role) && !gate.actor.guest;
    const removed = await prisma.$transaction(async (tx) => {
      const floors = await tx.floor.findMany({ select: { id: true, name: true, decor: true, office: { select: { name: true } } } });
      const uses = floors.flatMap((f) => {
        const decor = (f.decor ?? {}) as DecorLike;
        const els = decor.elements ?? [];
        const count = els.filter((el) => el.kind === "furniture" && el.typeId === id).length;
        return count ? [{ id: f.id, name: f.name, officeName: f.office.name, count, decor, els }] : [];
      });
      if (uses.length && !(force && mayForce)) throw new ApiError(409, "object_in_use", { floors: uses.map((u) => ({ id: u.id, name: u.name, officeName: u.officeName, count: u.count })), canForce: mayForce });
      for (const u of uses) {
        const next = { ...u.decor, elements: u.els.filter((el) => !(el.kind === "furniture" && el.typeId === id)) };
        await tx.floor.update({ where: { id: u.id }, data: { decor: next as unknown as Prisma.InputJsonValue, version: { increment: 1 } } });
      }
      await tx.objectType.delete({ where: { id } });
      return uses.map((u) => ({ floorId: u.id, floorName: u.name, officeName: u.officeName, count: u.count }));
    });
    const total = removed.reduce((n, u) => n + u.count, 0);
    // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
    await writeAudit(prisma, gate.actor, { action: "object.delete", targetType: "objectType", targetId: id, summary: `删除自定义物件「${existing.name}」${total ? `（同时移除 ${removed.length} 个楼层上的 ${total} 个实例）` : ""}` });
    return NextResponse.json({ ok: true, removed });
  } catch (e) {
    return apiError(e);
  }
}
