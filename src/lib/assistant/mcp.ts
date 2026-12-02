import "server-only";
import { z } from "zod";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Actor } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { isGuestAccount } from "@/lib/demo/mode";
import { fileLimits } from "@/lib/demo/guest";
import { parseUpload } from "@/lib/import/parse";
import { runAssistantTool, toolSchemas, executeProposal, requireOffice, type AssistantTool } from "./service";
import { executeSchema, fileSchema, MCP_INSTRUCTIONS, mcpToolDefinitions } from "./mcp-tools";
import { matchCredential, type McpCredential } from "./mcp-credentials";

export { parseMcpCredentials, matchCredential, type McpCredential } from "./mcp-credentials";

/**
 * MCP 请求的身份：Bearer token → MCP_CREDENTIALS 里绑定的现有用户（凭据由 `pnpm mcp:token` 生成）。
 * 每次请求重新读用户行，停用账号立即失效；演示模式的共享访客账号永远不能用 MCP。
 */
export async function mcpActor(req: Request, credentials: McpCredential[]): Promise<Actor> {
  const supplied = req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!supplied || supplied.length < 32 || supplied.length > 512) throw new ApiError(401, "unauthenticated");
  const userId = matchCredential(credentials, supplied)?.userId;
  if (!userId) throw new ApiError(401, "unauthenticated");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, employeeNo: true, role: true, isActive: true, provider: true, subject: true } });
  if (!user?.isActive) throw new ApiError(401, "unauthenticated");
  if (isGuestAccount(user)) throw new ApiError(403, "demo_forbidden");
  return { id: user.id, name: user.name, email: user.email, employeeNo: user.employeeNo, role: user.role, canChangePassword: false, guest: false };
}

export async function handleMcp(req: Request, actor: Actor) {
  const server = new Server({ name: "employee-seats", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: MCP_INSTRUCTIONS });
  const tools = mcpToolDefinitions();
  // 预览与报错的文字跟着客户端的 Accept-Language / 语言 cookie（没有 = 默认语言）
  const t = translatorForHeaders(req.headers);
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      let result: unknown;
      if (request.params.name === "execute_proposal") {
        const input = executeSchema.parse(request.params.arguments);
        result = await executeProposal(actor, input.token, t);
      } else if (request.params.name === "preview_roster_file") {
        const input = fileSchema.parse(request.params.arguments);
        await requireOffice(prisma, actor, input.officeId, 2, t);
        const bytes = Buffer.from(input.base64, "base64");
        if (bytes.length > fileLimits.maxUploadMb * 1024 * 1024) throw new ApiError(413, "file_too_large", { maxMb: fileLimits.maxUploadMb });
        const parsed = await parseUpload(input.filename, bytes);
        if (parsed.rows.length > fileLimits.maxImportRows) throw new ApiError(413, "too_many_rows", { max: fileLimits.maxImportRows });
        result = { ...await runAssistantTool(actor, "preview_roster", { officeId: input.officeId, mode: input.mode, rows: parsed.rows }, req.signal, t), unknownHeaders: parsed.unknownHeaders };
      } else {
        if (!Object.hasOwn(toolSchemas, request.params.name)) throw new ApiError(400, "unknown_tool");
        result = await runAssistantTool(actor, request.params.name as AssistantTool, request.params.arguments ?? {}, req.signal, t);
      }
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (e) {
      if (!(e instanceof ApiError) && !(e instanceof z.ZodError)) console.error("[mcp] tool failed", request.params.name, e);
      const error = e instanceof ApiError ? { error: e.code, ...e.extra } : e instanceof z.ZodError ? { error: "invalid_input", issues: e.issues } : { error: "tool_failed", message: "The tool failed. Check the server log or try again." };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(error) }] };
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try { return await transport.handleRequest(req); } finally { await server.close(); }
}
