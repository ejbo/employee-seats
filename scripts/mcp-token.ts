/**
 * 生成一个 MCP 访问令牌（MCP 在代码 / 环境变量里配置，界面上没有令牌页）。
 *
 *   pnpm mcp:token -- --user admin@example.com
 *   pnpm mcp:token -- --user <用户 id> --existing          # 合并当前环境里的 MCP_CREDENTIALS
 *   pnpm mcp:token -- --user <邮箱> --existing '<JSON>'    # 合并给定的值
 *   pnpm mcp:token -- --user <用户 id> --offline           # 不连数据库（只接受用户 id，不核对账号）
 *   pnpm mcp:token -- --user <邮箱> --url https://seats.example.com   # 端点地址（默认由 AUTH_URL 推出）
 *
 * 令牌只在这里显示一次；MCP_CREDENTIALS 里只存它的 SHA-256。令牌代表所选用户，权限与停用状态每次请求实时检查；
 * 演示访客账号不能用 MCP。把输出的 MCP_CREDENTIALS 写进部署的环境变量后重启生效；撤销 = 从 MCP_CREDENTIALS 删掉那一条。
 */
import { config as dotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { generateMcpToken, hashMcpToken, mcpClientSnippets, mergeMcpCredentials, parseMcpCredentials } from "../src/lib/assistant/mcp-credentials";
import { isGuestAccount } from "../src/lib/demo/mode";
import { publicAppUrl } from "../src/lib/public-url";

dotenv({ path: ".env.local", override: false, quiet: true });
dotenv({ path: ".env", override: false, quiet: true });

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** --name value / --name=value / 单独的 --flag（值为 true）。pnpm 传来的 "--" 跳过。 */
function parseArgs(argv: string[]) {
  const out = new Map<string, string | true>();
  const args = argv.filter((a) => a !== "--");
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("--")) fail(`看不懂的参数：${a}`);
    const eq = a.indexOf("=");
    const name = eq > 0 ? a.slice(2, eq) : a.slice(2);
    if (eq > 0) out.set(name, a.slice(eq + 1));
    else if (args[i + 1] !== undefined && !args[i + 1].startsWith("--")) out.set(name, args[++i]);
    else out.set(name, true);
  }
  return out;
}

async function resolveUser(who: string, offline: boolean): Promise<{ id: string; label: string }> {
  if (offline) {
    if (who.includes("@")) fail("--offline 只接受用户 id（不连数据库就查不了邮箱）");
    return { id: who, label: who };
  }
  if (!process.env.DATABASE_URL) fail("没有 DATABASE_URL：在项目目录运行（读 .env.local / .env），或加 --offline 并给用户 id");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const where = who.includes("@") ? { email: who.trim().toLowerCase() } : { id: who.trim() };
    const user = await prisma.user.findFirst({ where, select: { id: true, name: true, email: true, role: true, isActive: true, provider: true, subject: true } });
    if (!user) fail(`找不到用户「${who}」。让对方先登录一次，或在「管理 → 用户与权限」里建账号`);
    if (!user.isActive) fail(`用户「${user.name}」已停用`);
    if (isGuestAccount(user)) fail("演示访客账号不能使用 MCP");
    return { id: user.id, label: `${user.name}${user.email ? ` <${user.email}>` : ""} · ${user.role}` };
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.has("help") || args.has("h")) {
    console.log("用法：pnpm mcp:token -- --user <邮箱或用户 id> [--existing [JSON]] [--offline] [--url <站点地址>]");
    return;
  }
  const who = args.get("user");
  if (typeof who !== "string" || !who.trim()) fail("请用 --user 指定令牌代表的用户（邮箱或用户 id）");

  const existingArg = args.get("existing");
  const existingRaw = existingArg === true ? process.env.MCP_CREDENTIALS : existingArg;
  let existing = null;
  try {
    existing = existingArg === undefined ? null : parseMcpCredentials(existingRaw);
  } catch (e) {
    fail((e as Error).message);
  }

  const user = await resolveUser(who, args.has("offline"));
  const token = generateMcpToken();
  const entry = { tokenHash: hashMcpToken(token), userId: user.id };
  const credentials = mergeMcpCredentials(existing, entry);

  const site = typeof args.get("url") === "string" ? String(args.get("url")) : process.env.AUTH_URL;
  if (!site) fail("没有 AUTH_URL：用 --url 给出站点地址（如 https://seats.example.com）");
  let endpoint: string;
  try {
    endpoint = `${publicAppUrl(site, process.env.NEXT_BASE_PATH ?? "")}/api/mcp`;
  } catch {
    fail(`站点地址无效：${site}`);
  }

  const lines = [
    "",
    `MCP 令牌 · ${user.label}`,
    "只显示这一次，请马上保存到客户端；服务器只存它的 SHA-256。",
    "",
    `  ${token}`,
    "",
    existing ? `1. 把部署环境里的 MCP_CREDENTIALS 换成（已合并原有的 ${existing.length} 条），然后重启：` : "1. 加到部署的环境变量里（已有 MCP_CREDENTIALS 时加 --existing 合并），然后重启：",
    "",
    `MCP_CREDENTIALS='${JSON.stringify(credentials)}'`,
    "",
    `2. 客户端配置（端点 ${endpoint}）：`,
    ...mcpClientSnippets(endpoint, token).flatMap((s) => ["", `# ${s.label}`, s.code]),
    "",
    "撤销：从 MCP_CREDENTIALS 删掉这一条（userId 为该用户、tokenHash 为上面那条）后重启。",
    "",
  ];
  console.log(lines.join("\n"));
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
