import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import type { Actor } from "@/lib/auth/guards";
import { effectiveOfficeRank, isAdmin } from "@/lib/permissions";
import { actorLabel, writeAudit, writeAuditMany, type Db } from "@/lib/audit";
import { guestOfficeAccess, guestOfficeCapabilities, isGuestAccount } from "@/lib/demo/mode";
import { loadImportSnapshot, applyImportInTransaction } from "@/lib/import/apply";
import { computeImportDiff } from "@/lib/import/diff";
import { accountMatchKey } from "@/lib/employee-key";
import { applyLayoutInTransaction } from "@/lib/floors/layout";
import { layoutSaveSchema } from "@/lib/floors/ops-schema";
import { parseDecor } from "@/lib/map/schema";
import { recognizedSchema, toFloorElements } from "@/lib/ai/floorplan";
import { recognizeFloorPlan } from "@/lib/ai/floorplan-recognize";
import { isLLMConfigured } from "@/lib/llm";
import { notConfiguredFor } from "@/lib/llm/not-configured";
import { buildSeatTableXlsx } from "@/lib/export/seats-xlsx";
import { signProposal, verifyProposal } from "./token";
import { moveInputSchema, rosterRowSchema, type AssistantProposal } from "./schema";
import { planMove } from "./move";

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const id = z.string().min(1).max(64);
const rosterInput = z.object({ officeId: id, mode: z.enum(["merge", "replace"]).default("merge"), rows: z.array(rosterRowSchema).min(1).max(5000) });
const layoutInput = z.object({ floorId: id, recognized: recognizedSchema, cmPerUnit: z.number().positive().max(50), aspect: z.number().positive().max(10) });
const planSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("roster"), input: rosterInput, expectedHash: z.string(), stateHash: z.string() }),
  z.object({ kind: z.literal("move"), input: moveInputSchema, stateHash: z.string() }),
  z.object({ kind: z.literal("layout"), floorId: id, body: layoutSaveSchema }),
]);

/**
 * 每次读写前（含执行事务内）重新核对账号与办公室授权：停用账号、撤销授权立即生效。rank 默认 MANAGER。
 * 演示访客（只能经助手、带自己的 key 来；MCP 不对访客开放）按办公室归属收窄，与界面相同（demo/mode.ts）：
 * 示例办公室可编辑、自己建的可管理、别人建的只读。
 */
export async function requireOffice(db: Db, actor: Actor, officeId: string, rank = 2) {
  const user = await db.user.findUnique({ where: { id: actor.id }, select: { isActive: true, role: true, provider: true, subject: true } });
  if (!user?.isActive) throw new ApiError(401, "unauthenticated");
  if (actor.guest || isGuestAccount(user)) {
    const office = await db.office.findUnique({ where: { id: officeId }, select: { createdById: true, description: true } });
    if (!office) throw new ApiError(404, "not_found");
    if (guestOfficeCapabilities(guestOfficeAccess(office, actor.id)).rank < rank) throw new ApiError(403, "forbidden", { message: "演示中这个办公室只读：示例办公室和你自己建的办公室可以修改" });
    return;
  }
  const grant = isAdmin(user.role) ? null : await db.officePermission.findUnique({ where: { userId_officeId: { userId: actor.id, officeId } } });
  if (effectiveOfficeRank(user.role, grant?.role) < rank) throw new ApiError(403, "forbidden", { message: "没有该办公室的操作权限" });
}
async function rosterState(db: Db, actor: Actor, input: z.infer<typeof rosterInput>) {
  await requireOffice(db, actor, input.officeId);
  const snapshot = await loadImportSnapshot(db, input.officeId);
  // Sort before hashing: database row order is not stable.
  snapshot.seats.sort((a, b) => a.id.localeCompare(b.id));
  snapshot.employees.sort((a, b) => a.id.localeCompare(b.id));
  snapshot.departmentNames.sort();
  const diff = computeImportDiff({ ...input, snapshot, actorIsAdmin: isAdmin(actor.role) && !actor.guest });
  const touched = new Set(input.rows.map((r) => accountMatchKey(r.employeeNo)));
  const sourceOffices = new Set(snapshot.employees.filter((e) => touched.has(e.employeeKey) && e.seat).map((e) => e.seat!.officeId));
  for (const officeId of sourceOffices) await requireOffice(db, actor, officeId);
  return { diff, snapshot, stateHash: hash(snapshot) };
}
async function moveState(db: Db, actor: Actor, input: z.infer<typeof moveInputSchema>) {
  const [source, target] = await Promise.all([db.floor.findUnique({ where: { id: input.sourceFloorId } }), db.floor.findUnique({ where: { id: input.targetFloorId } })]);
  if (!source || !target) throw new ApiError(404, "not_found");
  await requireOffice(db, actor, source.officeId);
  await requireOffice(db, actor, target.officeId);
  const [employees, targets] = await Promise.all([
    db.employee.findMany({ where: { isActive: true, seat: { floorId: source.id }, ...(input.department ? { department: { name: input.department } } : {}) }, select: { id: true, employeeNo: true, name: true, seat: { select: { id: true, code: true } } }, orderBy: { id: "asc" }, take: 2001 }),
    db.seat.findMany({ where: { floorId: target.id }, select: { id: true, code: true, status: true, employeeId: true }, orderBy: { id: "asc" } }),
  ]);
  if (employees.length > 2000) throw new ApiError(400, "too_many_rows", { message: "单次搬迁最多 2000 人，请按部门分批" });
  const keys = input.employeeNos?.map(accountMatchKey);
  if (keys && new Set(keys).size !== keys.length) throw new ApiError(400, "duplicate_employee");
  const chosen = keys ? keys.map((key) => employees.find((e) => accountMatchKey(e.employeeNo) === key)) : employees;
  if (chosen.some((e) => !e)) throw new ApiError(400, "employee_not_on_source_floor", { message: "部分工号不在来源楼层或部门，请核对范围" });
  const people = chosen.filter((e): e is (typeof employees)[number] => !!e).map((e) => ({ id: e.id, name: e.name, employeeNo: e.employeeNo, seatId: e.seat!.id, code: e.seat!.code }));
  const plan = planMove(people, targets, input.targetSeatCodes);
  return { ...plan, source, target, stateHash: hash({ people, targets }) };
}
function proposal(actor: Actor, view: AssistantProposal, payload: z.infer<typeof planSchema>): AssistantProposal {
  return view.errors.length ? view : { ...view, ...signProposal(actor.id, payload, env.AUTH_SECRET) };
}

export const toolSchemas = {
  list_offices: z.object({}),
  find_employees: z.object({ query: z.string().max(100).optional(), floorId: id.optional(), department: z.string().max(64).optional(), limit: z.number().int().min(1).max(200).default(100) }),
  list_seats: z.object({ floorId: id, freeOnly: z.boolean().default(false), offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(500).default(200) }),
  preview_roster: rosterInput,
  preview_move: moveInputSchema,
  export_seats: z.object({ officeId: id.optional(), floorId: id.optional() }).refine((v) => v.officeId || v.floorId, "指定办公室或楼层"),
  recognize_floorplan: z.object({ floorId: id, image: z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(100).max(12_000_000) }), hints: z.string().max(500).optional(), pass: z.enum(["layout", "workstations"]).optional() }),
  preview_layout: layoutInput,
};
export type AssistantTool = keyof typeof toolSchemas;
export const toolDescriptions: Record<AssistantTool, string> = {
  list_offices: "列出办公室、楼层及当前用户可操作范围。先用真实 ID 确认范围。",
  find_employees: "按姓名/工号、楼层或部门查询员工；结果含当前工位，不修改数据。",
  list_seats: "分页查询指定楼层工位；freeOnly 只返回可用空位。",
  preview_roster: "预览花名册导入/员工调整。默认 merge 保留未提及字段和人员；replace 会释放表外占用者。不执行写入。",
  preview_move: "预览整层/部门/指定工号跨楼层或办公室搬迁。源和目标均需 MANAGER 权限；不挤出他人。指定 targetSeatCodes 时按 employeeNos 顺序对应，否则按自然编号匹配空位。",
  export_seats: "导出办公室或楼层座位表为 Excel 文件。",
  recognize_floorplan: "识别户型图的房间、工位区、桌面编号及朝向；坐标归一化到 0–1000。只识别，不写入。",
  preview_layout: "按确认的真实比例将识别结果转换为可编辑布局，预览追加房间/区域/工位；不自动覆写已有工位。",
};

export async function runAssistantTool(actor: Actor, name: AssistantTool, raw: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
  if (name === "list_offices") {
    const offices = await prisma.office.findMany({ select: { id: true, name: true, city: true, region: true, createdById: true, description: true, floors: { select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }, permissions: { where: { userId: actor.id }, select: { role: true } } }, orderBy: [{ region: "asc" }, { city: "asc" }, { sortOrder: "asc" }, { name: "asc" }] });
    const rank = (o: (typeof offices)[number]) => (actor.guest ? guestOfficeCapabilities(guestOfficeAccess(o, actor.id)).rank : effectiveOfficeRank(actor.role, o.permissions[0]?.role));
    return { offices: offices.map((o) => ({ id: o.id, name: o.name, city: o.city, region: o.region, floors: o.floors, canManage: rank(o) >= 2 })) };
  }
  if (name === "find_employees") {
    const input = toolSchemas.find_employees.parse(raw);
    const where: Prisma.EmployeeWhereInput = { ...(input.query ? { OR: [{ name: { contains: input.query, mode: "insensitive" } }, { employeeNo: { contains: input.query, mode: "insensitive" } }] } : {}), ...(input.floorId ? { seat: { floorId: input.floorId } } : {}), ...(input.department ? { department: { name: input.department } } : {}) };
    const employees = await prisma.employee.findMany({ where, select: { employeeNo: true, name: true, isActive: true, department: { select: { name: true } }, team: true, seat: { select: { code: true, floorId: true, officeId: true, floor: { select: { name: true } } } } }, orderBy: { employeeNo: "asc" }, take: input.limit + 1 });
    return { employees: employees.slice(0, input.limit), hasMore: employees.length > input.limit };
  }
  if (name === "list_seats") {
    const input = toolSchemas.list_seats.parse(raw);
    const seats = await prisma.seat.findMany({ where: { floorId: input.floorId, ...(input.freeOnly ? { status: "ACTIVE", employeeId: null } : {}) }, select: { code: true, status: true, employee: { select: { employeeNo: true, name: true } } }, orderBy: { code: "asc" }, skip: input.offset, take: input.limit + 1 });
    return { seats: seats.slice(0, input.limit), hasMore: seats.length > input.limit };
  }
  if (name === "preview_roster") {
    const input = rosterInput.parse(raw), state = await rosterState(prisma, actor, input), d = state.diff;
    return { proposal: proposal(actor, { kind: "roster", title: input.mode === "replace" ? "全量替换座位表" : "合并花名册与工位", summary: { ...d.summary }, errors: d.errors.map((e) => `第 ${e.rowNo} 行：${e.message}`), warnings: d.warnings.map((e) => e.message), changes: [...d.changes.map((c) => ({ name: `${c.name} ${c.employeeNo}`, from: c.from ? `${c.from.floorName} ${c.from.code}` : "", to: c.seatCode ?? "保持原工位", detail: [({ create: "新建", update: "更新", reactivate: "复职", deactivate: "离职", unchanged: "信息不变", none: "" })[c.employee], ...Object.entries(input.rows.find((r) => r.rowNo === c.rowNo) ?? {}).filter(([k, v]) => ["name", "department", "team", "title", "email", "phone", "note", "status"].includes(k) && v).map(([k, v]) => `${({ name: "姓名", department: "部门", team: "团队", title: "职位", email: "邮箱", phone: "电话", note: "备注", status: "状态" } as Record<string, string>)[k]}：${v}`)].filter(Boolean).join(" · ") })), ...d.unassigns.map((u) => ({ name: `${u.name} ${u.employeeNo}`, from: `${u.floorName} ${u.code}`, to: "未落座", detail: u.reason }))] }, { kind: "roster", input, expectedHash: d.hash, stateHash: state.stateHash }) };
  }
  if (name === "preview_move") {
    const input = moveInputSchema.parse(raw), state = await moveState(prisma, actor, input);
    return { proposal: proposal(actor, { kind: "move", title: `${state.source.name} → ${state.target.name} 批量搬迁`, summary: { employees: state.assignments.length }, errors: state.errors, warnings: [], changes: state.assignments.map((a) => ({ name: `${a.name} ${a.employeeNo}`, from: `${state.source.name} ${a.fromCode}`, to: `${state.target.name} ${a.toCode}` })) }, { kind: "move", input, stateHash: state.stateHash }) };
  }
  if (name === "export_seats") {
    const input = toolSchemas.export_seats.parse(raw);
    if (input.floorId) { const floor = await prisma.floor.findUnique({ where: { id: input.floorId } }); if (!floor || (input.officeId && input.officeId !== floor.officeId)) throw new ApiError(404, "not_found"); }
    const { buffer, filename } = await buildSeatTableXlsx(input);
    return { download: { filename, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base64: buffer.toString("base64") } };
  }
  if (name === "recognize_floorplan") {
    // 只给 MCP 用（服务器配置的模型）；访客的识图走 /api/ai/floorplan/recognize（自带 key）
    if (actor.guest) throw new ApiError(403, "demo_forbidden");
    const input = toolSchemas.recognize_floorplan.parse(raw);
    const floor = await prisma.floor.findUnique({ where: { id: input.floorId } });
    if (!floor) throw new ApiError(404, "not_found");
    await requireOffice(prisma, actor, floor.officeId);
    if (!(await isLLMConfigured("vision"))) throw notConfiguredFor(actor);
    const started = Date.now();
    const { result } = await recognizeFloorPlan({ ...input, signal });
    await writeAudit(prisma, actor, {
      action: "floorplan.recognize",
      targetType: "floor",
      targetId: floor.id,
      officeId: floor.officeId,
      floorId: floor.id,
      summary: `识别楼层 ${floor.name} 的户型图：${result.rooms.length} 个房间、${result.workstations?.length ?? 0} 个工位（${Math.round((Date.now() - started) / 1000)}s）`,
    });
    return { result };
  }
  if (name === "preview_layout") {
    const input = layoutInput.parse(raw);
    const floor = await prisma.floor.findUnique({ where: { id: input.floorId }, include: { seats: { select: { code: true } } } });
    if (!floor) throw new ApiError(404, "not_found");
    await requireOffice(prisma, actor, floor.officeId);
    const generated = toFloorElements(input.recognized, { cmPerUnit: input.cmPerUnit, aspect: input.aspect, gridSize: floor.gridSize });
    const ops: z.infer<typeof layoutSaveSchema>["ops"] = [];
    const errors: string[] = [];
    const codes = new Set(floor.seats.map((s) => s.code));
    const decor = parseDecor(floor.decor);
    for (const el of generated.elements) {
      if (el.kind === "seat") { if (codes.has(el.code)) errors.push(`本楼层已有工位 ${el.code}`); ops.push({ type: "seat.upsert", seat: el }); }
      else if (el.kind === "zone") ops.push({ type: "zone.upsert", zone: el });
      else decor.elements.push(el);
    }
    ops.push({ type: "decor.set", decor }, { type: "floor.patch", patch: { width: Math.max(floor.width, generated.width), height: Math.max(floor.height, generated.height) } });
    const body = layoutSaveSchema.parse({ baseVersion: floor.version, ops });
    return { proposal: proposal(actor, { kind: "layout", title: `导入 ${floor.name} 户型与工位`, summary: { elements: generated.elements.length, provisionalCodes: generated.provisionalCodes, skippedSeats: generated.skippedSeats }, errors, warnings: generated.warnings, changes: generated.elements.map((e) => ({ name: e.kind === "seat" ? e.code : "name" in e ? e.name : e.kind, from: "", to: "新建" })) }, { kind: "layout", floorId: floor.id, body }) };
  }
  throw new ApiError(400, "unknown_tool");
}

export async function executeProposal(actor: Actor, token: string) {
  let envelope;
  try { envelope = verifyProposal(token, actor.id, env.AUTH_SECRET); } catch (e) { throw new ApiError(400, e instanceof Error ? e.message : "invalid_proposal"); }
  const plan = planSchema.parse(envelope.payload);
  const receiptId = `assistant-${envelope.nonce}`;
  return prisma.$transaction(async (tx) => {
    const receipt = await tx.auditLog.findUnique({ where: { id: receiptId } });
    if (receipt) return { alreadyApplied: true, result: receipt.after };
    let result: unknown;
    if (plan.kind === "roster") {
      const state = await rosterState(tx, actor, plan.input);
      if (state.stateHash !== plan.stateHash) throw new ApiError(409, "preview_stale", { message: "数据已变化，请重新预览" });
      result = await applyImportInTransaction(tx, actor, { ...plan.input, expectedHash: plan.expectedHash });
    } else if (plan.kind === "layout") {
      const floor = await tx.floor.findUnique({ where: { id: plan.floorId } });
      if (!floor) throw new ApiError(404, "not_found");
      await requireOffice(tx, actor, floor.officeId);
      result = await applyLayoutInTransaction(tx, actor, plan.floorId, plan.body);
    } else {
      const state = await moveState(tx, actor, plan.input);
      if (state.stateHash !== plan.stateHash || state.errors.length) throw new ApiError(409, "preview_stale", { message: "工位或员工已变化，请重新预览" });
      const changed = state.assignments.filter((a) => a.fromId !== a.toId);
      await tx.seat.updateMany({ where: { id: { in: changed.map((a) => a.fromId) } }, data: { employeeId: null } });
      for (const a of changed) await tx.seat.update({ where: { id: a.toId }, data: { employeeId: a.employeeId } });
      await writeAuditMany(tx, actor, changed.map((a) => ({ action: "seat.move", targetType: "seat", targetId: a.toId, officeId: state.target.officeId, floorId: state.target.id, before: { employeeId: a.employeeId, seatId: a.fromId, officeId: state.source.officeId, floorId: state.source.id, code: a.fromCode }, after: { employeeId: a.employeeId, seatId: a.toId, code: a.toCode }, summary: `${a.name} 从 ${state.source.name} ${a.fromCode} 搬到 ${state.target.name} ${a.toCode}`, batchId: envelope.nonce })));
      result = { moved: changed.length };
    }
    await tx.auditLog.create({ data: { id: receiptId, actorId: actor.id, actorLabel: actorLabel(actor), actorName: actor.name, action: "assistant.execute", targetType: "proposal", targetId: envelope.nonce, summary: `执行助手预览：${({ roster: "花名册调整", move: "批量搬迁", layout: "导入户型与工位" } as const)[plan.kind]}`, after: result as Prisma.InputJsonValue, batchId: envelope.nonce } });
    return { alreadyApplied: false, result };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000, maxWait: 10_000 });
}
