import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { z } from "zod";
const mocks = vi.hoisted(() => ({ run: vi.fn(), execute: vi.fn(), user: vi.fn(), env: { AUTH_URL: "http://localhost:3000", MCP_CREDENTIALS: "", MCP_ALLOWED_ORIGINS: [] as string[] } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/assistant/service", () => ({ toolSchemas: { list_offices: z.object({}) }, toolDescriptions: { list_offices: "List offices" }, runAssistantTool: mocks.run, executeProposal: mocks.execute }));
import { POST, GET } from "@/app/api/mcp/route";
const secret = "test-token-with-more-than-thirty-two-characters";
function request(body: unknown, authorization = `Bearer ${secret}`, origin?: string) {
  return new Request("http://localhost:3000/api/mcp", { method: "POST", headers: { authorization, "content-type": "application/json", accept: "application/json, text/event-stream", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.env.MCP_CREDENTIALS = JSON.stringify([{ tokenHash: createHash("sha256").update(secret).digest("hex"), userId: "user" }]);
  mocks.user.mockResolvedValue({ id: "user", name: "Manager", email: "manager@example.com", employeeNo: "123", role: "USER", isActive: true, provider: "local", subject: "s1" });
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
    const list = await POST(request({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }));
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
    const res = await POST(request({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("demo_forbidden");
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("is switched off (404) until MCP_CREDENTIALS is configured", async () => {
    mocks.env.MCP_CREDENTIALS = "";
    expect((await POST(request({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }))).status).toBe(404);
    expect(mocks.user).not.toHaveBeenCalled();
  });
});
