import "server-only";
import { Prisma, type User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authSettings } from "@/lib/auth/registry";
import {
  LOCAL_PROVIDER,
  displayNameOf,
  emailDomainAllowed,
  normalizeEmail,
  type ExternalIdentity,
  type IdentityPolicy,
  type LoginTicket,
  type SignInRefusal,
} from "@/lib/auth/identity";
import { accountMatchKey, normalizeEmployeeNo } from "@/lib/employee-key";

export type SignInResult = { ok: true; userId: string } | { ok: false; error: SignInRefusal };

/** SUPER_ADMIN_EMAILS: promote on sign-in, never demote. */
export function isBootstrapSuperAdmin(email: string | null | undefined): boolean {
  const e = normalizeEmail(email);
  return Boolean(e && authSettings.superAdminEmails.includes(e));
}

/**
 * The single place a sign-in turns into a User row. Called from the Auth.js
 * `signIn` callback for EVERY provider (see registry.ts).
 */
export async function completeSignIn(ticket: LoginTicket): Promise<SignInResult> {
  if (ticket.kind === "user") {
    const user = await prisma.user.findUnique({ where: { id: ticket.userId } });
    if (!user) return { ok: false, error: "AccountDisabled" };
    if (!user.isActive) return { ok: false, error: "AccountDisabled" };
    await touchLogin(user, {});
    return { ok: true, userId: user.id };
  }
  // A concurrent first sign-in (double click, second tab) can race us to the
  // unique indexes; the second pass then finds the row the first one created.
  for (let attempt = 0; ; attempt++) {
    try {
      return await provisionIdentity(ticket.identity, ticket.policy);
    } catch (e) {
      if (attempt === 0 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
}

async function provisionIdentity(raw: ExternalIdentity, policy: IdentityPolicy): Promise<SignInResult> {
  const identity: ExternalIdentity = {
    ...raw,
    email: normalizeEmail(raw.email),
    employeeNo: raw.employeeNo ? normalizeEmployeeNo(raw.employeeNo) || null : null,
  };
  const { provider, subject, email } = identity;

  const bySubject = await prisma.user.findUnique({ where: { provider_subject: { provider, subject } } });
  if (bySubject) {
    if (!bySubject.isActive) return { ok: false, error: "AccountDisabled" };
    // The identity provider is authoritative for accounts bound to it.
    await touchLogin(bySubject, {
      email: email && email !== bySubject.email ? email : undefined,
      employeeNo: identity.employeeNo && identity.employeeNo !== bySubject.employeeNo ? identity.employeeNo : undefined,
      name: bySubject.lastLoginAt ? undefined : displayNameOf(identity),
    });
    return { ok: true, userId: bySubject.id };
  }

  if (email && policy.linkByEmail && identity.emailVerified !== false) {
    const byEmail = await prisma.user.findUnique({ where: { email } });
    if (byEmail) {
      if (!byEmail.isActive) return { ok: false, error: "AccountDisabled" };
      // Same identity provider, different subject: a different person reusing the
      // address (or a re-created IdP account). An admin must sort that out.
      if (byEmail.provider === provider) return { ok: false, error: "AccountConflict" };
      const bind = policy.bindUnbound && byEmail.provider === LOCAL_PROVIDER;
      await touchLogin(byEmail, {
        ...(bind ? { provider, subject } : {}),
        employeeNo: identity.employeeNo && !byEmail.employeeNo ? identity.employeeNo : undefined,
        // Pre-provisioned placeholders take the IdP's name on their first sign-in.
        name: byEmail.lastLoginAt ? undefined : displayNameOf(identity),
      });
      return { ok: true, userId: byEmail.id };
    }
  }

  if (!policy.autoCreate) return { ok: false, error: "SignupClosed" };
  if (policy.restrictDomains && !emailDomainAllowed(email, authSettings.allowedEmailDomains)) {
    return { ok: false, error: "DomainNotAllowed" };
  }
  // The email may already belong to someone we must not link to (unverified
  // email, conflicting provider): create the account without it.
  const emailFree = email ? !(await prisma.user.findUnique({ where: { email }, select: { id: true } })) : false;
  const created = await prisma.user.create({
    data: {
      provider,
      subject,
      name: displayNameOf(identity),
      email: emailFree ? email : null,
      employeeNo: identity.employeeNo,
      role: isBootstrapSuperAdmin(email) ? "SUPER_ADMIN" : "USER",
      lastLoginAt: new Date(),
    },
  });
  await linkEmployeeToUser(created);
  return { ok: true, userId: created.id };
}

/** Record a sign-in on an existing row: lastLoginAt, optional field sync, bootstrap promotion, roster link. */
async function touchLogin(
  user: User,
  patch: { email?: string; employeeNo?: string; name?: string; provider?: string; subject?: string },
): Promise<void> {
  const data: Prisma.UserUpdateInput = { lastLoginAt: new Date() };
  if (patch.name) data.name = patch.name;
  if (patch.employeeNo) data.employeeNo = patch.employeeNo;
  if (patch.provider && patch.subject) {
    data.provider = patch.provider;
    data.subject = patch.subject;
  }
  if (patch.email && !(await prisma.user.findUnique({ where: { email: patch.email }, select: { id: true } }))) {
    data.email = patch.email;
  }
  const email = (data.email as string | undefined) ?? user.email;
  if (user.role !== "SUPER_ADMIN" && isBootstrapSuperAdmin(email)) data.role = "SUPER_ADMIN";
  const updated = await prisma.user.update({ where: { id: user.id }, data });
  await linkEmployeeToUser(updated);
}

/**
 * Attach the roster entry (Employee) that belongs to this account, if it has
 * none yet: by employee number first, then by email when exactly one unlinked
 * employee carries it. Best-effort — never blocks a sign-in.
 */
export async function linkEmployeeToUser(user: Pick<User, "id" | "email" | "employeeNo">): Promise<void> {
  try {
    const already = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (already) return;
    const key = accountMatchKey(user.employeeNo);
    if (key) {
      const n = await prisma.employee.updateMany({ where: { employeeKey: key, userId: null }, data: { userId: user.id } });
      if (n.count > 0) return;
    }
    if (user.email) {
      const matches = await prisma.employee.findMany({
        where: { email: { equals: user.email, mode: "insensitive" }, userId: null },
        select: { id: true },
        take: 2,
      });
      if (matches.length === 1) await prisma.employee.update({ where: { id: matches[0].id }, data: { userId: user.id } });
    }
  } catch (e) {
    console.warn("[auth] link employee failed", e);
  }
}
