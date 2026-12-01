/**
 * 示例数据写库：加载（幂等，可反复执行）/ 移除。种子脚本与 POST/DELETE /api/admin/demo 共用。
 *
 * 只动带标记的数据（见 ./marker.ts）：同名但不是示例的办公室、工号撞车的真实员工都跳过；
 * 已加载过的示例办公室原地重置（办公室 / 楼层 id 不变，座位与区域重建）。
 * 不引 server-only / @/lib/db：调用方把自己的 PrismaClient 传进来。
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { buildDemoDataset, type DemoOfficeSpec } from "./index";
import { DEMO_EMAIL_DOMAIN, DEMO_EMPLOYEE_NO_PREFIX, DEMO_OFFICE_MARKER, isDemoEmployee, isDemoOfficeDescription } from "./marker";

type Tx = Prisma.TransactionClient;

export interface DemoLoadResult {
  offices: number;
  floors: number;
  seats: number;
  seated: number;
  employees: number;
  /** 因同名真实办公室而跳过的示例办公室 */
  skippedOffices: string[];
  /** 因工号被真实员工占用而跳过的示例员工数 */
  skippedEmployees: number;
}

export interface DemoRemoveResult {
  offices: number;
  employees: number;
  departments: number;
}

const ID_PREFIX = "demo-";

// ── Office 身份字段（region / city / name 唯一）──────────────────────────────
function officeKey(spec: DemoOfficeSpec) {
  return { region_city_name: { region: spec.region, city: spec.city, name: spec.name } };
}
function officeCreateData(spec: DemoOfficeSpec, sortOrder: number) {
  return { region: spec.region, city: spec.city, name: spec.name, address: spec.address, description: DEMO_OFFICE_MARKER, sortOrder };
}
// ─────────────────────────────────────────────────────────────────────────────

export async function demoOfficeCount(db: PrismaClient | Tx): Promise<number> {
  return db.office.count({ where: { description: { startsWith: DEMO_OFFICE_MARKER } } });
}

export async function loadDemo(db: PrismaClient, opts: { reset?: boolean } = {}): Promise<DemoLoadResult> {
  const data = buildDemoDataset();
  return db.$transaction(
    async (tx) => {
      if (opts.reset) await removeDemoTx(tx);

      // 部门：已有同名部门直接复用（不改颜色）
      const deptId = new Map<string, string>();
      const existingDepts = await tx.department.findMany({ where: { name: { in: data.departments.map((d) => d.name) } }, select: { id: true, name: true } });
      for (const d of existingDepts) deptId.set(d.name, d.id);
      const maxSort = (await tx.department.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? 0;
      for (const [i, d] of data.departments.entries()) {
        if (deptId.has(d.name)) continue;
        const row = await tx.department.create({ data: { name: d.name, color: d.color, sortOrder: maxSort + 1 + i }, select: { id: true } });
        deptId.set(d.name, row.id);
      }

      // 员工：按工号键；被真实员工占用的工号跳过
      const keys = data.employees.map((e) => e.employeeKey);
      const existing = await tx.employee.findMany({ where: { employeeKey: { in: keys } }, select: { id: true, employeeKey: true, email: true } });
      const byKey = new Map(existing.map((e) => [e.employeeKey, e]));
      const empId = new Map<string, string>();
      let skippedEmployees = 0;
      const toCreate: Prisma.EmployeeCreateManyInput[] = [];
      for (const e of data.employees) {
        const row = { employeeNo: e.employeeNo, employeeKey: e.employeeKey, name: e.name, departmentId: deptId.get(e.department) ?? null, team: e.team, title: e.title, email: e.email, phone: "", note: "", isActive: true, leftAt: null };
        const cur = byKey.get(e.employeeKey);
        if (cur && !isDemoEmployee(cur)) {
          skippedEmployees += 1;
          continue;
        }
        if (cur) {
          await tx.employee.update({ where: { id: cur.id }, data: row });
          empId.set(e.employeeNo, cur.id);
        } else toCreate.push(row);
      }
      if (toCreate.length) {
        const created = await tx.employee.createManyAndReturn({ data: toCreate, select: { id: true, employeeNo: true } });
        for (const c of created) empId.set(c.employeeNo, c.id);
      }
      // 旧版本示例数据里有、这一版没有的示例员工：一并清掉
      const current = new Set(keys);
      const stale = (await demoEmployeeRows(tx)).filter((e) => !current.has(e.employeeKey)).map((e) => e.id);
      if (stale.length) await tx.employee.deleteMany({ where: { id: { in: stale } } });

      // 办公室 / 楼层
      const skippedOffices: string[] = [];
      const floorIds: { spec: DemoOfficeSpec; floorIdx: number; officeId: string; floorId: string }[] = [];
      for (const [oi, spec] of data.offices.entries()) {
        const cur = await tx.office.findUnique({ where: officeKey(spec), select: { id: true, description: true } });
        if (cur && !isDemoOfficeDescription(cur.description)) {
          skippedOffices.push(`${spec.city} / ${spec.name}`);
          continue;
        }
        const office = cur
          ? await tx.office.update({ where: { id: cur.id }, data: { address: spec.address, sortOrder: oi }, select: { id: true } })
          : await tx.office.create({ data: officeCreateData(spec, oi), select: { id: true } });
        for (const [fi, fl] of spec.floors.entries()) {
          const decor = fl.decor as unknown as Prisma.InputJsonValue;
          const floor = await tx.floor.upsert({
            where: { officeId_name: { officeId: office.id, name: fl.name } },
            update: { sortOrder: fi, width: fl.width, height: fl.height, gridSize: fl.gridSize, decor, backgroundKey: null, version: { increment: 1 } },
            create: { officeId: office.id, name: fl.name, sortOrder: fi, width: fl.width, height: fl.height, gridSize: fl.gridSize, decor },
            select: { id: true },
          });
          floorIds.push({ spec, floorIdx: fi, officeId: office.id, floorId: floor.id });
        }
      }

      // 先清空所有示例楼层的座位 / 区域（释放示例员工），再统一重建
      // （按 id 也删一遍：示例楼层被改名后，旧楼层上还留着同 id 的示例座位）
      const ids = floorIds.map((f) => f.floorId);
      const seatIds = data.offices.flatMap((o) => o.floors.flatMap((fl) => fl.seats.map((s) => ID_PREFIX + s.id)));
      const zoneIds = data.offices.flatMap((o) => o.floors.flatMap((fl) => fl.zones.map((z) => ID_PREFIX + z.id)));
      await tx.seat.deleteMany({ where: { OR: [{ floorId: { in: ids } }, { id: { in: seatIds } }] } });
      await tx.zone.deleteMany({ where: { OR: [{ floorId: { in: ids } }, { id: { in: zoneIds } }] } });
      // 在真实办公室落座的示例员工保持原样，不在示例楼层重复落座
      const seatedElsewhere = new Set(
        (await tx.seat.findMany({ where: { employeeId: { in: Array.from(empId.values()) } }, select: { employeeId: true } })).map((s) => s.employeeId!),
      );

      let seats = 0;
      let seated = 0;
      for (const { spec, floorIdx, officeId, floorId } of floorIds) {
        const fl = spec.floors[floorIdx];
        if (fl.zones.length) {
          await tx.zone.createMany({
            data: fl.zones.map((z) => ({ id: ID_PREFIX + z.id, floorId, name: z.name, departmentId: deptId.get(z.department) ?? null, color: null, geometry: z.geometry as unknown as Prisma.InputJsonValue, sortOrder: z.sortOrder })),
          });
        }
        const rows: Prisma.SeatCreateManyInput[] = fl.seats.map((s) => {
          const no = data.assignments.get(s.id);
          const employeeId = no ? (empId.get(no) ?? null) : null;
          const free = employeeId && !seatedElsewhere.has(employeeId) ? employeeId : null;
          if (free) seated += 1;
          return { id: ID_PREFIX + s.id, floorId, officeId, zoneId: s.zoneId ? ID_PREFIX + s.zoneId : null, code: s.code, x: s.x, y: s.y, w: s.w, h: s.h, rotation: s.rotation, status: s.status, note: s.note, style: s.style, employeeId: free };
        });
        await tx.seat.createMany({ data: rows });
        seats += rows.length;
      }

      return {
        offices: new Set(floorIds.map((f) => f.officeId)).size,
        floors: floorIds.length,
        seats,
        seated,
        employees: empId.size,
        skippedOffices,
        skippedEmployees,
      };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

export async function removeDemo(db: PrismaClient): Promise<DemoRemoveResult> {
  return db.$transaction((tx) => removeDemoTx(tx), { timeout: 120_000, maxWait: 10_000 });
}

/** 带示例标记的员工（示例号段 + 示例邮箱域名），不管是不是当前版本的示例名单。 */
async function demoEmployeeRows(tx: Tx) {
  const rows = await tx.employee.findMany({
    where: { employeeKey: { startsWith: DEMO_EMPLOYEE_NO_PREFIX }, email: { endsWith: `@${DEMO_EMAIL_DOMAIN}`, mode: "insensitive" } },
    select: { id: true, employeeKey: true, email: true },
  });
  return rows.filter(isDemoEmployee);
}

async function removeDemoTx(tx: Tx): Promise<DemoRemoveResult> {
  const data = buildDemoDataset();
  // 办公室删除会级联楼层 / 区域 / 座位 / 授权
  const offices = await tx.office.deleteMany({ where: { description: { startsWith: DEMO_OFFICE_MARKER } } });
  const employees = await tx.employee.deleteMany({ where: { id: { in: (await demoEmployeeRows(tx)).map((e) => e.id) } } });
  const departments = await tx.department.deleteMany({
    where: { name: { in: data.departments.map((d) => d.name) }, employees: { none: {} }, zones: { none: {} } },
  });
  return { offices: offices.count, employees: employees.count, departments: departments.count };
}
