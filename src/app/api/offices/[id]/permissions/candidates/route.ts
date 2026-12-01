import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseQuery } from "@/lib/api";
import { searchGrantCandidates } from "@/lib/permissions-admin";

type Ctx = { params: Promise<{ id: string }> };

/** 授权表单的候选人搜索（办公室管理员可用，不要求全局管理员）。 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const gate = await gateApi({ office: id, need: "MANAGER", read: true, guest: "deny" });
    if (!gate.ok) return gate.response;
    const { q } = parseQuery(req, z.object({ q: z.string().trim().max(64).default("") }));
    return NextResponse.json({ users: await searchGrantCandidates(q) });
  } catch (e) {
    return apiError(e);
  }
}
