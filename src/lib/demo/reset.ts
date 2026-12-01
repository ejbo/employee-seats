/**
 * 演示实例的每晚重置（`pnpm demo:reset`，scripts/demo-reset.ts）：删掉访客账号建的数据，把示例办公室恢复原样。
 *
 * 幂等，访客正在使用时也能跑：每一步都是独立的小事务或单条语句；示例办公室 / 楼层原地重置，id 不变，
 * 打开着的页面刷新后还在原处（正在编辑的楼层下次保存会提示版本冲突，重新加载即可）。
 *
 * 删除的范围（只认访客账号，其他账号建的东西一律不动）：
 *   - 访客建的办公室（连同楼层 / 区域 / 座位）、访客建的自定义物件；
 *   - 示例办公室里不属于示例数据集的楼层（访客加的）；
 *   - 访客新建的员工（按审计日志里访客的 employee.create）；
 *   - 访客新建、或已经没人用的非示例部门（其他账号通过「部门与颜色」新建的保留）；
 *   - 访客的审计记录；
 *   - 上传目录里已无引用、且超过一小时的文件（底图等）。
 * 改过邮箱的示例员工先按工号认回来，然后 loadDemo 把示例办公室 / 楼层 / 座位 / 区域 / 员工 / 落座恢复成数据集里的样子。
 *
 * 不引 server-only / @/lib/db：调用方传入自己的 PrismaClient（同 writer.ts）。
 */
import { readdir, rm, rmdir, stat } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { DEMO_OFFICE_MARKER, DEMO_EMAIL_DOMAIN, DEMO_EMPLOYEE_NO_PREFIX, isDemoEmployee } from "./marker";
import { GUEST_PROVIDER, GUEST_SUBJECT, isSampleDepartment, sampleFloorNames } from "./mode";
import { loadDemo, type DemoLoadResult } from "./writer";
import { buildDemoDataset } from "./index";

export interface DemoResetResult {
  offices: number;
  floors: number;
  objects: number;
  employees: number;
  departments: number;
  auditLogs: number;
  files: number;
  sample: DemoLoadResult;
}

export interface DemoResetOptions {
  /** 上传目录的绝对路径（UPLOAD_DIR 解析后）；不传则不清理文件。 */
  uploadDir?: string;
  /** 比这更新的无引用文件先留着（可能是刚上传、还没保存进布局的底图）。 */
  fileGraceMs?: number;
  now?: () => number;
}

const TX = { timeout: 60_000, maxWait: 10_000 } as const;

export async function resetDemo(db: PrismaClient, opts: DemoResetOptions = {}): Promise<DemoResetResult> {
  const guest = await db.user.findUnique({
    where: { provider_subject: { provider: GUEST_PROVIDER, subject: GUEST_SUBJECT } },
    select: { id: true },
  });
  const guestId = guest?.id ?? null;
  const result: Omit<DemoResetResult, "sample"> = { offices: 0, floors: 0, objects: 0, employees: 0, departments: 0, auditLogs: 0, files: 0 };

  if (guestId) {
    // 访客建的办公室（级联楼层 / 区域 / 座位 / 授权）与自定义物件
    result.offices = (await db.office.deleteMany({ where: { createdById: guestId } })).count;
    result.objects = (await db.objectType.deleteMany({ where: { createdById: guestId } })).count;
    // 访客新建的员工（先删人，再删审计记录；中途失败重跑也不会漏）
    const created = await db.auditLog.findMany({
      where: { actorId: guestId, action: "employee.create", targetType: "employee", targetId: { not: null } },
      select: { targetId: true },
    });
    const ids = Array.from(new Set(created.map((c) => c.targetId!)));
    for (let i = 0; i < ids.length; i += 1000) {
      result.employees += (await db.employee.deleteMany({ where: { id: { in: ids.slice(i, i + 1000) } } })).count;
    }
  }

  // 示例办公室里访客加的楼层（示例楼层访客不能改名，按名称认）
  const sampleOffices = await db.office.findMany({
    where: { description: { startsWith: DEMO_OFFICE_MARKER }, createdById: null },
    select: { id: true, region: true, city: true, name: true, floors: { select: { id: true, name: true } } },
  });
  const extraFloors = sampleOffices.flatMap((o) => {
    const keep = sampleFloorNames(o);
    return o.floors.filter((f) => !keep.has(f.name)).map((f) => f.id);
  });
  if (extraFloors.length) result.floors = (await db.floor.deleteMany({ where: { id: { in: extraFloors } } })).count;

  // 示例员工按工号认回来：访客改过邮箱的示例员工不再带示例标记，loadDemo 会把它当真实员工跳过，
  // 所以先把邮箱还原（演示实例里示例号段只属于示例名单）。
  const roster = buildDemoDataset().employees;
  const rosterEmail = new Map(roster.map((e) => [e.employeeKey, e.email]));
  const drifted = (
    await db.employee.findMany({ where: { employeeKey: { in: roster.map((e) => e.employeeKey) } }, select: { id: true, employeeKey: true, email: true } })
  ).filter((e) => e.email !== rosterEmail.get(e.employeeKey));
  for (const e of drifted) await db.employee.update({ where: { id: e.id }, data: { email: rosterEmail.get(e.employeeKey)! } });

  // 示例数据恢复原样（办公室 / 楼层 id 不变）
  const sample = await loadDemo(db);

  await db.$transaction(async (tx) => {
    // 示例员工不挂任何登录账号（访客可能改过邮箱让它挂上了别人的账号）
    const demoEmployees = await tx.employee.findMany({
      where: { employeeKey: { startsWith: DEMO_EMPLOYEE_NO_PREFIX }, email: { endsWith: `@${DEMO_EMAIL_DOMAIN}`, mode: "insensitive" }, userId: { not: null } },
      select: { id: true, employeeKey: true, email: true },
    });
    const unlink = demoEmployees.filter(isDemoEmployee).map((e) => e.id);
    if (unlink.length) await tx.employee.updateMany({ where: { id: { in: unlink } }, data: { userId: null } });

    // 非示例部门：访客新建的，或已经没有员工 / 区域在用、又不是其他账号通过「部门与颜色」新建的
    const keepByOthers = new Set(
      (
        await tx.auditLog.findMany({
          where: { action: "department.create", targetType: "department", targetId: { not: null }, ...(guestId ? { actorId: { not: guestId } } : {}) },
          select: { targetId: true },
        })
      ).map((a) => a.targetId!),
    );
    const byGuest = new Set(
      guestId
        ? (
            await tx.auditLog.findMany({
              where: { action: "department.create", targetType: "department", actorId: guestId, targetId: { not: null } },
              select: { targetId: true },
            })
          ).map((a) => a.targetId!)
        : [],
    );
    const depts = await tx.department.findMany({ select: { id: true, name: true, _count: { select: { employees: true, zones: true } } } });
    const drop = depts
      .filter((d) => !isSampleDepartment(d.name))
      .filter((d) => byGuest.has(d.id) || (!keepByOthers.has(d.id) && d._count.employees === 0 && d._count.zones === 0))
      .map((d) => d.id);
    if (drop.length) result.departments = (await tx.department.deleteMany({ where: { id: { in: drop } } })).count;

    if (guestId) result.auditLogs = (await tx.auditLog.deleteMany({ where: { actorId: guestId } })).count;
  }, TX);

  if (opts.uploadDir) result.files = await pruneUploads(db, opts.uploadDir, opts.fileGraceMs ?? 60 * 60 * 1000, (opts.now ?? Date.now)());

  return { ...result, sample };
}

/** 删掉上传目录里没有被任何楼层底图 / 物件缩略图引用、且早于 now - graceMs 的文件，以及删空的子目录。 */
async function pruneUploads(db: PrismaClient, root: string, graceMs: number, now: number): Promise<number> {
  const [floors, objects] = await Promise.all([
    db.floor.findMany({ where: { backgroundKey: { not: null } }, select: { backgroundKey: true } }),
    db.objectType.findMany({ where: { thumbnailKey: { not: null } }, select: { thumbnailKey: true } }),
  ]);
  const referenced = new Set([...floors.map((f) => f.backgroundKey!), ...objects.map((o) => o.thumbnailKey!)].map((k) => path.posix.normalize(k)));
  let removed = 0;

  async function walk(dir: string, rel: string): Promise<boolean> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    let empty = true;
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const key = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (await walk(abs, key)) {
          await rmdir(abs).catch(() => {});
        } else empty = false;
        continue;
      }
      if (!e.isFile() || referenced.has(key)) {
        empty = false;
        continue;
      }
      const st = await stat(abs).catch(() => null);
      if (!st || now - st.mtimeMs < graceMs) {
        empty = false;
        continue;
      }
      await rm(abs, { force: true });
      removed += 1;
    }
    return empty;
  }

  await walk(root, "");
  return removed;
}
