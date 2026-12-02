/**
 * AI 路由：顶栏「AI 模型」背后的服务器设置（管理员，其他人只读，演示访客一律拒绝）与演示访客自带 key（DEMO_AI=byok）。
 * 会话、请求头、数据库都是假的（真实的 gateApi 门禁、真实的 byok / 预设 / 服务商代码，出站 fetch 被替换）。
 * DEMO_AI=off（默认）的拒绝见 ai-demo-off.test.ts。
 *
 * BYOK 的安全要求逐条覆盖：只连预设服务商的官方地址（自定义 / 本机 / 局域网地址即使手工构造也拒绝）、
 * key 不进数据库 / 审计 / 日志 / 响应、服务器配置的模型从不用于访客、访客 AI 调用按 IP 限次、全站同时进行的有上限。
 */
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  session: null as string | null,
  users: new Map<string, Row>(),
  settings: new Map<string, Row>(),
  offices: new Map<string, Row>(),
  floors: new Map<string, Row>(),
  audit: [] as Row[],
  dbCalls: [] as string[],
  fetch: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": "203.0.113.9" }) }));
vi.mock("@/lib/auth", () => ({ auth: async () => (h.session ? { user: { id: h.session } } : null) }));
vi.mock("@/lib/auth/registry", () => ({ isLocalAuthEnabled: false }));
vi.mock("@/lib/env", () => ({
  env: {
    DEMO_MODE: true, DEMO_WRITES_PER_MINUTE: 1000, DEMO_READS_PER_MINUTE: 1000, DEMO_MAX_UPLOAD_MB: 5, DEMO_MAX_IMPORT_ROWS: 500, DEMO_MAX_OFFICES: 20, DEMO_MAX_OBJECTS: 40,
    DEMO_AI: "byok", DEMO_AI_CALLS_PER_HOUR: 6, DEMO_AI_MAX_CONCURRENT: 2,
    MAX_UPLOAD_MB: 20, MAX_IMPORT_ROWS: 5000,
    AUTH_SECRET: "route-test-auth-secret-0123", AUTH_URL: "http://localhost:3000",
    LLM_PROVIDER: "anthropic", LLM_MODEL: "claude-env", ANTHROPIC_API_KEY: "sk-ant-owner-env-key-0000",
    MCP_CREDENTIALS: undefined, MCP_ALLOWED_ORIGINS: [],
  },
}));
vi.mock("@/lib/llm/egress", () => ({ llmFetch: h.fetch, LLMNetworkError: class extends Error {} }));
// 助手的业务工具在 assistant-service.test.ts 里测；这里只要一个能用的上下文
vi.mock("@/lib/assistant/service", () => ({
  toolSchemas: { list_offices: z.object({}) },
  toolDescriptions: { list_offices: "list" },
  runAssistantTool: async () => ({ offices: [] }),
  requireOffice: async () => undefined,
}));

/** 记下每一次数据库调用的参数（检查 key 从没进过数据库）。 */
function recorded<T extends object>(obj: T, path = ""): T {
  return new Proxy(obj, {
    get(target, prop) {
      const v = Reflect.get(target, prop) as unknown;
      if (typeof v === "function") return (...args: unknown[]) => { h.dbCalls.push(`${path}${String(prop)} ${inspect(args, { depth: 8 })}`); return (v as (...a: unknown[]) => unknown).apply(target, args); };
      if (v && typeof v === "object") return recorded(v as object, `${path}${String(prop)}.`);
      return v;
    },
  });
}

vi.mock("@/lib/db", () => ({
  prisma: recorded({
    user: { findUnique: async ({ where }: { where: { id: string } }) => h.users.get(where.id) ?? null },
    officePermission: { findUnique: async () => null, count: async () => 0 },
    office: { findUnique: async ({ where }: { where: { id: string } }) => h.offices.get(where.id) ?? null },
    floor: { findUnique: async ({ where }: { where: { id: string } }) => h.floors.get(where.id) ?? null },
    auditLog: { create: async ({ data }: { data: Row }) => void h.audit.push(data) },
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
  }),
}));

import * as aiRoute from "@/app/api/admin/ai/route";
import * as connectRoute from "@/app/api/admin/ai/connect/route";
import * as modelsRoute from "@/app/api/admin/ai/models/route";
import * as testRoute from "@/app/api/admin/ai/test/route";
import * as statusRoute from "@/app/api/ai/status/route";
import * as byokRoute from "@/app/api/ai/byok/route";
import * as chatRoute from "@/app/api/assistant/chat/route";
import * as floorplanRoute from "@/app/api/ai/floorplan/recognize/route";
import * as objectRoute from "@/app/api/ai/object/recognize/route";
import { invalidateAiSettings, currentLLMConfig } from "@/lib/llm";
import { GUEST_PRESETS, officialAddresses } from "@/lib/llm/byok-shared";
import { sealSecret } from "@/lib/llm/secret";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";

const GUEST = { id: "guest", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, passwordHash: null, provider: "demo", subject: "guest" };
const OWNER = { id: "owner", name: "Owner", email: "owner@example.com", employeeNo: null, role: "SUPER_ADMIN", isActive: true, passwordHash: null, provider: "local", subject: "s1" };
const STAFF = { id: "staff", name: "Staff", email: "staff@example.com", employeeNo: null, role: "USER", isActive: true, passwordHash: null, provider: "local", subject: "s2" };

const GUEST_KEY = "sk-proj-guest-own-key-7Hq2ZpX9";
const OWNER_DB_KEY = "sk-owner-db-key-in-settings-1111";
const OFFICIAL = new Set(GUEST_PRESETS.flatMap((p) => officialAddresses(p).map((a) => new URL(a).origin)));

const json = (body: unknown, method = "POST", headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/x", { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;
const byok = (over: Record<string, string> = {}, ip = "198.51.100.1") => ({ "x-ai-key": GUEST_KEY, "x-ai-provider": "openai", "x-ai-region": "0", "x-ai-model": "gpt-6.1-sol", "cf-connecting-ip": ip, ...over });
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status: 200, headers: { "content-type": "application/json" } });
const listed = (ids: string[]) => new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }), { status: 200, headers: { "content-type": "application/json" } });
const fetchedUrls = () => h.fetch.mock.calls.map(([url]) => String(url));

let logs: string[] = [];
beforeEach(() => {
  h.session = null;
  h.users = new Map<string, Row>([[GUEST.id, GUEST], [OWNER.id, OWNER], [STAFF.id, STAFF]]);
  h.settings = new Map();
  h.offices = new Map<string, Row>([["sample", { createdById: null, description: "示例数据 · 总部" }], ["others", { createdById: "owner", description: "" }]]);
  h.floors = new Map<string, Row>([["f-sample", { id: "f-sample", name: "2F", officeId: "sample" }], ["f-others", { id: "f-others", name: "3F", officeId: "others" }]]);
  h.audit = [];
  h.dbCalls = [];
  h.fetch.mockReset();
  invalidateAiSettings();
  logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logs.push(inspect(args, { depth: 8 })));
});
afterEach(() => {
  // 每条访客用例：没有任何一次出站请求去了预设表以外的主机
  if (h.session === "guest") for (const url of fetchedUrls()) expect(OFFICIAL.has(new URL(url).origin)).toBe(true);
  vi.restoreAllMocks();
});

describe("server AI settings (top-bar 「AI 模型」) for demo guests", () => {
  beforeEach(() => {
    h.session = "guest";
  });

  it("cannot read, change, list models, test or connect the server's AI settings", async () => {
    h.settings.set("chat", { slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-db", apiKeyEnc: null, keyHint: "9999", updatedAt: new Date() });
    const draft = { slot: "chat", kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-proj-abcdefghijk", model: "gpt" };
    const responses = [
      await aiRoute.GET(),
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
    expect(h.settings.get("chat")).toMatchObject({ model: "gpt-db" });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("see byok status and nothing about the server's model", async () => {
    h.settings.set("chat", { slot: "chat", preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-db", apiKeyEnc: null, keyHint: "9999", updatedAt: new Date() });
    const status = await (await statusRoute.GET()).json();
    expect(status).toEqual({ mode: "byok", configured: false, vision: false, chat: null, visionModel: null, visionSame: true, canConfigure: false });
  });
});

describe("guest bring-your-own-key: SSRF guard", () => {
  beforeEach(() => {
    h.session = "guest";
  });

  it("connects only to a preset's official address and never follows redirects", async () => {
    h.fetch.mockResolvedValue(listed(["gpt-6.1-sol", "gpt-6-astra"]));
    const res = await byokRoute.POST(json({ preset: "openai" }, "POST", { "x-ai-key": GUEST_KEY, "cf-connecting-ip": "198.51.100.2" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ preset: "openai", region: 0, model: "gpt-6.1-sol" });
    expect(fetchedUrls()).toEqual(["https://api.openai.com/v1/models"]);
    expect(h.fetch.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  });

  it("refuses a base URL in the body, and custom / local / LAN providers, without any outbound request", async () => {
    const ip = { "x-ai-key": GUEST_KEY, "cf-connecting-ip": "198.51.100.3" };
    const crafted = [
      await byokRoute.POST(json({ preset: "openai", baseUrl: "http://192.168.1.10:11434/v1" }, "POST", ip)),
      await byokRoute.POST(json({ preset: "custom" }, "POST", ip)),
      await byokRoute.POST(json({ preset: "ollama" }, "POST", ip)),
      await byokRoute.POST(json({ preset: "vllm" }, "POST", ip)),
      await byokRoute.POST(json({ preset: "lmstudio" }, "POST", ip)),
      await byokRoute.POST(json({ preset: "http://10.0.0.5/v1" }, "POST", ip)),
    ];
    for (const res of crafted) expect(res.status).toBe(400);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("ignores address headers and refuses unknown providers or out-of-range regions on AI requests", async () => {
    h.fetch.mockResolvedValue(reply('{"message":"你好","tool":null}'));
    const ok = await chatRoute.POST(json({ message: "你好" }, "POST", byok({ "x-ai-base-url": "http://192.168.1.1/v1", "x-forwarded-host": "10.0.0.1", host: "127.0.0.1" }, "198.51.100.4")));
    expect(ok.status).toBe(200);
    expect(fetchedUrls()).toEqual(["https://api.openai.com/v1/chat/completions"]);
    h.fetch.mockClear();
    const crafted: Record<string, string>[] = [{ "x-ai-provider": "ollama" }, { "x-ai-provider": "custom" }, { "x-ai-region": "7" }, { "x-ai-region": "-1" }, { "x-ai-region": "http://10.0.0.1" }, { "x-ai-model": "../../admin" }];
    for (const over of crafted) {
      const res = await chatRoute.POST(json({ message: "你好" }, "POST", byok(over, "198.51.100.4")));
      expect(res.status).toBe(400);
      expect(await errorOf(res)).toBe("byok_invalid");
    }
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("accepts only preset models or models the provider lists", async () => {
    h.fetch.mockResolvedValueOnce(listed(["gpt-6.1-sol", "gpt-6-astra"]));
    const res = await chatRoute.POST(json({ message: "你好" }, "POST", byok({ "x-ai-model": "gpt-made-up" }, "198.51.100.5")));
    expect(res.status).toBe(400);
    expect(fetchedUrls()).toEqual(["https://api.openai.com/v1/models"]);
    h.fetch.mockReset();
    h.fetch.mockResolvedValueOnce(listed(["gpt-6.1-sol", "gpt-5-listed"])).mockResolvedValueOnce(reply('{"message":"好","tool":null}'));
    const listedModel = await chatRoute.POST(json({ message: "你好" }, "POST", byok({ "x-ai-model": "gpt-5-listed" }, "198.51.100.5")));
    expect(listedModel.status).toBe(200);
  });
});

describe("guest bring-your-own-key: the key stays the guest's", () => {
  beforeEach(() => {
    h.session = "guest";
  });

  it("is used for this request only: never stored, audited, logged or echoed — even when the provider echoes it", async () => {
    h.fetch.mockResolvedValueOnce(reply('{"message":"你好","tool":null}'));
    const ok = await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.6")));
    expect(ok.status).toBe(200);
    const okText = await ok.text();
    // 服务商把 key 原样写在报错里
    h.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: `Bad request for key ${GUEST_KEY}` } }), { status: 400, headers: { "content-type": "application/json" } }));
    const failed = await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.6")));
    expect(failed.status).toBe(502);
    const failedText = await failed.text();
    // 户型图识别会写审计
    h.fetch.mockResolvedValueOnce(reply('{"rooms":[],"walls":[],"doors":[],"scaleHints":[]}'));
    const recognized = await floorplanRoute.POST(json({ floorId: "f-sample", image: { mime: "image/png", base64: "A".repeat(200) } }, "POST", byok({}, "198.51.100.6")));
    expect(recognized.status).toBe(200);
    expect(h.audit).toHaveLength(1);
    // 连接检查失败（key 无效）
    h.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${GUEST_KEY}` } }), { status: 401, headers: { "content-type": "application/json" } }));
    const rejected = await byokRoute.POST(json({ preset: "openai" }, "POST", { "x-ai-key": GUEST_KEY, "cf-connecting-ip": "198.51.100.6" }));
    expect(rejected.status).toBe(502);
    const rejectedText = await rejected.text();

    for (const text of [okText, failedText, rejectedText, ...h.dbCalls, JSON.stringify(h.audit), ...logs]) expect(text).not.toContain(GUEST_KEY);
    expect(h.dbCalls.some((c) => c.startsWith("aiModelSetting"))).toBe(false);
    // key 确实发给了服务商（只发给官方地址）
    for (const [url, init] of h.fetch.mock.calls) {
      expect(OFFICIAL.has(new URL(String(url)).origin)).toBe(true);
      expect(JSON.stringify(init?.headers ?? {})).toContain(GUEST_KEY);
    }
  });

  it("never falls back to the server's model: no key → 503 pointing to the top-bar 「AI 模型」, and the owner's keys are never sent", async () => {
    h.settings.set("chat", { slot: "chat", preset: "deepseek", kind: "openai", baseUrl: "https://api.deepseek.com", model: "deepseek-v4-pro", apiKeyEnc: sealSecret(OWNER_DB_KEY, "route-test-auth-secret-0123"), keyHint: "1111", updatedAt: new Date() });
    const headers = { "cf-connecting-ip": "198.51.100.7" };
    const noKey = [
      await chatRoute.POST(json({ message: "你好" }, "POST", headers)),
      await floorplanRoute.POST(json({ floorId: "f-sample", image: { mime: "image/png", base64: "A".repeat(200) } }, "POST", headers)),
      await objectRoute.POST(json({ image: { mime: "image/png", base64: "A".repeat(200) } }, "POST", headers)),
    ];
    for (const res of noKey) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: "ai_not_configured", message: createTranslator("zh", zh)("ai.reminders.guest-key") });
    }
    expect(h.fetch).not.toHaveBeenCalled();
    h.fetch.mockResolvedValue(reply('{"message":"你好","tool":null}'));
    expect((await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.7")))).status).toBe(200);
    for (const [url, init] of h.fetch.mock.calls) {
      const sent = `${String(url)} ${JSON.stringify(init?.headers ?? {})}`;
      expect(sent).not.toContain(OWNER_DB_KEY);
      expect(sent).not.toContain("sk-ant-owner-env-key");
      expect(sent).not.toContain("deepseek");
    }
  });

  it("still honours the demo office rules for recognition (read-only offices refused)", async () => {
    const res = await floorplanRoute.POST(json({ floorId: "f-others", image: { mime: "image/png", base64: "A".repeat(200) } }, "POST", byok({}, "198.51.100.8")));
    expect(res.status).toBe(403);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("rate-limits guest AI calls per IP (DEMO_AI_CALLS_PER_HOUR)", async () => {
    h.fetch.mockImplementation(async () => reply('{"message":"好","tool":null}'));
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.9")))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
    expect(h.fetch).toHaveBeenCalledTimes(6);
    // 另一个 IP 不受影响；连接检查也计数
    expect((await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.10")))).status).toBe(200);
    const limited = await byokRoute.POST(json({ preset: "openai" }, "POST", { "x-ai-key": GUEST_KEY, "cf-connecting-ip": "198.51.100.9" }));
    expect(limited.status).toBe(429);
  });

  it("caps guest AI calls running at once across the site (DEMO_AI_MAX_CONCURRENT) with a friendly 429", async () => {
    const pending: ((r: Response) => void)[] = [];
    h.fetch.mockImplementation(() => new Promise<Response>((resolve) => pending.push(resolve)));
    const first = chatRoute.POST(json({ message: "一" }, "POST", byok({}, "198.51.100.21")));
    const second = chatRoute.POST(json({ message: "二" }, "POST", byok({}, "198.51.100.22")));
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    // 第三个（另一个 IP，每小时的次数还很多）：全站已满，直接请稍后再试，不排队、不出站
    const third = await chatRoute.POST(json({ message: "三" }, "POST", byok({}, "198.51.100.23")));
    expect(third.status).toBe(429);
    expect(await third.json()).toMatchObject({ error: "ai_busy" });
    // 连接检查也占名额
    const connect = await byokRoute.POST(json({ preset: "openai" }, "POST", { "x-ai-key": GUEST_KEY, "cf-connecting-ip": "198.51.100.24" }));
    expect(connect.status).toBe(429);
    expect(await errorOf(connect)).toBe("ai_busy");
    expect(h.fetch).toHaveBeenCalledTimes(2);
    for (const resolve of pending.splice(0)) resolve(reply('{"message":"好","tool":null}'));
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
    // 名额还回来了；被「正忙」拒掉的那次没扣这个 IP 每小时的次数（6 次都还在）
    h.fetch.mockImplementation(async () => reply('{"message":"好","tool":null}'));
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await chatRoute.POST(json({ message: "你好" }, "POST", byok({}, "198.51.100.23")))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });

  it("is not accepted from signed-in users: they use the server's model and the guest connect route is refused", async () => {
    h.session = "owner";
    expect((await byokRoute.POST(json({ preset: "openai" }, "POST", { "x-ai-key": GUEST_KEY }))).status).toBe(403);
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ content: [{ type: "text", text: '{"message":"你好","tool":null}' }] }), { status: 200, headers: { "content-type": "application/json" } }));
    expect((await chatRoute.POST(json({ message: "你好" }, "POST", byok()))).status).toBe(200);
    const [url, init] = h.fetch.mock.calls[0];
    expect(String(url)).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.stringify(init?.headers)).not.toContain(GUEST_KEY);
  });
});

describe("AI settings saved from the top-bar 「AI 模型」 dialog", () => {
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
    expect((await (await statusRoute.GET()).json())).toMatchObject({ mode: "server", configured: true, canConfigure: true, chat: { name: "DeepSeek", model: "deepseek-v4-pro" } });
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

  it("are admin-only: other signed-in users see which provider and model are in use, read-only and without secrets", async () => {
    await aiRoute.PUT(json({ slot: "chat", preset: "deepseek", kind: "openai", baseUrl: "https://api.deepseek.com", apiKey: "sk-deepseek-secret-4321", model: "deepseek-v4-pro" }, "PUT"));
    h.session = "staff";
    const writes = [
      await aiRoute.GET(),
      await aiRoute.PUT(json({ slot: "chat", kind: "openai", baseUrl: "https://x.example/v1", model: "m" }, "PUT")),
      await aiRoute.DELETE(json({ slot: "chat" }, "DELETE")),
      await connectRoute.POST(json({ slot: "chat", preset: "openai", apiKey: "sk-proj-abcdefghijk" })),
      await modelsRoute.POST(json({ slot: "chat" })),
      await testRoute.POST(json({ slot: "chat" })),
    ];
    for (const res of writes) expect(res.status).toBe(403);
    expect(h.fetch).not.toHaveBeenCalled();
    const status = await (await statusRoute.GET()).json();
    expect(status).toEqual({
      mode: "server",
      configured: true,
      vision: true,
      chat: { name: "DeepSeek", preset: "deepseek", model: "deepseek-v4-pro" },
      visionModel: { name: "DeepSeek", preset: "deepseek", model: "deepseek-v4-pro" },
      visionSame: true,
      canConfigure: false,
    });
    expect(JSON.stringify(status)).not.toMatch(/4321|secret|api\.deepseek\.com/);
  });
});
