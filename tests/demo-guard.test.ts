/**
 * gateApi / getActor / loadOfficeCapabilities in demo mode, with the session,
 * the request headers and the database faked (src/lib/auth/guards.ts is the one
 * place every API route goes through).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_OFFICE_MARKER } from "@/lib/demo/marker";

const h = vi.hoisted(() => {
  const state = {
    sessionUserId: null as string | null,
    headers: new Headers(),
    demo: true,
    users: new Map<string, Record<string, unknown>>(),
    offices: new Map<string, { createdById: string | null; description: string }>(),
  };
  return { state };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => h.state.headers }));
vi.mock("@/lib/auth", () => ({ auth: async () => (h.state.sessionUserId ? { user: { id: h.state.sessionUserId } } : null) }));
vi.mock("@/lib/auth/registry", () => ({ isLocalAuthEnabled: true }));
vi.mock("@/lib/env", () => ({
  get env() {
    return {
      DEMO_MODE: h.state.demo,
      DEMO_WRITES_PER_MINUTE: 3,
      DEMO_READS_PER_MINUTE: 5,
      DEMO_MAX_UPLOAD_MB: 2,
      DEMO_MAX_IMPORT_ROWS: 50,
      DEMO_MAX_OFFICES: 1,
      DEMO_MAX_OBJECTS: 1,
      MAX_UPLOAD_MB: 20,
      MAX_IMPORT_ROWS: 5000,
    };
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => h.state.users.get(where.id) ?? null },
    office: { findUnique: async ({ where }: { where: { id: string } }) => h.state.offices.get(where.id) ?? null },
    officePermission: { findUnique: async () => null },
  },
}));

const GUEST = { id: "guest", name: "访客", email: null, employeeNo: null, role: "ADMIN", isActive: true, passwordHash: null, provider: "demo", subject: "guest" };
const OWNER = { id: "owner", name: "Owner", email: "owner@example.com", employeeNo: null, role: "SUPER_ADMIN", isActive: true, passwordHash: "x", provider: "local", subject: "s1" };

async function load() {
  vi.resetModules();
  (globalThis as { seatsDemoLimiters?: unknown }).seatsDemoLimiters = undefined;
  return import("@/lib/auth/guards");
}

async function errorOf(res: Response): Promise<string> {
  return ((await res.json()) as { error: string }).error;
}

beforeEach(() => {
  h.state.demo = true;
  h.state.headers = new Headers({ "cf-connecting-ip": "203.0.113.1" });
  h.state.users = new Map<string, Record<string, unknown>>([
    [GUEST.id, GUEST],
    [OWNER.id, OWNER],
  ]);
  h.state.offices = new Map([
    ["sample", { createdById: null, description: DEMO_OFFICE_MARKER }],
    ["mine", { createdById: "guest", description: "" }],
    ["owners", { createdById: "owner", description: "" }],
  ]);
});

describe("demo-mode guards", () => {
  it("marks the guest and keeps the owner a normal account", async () => {
    const g = await load();
    h.state.sessionUserId = "guest";
    expect(await g.getActor()).toMatchObject({ id: "guest", guest: true, canChangePassword: false });
    h.state.sessionUserId = "owner";
    expect(await g.getActor()).toMatchObject({ id: "owner", guest: false, canChangePassword: true });
  });

  it("treats a leftover guest session as signed out once demo mode is off", async () => {
    h.state.demo = false;
    const g = await load();
    h.state.sessionUserId = "guest";
    expect(await g.getActor()).toBeNull();
    const gate = await g.gateApi();
    expect(gate.ok).toBe(false);
    if (!gate.ok) expect(gate.response.status).toBe(401);
  });

  it("refuses guest-denied routes for guests only", async () => {
    const g = await load();
    h.state.sessionUserId = "guest";
    const refused = await g.gateApi({ role: "ADMIN", guest: "deny" });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.response.status).toBe(403);
      expect(await errorOf(refused.response)).toBe("demo_forbidden");
    }
    // the guest is never a super admin
    const superOnly = await g.gateApi({ role: "SUPER_ADMIN" });
    expect(superOnly.ok).toBe(false);
    h.state.sessionUserId = "owner";
    expect((await g.gateApi({ role: "ADMIN", guest: "deny" })).ok).toBe(true);
  });

  it("scopes office access by who created the office", async () => {
    const g = await load();
    h.state.sessionUserId = "guest";
    expect((await g.gateApi({ office: "sample", need: "MANAGER" })).ok).toBe(true);
    expect((await g.gateApi({ office: "mine", need: "MANAGER" })).ok).toBe(true);
    const other = await g.gateApi({ office: "owners", need: "EDITOR", read: true });
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.response.status).toBe(403);
    const actor = (await g.getActor())!;
    expect(await g.loadOfficeCapabilities(actor, "sample")).toMatchObject({ canEditLayout: true, canGrantEditor: false, canManageOffice: false });
    expect(await g.loadOfficeCapabilities(actor, "mine")).toMatchObject({ canManageOffice: true, canGrantEditor: false });
    expect(await g.loadOfficeCapabilities(actor, "missing")).toMatchObject({ canAssign: false });
  });

  it("rate-limits guest writes and reads per address, separately", async () => {
    const g = await load();
    h.state.sessionUserId = "guest";
    for (let i = 0; i < 3; i++) expect((await g.gateApi()).ok).toBe(true);
    const limited = await g.gateApi();
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.response.status).toBe(429);
      expect(limited.response.headers.get("retry-after")).toBe("20");
      expect(await errorOf(limited.response)).toBe("rate_limited");
    }
    // reads have their own bucket
    expect((await g.gateApi({ read: true })).ok).toBe(true);
    // another address is not affected
    h.state.headers = new Headers({ "cf-connecting-ip": "203.0.113.2" });
    expect((await g.gateApi()).ok).toBe(true);
    // the owner is never limited
    h.state.headers = new Headers({ "cf-connecting-ip": "203.0.113.1" });
    h.state.sessionUserId = "owner";
    for (let i = 0; i < 10; i++) expect((await g.gateApi()).ok).toBe(true);
  });

  it("refuses oversized guest request bodies before reading them", async () => {
    const g = await load();
    h.state.sessionUserId = "guest";
    h.state.headers = new Headers({ "cf-connecting-ip": "203.0.113.3", "content-length": String(10 * 1024 * 1024) });
    const big = await g.gateApi();
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.response.status).toBe(413);
    const pre = await g.guestPrecheck();
    expect(pre?.status).toBe(413);
    h.state.headers = new Headers({ "cf-connecting-ip": "203.0.113.3", "content-length": "1000" });
    expect(await g.guestPrecheck()).toBeNull();
    expect((await g.guestPrecheck({ guest: "deny" }))?.status).toBe(403);
    h.state.sessionUserId = "owner";
    expect(await g.guestPrecheck({ guest: "deny" })).toBeNull();
  });

  it("changes nothing when demo mode is off", async () => {
    h.state.demo = false;
    const g = await load();
    h.state.sessionUserId = "owner";
    for (let i = 0; i < 10; i++) expect((await g.gateApi({ guest: "deny" })).ok).toBe(true);
    expect(await g.guestPrecheck({ guest: "deny" })).toBeNull();
  });
});
