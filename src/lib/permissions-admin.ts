import "server-only";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import type { Actor } from "@/lib/auth/guards";
import { findOrCreateUserByEmail } from "@/lib/auth/accounts";
import { isAdmin, type GlobalRole, type OfficeRole } from "@/lib/permissions";
// Audit summaries are stored in Chinese (CLAUDE.md › i18n), so they use the Chinese role names.
import zhLabels from "@/i18n/messages/zh/labels";

export const grantSelect = {
  userId: true,
  officeId: true,
  role: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true, role: true, lastLoginAt: true, employee: { select: { name: true, department: { select: { name: true } } } } } },
  grantedBy: { select: { name: true } },
} as const;

export async function listOfficeGrants(officeId: string) {
  return prisma.officePermission.findMany({ where: { officeId }, select: grantSelect, orderBy: [{ role: "desc" }, { createdAt: "asc" }] });
}

/** 授权对象：已有账号（userId，来自姓名 / 邮箱搜索）或邮箱（没有账号时先建占位账号）。 */
export type GrantTarget = { userId: string } | { email: string; name?: string };

async function resolveGrantTarget(target: GrantTarget) {
  if ("userId" in target) {
    const user = await prisma.user.findUnique({ where: { id: target.userId } });
    if (!user) throw new ApiError(404, "user_not_found");
    return user;
  }
  return findOrCreateUserByEmail(target.email, target.name);
}

/** 授权表单的候选人：按姓名 / 邮箱 / 工号搜索启用中的账号。 */
export async function searchGrantCandidates(q: string) {
  const term = q.trim();
  if (!term) return [];
  return prisma.user.findMany({
    where: {
      isActive: true,
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        { employeeNo: { contains: term, mode: "insensitive" } },
      ],
    },
    select: { id: true, name: true, email: true, employee: { select: { department: { select: { name: true } } } } },
    orderBy: [{ lastLoginAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
    take: 8,
  });
}

// i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
const who = (u: { name: string; email: string | null }) => (u.email ? `${u.name}（${u.email}）` : u.name);

export async function grantOfficeRole(actor: Actor, officeId: string, target: GrantTarget, role: OfficeRole) {
  if (role === "MANAGER" && !isAdmin(actor.role)) throw new ApiError(403, "forbidden", { need: "ADMIN" });
  const office = await prisma.office.findUnique({ where: { id: officeId }, select: { name: true } });
  if (!office) throw new ApiError(404, "not_found");
  const user = await resolveGrantTarget(target);
  const before = await prisma.officePermission.findUnique({ where: { userId_officeId: { userId: user.id, officeId } } });
  const grant = await prisma.officePermission.upsert({
    where: { userId_officeId: { userId: user.id, officeId } },
    update: { role, grantedById: actor.id },
    create: { userId: user.id, officeId, role, grantedById: actor.id },
    select: grantSelect,
  });
  await writeAudit(prisma, actor, {
    action: "permission.grant",
    targetType: "user",
    targetId: user.id,
    officeId,
    before: before ? { role: before.role } : null,
    after: { role },
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `授予 ${who(user)} ${office.name} 的「${zhLabels.officeRole[role]}」`,
  });
  return grant;
}

export async function revokeOfficeRole(actor: Actor, officeId: string, userId: string) {
  const existing = await prisma.officePermission.findUnique({ where: { userId_officeId: { userId, officeId } }, select: grantSelect });
  if (!existing) throw new ApiError(404, "not_found");
  if (existing.role === "MANAGER" && !isAdmin(actor.role)) throw new ApiError(403, "forbidden", { need: "ADMIN" });
  await prisma.officePermission.delete({ where: { userId_officeId: { userId, officeId } } });
  await writeAudit(prisma, actor, {
    action: "permission.revoke",
    targetType: "user",
    targetId: userId,
    officeId,
    before: { role: existing.role },
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `撤销 ${who(existing.user)} 的「${zhLabels.officeRole[existing.role]}」`,
  });
}

export async function setGlobalRole(actor: Actor, userId: string, role: GlobalRole) {
  if (userId === actor.id) throw new ApiError(400, "cannot_change_self");
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, name: true, email: true } });
  if (!target) throw new ApiError(404, "not_found");
  if (target.role === "SUPER_ADMIN" && role !== "SUPER_ADMIN") {
    const supers = await prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true } });
    if (supers <= 1) throw new ApiError(409, "last_super_admin");
  }
  const user = await prisma.user.update({ where: { id: userId }, data: { role } });
  await writeAudit(prisma, actor, {
    action: "user.role",
    targetType: "user",
    targetId: userId,
    before: { role: target.role },
    after: { role },
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `${who(target)} 角色由「${zhLabels.role[target.role]}」改为「${zhLabels.role[role]}」`,
  });
  return user;
}
