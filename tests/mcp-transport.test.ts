import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { z } from "zod";
type TokenRow = { id: string; userId: string; tokenHash: string; lastUsedAt: Date | null };
const mocks = vi.hoisted(() => ({ run: vi.fn(), execute: vi.fn(), user: vi.fn(), tokens: [] as TokenRow[], touched: vi.fn(), env: { AUTH_URL: "http://localhost:3000", MCP_CREDENTIALS: "", MCP_ALLOWED_ORIGINS: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: mocks.user },
    mcpToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => mocks.tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      findFirst: async () => mocks.tokens[0] ?? null,
      updateMany: async (args: { where: { id: string }; data: { lastUsedAt: Date } }) => {
        mocks.touched(args);
        for (const t of mocks.tokens) if (t.id === args.where.id) t.lastUsedAt = args.data.lastUsedAt;
        return { count: 1 };
      },
    },
  },
}));
vi.mock("@/lib/assistant/service", () => ({ toolSchemas: { list_offices: z.object({}) }, toolDescriptions: { list_offices: "List offices" }, runAssistantTool: mocks.run, executeProposal: mocks.execute }));
import { POST, GET } from "@/app/api/mcp/route";
const secret = "test-token-with-more-than-thirty-two-characters";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function request(body: unknown, authorization = `Bearer ${secret}`, origin?: string) {
  return new Request("http://localhost:3000/api/mcp", { method: "POST", headers: { authorization, "content-type": "application/json", accept: "application/json, text/event-stream", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });
}
const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
const MANAGER = { id: "user", name: "Manager", email: "manager@example.com", employeeNo: "123", role: "USER", isActive: true, provider: "local", subject: "s1" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.tokens = [];
  mocks.env.MCP_CREDENTIALS = JSON.stringify([{ tokenHash: sha(secret), userId: "user" }]);
  mocks.user.mockResolvedValue(MANAGER);
  mocks.run.mockResolvedValue({ offices: [{ id: "o1" }] });
});
describe("MCP Streamable HTTP", () => {
  it("negotiates initialization using the official SDK", async () => {
    const res = await POST(request({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } }));
    expect(res.status).toBe(200);
    expect((await res.json()).result.serverInfo.name).toBe("employee-seats");
    expect(res.headers.get("mcp-session-id")).toBeNull();
  });
  it("lists tools and calls the same service as the built-in assistant", async () => {
    const list = await POST(request(listTools));
    const names = (await list.json()).result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("execute_proposal"); expect(names).toContain("preview_roster_file");
    const call = await POST(request({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_offices", arguments: {} } }));
    expect(JSON.parse((await call.json()).result.content[0].text)).toEqual({ offices: [{ id: "o1" }] });
    expect(mocks.run).toHaveBeenCalledWith(expect.objectContaining({ id: "user" }), "list_offices", {}, expect.any(AbortSignal));
  });
  it("requires explicit confirmation for an execute call", async () => {
    const res = await POST(request({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "execute_proposal", arguments: { token: "test" } } }));
    expect((await res.json()).result.isError).toBe(true); expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("rejects anonymous, invalid token, inactive account and foreign origin", async () => {
    expect((await POST(request({}, ""))).status).toBe(401);
    expect((await POST(request({}, "Bearer invalid"))).status).toBe(401);
    expect((await POST(request({}, undefined, "https://foreign.invalid"))).status).toBe(403);
    mocks.user.mockResolvedValue({ isActive: false });
    expect((await POST(request({}))).status).toBe(401);
    expect(GET().status).toBe(405);
  });
  it("refuses the shared demo guest account even with a valid token", async () => {
    mocks.user.mockResolvedValue({ id: "user", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, provider: "demo", subject: "guest" });
    const res = await POST(request(listTools));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("demo_forbidden");
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("is switched off (404) until a token exists or MCP_CREDENTIALS is configured", async () => {
    mocks.env.MCP_CREDENTIALS = "";
    expect((await POST(request(listTools))).status).toBe(404);
    expect(mocks.user).not.toHaveBeenCalled();
  });
});

describe("MCP with personal access tokens from the database", () => {
  const dbToken = "esk_" + "a".repeat(43);
  beforeEach(() => {
    mocks.env.MCP_CREDENTIALS = "";
    mocks.tokens = [{ id: "t1", userId: "user", tokenHash: sha(dbToken), lastUsedAt: null }];
  });
  it("accepts a token created on the MCP page, acting as its user, and records when it was used", async () => {
    const res = await POST(request(listTools, `Bearer ${dbToken}`));
    expect(res.status).toBe(200);
    expect(mocks.user).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "user" } }));
    expect(mocks.tokens[0].lastUsedAt).toBeInstanceOf(Date);
    // 一分钟内再用不重复写库
    await POST(request(listTools, `Bearer ${dbToken}`));
    expect(mocks.touched).toHaveBeenCalledTimes(1);
  });
  it("refuses a revoked token (row deleted) while the endpoint stays on for others", async () => {
    mocks.tokens.push({ id: "t2", userId: "other", tokenHash: sha("esk_" + "b".repeat(43)), lastUsedAt: null });
    mocks.tokens.shift();
    const res = await POST(request(listTools, `Bearer ${dbToken}`));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("Bearer");
    expect(mocks.user).not.toHaveBeenCalled();
  });
  it("turns the endpoint off again once the last token is revoked", async () => {
    mocks.tokens = [];
    expect((await POST(request(listTools, `Bearer ${dbToken}`))).status).toBe(404);
  });
  it("refuses a token that somehow belongs to the demo guest account", async () => {
    mocks.user.mockResolvedValue({ id: "user", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, provider: "demo", subject: "guest" });
    const res = await POST(request(listTools, `Bearer ${dbToken}`));
    expect(res.status).toBe(403);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("still accepts MCP_CREDENTIALS alongside database tokens", async () => {
    mocks.env.MCP_CREDENTIALS = JSON.stringify([{ tokenHash: sha(secret), userId: "user" }]);
    expect((await POST(request(listTools))).status).toBe(200);
    expect((await POST(request(listTools, `Bearer ${dbToken}`))).status).toBe(200);
  });
});
