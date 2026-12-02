/**
 * 公开演示不运行 AI（DEMO_MODE=true，DEMO_AI 没设 = off，默认）：访客的每个 AI 路由（助手的对话 / 上传 / 上下文 / 执行、
 * 户型图识别、照片生成物件、自带 key 的连接检查）与 MCP 在服务端拒绝；访客带来的 key 一概不读、不出站；
 * 状态接口告诉前端 mode = off（顶栏「AI 模型」与各处的一句话据此显示「公开演示不运行 AI」）。登录用户照常用服务器的模型。
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  session: null as string | null,
  users: new Map<string, Row>(),
  fetch: vi.fn(),
  run: vi.fn(),
  execute: vi.fn(),
}));

const MCP_TOKEN = "esk_guest-token-with-more-than-thirty-two-characters";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": "203.0.113.9" }) }));
vi.mock("@/lib/auth", () => ({ auth: async () => (h.session ? { user: { id: h.session } } : null) }));
vi.mock("@/lib/auth/registry", () => ({ isLocalAuthEnabled: false }));
vi.mock("@/lib/env", () => ({
  env: {
    // DEMO_AI 没设：默认不运行 AI
    DEMO_MODE: true, DEMO_WRITES_PER_MINUTE: 1000, DEMO_READS_PER_MINUTE: 1000, DEMO_MAX_UPLOAD_MB: 5, DEMO_MAX_IMPORT_ROWS: 500, DEMO_MAX_OFFICES: 20, DEMO_MAX_OBJECTS: 40,
    MAX_UPLOAD_MB: 20, MAX_IMPORT_ROWS: 5000,
    AUTH_SECRET: "route-test-auth-secret-0123", AUTH_URL: "http://localhost:3000",
    LLM_PROVIDER: "anthropic", LLM_MODEL: "claude-env", ANTHROPIC_API_KEY: "sk-ant-owner-env-key-0000",
    MCP_CREDENTIALS: JSON.stringify([{ tokenHash: createHash("sha256").update("esk_guest-token-with-more-than-thirty-two-characters").digest("hex"), userId: "guest" }]),
    MCP_ALLOWED_ORIGINS: [],
  },
}));
vi.mock("@/lib/llm/egress", () => ({ llmFetch: h.fetch, LLMNetworkError: class extends Error {} }));
vi.mock("@/lib/assistant/service", () => ({
  toolSchemas: { list_offices: z.object({}) },
  toolDescriptions: { list_offices: "list" },
  runAssistantTool: h.run,
  executeProposal: h.execute,
  requireOffice: async () => undefined,
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => h.users.get(where.id) ?? null },
    officePermission: { findUnique: async () => null, count: async () => 0 },
    office: { findUnique: async () => ({ createdById: null, description: "示例数据 · 总部" }) },
    floor: { findUnique: async () => ({ id: "f-sample", name: "2F", officeId: "sample" }) },
    auditLog: { create: async () => undefined },
    aiModelSetting: { findMany: async () => [], findUnique: async () => null },
  },
}));

import * as statusRoute from "@/app/api/ai/status/route";
import * as byokRoute from "@/app/api/ai/byok/route";
import * as floorplanRoute from "@/app/api/ai/floorplan/recognize/route";
import * as objectRoute from "@/app/api/ai/object/recognize/route";
import * as chatRoute from "@/app/api/assistant/chat/route";
import * as uploadRoute from "@/app/api/assistant/upload/route";
import * as contextRoute from "@/app/api/assistant/context/route";
import * as executeRoute from "@/app/api/assistant/execute/route";
import * as mcpRoute from "@/app/api/mcp/route";
import { invalidateAiSettings } from "@/lib/llm";
import { SOURCE_REPO_URL } from "@/lib/ai/status";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";

const GUEST = { id: "guest", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, passwordHash: null, provider: "demo", subject: "guest" };
const OWNER = { id: "owner", name: "Owner", email: "owner@example.com", employeeNo: null, role: "SUPER_ADMIN", isActive: true, passwordHash: null, provider: "local", subject: "s1" };
const GUEST_KEY = "sk-proj-guest-own-key-7Hq2ZpX9";
const KEY_HEADERS = { "x-ai-key": GUEST_KEY, "x-ai-provider": "openai", "x-ai-region": "0", "x-ai-model": "gpt-6.1-sol" };

/** 记下谁读了哪些请求头 / 请求体：拒绝必须发生在读访客的 key 与请求体之前。 */
class WatchedRequest extends Request {
  readonly headerReads: string[] = [];
  bodyRead = false;
  override get headers(): Headers {
    const inner = super.headers;
    const reads = this.headerReads;
    return new Proxy(inner, {
      get(target, prop) {
        const v = Reflect.get(target, prop, target) as unknown;
        if (prop === "get" || prop === "has") return (name: string) => (reads.push(name.toLowerCase()), (v as (n: string) => unknown).call(target, name));
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  }
  override json() {
    this.bodyRead = true;
    return super.json();
  }
  override formData() {
    this.bodyRead = true;
    return super.formData();
  }
  override text() {
    this.bodyRead = true;
    return super.text();
  }
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new WatchedRequest("http://localhost:3000/api/x", { method: "POST", headers: { "content-type": "application/json", ...KEY_HEADERS, ...headers }, body: JSON.stringify(body) });
const image = { mime: "image/png", base64: "A".repeat(200) };

beforeEach(() => {
  h.session = null;
  h.users = new Map<string, Row>([[GUEST.id, GUEST], [OWNER.id, OWNER]]);
  h.fetch.mockReset();
  h.run.mockReset().mockResolvedValue({ offices: [] });
  h.execute.mockReset();
  invalidateAiSettings();
});
afterEach(() => vi.restoreAllMocks());

describe("public demo without AI (DEMO_AI unset = off)", () => {
  beforeEach(() => {
    h.session = "guest";
  });

  it("refuses every AI route for guests before reading their key or the request body, and nothing goes out", async () => {
    const form = new FormData();
    form.append("file", new File(["工号,姓名\n1,张三"], "people.csv", { type: "text/csv" }));
    form.append("officeId", "sample");
    const upload = new WatchedRequest("http://localhost:3000/api/assistant/upload", { method: "POST", headers: KEY_HEADERS, body: form });
    const requests: [string, WatchedRequest, (r: WatchedRequest) => Promise<Response>][] = [
      ["assistant chat", post({ message: "你好" }), (r) => chatRoute.POST(r)],
      ["assistant upload", upload, (r) => uploadRoute.POST(r)],
      ["assistant execute", post({ token: "t", confirm: true }), (r) => executeRoute.POST(r)],
      ["floor-plan recognition", post({ floorId: "f-sample", image }), (r) => floorplanRoute.POST(r)],
      ["photo → object", post({ image }), (r) => objectRoute.POST(r)],
      ["guest key check", post({ preset: "openai" }), (r) => byokRoute.POST(r)],
    ];
    for (const [name, req, call] of requests) {
      const res = await call(req);
      expect(res.status, name).toBe(403);
      expect(await res.json(), name).toEqual({ error: "demo_ai_off" });
      expect(req.headerReads.filter((n) => n.startsWith("x-ai-")), name).toEqual([]);
      expect(req.bodyRead, name).toBe(false);
    }
    // 对照：读请求头 / 请求体确实会被记下
    const control = post({ message: "你好" });
    control.headers.get("X-AI-Key");
    await control.json();
    expect(control.headerReads).toEqual(["x-ai-key"]);
    expect(control.bodyRead).toBe(true);
    const context = await contextRoute.GET(new Request("http://localhost:3000/api/assistant/context"));
    expect(context.status).toBe(403);
    expect(await context.json()).toMatchObject({ error: "demo_ai_off" });
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.run).not.toHaveBeenCalled();
    expect(h.execute).not.toHaveBeenCalled();
  });

  it("tells the browser AI is off, without anything about the server's model", async () => {
    const status = await (await statusRoute.GET()).json();
    expect(status).toEqual({ mode: "off", configured: false, vision: false, chat: null, visionModel: null, visionSame: true, canConfigure: false });
    expect(createTranslator("zh", zh)("ai.reminders.demo-off")).toContain("公开演示不运行 AI");
    expect(zh.errors.code.demo_ai_off).toContain("公开演示不运行 AI");
    expect(SOURCE_REPO_URL).toBe("https://github.com/ejbo/employee-seats");
  });

  it("refuses MCP for the guest account even with a valid token", async () => {
    const res = await mcpRoute.POST(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: { authorization: `Bearer ${MCP_TOKEN}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    );
    expect(res.status).toBe(403);
    expect(h.run).not.toHaveBeenCalled();
  });
});

describe("signed-in users on a demo instance without guest AI", () => {
  it("still use the server's model", async () => {
    h.session = "owner";
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ content: [{ type: "text", text: '{"message":"你好","tool":null}' }] }), { status: 200, headers: { "content-type": "application/json" } }));
    const res = await chatRoute.POST(post({ message: "你好" }));
    expect(res.status).toBe(200);
    expect(String(h.fetch.mock.calls[0][0])).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.stringify(h.fetch.mock.calls[0][1]?.headers)).not.toContain(GUEST_KEY);
    expect((await (await statusRoute.GET()).json())).toMatchObject({ mode: "server", configured: true, canConfigure: true });
  });
});
