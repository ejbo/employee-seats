/**
 * 「管理 → AI 模型」与「MCP 接入」的路由：演示访客一律拒绝写 / 调用、看不到 key；
 * 令牌的创建 / 列表 / 撤销与权限；AI 设置保存后加密存储、库里的设置优先于环境变量。
 * 会话、请求头、数据库都是假的（真实的 gateApi 门禁）。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  session: null as string | null,
  users: new Map<string, Row>(),
  tokens: [] as Row[],
  settings: new Map<string, Row>(),
  audit: [] as Row[],
  fetch: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": "203.0.113.9" }) }));
vi.mock("@/lib/auth", () => ({ auth: async () => (h.session ? { user: { id: h.session } } : null) }));
vi.mock("@/lib/auth/registry", () => ({ isLocalAuthEnabled: false }));
vi.mock("@/lib/env", () => ({
  env: {
    DEMO_MODE: true, DEMO_WRITES_PER_MINUTE: 1000, DEMO_READS_PER_MINUTE: 1000, DEMO_MAX_UPLOAD_MB: 5, DEMO_MAX_IMPORT_ROWS: 500, DEMO_MAX_OFFICES: 20, DEMO_MAX_OBJECTS: 40,
    MAX_UPLOAD_MB: 20, MAX_IMPORT_ROWS: 5000,
    AUTH_SECRET: "route-test-auth-secret-0123", AUTH_URL: "http://localhost:3000",
    LLM_PROVIDER: "anthropic", LLM_MODEL: "claude-env", ANTHROPIC_API_KEY: "sk-ant-env-0000000000",
    MCP_CREDENTIALS: undefined, MCP_ALLOWED_ORIGINS: [],
  },
}));
vi.mock("@/lib/llm/egress", () => ({ llmFetch: h.fetch, LLMNetworkError: class extends Error {} }));

let seq = 0;
const pick = (row: Row, select?: Record<string, unknown>) => {
  if (!select) return row;
  const out: Row = {};
  for (const k of Object.keys(select)) out[k] = k === "user" ? { name: h.users.get(row.userId as string)?.name, email: h.users.get(row.userId as string)?.email ?? null } : row[k];
  return out;
};
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => h.users.get(where.id) ?? null },
    officePermission: { findUnique: async () => null, count: async () => 0 },
    auditLog: { create: async ({ data }: { data: Row }) => void h.audit.push(data) },
    mcpToken: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `t${++seq}`, createdAt: new Date(), lastUsedAt: null, ...data };
        h.tokens.push(row);
        return row;
      },
      count: async ({ where }: { where: { userId: string } }) => h.tokens.filter((t) => t.userId === where.userId).length,
      findMany: async ({ where, select }: { where: { userId?: string }; select?: Row }) => h.tokens.filter((t) => !where.userId || t.userId === where.userId).map((t) => pick(t, select)),
      findUnique: async ({ where, select, include }: { where: { id?: string; tokenHash?: string }; select?: Row; include?: Row }) => {
        const t = h.tokens.find((x) => (where.id ? x.id === where.id : x.tokenHash === where.tokenHash));
        return t ? (include ? { ...t, user: { name: h.users.get(t.userId as string)?.name } } : pick(t, select)) : null;
      },
      findUniqueOrThrow: async ({ where, select }: { where: { id: string }; select?: Row }) => pick(h.tokens.find((x) => x.id === where.id)!, select),
      delete: async ({ where }: { where: { id: string } }) => {
        h.tokens = h.tokens.filter((t) => t.id !== where.id);
      },
      findFirst: async () => h.tokens[0] ?? null,
      updateMany: async () => ({ count: 1 }),
    },
    aiModelSetting: {
      findMany: async () => [...h.settings.values()],
      findUnique: async ({ where }: { where: { slot: string } }) => h.settings.get(where.slot) ?? null,
      upsert: async ({ where, create, update }: { where: { slot: string }; create: Row; update: Row }) => {
        const prev = h.settings.get(where.slot);
        h.settings.set(where.slot, { updatedAt: new Date(), ...(prev ? { ...prev, ...update } : create) });
      },
      update: async ({ where, data }: { where: { slot: string }; data: Row }) => void h.settings.set(where.slot, { ...h.settings.get(where.slot)!, ...data }),
      delete: async ({ where }: { where: { slot: string } }) => void h.settings.delete(where.slot),
    },
  },
}));

import * as aiRoute from "@/app/api/admin/ai/route";
import * as connectRoute from "@/app/api/admin/ai/connect/route";
import * as modelsRoute from "@/app/api/admin/ai/models/route";
import * as testRoute from "@/app/api/admin/ai/test/route";
import * as tokensRoute from "@/app/api/mcp-tokens/route";
import * as tokenRoute from "@/app/api/mcp-tokens/[id]/route";
import { invalidateAiSettings, currentLLMConfig } from "@/lib/llm";
import { hashMcpToken } from "@/lib/assistant/mcp-tokens";

const GUEST = { id: "guest", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, passwordHash: null, provider: "demo", subject: "guest" };
const OWNER = { id: "owner", name: "Owner", email: "owner@example.com", employeeNo: null, role: "SUPER_ADMIN", isActive: true, passwordHash: null, provider: "local", subject: "s1" };
const STAFF = { id: "staff", name: "Staff", email: "staff@example.com", employeeNo: null, role: "USER", isActive: true, passwordHash: null, provider: "local", subject: "s2" };

const json = (body: unknown, method = "POST") => new Request("http://localhost:3000/api/x", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

beforeEach(() => {
  h.session = null;
  h.users = new Map<string, Row>([[GUEST.id, GUEST], [OWNER.id, OWNER], [STAFF.id, STAFF]]);
  h.tokens = [];
  h.settings = new Map();
  h.audit = [];
  h.fetch.mockReset();
  invalidateAiSettings();
});

describe("demo guests", () => {
  beforeEach(() => {
    h.session = "guest";
  });

  it("cannot change AI settings, list models, test or connect", async () => {
    const draft = { slot: "chat", kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-proj-abcdefghijk", model: "gpt" };
    const responses = [
      await aiRoute.PUT(json(draft, "PUT")),
      await aiRoute.DELETE(json({ slot: "chat" }, "DELETE")),
      await connectRoute.POST(json({ slot: "chat", preset: "openai", apiKey: "sk-proj-abcdefghijk" })),
      await modelsRoute.POST(json(draft)),
      await testRoute.POST(json({ slot: "chat" })),
    ];
    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(await errorOf(res)).toBe("demo_forbidden");
    }
    expect(h.settings.size).toBe(0);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("can read the AI page but never sees a key hint or address", async () => {
    h.settings.set("chat", { slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-db", apiKeyEnc: null, keyHint: "9999", updatedAt: new Date() });
    const res = await aiRoute.GET();
    expect(res.status).toBe(200);
    const view = await res.json();
    expect(view.chat).toMatchObject({ name: "OpenAI", model: "gpt-db", keyHint: null, baseUrl: "" });
    expect(JSON.stringify(view)).not.toContain("sk-");
  });

  it("cannot list, create or revoke MCP tokens", async () => {
    h.tokens.push({ id: "t0", userId: "owner", name: "Owner's", tokenHash: "x", hint: "abcd", createdAt: new Date(), lastUsedAt: null });
    const responses = [await tokensRoute.GET(new Request("http://localhost:3000/api/mcp-tokens?all=1")), await tokensRoute.POST(json({ name: "mine" })), await tokenRoute.DELETE(new Request("http://localhost:3000/api/mcp-tokens/t0", { method: "DELETE" }), params("t0"))];
    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(await errorOf(res)).toBe("demo_forbidden");
    }
    expect(h.tokens).toHaveLength(1);
  });
});

describe("MCP personal access tokens", () => {
  it("are shown once, stored only as a SHA-256 hash, listed and revoked with an audit trail", async () => {
    h.session = "staff";
    const res = await tokensRoute.POST(json({ name: "Claude Code" }));
    expect(res.status).toBe(201);
    const { token, item } = await res.json();
    expect(token).toMatch(/^esk_[A-Za-z0-9_-]{43}$/);
    expect(item).toMatchObject({ name: "Claude Code", hint: token.slice(-4) });
    expect(JSON.stringify(item)).not.toContain(token);
    expect(h.tokens[0].tokenHash).toBe(hashMcpToken(token));
    expect(JSON.stringify(h.tokens)).not.toContain(token);

    const list = await (await tokensRoute.GET(new Request("http://localhost:3000/api/mcp-tokens"))).json();
    expect(list.tokens).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(token);
    expect(JSON.stringify(list)).not.toContain(hashMcpToken(token));

    const del = await tokenRoute.DELETE(new Request("http://localhost:3000/x", { method: "DELETE" }), params(item.id));
    expect(del.status).toBe(200);
    expect(h.tokens).toHaveLength(0);
    expect(h.audit.map((a) => a.action)).toEqual(["mcp.token.create", "mcp.token.revoke"]);
    expect(JSON.stringify(h.audit)).not.toContain(token);
  });

  it("let only the owner or an admin revoke a token, and only admins see everyone's", async () => {
    h.tokens.push({ id: "t0", userId: "owner", name: "Owner's", tokenHash: "x", hint: "abcd", createdAt: new Date(), lastUsedAt: null });
    h.session = "staff";
    expect((await tokenRoute.DELETE(new Request("http://localhost:3000/x", { method: "DELETE" }), params("t0"))).status).toBe(404);
    expect((await tokensRoute.GET(new Request("http://localhost:3000/api/mcp-tokens?all=1"))).status).toBe(403);
    expect((await (await tokensRoute.GET(new Request("http://localhost:3000/api/mcp-tokens"))).json()).tokens).toHaveLength(0);
    h.tokens.push({ id: "t1", userId: "staff", name: "Staff's", tokenHash: "y", hint: "efgh", createdAt: new Date(), lastUsedAt: null });
    h.session = "owner";
    const all = await (await tokensRoute.GET(new Request("http://localhost:3000/api/mcp-tokens?all=1"))).json();
    expect(all.tokens.map((t: { name: string }) => t.name).sort()).toEqual(["Owner's", "Staff's"]);
    expect((await tokenRoute.DELETE(new Request("http://localhost:3000/x", { method: "DELETE" }), params("t1"))).status).toBe(200);
    expect(h.tokens.map((t) => t.id)).toEqual(["t0"]);
  });
});

describe("AI settings saved from the admin page", () => {
  beforeEach(() => {
    h.session = "owner";
  });

  it("are encrypted at rest, shown only as the last four characters, audited without the key, and win over env", async () => {
    expect((await currentLLMConfig()).source).toBe("env");
    const res = await aiRoute.PUT(json({ slot: "chat", preset: "deepseek", kind: "openai", baseUrl: "https://api.deepseek.com", apiKey: "sk-deepseek-secret-4321", model: "deepseek-v4-pro" }, "PUT"));
    expect(res.status).toBe(200);
    const view = await res.json();
    expect(view.chat).toMatchObject({ source: "db", name: "DeepSeek", model: "deepseek-v4-pro", keyHint: "4321", hasKey: true });
    expect(JSON.stringify(view)).not.toContain("secret");
    const stored = h.settings.get("chat")!;
    expect(String(stored.apiKeyEnc).startsWith("v1:")).toBe(true);
    expect(JSON.stringify(stored)).not.toContain("sk-deepseek-secret");
    expect(JSON.stringify(h.audit)).not.toContain("sk-deepseek-secret");
    expect(h.audit[0]).toMatchObject({ action: "ai.update", targetId: "chat" });
    // 不用重启：下一次读取就是库里的配置
    const cfg = await currentLLMConfig();
    expect(cfg).toMatchObject({ source: "db", model: "deepseek-v4-pro", apiKey: "sk-deepseek-secret-4321" });
  });

  it("keep the saved key when only the model changes, but never send it to a new address", async () => {
    await aiRoute.PUT(json({ slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-proj-keep-me-1234", model: "gpt-a" }, "PUT"));
    const changeModel = await aiRoute.PUT(json({ slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-b" }, "PUT"));
    expect(changeModel.status).toBe(200);
    expect(await currentLLMConfig()).toMatchObject({ model: "gpt-b", apiKey: "sk-proj-keep-me-1234" });
    // 换地址不带 key：已保存的 key 不会跟过去（要求重新输入；自定义端点则存成无 key）
    const moved = await aiRoute.PUT(json({ slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://attacker.example/v1", model: "gpt-b" }, "PUT"));
    expect(moved.status).toBe(400);
    expect(await currentLLMConfig()).toMatchObject({ baseUrl: "https://api.openai.com/v1", apiKey: "sk-proj-keep-me-1234" });
    const custom = await aiRoute.PUT(json({ slot: "chat", preset: "custom", kind: "openai", baseUrl: "https://attacker.example/v1", model: "gpt-b" }, "PUT"));
    expect(custom.status).toBe(200);
    expect(await currentLLMConfig()).toMatchObject({ baseUrl: "https://attacker.example/v1", apiKey: undefined });
    h.fetch.mockResolvedValue(new Response('{"data":[]}', { status: 200, headers: { "content-type": "application/json" } }));
    await modelsRoute.POST(json({ slot: "chat", kind: "openai", baseUrl: "https://attacker.example/v1" }));
    for (const [, init] of h.fetch.mock.calls) expect(JSON.stringify(init?.headers ?? {})).not.toContain("keep-me");
  });

  it("send a key pasted under the wrong provider to the provider it belongs to", async () => {
    h.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify({ data: [{ id: "claude-opus-5-5", created_at: "2026-10-01T00:00:00Z" }] }), { status: 200, headers: { "content-type": "application/json" }, ...(String(url).includes("anthropic") ? {} : { status: 500 }) }));
    const res = await connectRoute.POST(json({ slot: "chat", preset: "openai", apiKey: "sk-ant-api03-pasted-in-the-wrong-row" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ preset: "anthropic", model: "claude-opus-5-5" });
    for (const [url] of h.fetch.mock.calls) expect(String(url)).not.toContain("openai.com");
    expect(h.settings.get("chat")).toMatchObject({ preset: "anthropic", kind: "anthropic", baseUrl: "https://api.anthropic.com" });
  });

  it("fall back to env when the saved main model is removed", async () => {
    await aiRoute.PUT(json({ slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-proj-temp-12345", model: "gpt-a" }, "PUT"));
    const res = await aiRoute.DELETE(json({ slot: "chat" }, "DELETE"));
    expect((await res.json()).chat).toMatchObject({ source: "env", model: "claude-env" });
    expect(h.audit.at(-1)).toMatchObject({ action: "ai.remove" });
  });

  it("are admin-only", async () => {
    h.session = "staff";
    expect((await aiRoute.GET()).status).toBe(403);
    expect((await aiRoute.PUT(json({ slot: "chat", kind: "openai", baseUrl: "https://x.example/v1", model: "m" }, "PUT"))).status).toBe(403);
  });
});
