import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { isAdmin } from "@/lib/permissions";
import { createMcpToken, MAX_TOKENS_PER_USER } from "@/lib/assistant/mcp-tokens";

const select = { id: true, name: true, hint: true, createdAt: true, lastUsedAt: true, userId: true, user: { select: { name: true, email: true } } } as const;

/** MCP 令牌列表：自己的；管理员加 `?all=1` 看全部。演示访客不能用 MCP，一律 403。 */
export async function GET(req: Request) {
  try {
    const gate = await gateApi({ guest: "deny", read: true });
    if (!gate.ok) return gate.response;
    const all = new URL(req.url).searchParams.get("all") === "1";
    if (all && !isAdmin(gate.actor.role)) throw new ApiError(403, "forbidden");
    const tokens = await prisma.mcpToken.findMany({ where: all ? {} : { userId: gate.actor.id }, select, orderBy: { createdAt: "desc" }, take: 500 });
    return NextResponse.json({ tokens });
  } catch (e) {
    return apiError(e);
  }
}

/** 建一个个人令牌；明文只在这次响应里返回。 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ guest: "deny" });
    if (!gate.ok) return gate.response;
    const { name } = await parseBody(req, z.object({ name: z.string().trim().min(1).max(60) }));
    const count = await prisma.mcpToken.count({ where: { userId: gate.actor.id } });
    if (count >= MAX_TOKENS_PER_USER) throw new ApiError(400, "too_many_tokens", { max: MAX_TOKENS_PER_USER });
    const { token, row } = await createMcpToken(prisma, gate.actor.id, name);
    await writeAudit(prisma, gate.actor, { action: "mcp.token.create", targetType: "mcpToken", targetId: row.id, after: { name, hint: row.hint }, summary: `新建 MCP 令牌「${name}」（…${row.hint}）` });
    const created = await prisma.mcpToken.findUniqueOrThrow({ where: { id: row.id }, select });
    return NextResponse.json({ token, item: created }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
