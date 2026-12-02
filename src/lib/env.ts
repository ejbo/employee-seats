import { z } from "zod";
import { normalizeJbooUrl } from "@/lib/jboo/config";

/** 宽松布尔：true/1/yes/on（不区分大小写、容忍空白）。 */
const bool = (def: "true" | "false" = "false") =>
  z
    .string()
    .default(def)
    .transform((v) => ["true", "1", "yes", "on"].includes(v.trim().toLowerCase()));

/** 带默认值的正整数；空值/乱码回退到默认值而不是 NaN。 */
const num = (def: number, min = 0) =>
  z
    .string()
    .optional()
    .transform((v) => {
      const n = Number.parseInt((v ?? "").trim(), 10);
      return Number.isFinite(n) && n >= min ? n : def;
    });

/** 可选字符串；`FOO=`（存在但为空）视为未设置。 */
const optStr = () =>
  z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t : undefined;
    });

/** 逗号分隔列表。 */
const list = () =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );

const fields = z.object({
  DATABASE_URL: z.url(),

  AUTH_SECRET: z.string().min(16),
  // 子路径部署时必须以 /api/auth 结尾（见 .env.example）。
  AUTH_URL: z.url().default("http://localhost:3000"),

  // ── 登录方式（可同时启用多种；登录页只显示已启用的）──────────────────────
  // 本地账号：邮箱 + 密码。首次运行在 /auth/setup 创建超级管理员。
  AUTH_LOCAL: bool("true"),
  // 允许访客自助注册本地账号（默认关闭，由管理员在「用户与权限」里建号）。
  AUTH_ALLOW_SIGNUP: bool(),
  // 自助注册 / 外部登录首次建号时允许的邮箱域名（逗号分隔，空 = 不限）。
  AUTH_ALLOWED_EMAIL_DOMAINS: list(),

  // 通用 OIDC（Keycloak / Authentik / Okta / Entra ID / Google Workspace …）。
  OIDC_ISSUER: optStr(),
  OIDC_CLIENT_ID: optStr(),
  OIDC_CLIENT_SECRET: optStr(),
  OIDC_DISPLAY_NAME: optStr(),
  OIDC_SCOPE: optStr(),
  // 从哪个 claim 读工号（用于关联花名册），如 employee_number。
  OIDC_EMPLOYEE_NO_CLAIM: optStr(),

  // 本地开发登录：输入邮箱 + 姓名直接登录（生产环境无效）。
  ENABLE_DEV_LOGIN: bool(),

  // 这些邮箱登录时自动升为超级管理员（只升不降）。
  SUPER_ADMIN_EMAILS: list(),

  // ── Jboo（可选；两项都设才启用，见 docs/jboo.md）────────────────────────────
  // Jboo 实例地址（无结尾斜杠）与应用 ID；可由 `pnpm jboo:setup` 写入。
  JBOO_URL: optStr(),
  JBOO_APP_ID: optStr(),
  // jboo_sk_…：设置后「使用 Jboo 登录」以机密客户端换码；留空 = 公共客户端（仅 PKCE）。
  JBOO_SECRET_KEY: optStr(),

  // ── 出口代理（src/lib/net/proxy.ts；标准变量，按 NO_PROXY 逐主机决定）─────────
  HTTPS_PROXY: optStr(),
  https_proxy: optStr(),
  HTTP_PROXY: optStr(),
  http_proxy: optStr(),
  NO_PROXY: optStr(),
  no_proxy: optStr(),

  // ── AI（户型图识别 / 照片生成物件；未配置时相关功能退化为手动）─────────────
  // LLM_PROVIDER=anthropic | openai-compatible（OpenAI、vLLM、Ollama 等），见 .env.example。
  // 顶栏「AI 模型」里有设置时以界面为准，这些只是后备（src/lib/llm/settings.ts）。
  LLM_PROVIDER: optStr(),
  LLM_BASE_URL: optStr(),
  LLM_API_KEY: optStr(),
  LLM_MODEL: optStr(),
  ANTHROPIC_API_KEY: optStr(),
  OPENAI_API_KEY: optStr(),

  // ── MCP（/api/mcp；见 docs/office-import-and-assistant.md）─────────────────────────────
  // Bearer 凭据：JSON 数组 [{ tokenHash: SHA-256 十六进制, userId }]，绑定现有用户；`pnpm mcp:token` 生成。
  // 不设置 = MCP 关闭（404）。浏览器类客户端带 Origin 时须与 AUTH_URL 同源或列在下面。
  MCP_CREDENTIALS: optStr(),
  MCP_ALLOWED_ORIGINS: list(),

  // ── 文件与导入 ──────────────────────────────────────────────────────────
  UPLOAD_DIR: z.string().default("./storage"),
  MAX_UPLOAD_MB: num(20, 1),
  MAX_IMPORT_ROWS: num(5000, 1),

  // ── 嵌入（运行时；src/proxy.ts 合并进 CSP frame-ancestors）──────────────────
  // 允许用 iframe 嵌入本应用的来源，空格或逗号分隔，如 https://www.example.com
  FRAME_ANCESTORS: optStr(),

  // ── 演示模式（公开展示；见 docs/deploy.md「演示模式」与 src/lib/demo/mode.ts）────
  DEMO_MODE: bool(),
  DEMO_WRITES_PER_MINUTE: num(60, 1),
  DEMO_READS_PER_MINUTE: num(600, 1),
  DEMO_MAX_UPLOAD_MB: num(5, 1),
  DEMO_MAX_IMPORT_ROWS: num(500, 1),
  DEMO_MAX_OFFICES: num(20, 0),
  DEMO_MAX_OBJECTS: num(40, 0),
  // 演示里的 AI：off（默认）= 不运行 AI，访客的所有 AI 请求在服务端拒绝；byok = 访客用自己的 key（只存在访客浏览器里）。
  // 写错的值按 off 处理。
  DEMO_AI: z
    .string()
    .optional()
    .transform((v): "off" | "byok" => (v?.trim().toLowerCase() === "byok" ? "byok" : "off")),
  // byok 时：访客自带 key 调用 AI（助手 / 户型图识别 / 照片生成物件 / 连接检查）每个 IP 每小时的次数，与全站同时进行的上限
  DEMO_AI_CALLS_PER_HOUR: num(30, 1),
  DEMO_AI_MAX_CONCURRENT: num(2, 1),
});

const schema = fields.superRefine((e, ctx) => {
  if (e.OIDC_ISSUER) {
    if (!e.OIDC_CLIENT_ID) {
      ctx.addIssue({ code: "custom", path: ["OIDC_CLIENT_ID"], message: "OIDC_CLIENT_ID is required when OIDC_ISSUER is set" });
    }
    if (!/^https?:\/\//i.test(e.OIDC_ISSUER)) {
      ctx.addIssue({ code: "custom", path: ["OIDC_ISSUER"], message: "OIDC_ISSUER must be an http(s) URL" });
    }
  }
  if (e.JBOO_URL || e.JBOO_APP_ID) {
    if (!e.JBOO_URL || !e.JBOO_APP_ID) {
      ctx.addIssue({ code: "custom", path: [e.JBOO_URL ? "JBOO_APP_ID" : "JBOO_URL"], message: "set JBOO_URL and JBOO_APP_ID together" });
    } else if (!normalizeJbooUrl(e.JBOO_URL)) {
      ctx.addIssue({ code: "custom", path: ["JBOO_URL"], message: "JBOO_URL must be an http(s) URL without a query string" });
    }
  }
  // 注意：`next build` 时 NODE_ENV 也是 production（本机 .env.local 常带 ENABLE_DEV_LOGIN=true），
  // 所以这里只提醒不报错；真正的生产门槛由 auth/registry.ts 和 scripts/preflight.ts 把守。
  if (e.ENABLE_DEV_LOGIN && process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    console.warn("[env] ENABLE_DEV_LOGIN=true is ignored in production; turn it off before deploying.");
  }
  // 生产环境里开发登录不算数（registry.ts 不会注册它）。
  const devLogin = e.ENABLE_DEV_LOGIN && process.env.NODE_ENV !== "production";
  const jboo = Boolean(e.JBOO_URL && e.JBOO_APP_ID);
  if (!e.AUTH_LOCAL && !e.OIDC_ISSUER && !jboo && !devLogin) {
    ctx.addIssue({
      code: "custom",
      path: ["AUTH_LOCAL"],
      message:
        "enable at least one sign-in method: AUTH_LOCAL=true (the default), OIDC_ISSUER, JBOO_URL + JBOO_APP_ID, or (development only) ENABLE_DEV_LOGIN=true",
    });
  }
});

/**
 * `next build` 时 Next 把 NEXT_PHASE 设为 "phase-production-build"（next/constants 的
 * PHASE_PRODUCTION_BUILD）。构建不连数据库、不处理登录，所以 Docker / CI 构建不需要真实密钥：
 * 这一阶段校验失败时用占位值放行；`next start` / `next dev` 仍然严格校验。
 */
const BUILD_PHASE = process.env.NEXT_PHASE === "phase-production-build";

const buildFields = fields.extend({
  DATABASE_URL: z.string().default("postgresql://build:build@localhost:5432/build"),
  AUTH_SECRET: z.string().default("build-phase-placeholder-secret"),
  AUTH_URL: z.string().default("http://localhost:3000"),
});

function loadEnv() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success && BUILD_PHASE) {
    const lenient = buildFields.safeParse(process.env);
    if (lenient.success) return lenient.data;
  }
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();
export type Env = z.infer<typeof schema>;
