import { apiError, ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import { handleMcp, mcpActor, parseMcpCredentials } from "@/lib/assistant/mcp";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * MCP Streamable HTTP（无状态、JSON 响应）。只认 MCP_CREDENTIALS 里的 Bearer 令牌（`pnpm mcp:token` 生成），
 * 不看浏览器会话；没设置时整个端点关闭（404）。演示访客账号永远拒绝（见 mcpActor）。
 */
export async function POST(req: Request) {
  try {
    const credentials = parseMcpCredentials(env.MCP_CREDENTIALS);
    if (!credentials) throw new ApiError(404, "not_found");
    const origin = req.headers.get("origin");
    if (origin && ![new URL(env.AUTH_URL).origin, ...env.MCP_ALLOWED_ORIGINS].includes(origin)) throw new ApiError(403, "forbidden_origin");
    const actor = await mcpActor(req, credentials);
    return await handleMcp(req, actor);
  } catch (e) {
    const response = apiError(e);
    if (response.status === 401) response.headers.set("WWW-Authenticate", 'Bearer realm="employee-seats"');
    return response;
  }
}

// 无状态 JSON 传输：没有 SSE 流，也没有持久会话
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
