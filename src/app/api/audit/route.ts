import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { gateApi, loadOfficeCapabilities } from "@/lib/auth/guards";
import { apiError, json, parseQuery } from "@/lib/api";
import { localizeDemoOffice } from "@/lib/demo/i18n";
import { isAdmin } from "@/lib/permissions";
import { getLocale } from "@/i18n/server";

const querySchema = z.object({
  officeId: z.string().optional(),
  action: z.string().max(64).optional(),
  q: z.string().trim().max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(req: Request) {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const q = parseQuery(req, querySchema);
    if (!isAdmin(gate.actor.role)) {
      if (!q.officeId) return json(403, { error: "forbidden", need: "ADMIN" });
      const caps = await loadOfficeCapabilities(gate.actor, q.officeId);
      if (!caps.canEditLayout) return json(403, { error: "forbidden", need: "MANAGER", officeId: q.officeId });
    }
    // 演示访客只看得到访客账号自己的操作（不暴露其他账号的姓名 / 邮箱）。
    const where: Prisma.AuditLogWhereInput = gate.actor.guest ? { actorId: gate.actor.id } : {};
    if (q.officeId) where.officeId = q.officeId;
    if (q.action) where.action = q.action.endsWith(".") ? { startsWith: q.action } : q.action;
    if (q.q) where.OR = [{ summary: { contains: q.q, mode: "insensitive" } }, { actorName: { contains: q.q, mode: "insensitive" } }, { actorLabel: { contains: q.q, mode: "insensitive" } }];
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: { id: true, action: true, summary: true, actorName: true, actorLabel: true, officeId: true, floorId: true, targetType: true, targetId: true, batchId: true, createdAt: true },
      }),
    ]);
    const officeIds = Array.from(new Set(items.map((i) => i.officeId).filter((x): x is string => Boolean(x))));
    const floorIds = Array.from(new Set(items.map((i) => i.floorId).filter((x): x is string => Boolean(x))));
    const [locale, offices, floors] = await Promise.all([
      getLocale(),
      prisma.office.findMany({ where: { id: { in: officeIds } }, select: { id: true, name: true, description: true } }),
      prisma.floor.findMany({ where: { id: { in: floorIds } }, select: { id: true, name: true } }),
    ]);
    const officeName = new Map(offices.map((o) => [o.id, localizeDemoOffice(o, locale).name]));
    const floorName = new Map(floors.map((f) => [f.id, f.name]));
    return NextResponse.json({
      items: items.map((i) => ({ ...i, officeName: i.officeId ? (officeName.get(i.officeId) ?? null) : null, floorName: i.floorId ? (floorName.get(i.floorId) ?? null) : null })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    });
  } catch (e) {
    return apiError(e);
  }
}
