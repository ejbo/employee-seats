/**
 * 部署前自检（不会打印任何取值）：pnpm preflight
 *   ✓ 通过   ✗ 失败（退出码 1）   ! 提醒
 */
import { config as dotenv } from "dotenv";
import { readdirSync, readFileSync, statSync, writeFileSync, unlinkSync, mkdirSync, existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { Client } from "pg";

dotenv({ path: ".env.local", override: false });
dotenv({ path: ".env", override: false });

type Level = "ok" | "fail" | "warn";
const rows: { level: Level; name: string; detail: string }[] = [];
const ok = (name: string, detail = "") => rows.push({ level: "ok", name, detail });
const fail = (name: string, detail = "") => rows.push({ level: "fail", name, detail });
const warn = (name: string, detail = "") => rows.push({ level: "warn", name, detail });

const prod = process.env.NODE_ENV === "production";
const basePath = process.env.NEXT_BASE_PATH ?? "";
const port = Number(process.env.PORT ?? 3200);

async function main() {
  // Node
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 20) ok("Node 版本", process.versions.node);
  else fail("Node 版本", `${process.versions.node}，需要 ≥ 20`);
  try {
    new TextDecoder("gbk");
    ok("TextDecoder gbk（导入老 Excel/CSV）");
  } catch {
    fail("TextDecoder gbk", "Node 缺少 full-icu，无法解析 gbk 编码的 CSV");
  }

  // env
  let env: typeof import("../src/lib/env").env | null = null;
  try {
    env = (await import("../src/lib/env")).env;
    ok("环境变量校验");
  } catch (e) {
    fail("环境变量校验", (e as Error).message.split("\n").slice(0, 4).join(" "));
  }

  if (env) {
    // AUTH_URL 形状
    try {
      const u = new URL(env.AUTH_URL);
      const want = basePath ? `${basePath}/api/auth` : null;
      if (want && u.pathname.replace(/\/$/, "") !== want) fail("AUTH_URL 与 NEXT_BASE_PATH 匹配", `子路径部署时 AUTH_URL 的路径必须是 ${want}`);
      else if (!basePath && u.pathname !== "/" && u.pathname !== "/api/auth") warn("AUTH_URL 路径", `根部署通常是 https://host 或 https://host/api/auth，当前路径为 ${u.pathname}`);
      else ok("AUTH_URL 形状", basePath ? `子路径 ${basePath}` : "根部署");
      if (prod && u.protocol !== "https:") fail("AUTH_URL 使用 https", "生产环境必须是 https，否则 cookie 不安全且身份提供方会拒绝回调地址");
      const authPath = u.pathname.replace(/\/+$/, "");
      const authBase = authPath.endsWith("/api/auth") ? `${u.origin}${authPath}` : `${u.origin}${basePath}/api/auth`;
      if (env.OIDC_ISSUER) ok("OIDC 回调地址（在身份提供方登记）", `${authBase}/callback/oidc`);
      if (env.JBOO_URL && env.JBOO_APP_ID) ok("Jboo 回调地址（pnpm jboo:setup 会自动登记）", `${authBase}/callback/jboo`);
    } catch {
      fail("AUTH_URL 可解析");
    }
    if (prod && env.ENABLE_DEV_LOGIN) fail("ENABLE_DEV_LOGIN", "生产环境必须关闭");
    const methods = [env.AUTH_LOCAL && "本地账号", env.OIDC_ISSUER && "OIDC", env.JBOO_URL && env.JBOO_APP_ID && "Jboo", !prod && env.ENABLE_DEV_LOGIN && "开发登录"].filter(Boolean);
    if (methods.length) ok("登录方式", methods.join(" / "));
    else fail("登录方式", "没有可用的登录方式：AUTH_LOCAL=true 或配置 OIDC_ISSUER");
    if (env.DEMO_MODE) {
      ok("演示模式", `访客限速 写 ${env.DEMO_WRITES_PER_MINUTE} / 读 ${env.DEMO_READS_PER_MINUTE} 次每分钟；记得每晚运行 pnpm demo:reset`);
      if (env.LLM_PROVIDER || env.LLM_BASE_URL) warn("演示模式与 AI", "访客用不了 AI，演示实例可以不配置 LLM_*");
      if (env.AUTH_ALLOW_SIGNUP) warn("演示模式与自助注册", "演示实例通常不需要开放注册");
    }
    if (env.AUTH_ALLOW_SIGNUP && !env.AUTH_LOCAL) warn("AUTH_ALLOW_SIGNUP", "AUTH_LOCAL=false 时自助注册不生效");
    if (env.AUTH_ALLOW_SIGNUP && env.AUTH_ALLOWED_EMAIL_DOMAINS.length === 0) warn("AUTH_ALLOW_SIGNUP", "开放注册但未限制邮箱域名（AUTH_ALLOWED_EMAIL_DOMAINS）：任何人都能注册");
    if (!env.AUTH_LOCAL && env.SUPER_ADMIN_EMAILS.length === 0) warn("SUPER_ADMIN_EMAILS", "未启用本地账号（没有 /auth/setup）：至少配置一个超级管理员邮箱，否则没人能进管理页");
    else ok("SUPER_ADMIN_EMAILS", `${env.SUPER_ADMIN_EMAILS.length} 个`);

    // DB
    const client = new Client({ connectionString: env.DATABASE_URL.replace(/[?&]schema=[^&]*/, (m) => (m.startsWith("?") ? "?" : "")).replace(/\?&/, "?").replace(/\?$/, "") });
    const schema = /[?&]schema=([^&]+)/.exec(env.DATABASE_URL)?.[1] ?? "public";
    try {
      await client.connect();
      await client.query("select 1");
      ok("数据库连接");
      const s = await client.query("select 1 from information_schema.schemata where schema_name = $1", [schema]);
      if (s.rowCount) ok("数据库 schema 存在", schema);
      else fail("数据库 schema 存在", `schema ${schema} 不存在：CREATE SCHEMA IF NOT EXISTS ${schema}`);
      try {
        const applied = await client.query(`select migration_name from "${schema}"._prisma_migrations where finished_at is not null`);
        const local = existsSync("prisma/migrations") ? readdirSync("prisma/migrations").filter((d) => statSync(path.join("prisma/migrations", d)).isDirectory()) : [];
        const pending = local.filter((m) => !applied.rows.some((r) => r.migration_name === m));
        if (pending.length) fail("数据库迁移", `${pending.length} 个未应用：pnpm db:deploy`);
        else ok("数据库迁移", `${applied.rowCount} 个已应用`);
      } catch {
        fail("数据库迁移", "找不到 _prisma_migrations，请先 pnpm db:deploy");
      }
    } catch (e) {
      fail("数据库连接", (e as Error).message);
    } finally {
      await client.end().catch(() => {});
    }

    // 上传目录
    try {
      mkdirSync(env.UPLOAD_DIR, { recursive: true });
      const probe = path.join(env.UPLOAD_DIR, `.preflight-${Date.now()}`);
      writeFileSync(probe, "ok");
      unlinkSync(probe);
      ok("UPLOAD_DIR 可写", env.UPLOAD_DIR);
    } catch (e) {
      fail("UPLOAD_DIR 可写", (e as Error).message);
    }

    // OIDC 发现文档可达
    if (env.OIDC_ISSUER) {
      const issuer = new URL(env.OIDC_ISSUER);
      const wellKnown = `${issuer.href}${issuer.pathname.endsWith("/") ? "" : "/"}.well-known/openid-configuration`;
      try {
        const res = await fetch(wellKnown, { signal: AbortSignal.timeout(5000) });
        const doc = res.ok ? ((await res.json()) as { issuer?: string }) : null;
        if (!doc) fail("OIDC 发现文档", `${wellKnown} 返回 ${res.status}`);
        else if (!doc.issuer || new URL(doc.issuer).href !== issuer.href) fail("OIDC issuer 一致", `发现文档里的 issuer 是 ${doc.issuer}，OIDC_ISSUER 必须与它逐字一致（含结尾斜杠）`);
        else ok("OIDC 发现文档", new URL(wellKnown).host);
      } catch (e) {
        fail("OIDC 发现文档", `${wellKnown} 连不上：${(e as Error).message}（网络 / 代理 / 证书？）`);
      }
    }
  }

  // 构建产物的 basePath
  const rsf = ".next/required-server-files.json";
  if (existsSync(rsf)) {
    try {
      const built = JSON.parse(readFileSync(rsf, "utf8")).config?.basePath ?? "";
      if (built === basePath) ok("构建产物 basePath", basePath || "(根)");
      else fail("构建产物 basePath", `构建时是「${built || "(根)"}」，当前 NEXT_BASE_PATH 是「${basePath || "(根)"}」，需要重新 build`);
    } catch {
      warn("构建产物 basePath", "无法读取 .next/required-server-files.json");
    }
  } else warn("构建产物", "还没有 .next（尚未 pnpm build）");

  // 端口
  const listening = await new Promise<boolean>((resolve) => {
    const sock = net.connect({ host: "127.0.0.1", port, timeout: 1000 });
    sock.once("connect", () => {
      sock.destroy();
      resolve(true);
    });
    sock.once("error", () => resolve(false));
    sock.once("timeout", () => {
      sock.destroy();
      resolve(false);
    });
  });
  (listening ? warn : ok)(`端口 ${port}`, listening ? "已有进程在监听（正在运行的服务？）" : "空闲");

  for (const r of rows) console.log(`${r.level === "ok" ? "✓" : r.level === "fail" ? "✗" : "!"} ${r.name}${r.detail ? `  —  ${r.detail}` : ""}`);
  const failed = rows.filter((r) => r.level === "fail").length;
  console.log(failed ? `\n${failed} 项失败` : "\n全部通过");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
