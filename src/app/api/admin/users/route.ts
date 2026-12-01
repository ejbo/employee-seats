import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody, parseQuery } from "@/lib/api";
import { accountInputSchema, createUser, toAdminRow, userAdminSelect } from "@/lib/auth/accounts";

const querySchema = z.object({
  q: z.string().trim().max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", read: true, guest: "deny" });
    if (!gate.ok) return gate.response;
    const q = parseQuery(req, querySchema);
    const where: Prisma.UserWhereInput = q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" } },
            { email: { contains: q.q, mode: "insensitive" } },
            { employeeNo: { contains: q.q.replace(/\s+/g, ""), mode: "insensitive" } },
          ],
        }
      : {};
    const [total, items] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: [{ isActive: "desc" }, { role: "desc" }, { lastLoginAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: userAdminSelect,
      }),
    ]);
    return NextResponse.json({ items: items.map(toAdminRow), total, page: q.page, pageSize: q.pageSize });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, accountInputSchema);
    const user = await createUser(gate.actor, input);
    return NextResponse.json({ user: { id: user.id } }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
