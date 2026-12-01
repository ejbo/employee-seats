import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Actor } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { isGuestAccount } from "@/lib/demo/mode";
import { fileLimits } from "@/lib/demo/guest";
import { parseUpload } from "@/lib/import/parse";
import { runAssistantTool, toolSchemas, toolDescriptions, executeProposal, requireOffice, type AssistantTool } from "./service";

const credentialsSchema = z.array(z.object({ tokenHash: z.string().toLowerCase().regex(/^[0-9a-f]{64}$/), userId: z.string().min(1) })).max(100);
export type McpCredential = z.infer<typeof credentialsSchema>[number];

/** 解析 MCP_CREDENTIALS；未设置 / 为空返回 null（MCP 关闭），格式错误抛出（启动配置错误，不能静默放行）。 */
export function parseMcpCredentials(raw: string | undefined): McpCredential[] | null {
  if (!raw?.trim()) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("MCP_CREDENTIALS 不是合法的 JSON");
  }
  const parsed = credentialsSchema.safeParse(json);
  if (!parsed.success) throw new Error(`MCP_CREDENTIALS 格式错误：需要 [{ "tokenHash": "<64 位 SHA-256 十六进制>", "userId": "<用户 id>" }]`);
  return parsed.data.length ? parsed.data : null;
}

/** 按 Bearer token 的 SHA-256 找凭据（逐个常量时间比较，不提前返回）。 */
export function matchCredential(credentials: McpCredential[], token: string): McpCredential | null {
  const digest = createHash("sha256").update(token).digest();
  let found: McpCredential | null = null;
  for (const c of credentials) if (timingSafeEqual(digest, Buffer.from(c.tokenHash, "hex"))) found ??= c;
  return found;
}

/**
 * MCP 请求的身份：Bearer token → 绑定的现有用户。每次请求重新读用户行，停用账号立即失效；
 * 演示模式的共享访客账号永远不能用 MCP。
 */
export async function mcpActor(req: Request, credentials: McpCredential[]): Promise<Actor> {
  const supplied = req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!supplied || supplied.length < 32 || supplied.length > 512) throw new ApiError(401, "unauthenticated");
  const match = matchCredential(credentials, supplied);
  if (!match) throw new ApiError(401, "unauthenticated");
  const user = await prisma.user.findUnique({ where: { id: match.userId }, select: { id: true, name: true, email: true, employeeNo: true, role: true, isActive: true, provider: true, subject: true } });
  if (!user?.isActive) throw new ApiError(401, "unauthenticated");
  if (isGuestAccount(user)) throw new ApiError(403, "demo_forbidden");
  return { id: user.id, name: user.name, email: user.email, employeeNo: user.employeeNo, role: user.role, canChangePassword: false, guest: false };
}
const executeSchema = z.object({ token: z.string().min(1).max(8_000_000), confirm: z.literal(true) });
const fileSchema = z.object({ officeId: z.string().min(1), filename: z.string().max(200), base64: z.string().max(28_000_000), mode: z.enum(["merge", "replace"]).default("merge") });
export async function handleMcp(req: Request, actor: Actor) {
  const server = new Server({ name: "employee-seats", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: "先查询真实楼层/员工信息；修改必须先 preview，向用户展示全部变更并获得确认后才能 execute_proposal。上传图纸用 recognize_floorplan，再校准比例、preview_layout。" });
  const definitions = Object.entries(toolSchemas).map(([name, schema]) => ({ name, description: toolDescriptions[name as AssistantTool], inputSchema: z.toJSONSchema(schema, { target: "draft-7" }) as { type: "object" }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: name === "recognize_floorplan" } }));
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [...definitions,
    { name: "preview_roster_file", description: "上传 CSV/XLSX 的 base64，预览全部花名册行与落座变更。", inputSchema: z.toJSONSchema(fileSchema, { target: "draft-7" }) as { type: "object" }, annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: "execute_proposal", description: "执行用户已确认的预览 token。必须先向用户展示预览并取得确认；token 15 分钟过期，绑定当前用户，数据变化时拒绝执行。", inputSchema: z.toJSONSchema(executeSchema, { target: "draft-7" }) as { type: "object" }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  ] }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      let result: unknown;
      if (request.params.name === "execute_proposal") {
        const input = executeSchema.parse(request.params.arguments);
        result = await executeProposal(actor, input.token);
      } else if (request.params.name === "preview_roster_file") {
        const input = fileSchema.parse(request.params.arguments);
        await requireOffice(prisma, actor, input.officeId);
        const bytes = Buffer.from(input.base64, "base64");
        if (bytes.length > fileLimits.maxUploadMb * 1024 * 1024) throw new ApiError(413, "file_too_large", { maxMb: fileLimits.maxUploadMb });
        const parsed = await parseUpload(input.filename, bytes);
        if (parsed.rows.length > fileLimits.maxImportRows) throw new ApiError(413, "too_many_rows", { max: fileLimits.maxImportRows });
        result = { ...await runAssistantTool(actor, "preview_roster", { officeId: input.officeId, mode: input.mode, rows: parsed.rows }), unknownHeaders: parsed.unknownHeaders };
      } else {
        if (!Object.hasOwn(toolSchemas, request.params.name)) throw new ApiError(400, "unknown_tool");
        result = await runAssistantTool(actor, request.params.name as AssistantTool, request.params.arguments ?? {}, req.signal);
      }
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (e) {
      if (!(e instanceof ApiError) && !(e instanceof z.ZodError)) console.error("[mcp] tool failed", request.params.name, e);
      const error = e instanceof ApiError ? { error: e.code, ...e.extra } : e instanceof z.ZodError ? { error: "invalid_input", issues: e.issues } : { error: "tool_failed", message: "操作未完成，请检查服务器日志或重试" };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(error) }] };
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try { return await transport.handleRequest(req); } finally { await server.close(); }
}
