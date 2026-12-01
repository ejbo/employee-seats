import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => {
  const db = {
    user: { findUnique: vi.fn() }, officePermission: { findUnique: vi.fn() }, office: { findUnique: vi.fn(), findMany: vi.fn() },
    floor: { findUnique: vi.fn() }, employee: { findMany: vi.fn() },
    seat: { findMany: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    auditLog: { findUnique: vi.fn(), create: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return { db, snapshot: vi.fn(), applyImport: vi.fn(), applyLayout: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: mocks.db }));
vi.mock("@/lib/env", () => ({ env: { AUTH_SECRET: "test-secret-at-least-16" } }));
vi.mock("@/lib/import/apply", () => ({ loadImportSnapshot: mocks.snapshot, applyImportInTransaction: mocks.applyImport }));
vi.mock("@/lib/floors/layout", () => ({ applyLayoutInTransaction: mocks.applyLayout }));
vi.mock("@/lib/ai/floorplan-recognize", () => ({ recognizeFloorPlan: vi.fn() }));
vi.mock("@/lib/export/seats-xlsx", () => ({ buildSeatTableXlsx: vi.fn() }));
import { executeProposal, runAssistantTool } from "@/lib/assistant/service";
import type { AssistantProposal } from "@/lib/assistant/schema";
const actor = { id: "user", name: "Manager", email: "manager@example.com", employeeNo: "123", role: "USER" as const, canChangePassword: false, guest: false };
const db = mocks.db;
beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(db));
  db.user.findUnique.mockResolvedValue({ isActive: true, role: "USER", provider: "local", subject: "u1" });
  db.officePermission.findUnique.mockResolvedValue({ role: "MANAGER" });
  db.floor.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, officeId: where.id === "2F" ? "north" : "south", name: where.id, version: 1 }));
  db.employee.findMany.mockResolvedValue([{ id: "e1", employeeNo: "001", name: "甲", seat: { id: "old1", code: "N1" } }, { id: "e2", employeeNo: "002", name: "乙", seat: { id: "old2", code: "N2" } }]);
  db.seat.findMany.mockResolvedValue([{ id: "new1", code: "S1", status: "ACTIVE", employeeId: null }, { id: "new2", code: "S2", status: "ACTIVE", employeeId: null }]);
});
async function preview() { return (await runAssistantTool(actor, "preview_move", { sourceFloorId: "2F", targetFloorId: "3F" })).proposal as AssistantProposal; }
describe("assistant shared authorization and execution", () => {
  it("only returns a preview until execution, then releases all before assigning", async () => {
    const p = await preview(); expect(p.token).toBeTruthy(); expect(db.seat.update).not.toHaveBeenCalled();
    await executeProposal(actor, p.token!);
    expect(db.seat.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["old1", "old2"] } }, data: { employeeId: null } });
    expect(db.seat.update).toHaveBeenCalledTimes(2);
    expect(db.seat.updateMany.mock.invocationCallOrder[0]).toBeLessThan(db.seat.update.mock.invocationCallOrder[0]);
    expect(db.auditLog.createMany).toHaveBeenCalled(); expect(db.auditLog.create).toHaveBeenCalled();
  });
  it("requires permission on both source and target offices", async () => {
    db.officePermission.findUnique.mockImplementation(async ({ where }: { where: { userId_officeId: { officeId: string } } }) => where.userId_officeId.officeId === "south" ? { role: "MANAGER" } : null);
    await expect(preview()).rejects.toMatchObject({ status: 403 });
    expect(db.seat.updateMany).not.toHaveBeenCalled();
  });
  it("rechecks revocation before execution", async () => {
    const p = await preview(); db.officePermission.findUnique.mockResolvedValue(null);
    await expect(executeProposal(actor, p.token!)).rejects.toMatchObject({ status: 403 });
    expect(db.seat.update).not.toHaveBeenCalled();
  });
  it("rejects a stale preview if a target becomes occupied", async () => {
    const p = await preview(); db.seat.findMany.mockResolvedValue([{ id: "new1", code: "S1", status: "ACTIVE", employeeId: "other" }, { id: "new2", code: "S2", status: "ACTIVE", employeeId: null }]);
    await expect(executeProposal(actor, p.token!)).rejects.toMatchObject({ code: "preview_stale" });
    expect(db.seat.updateMany).not.toHaveBeenCalled();
  });
  it("does not execute a completed token twice", async () => {
    const p = await preview(); db.auditLog.findUnique.mockResolvedValue({ after: { moved: 2 } });
    await expect(executeProposal(actor, p.token!)).resolves.toMatchObject({ alreadyApplied: true });
    expect(db.seat.update).not.toHaveBeenCalled();
  });
  it("does not offer an executable token for an invalid move", async () => {
    db.seat.findMany.mockResolvedValue([]);
    const p = await preview(); expect(p.errors.length).toBeGreaterThan(0); expect(p.token).toBeUndefined();
  });
  it("fails a requested employee missing from the source floor instead of moving a subset", async () => {
    await expect(runAssistantTool(actor, "preview_move", { sourceFloorId: "2F", targetFloorId: "3F", employeeNos: ["001", "unknown"] })).rejects.toMatchObject({ code: "employee_not_on_source_floor" });
  });
  it("refuses disabled accounts even if they had office grants", async () => {
    db.user.findUnique.mockResolvedValue({ isActive: false, role: "ADMIN" });
    await expect(preview()).rejects.toMatchObject({ status: 401 });
  });
});

describe("demo guests (bring-your-own-key assistant) get the same office narrowing as the UI", () => {
  const guest = { id: "guest", name: "访客", email: null, employeeNo: null, role: "ADMIN" as const, canChangePassword: false, guest: true };
  const SAMPLE = { createdById: null, description: "示例数据 · 华东总部" };
  const OWN = { createdById: "guest", description: "" };
  const SOMEONE_ELSES = { createdById: "owner", description: "" };
  const offices: Record<string, { createdById: string | null; description: string }> = {};
  beforeEach(() => {
    db.user.findUnique.mockResolvedValue({ isActive: true, role: "ADMIN", provider: "demo", subject: "guest" });
    db.office.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => offices[where.id] ?? null);
    offices.north = SAMPLE;
    offices.south = SAMPLE;
  });
  const guestPreview = async () => (await runAssistantTool(guest, "preview_move", { sourceFloorId: "2F", targetFloorId: "3F" })).proposal as AssistantProposal;

  it("may preview and execute inside sample offices", async () => {
    const p = await guestPreview();
    expect(p.token).toBeTruthy();
    await executeProposal(guest, p.token!);
    expect(db.seat.update).toHaveBeenCalledTimes(2);
    expect(db.officePermission.findUnique).not.toHaveBeenCalled();
  });
  it("may move people into an office the guest created", async () => {
    offices.south = OWN;
    await expect(guestPreview()).resolves.toMatchObject({ token: expect.any(String) });
  });
  it("is refused on offices created by other accounts (read-only), even with the ADMIN role", async () => {
    offices.south = SOMEONE_ELSES;
    await expect(guestPreview()).rejects.toMatchObject({ status: 403, code: "forbidden" });
    offices.south = SAMPLE;
    offices.north = SOMEONE_ELSES;
    await expect(guestPreview()).rejects.toMatchObject({ status: 403 });
    expect(db.seat.update).not.toHaveBeenCalled();
  });
  it("rechecks office ownership inside the execution transaction", async () => {
    const p = await guestPreview();
    offices.south = SOMEONE_ELSES;
    await expect(executeProposal(guest, p.token!)).rejects.toMatchObject({ status: 403 });
    expect(db.seat.updateMany).not.toHaveBeenCalled();
  });
  it("narrows the guest account even when the actor flag is missing (row rechecked in the database)", async () => {
    offices.south = SOMEONE_ELSES;
    await expect(runAssistantTool({ ...guest, guest: false }, "preview_move", { sourceFloorId: "2F", targetFloorId: "3F" })).rejects.toMatchObject({ status: 403 });
  });
  it("lists offices with canManage following the demo rules", async () => {
    db.office.findMany.mockResolvedValue([
      { id: "s", name: "示例", city: "上海", region: "华东", ...SAMPLE, floors: [], permissions: [] },
      { id: "o", name: "我的", city: "上海", region: "华东", ...OWN, floors: [], permissions: [] },
      { id: "x", name: "别人的", city: "上海", region: "华东", ...SOMEONE_ELSES, floors: [], permissions: [] },
    ]);
    const { offices: listed } = (await runAssistantTool(guest, "list_offices", {})) as { offices: { id: string; canManage: boolean; createdById?: unknown }[] };
    expect(listed.map((o) => [o.id, o.canManage])).toEqual([["s", true], ["o", true], ["x", false]]);
    expect(listed[0]).not.toHaveProperty("createdById");
  });
  it("never runs the server-configured vision model for a guest", async () => {
    await expect(runAssistantTool(guest, "recognize_floorplan", { floorId: "2F", image: { mime: "image/png", base64: "x".repeat(200) } })).rejects.toMatchObject({ code: "demo_forbidden" });
  });
});

describe("execution receipts", () => {
  it("records the account label (email / employee no.) on the execution receipt", async () => {
    const p = await preview();
    await executeProposal(actor, p.token!);
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actorLabel: "manager@example.com", actorName: "Manager", action: "assistant.execute" }) }));
  });
});

describe("MCP tool schemas", () => {
  it("exposes real tool schemas as JSON Schema, including optional empty image outlines", async () => {
    const { toolSchemas } = await import("@/lib/assistant/service");
    const { z } = await import("zod");
    for (const schema of Object.values(toolSchemas)) expect(() => z.toJSONSchema(schema, { target: "draft-7" })).not.toThrow();
    expect(toolSchemas.preview_layout.safeParse({ floorId: "f", cmPerUnit: 3, aspect: 1, recognized: { outline: [], workstations: [] } }).success).toBe(true);
  });
});
