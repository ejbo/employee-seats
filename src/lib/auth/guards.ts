import "server-only";
import { cache as reactCache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isLocalAuthEnabled } from "@/lib/auth/registry";
import { prisma } from "@/lib/db";
import { loginHref } from "@/lib/auth/callback-path";
import { json } from "@/lib/api";
import { bodyTooLarge, guestOfficeCapabilities, isGuestAccount } from "@/lib/demo/mode";
import { clientIp } from "@/lib/demo/rate-limit";
import { demoAiOff, demoSettings, guestAccessToOffice, isDemoMode, rateLimited, takeDemoToken } from "@/lib/demo/guest";
import {
  ROLE_RANK,
  globalRank,
  officeCapabilities,
  type GlobalRole,
  type OfficeCapabilities,
  type OfficeRole,
} from "@/lib/permissions";

/** 当前登录者（角色/停用标记以数据库为准，每个请求只查一次）。 */
export interface Actor {
  id: string;
  name: string;
  email: string | null;
  employeeNo: string | null;
  role: GlobalRole;
  /** 启用了本地账号且此人设有密码：用户菜单里可以改密码。 */
  canChangePassword: boolean;
  /** 演示模式的共享访客账号（权限按 src/lib/demo/mode.ts 收窄）。 */
  guest: boolean;
}

const memo: <T extends (...args: never[]) => unknown>(fn: T) => T =
  typeof reactCache === "function" ? reactCache : (fn) => fn;

export const getActor = memo(async (): Promise<Actor | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const row = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, employeeNo: true, role: true, isActive: true, passwordHash: true, provider: true, subject: true },
  });
  if (!row || !row.isActive) return null;
  // 访客账号只在演示模式下有效：关掉 DEMO_MODE 后，还留着访客 cookie 的人按未登录处理。
  const guest = isGuestAccount(row);
  if (guest && !isDemoMode) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    employeeNo: row.employeeNo,
    role: row.role,
    canChangePassword: !guest && isLocalAuthEnabled && Boolean(row.passwordHash),
    guest,
  };
});

/**
 * 匿名访客该去哪登录、登录后回到哪。`x-pathname` 由 src/proxy.ts 写入（不含 basePath、
 * 含查询串），布局组件没有别的办法知道自己在守哪个路径；`fallback` 给知道自己路由的页面用。
 */
async function loginRedirectHref(fallback?: string): Promise<string> {
  const h = await headers();
  return loginHref(h.get("x-pathname") ?? fallback ?? null);
}

/** 登录墙：未登录 → 登录页（带回跳）。 */
export async function requireUser(fallback?: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(await loginRedirectHref(fallback));
  return actor;
}

/** 全局角色门禁：不够 → 首页并提示。 */
export async function requireRole(min: "ADMIN" | "SUPER_ADMIN", fallback?: string): Promise<Actor> {
  const actor = await requireUser(fallback);
  if (globalRank(actor.role) < ROLE_RANK[min]) redirect(`/?denied=${min.toLowerCase()}`);
  return actor;
}

export async function officeGrant(userId: string, officeId: string): Promise<OfficeRole | null> {
  const g = await prisma.officePermission.findUnique({
    where: { userId_officeId: { userId, officeId } },
    select: { role: true },
  });
  return g?.role ?? null;
}

/** 某人在某办公室能做什么（ADMIN 及以上不查授权表；演示访客按办公室归属，见 demo/mode.ts）。 */
export async function loadOfficeCapabilities(actor: Actor, officeId: string): Promise<OfficeCapabilities> {
  if (actor.guest) return guestOfficeCapabilities((await guestAccessToOffice(actor.id, officeId)) ?? "read");
  const grant = globalRank(actor.role) >= ROLE_RANK.ADMIN ? null : await officeGrant(actor.id, officeId);
  return officeCapabilities(actor.role, grant);
}

/** 页面级办公室门禁。 */
export async function requireOfficeAccess(
  officeId: string,
  need: OfficeRole,
  fallback?: string,
): Promise<{ actor: Actor; caps: OfficeCapabilities }> {
  const actor = await requireUser(fallback);
  const caps = await loadOfficeCapabilities(actor, officeId);
  if (caps.rank < ROLE_RANK[need]) redirect(`/offices/${officeId}?denied=${need.toLowerCase()}`);
  return { actor, caps };
}

export type ApiGate =
  | { ok: true; actor: Actor; caps: OfficeCapabilities | null }
  | { ok: false; response: Response };

export interface GateOptions {
  role?: "ADMIN" | "SUPER_ADMIN";
  office?: string | null;
  need?: OfficeRole;
  /** 只读请求：演示访客走读配额；其余请求一律按写计数。 */
  read?: boolean;
  /** "deny"：演示访客一律 403 demo_forbidden（账号 / 授权管理、服务器的 AI 设置、示例数据加载 / 移除等）。 */
  guest?: "deny";
  /** 用 AI 的路由（助手、识别、访客连接检查）：公开演示不运行 AI（DEMO_AI=off）时访客一律 403 demo_ai_off。 */
  ai?: boolean;
}

const demoAiOffResponse = () => {
  const e = demoAiOff();
  return json(e.status, { error: e.code, ...e.extra });
};

/**
 * API 路由门禁：
 *   const gate = await gateApi({ office: officeId, need: "MANAGER" });
 *   if (!gate.ok) return gate.response;
 *
 * 演示访客（DEMO_MODE）另外：`guest: "deny"` 的路由拒绝；`ai: true` 的路由在公开演示不运行 AI 时拒绝；
 * 请求体超过演示上限 413；按 IP 限速 429。
 */
export async function gateApi(opts: GateOptions = {}): Promise<ApiGate> {
  const actor = await getActor();
  if (!actor) return { ok: false, response: json(401, { error: "unauthenticated" }) };
  if (actor.guest && demoSettings) {
    if (opts.guest === "deny") return { ok: false, response: json(403, { error: "demo_forbidden" }) };
    if (opts.ai && demoSettings.ai !== "byok") return { ok: false, response: demoAiOffResponse() };
    const h = await headers();
    if (bodyTooLarge(h.get("content-length"), demoSettings.maxBodyBytes)) {
      return { ok: false, response: json(413, { error: "body_too_large", maxMb: demoSettings.maxUploadMb }) };
    }
    const limit = takeDemoToken(opts.read ? "read" : "write", clientIp(h));
    if (!limit.ok) return { ok: false, response: rateLimited(limit.retryAfterSec) };
  }
  if (opts.role && globalRank(actor.role) < ROLE_RANK[opts.role]) {
    return { ok: false, response: json(403, { error: "forbidden", need: opts.role }) };
  }
  let caps: OfficeCapabilities | null = null;
  if (opts.office) {
    caps = await loadOfficeCapabilities(actor, opts.office);
    const need = opts.need ?? "EDITOR";
    if (caps.rank < ROLE_RANK[need]) {
      return { ok: false, response: json(403, { error: "forbidden", need, officeId: opts.office }) };
    }
  }
  return { ok: true, actor, caps };
}

/**
 * 要先读请求体才知道去哪个办公室的路由（导入、户型图识别）在读之前调用：演示访客的拒绝与请求体上限
 * 提前生效，免得先把一大块请求体读进内存。限速仍在随后的 gateApi 里计数。
 */
export async function guestPrecheck(opts: Pick<GateOptions, "guest" | "ai"> = {}): Promise<Response | null> {
  if (!demoSettings) return null;
  const actor = await getActor();
  if (!actor?.guest) return null;
  if (opts.guest === "deny") return json(403, { error: "demo_forbidden" });
  if (opts.ai && demoSettings.ai !== "byok") return demoAiOffResponse();
  const h = await headers();
  if (bodyTooLarge(h.get("content-length"), demoSettings.maxBodyBytes)) {
    return json(413, { error: "body_too_large", maxMb: demoSettings.maxUploadMb });
  }
  return null;
}

/** 维护花名册（新建/编辑员工）：ADMIN，或在任一办公室有授权（EDITOR 及以上）。 */
export async function canManageEmployees(actor: Actor): Promise<boolean> {
  if (globalRank(actor.role) >= ROLE_RANK.ADMIN) return true;
  const n = await prisma.officePermission.count({ where: { userId: actor.id } });
  return n > 0;
}

/** 员工离职/复职：ADMIN；或其所在办公室的 MANAGER；未落座时任一办公室的 MANAGER。 */
export async function canDeactivateEmployee(actor: Actor, seatOfficeId: string | null): Promise<boolean> {
  // 演示访客：落座在只读办公室（其他账号建的）的员工不能离职（会释放那里的座位）
  if (actor.guest && seatOfficeId) return ((await guestAccessToOffice(actor.id, seatOfficeId)) ?? "read") !== "read";
  if (globalRank(actor.role) >= ROLE_RANK.ADMIN) return true;
  if (seatOfficeId) return (await officeGrant(actor.id, seatOfficeId)) === "MANAGER";
  const n = await prisma.officePermission.count({ where: { userId: actor.id, role: "MANAGER" } });
  return n > 0;
}
