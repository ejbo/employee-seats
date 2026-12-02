/**
 * MCP 凭据（环境变量 MCP_CREDENTIALS）：JSON 数组 [{ tokenHash: SHA-256 十六进制, userId }]。
 * 纯函数，服务端与 `pnpm mcp:token`（scripts/mcp-token.ts）共用，单测覆盖。
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const MCP_TOKEN_PREFIX = "esk_";

const credentialsSchema = z.array(z.object({ tokenHash: z.string().toLowerCase().regex(/^[0-9a-f]{64}$/), userId: z.string().min(1) })).max(100);
export type McpCredential = z.infer<typeof credentialsSchema>[number];

/** 解析 MCP_CREDENTIALS；未设置 / 为空返回 null（MCP 关闭），格式错误抛出（启动配置错误，不能静默放行）。 */
export function parseMcpCredentials(raw: string | undefined): McpCredential[] | null {
  if (!raw?.trim()) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("MCP_CREDENTIALS is not valid JSON");
  }
  const parsed = credentialsSchema.safeParse(json);
  if (!parsed.success) throw new Error(`MCP_CREDENTIALS is malformed: expected [{ "tokenHash": "<64-hex SHA-256>", "userId": "<user id>" }]`);
  return parsed.data.length ? parsed.data : null;
}

export function hashMcpToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 新令牌：`esk_` + 32 字节随机数（base64url）。 */
export function generateMcpToken(): string {
  return `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/** 按 Bearer token 的 SHA-256 找凭据（逐个常量时间比较，不提前返回）。 */
export function matchCredential(credentials: McpCredential[], token: string): McpCredential | null {
  const digest = createHash("sha256").update(token).digest();
  let found: McpCredential | null = null;
  for (const c of credentials) if (timingSafeEqual(digest, Buffer.from(c.tokenHash, "hex"))) found ??= c;
  return found;
}

/** 把新的一条并进已有的 MCP_CREDENTIALS（同一个哈希不重复）。 */
export function mergeMcpCredentials(existing: McpCredential[] | null, entry: McpCredential): McpCredential[] {
  return [...(existing ?? []).filter((c) => c.tokenHash !== entry.tokenHash), entry];
}

/** 客户端配置片段：Claude Code、Claude Desktop（经 mcp-remote）、Cursor / 通用 HTTP。 */
export function mcpClientSnippets(endpoint: string, token: string): { label: string; code: string }[] {
  const bearer = `Bearer ${token}`;
  return [
    { label: "Claude Code", code: `claude mcp add --transport http employee-seats ${endpoint} \\\n  --header "Authorization: ${bearer}"` },
    {
      label: "Claude Desktop (claude_desktop_config.json)",
      code: JSON.stringify({ mcpServers: { "employee-seats": { command: "npx", args: ["-y", "mcp-remote", endpoint, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: bearer } } } }, null, 2),
    },
    { label: "Cursor (.cursor/mcp.json) and other HTTP clients", code: JSON.stringify({ mcpServers: { "employee-seats": { url: endpoint, headers: { Authorization: bearer } } } }, null, 2) },
  ];
}
