import "server-only";
/**
 * MCP 个人访问令牌（「MCP 接入」页）。令牌 = `esk_` + 32 字节随机数（base64url），只在创建时显示一次；
 * 库里只存 SHA-256 与末 4 位。令牌代表其所属用户：每次请求重新读用户行，停用 / 降权立即生效。
 * 撤销 = 删除这一行（审计日志里留有创建与撤销记录）。
 */
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "@/lib/audit";

export const MCP_TOKEN_PREFIX = "esk_";
/** 每人最多几个令牌（防止无限建） */
export const MAX_TOKENS_PER_USER = 20;
/** lastUsedAt 最多每分钟写一次 */
const TOUCH_EVERY_MS = 60_000;

export function generateMcpToken(): string {
  return `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function hashMcpToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createMcpToken(db: Db, userId: string, name: string) {
  const token = generateMcpToken();
  const row = await db.mcpToken.create({ data: { userId, name, tokenHash: hashMcpToken(token), hint: token.slice(-4) } });
  return { token, row };
}

/** Bearer 令牌 → 库里的令牌行（找不到返回 null）。按哈希的唯一索引查：令牌本身是高熵随机数，无需常量时间比较。 */
export async function findMcpToken(db: Db, token: string) {
  if (!token.startsWith(MCP_TOKEN_PREFIX)) return null;
  return db.mcpToken.findUnique({ where: { tokenHash: hashMcpToken(token) }, select: { id: true, userId: true, lastUsedAt: true } });
}

/** 记录最近使用时间（距上次超过一分钟才写，避免每个请求都写库）。 */
export async function touchMcpToken(db: Db, row: { id: string; lastUsedAt: Date | null }, now = new Date()): Promise<boolean> {
  if (row.lastUsedAt && now.getTime() - row.lastUsedAt.getTime() < TOUCH_EVERY_MS) return false;
  await db.mcpToken.updateMany({ where: { id: row.id }, data: { lastUsedAt: now } });
  return true;
}

/** 库里有没有任何令牌（MCP 端点据此决定开没开）。 */
export async function anyMcpToken(db: Db): Promise<boolean> {
  return Boolean(await db.mcpToken.findFirst({ select: { id: true } }));
}
