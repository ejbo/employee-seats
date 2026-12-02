import "server-only";
import { Prisma, type User } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import type { Actor } from "@/lib/auth/guards";
import { authSettings } from "@/lib/auth/registry";
import { emailDomainAllowed, LOCAL_PROVIDER, normalizeEmail } from "@/lib/auth/identity";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { isBootstrapSuperAdmin, linkEmployeeToUser } from "@/lib/auth/provision";
import { normalizeEmployeeNo } from "@/lib/employee-key";
import { isSuperAdmin } from "@/lib/permissions";
import { GUEST_PROVIDER } from "@/lib/demo/mode";

/** Raw shapes from forms; field rules are checked below so each failure has its own error code. */
export const accountInputSchema = z.object({
  name: z.string().max(64).default(""),
  email: z.string().max(254),
  employeeNo: z.string().max(32).optional(),
  password: z.string().max(256).optional(),
});
export type AccountInput = z.infer<typeof accountInputSchema>;

export const accountPatchSchema = z.object({
  name: z.string().max(64).optional(),
  email: z.string().max(254).nullable().optional(),
  employeeNo: z.string().max(32).nullable().optional(),
  isActive: z.boolean().optional(),
});
export type AccountPatch = z.infer<typeof accountPatchSchema>;

/** Columns safe to return to admins. */
export const userAdminSelect = {
  id: true,
  provider: true,
  name: true,
  email: true,
  employeeNo: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  passwordHash: true,
  employee: { select: { name: true, department: { select: { name: true } } } },
  grants: { select: { role: true, office: { select: { id: true, name: true } } } },
} satisfies Prisma.UserSelect;

/** Admin list row: `hasPassword` instead of the hash. */
export function toAdminRow<T extends { passwordHash: string | null }>(row: T): Omit<T, "passwordHash"> & { hasPassword: boolean } {
  const { passwordHash, ...rest } = row;
  return { ...rest, hasPassword: Boolean(passwordHash) };
}

function requireEmail(raw: unknown): string {
  const email = normalizeEmail(raw);
  if (!email) throw new ApiError(400, "invalid_email");
  return email;
}

function requireName(raw: string | undefined, email: string): string {
  const name = (raw ?? "").trim().slice(0, 64);
  return name || email.slice(0, email.indexOf("@"));
}

async function checkedHash(password: string): Promise<string> {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, problem);
  return hashPassword(password);
}

function optionalEmployeeNo(raw: string | null | undefined): string | null {
  return raw ? normalizeEmployeeNo(raw) || null : null;
}

async function assertEmailFree(email: string, exceptUserId?: string) {
  const other = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (other && other.id !== exceptUserId) throw new ApiError(409, "email_taken");
}

// ── first run ────────────────────────────────────────────────────────────────

let setupDone = false;

/** Accounts that count as "somebody exists": the demo-mode guest does not (visitors may arrive before the owner sets up). */
const REAL_ACCOUNTS = { provider: { not: GUEST_PROVIDER } } satisfies Prisma.UserWhereInput;

/** First run: local accounts are on and nobody exists yet ⇒ /auth/setup creates the super admin. */
export async function needsSetup(): Promise<boolean> {
  if (!authSettings.local || setupDone) return false;
  const any = await prisma.user.findFirst({ where: REAL_ACCOUNTS, select: { id: true } });
  if (any) setupDone = true;
  return !any;
}

/** Arbitrary constant key: serializes concurrent first-run submissions. */
const SETUP_LOCK_SQL = "SELECT pg_advisory_xact_lock(8270412001)";

export async function createFirstAdmin(input: AccountInput): Promise<User> {
  if (!authSettings.local) throw new ApiError(404, "not_found");
  const email = requireEmail(input.email);
  const passwordHash = await checkedHash(input.password ?? "");
  const user = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(SETUP_LOCK_SQL);
    if ((await tx.user.count({ where: REAL_ACCOUNTS })) > 0) throw new ApiError(409, "already_setup");
    return tx.user.create({
      data: { provider: LOCAL_PROVIDER, name: requireName(input.name, email), email, passwordHash, role: "SUPER_ADMIN" },
    });
  });
  setupDone = true;
  await writeAudit(prisma, asActor(user), {
    action: "user.setup",
    targetType: "user",
    targetId: user.id,
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `初始化：创建超级管理员 ${user.name}（${email}）`,
  });
  return user;
}

// ── self service ─────────────────────────────────────────────────────────────

export async function signUp(input: AccountInput): Promise<User> {
  if (!authSettings.signup) throw new ApiError(403, "signup_disabled");
  const email = requireEmail(input.email);
  if (!emailDomainAllowed(email, authSettings.allowedEmailDomains)) throw new ApiError(403, "domain_not_allowed");
  const passwordHash = await checkedHash(input.password ?? "");
  // Never claim an existing row (e.g. a pre-provisioned placeholder): without
  // email verification that would hand its grants to whoever typed the address.
  await assertEmailFree(email);
  const user = await prisma.user.create({
    data: {
      provider: LOCAL_PROVIDER,
      name: requireName(input.name, email),
      email,
      passwordHash,
      role: isBootstrapSuperAdmin(email) ? "SUPER_ADMIN" : "USER",
    },
  });
  await linkEmployeeToUser(user);
  return user;
}

export async function changeOwnPassword(actor: Actor, current: string, next: string): Promise<void> {
  if (!authSettings.local) throw new ApiError(403, "forbidden");
  const row = await prisma.user.findUnique({ where: { id: actor.id }, select: { passwordHash: true } });
  if (!row?.passwordHash) throw new ApiError(403, "forbidden");
  if (!(await verifyPassword(current, row.passwordHash))) throw new ApiError(400, "wrong_password");
  const passwordHash = await checkedHash(next);
  await prisma.user.update({ where: { id: actor.id }, data: { passwordHash } });
  await writeAudit(prisma, actor, {
    action: "user.password",
    targetType: "user",
    targetId: actor.id,
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `${actor.name} 修改了自己的密码`,
  });
}

// ── admin ────────────────────────────────────────────────────────────────────

/** ADMIN manages ordinary users and themself; anyone above USER only a SUPER_ADMIN may touch. */
function assertCanManage(actor: Actor, target: Pick<User, "id" | "role">) {
  if (actor.id === target.id || isSuperAdmin(actor.role) || target.role === "USER") return;
  throw new ApiError(403, "forbidden", { need: "SUPER_ADMIN" });
}

// i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
const label = (u: Pick<User, "name" | "email" | "employeeNo">) => `${u.name}（${u.email ?? u.employeeNo ?? "无邮箱"}）`;

export async function createUser(actor: Actor, input: AccountInput) {
  const email = requireEmail(input.email);
  await assertEmailFree(email);
  const password = input.password?.trim() ? input.password : null;
  if (password && !authSettings.local) throw new ApiError(400, "no_password_login");
  const passwordHash = password ? await checkedHash(password) : null;
  const user = await prisma.user.create({
    data: {
      provider: LOCAL_PROVIDER,
      name: requireName(input.name, email),
      email,
      employeeNo: optionalEmployeeNo(input.employeeNo),
      passwordHash,
      role: isBootstrapSuperAdmin(email) ? "SUPER_ADMIN" : "USER",
    },
  });
  await linkEmployeeToUser(user);
  await writeAudit(prisma, actor, {
    action: "user.create",
    targetType: "user",
    targetId: user.id,
    after: { name: user.name, email, employeeNo: user.employeeNo, password: Boolean(passwordHash) },
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `新建账号 ${label(user)}`,
  });
  return user;
}

export async function updateUser(actor: Actor, id: string, patch: AccountPatch) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new ApiError(404, "not_found");
  assertCanManage(actor, target);

  const data: Prisma.UserUpdateInput = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const change = <K extends "name" | "email" | "employeeNo" | "isActive">(k: K, v: User[K]) => {
    if (v === target[k]) return;
    (data as Record<string, unknown>)[k] = v;
    before[k] = target[k];
    after[k] = v;
  };

  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 64);
    if (!name) throw new ApiError(400, "invalid_input");
    change("name", name);
  }
  if (patch.email !== undefined) {
    const email = patch.email === null || patch.email.trim() === "" ? null : requireEmail(patch.email);
    if (email === null && target.passwordHash) throw new ApiError(400, "invalid_email");
    if (email) await assertEmailFree(email, id);
    change("email", email);
  }
  if (patch.employeeNo !== undefined) change("employeeNo", optionalEmployeeNo(patch.employeeNo));
  if (patch.isActive !== undefined && patch.isActive !== target.isActive) {
    if (id === actor.id) throw new ApiError(400, "cannot_change_self");
    if (!patch.isActive && target.role === "SUPER_ADMIN") {
      const supers = await prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true } });
      if (supers <= 1) throw new ApiError(409, "last_super_admin");
    }
    change("isActive", patch.isActive);
  }
  if (Object.keys(data).length === 0) return target;

  const user = await prisma.user.update({ where: { id }, data });
  if ("email" in after || "employeeNo" in after) await linkEmployeeToUser(user);
  const toggled = "isActive" in after && Object.keys(after).length === 1;
  await writeAudit(prisma, actor, {
    action: toggled ? (user.isActive ? "user.enable" : "user.disable") : "user.update",
    targetType: "user",
    targetId: id,
    before,
    after,
    summary: toggled
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      ? `${user.isActive ? "启用" : "停用"}账号 ${label(user)}`
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      : `修改账号 ${label(user)}：${Object.keys(after).map((k) => FIELD_LABELS[k] ?? k).join("、")}`,
  });
  return user;
}

// i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
const FIELD_LABELS: Record<string, string> = { name: "姓名", email: "邮箱", employeeNo: "工号", isActive: "状态" };

export async function resetPassword(actor: Actor, id: string, password: string) {
  if (!authSettings.local) throw new ApiError(400, "no_password_login");
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new ApiError(404, "not_found");
  assertCanManage(actor, target);
  if (!target.email) throw new ApiError(400, "invalid_email");
  const passwordHash = await checkedHash(password);
  await prisma.user.update({ where: { id }, data: { passwordHash } });
  await writeAudit(prisma, actor, {
    action: "user.password",
    targetType: "user",
    targetId: id,
    // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
    summary: `重置 ${label(target)} 的密码`,
  });
}

/**
 * For office grants by email: the user with that email, or a placeholder
 * account (no password, never signed in) that their first sign-in claims —
 * by OIDC/IdP email match, or after an admin sets a password.
 */
export async function findOrCreateUserByEmail(rawEmail: string, name?: string): Promise<User> {
  const email = requireEmail(rawEmail);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  try {
    const user = await prisma.user.create({
      data: { provider: LOCAL_PROVIDER, name: requireName(name, email), email, role: isBootstrapSuperAdmin(email) ? "SUPER_ADMIN" : "USER" },
    });
    await linkEmployeeToUser(user);
    return user;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return prisma.user.findUniqueOrThrow({ where: { email } });
    }
    throw e;
  }
}

function asActor(u: User): Actor {
  return { id: u.id, name: u.name, email: u.email, employeeNo: u.employeeNo, role: u.role, canChangePassword: Boolean(u.passwordHash), guest: false };
}
