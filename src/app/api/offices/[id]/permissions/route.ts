import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { grantOfficeRole, listOfficeGrants } from "@/lib/permissions-admin";

type Ctx = { params: Promise<{ id: string }> };
const role = z.enum(["EDITOR", "MANAGER"]);
// 已有账号用 userId（来自候选人搜索）；没有账号时给邮箱，先建占位账号。
const bodySchema = z.union([
  z.object({ userId: z.string().min(1).max(64), role }),
  z.object({ email: z.string().trim().min(3).max(254), name: z.string().trim().max(64).optional(), role }),
]);

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ office: id, need: "MANAGER", read: true, guest: "deny" });
    if (!gate.ok) return gate.response;
    return NextResponse.json({ grants: await listOfficeGrants(id), viewer: gate.caps });
  } catch (e) {
    return apiError(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ office: id, need: "MANAGER", guest: "deny" });
    if (!gate.ok) return gate.response;
    const body = await parseBody(req, bodySchema);
    const target = "userId" in body ? { userId: body.userId } : { email: body.email, name: body.name };
    const grant = await grantOfficeRole(gate.actor, id, target, body.role);
    return NextResponse.json({ grant });
  } catch (e) {
    return apiError(e);
  }
}
