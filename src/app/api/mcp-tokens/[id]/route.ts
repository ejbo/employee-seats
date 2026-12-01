import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { isAdmin } from "@/lib/permissions";

/** 撤销 MCP 令牌（删除）：本人或管理员。撤销后带这个令牌的请求立即 401。 */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await gateApi({ guest: "deny" });
    if (!gate.ok) return gate.response;
    const row = await prisma.mcpToken.findUnique({ where: { id }, include: { user: { select: { name: true } } } });
    if (!row) throw new ApiError(404, "not_found");
    const own = row.userId === gate.actor.id;
    if (!own && !isAdmin(gate.actor.role)) throw new ApiError(404, "not_found");
    await prisma.mcpToken.delete({ where: { id } });
    await writeAudit(prisma, gate.actor, {
      action: "mcp.token.revoke",
      targetType: "mcpToken",
      targetId: id,
      before: { name: row.name, hint: row.hint, userId: row.userId },
      summary: `撤销 MCP 令牌「${row.name}」（…${row.hint}）${own ? "" : `，所属：${row.user.name}`}`,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
