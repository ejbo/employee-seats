import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api";
import { AI_BUSY, AI_REMINDERS } from "@/lib/ai/status";
import {
  GUEST_NAME,
  GUEST_PROVIDER,
  GUEST_SUBJECT,
  effectiveFileLimits,
  guestOfficeAccess,
  resolveDemoSettings,
  type DemoAiMode,
  type GuestOfficeAccess,
} from "./mode";
import { ConcurrencyGate, RateLimiter, type RateDecision } from "./rate-limit";

/** 演示模式设置；未开启时为 null（见 ./mode.ts）。 */
export const demoSettings = resolveDemoSettings(env);
export const isDemoMode = demoSettings !== null;

/** 访客的 AI（DEMO_AI）：off = 不运行（默认），byok = 访客自带 key；演示模式未开启时 null。 */
export const demoAiMode: DemoAiMode | null = demoSettings?.ai ?? null;

/** 公开演示不运行 AI（DEMO_AI=off）：访客的 AI 请求一律 403。 */
export function demoAiOff(): ApiError {
  return new ApiError(403, "demo_ai_off", { message: AI_REMINDERS["demo-off"] });
}

/** 访客的 AI 调用全站同时进行的数量满了（DEMO_AI_MAX_CONCURRENT）。 */
export function guestAiBusy(): ApiError {
  return new ApiError(429, "ai_busy", { message: AI_BUSY, retryAfter: 30 });
}

/** 生效的上传（MB）/ 导入（行）上限。 */
export const fileLimits = effectiveFileLimits(env, demoSettings);

/** 访客专用的拒绝：前端据此提示「演示模式下不可用」。 */
export function demoForbidden(): ApiError {
  return new ApiError(403, "demo_forbidden");
}

function demoLimit(limit: number): ApiError {
  return new ApiError(409, "demo_limit", { limit });
}

/**
 * 访客账号：不存在就建（全局角色 ADMIN，门禁再按 mode.ts 的规则收窄）。已存在的行原样使用 ——
 * 管理员把它停用就等于关掉了免登录进入。
 */
export async function ensureGuestUser(): Promise<string> {
  const where = { provider_subject: { provider: GUEST_PROVIDER, subject: GUEST_SUBJECT } };
  try {
    const row = await prisma.user.upsert({
      where,
      update: {},
      create: { provider: GUEST_PROVIDER, subject: GUEST_SUBJECT, name: GUEST_NAME, role: "ADMIN" },
      select: { id: true },
    });
    return row.id;
  } catch (e) {
    // 首次访问时两个并发请求同时建访客账号：输的那个直接读已建好的行
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const row = await prisma.user.findUnique({ where, select: { id: true } });
      if (row) return row.id;
    }
    throw e;
  }
}

// 限速器挂在 globalThis 上：每个路由的服务端包可能各有一份模块实例，限额必须是整个进程共用的。
const globalForLimits = globalThis as unknown as {
  seatsDemoLimiters?: { read: RateLimiter; write: RateLimiter };
  seatsGuestAiLimiter?: RateLimiter;
  seatsGuestAiGate?: ConcurrencyGate;
};

function limiters() {
  if (!demoSettings) return null;
  globalForLimits.seatsDemoLimiters ??= {
    read: new RateLimiter(demoSettings.readsPerMinute),
    write: new RateLimiter(demoSettings.writesPerMinute),
  };
  return globalForLimits.seatsDemoLimiters;
}

/** 扣一个令牌（演示模式未开启时总是放行）。 */
export function takeDemoToken(kind: "read" | "write", ip: string): RateDecision {
  const l = limiters();
  return l ? l[kind].take(ip) : { ok: true, retryAfterSec: 0 };
}

/**
 * 访客自带 key 的 AI 调用（助手一问、户型图一次识别、物件一次生成、连接检查都算一次）：按 IP 每小时限次，
 * 在每分钟的读写限速之外另算（这些请求会让服务器替访客访问外部服务）。演示模式未开启时总是放行。
 */
export function takeGuestAiToken(ip: string): RateDecision {
  if (!demoSettings) return { ok: true, retryAfterSec: 0 };
  globalForLimits.seatsGuestAiLimiter ??= new RateLimiter(demoSettings.aiCallsPerHour, Date.now, 10_000, 3_600_000);
  return globalForLimits.seatsGuestAiLimiter.take(ip);
}

function guestAiGate(): ConcurrencyGate | null {
  if (!demoSettings) return null;
  return (globalForLimits.seatsGuestAiGate ??= new ConcurrencyGate(demoSettings.aiMaxConcurrent));
}

/** 全站同时进行的访客 AI 调用是否已满（先看一眼：满了就不扣每小时的次数）。 */
export function guestAiFull(): boolean {
  return guestAiGate()?.full ?? false;
}

/**
 * 访客的一次 AI 调用（一次模型请求 / 列模型 / 连接检查）占一个全站名额，结束即还；满了直接 429 ai_busy，不排队。
 * 演示模式未开启时直接执行。
 */
export async function withGuestAiSlot<T>(fn: () => Promise<T>): Promise<T> {
  const gate = guestAiGate();
  if (!gate) return fn();
  const release = gate.tryAcquire();
  if (!release) throw guestAiBusy();
  try {
    return await fn();
  } finally {
    release();
  }
}

export function rateLimited(retryAfterSec: number): Response {
  return Response.json({ error: "rate_limited", retryAfter: retryAfterSec }, { status: 429, headers: { "retry-after": String(retryAfterSec) } });
}

/** 访客对某办公室的权限（办公室不存在时 null）。 */
export async function guestAccessToOffice(guestId: string, officeId: string): Promise<GuestOfficeAccess | null> {
  const office = await prisma.office.findUnique({ where: { id: officeId }, select: { createdById: true, description: true } });
  return office ? guestOfficeAccess(office, guestId) : null;
}

/** 访客新建办公室前：未超过 DEMO_MAX_OFFICES。 */
export async function assertGuestOfficeQuota(guestId: string): Promise<void> {
  if (!demoSettings) return;
  const n = await prisma.office.count({ where: { createdById: guestId } });
  if (n >= demoSettings.maxOffices) throw demoLimit(demoSettings.maxOffices);
}

/** 访客新建自定义物件前：未超过 DEMO_MAX_OBJECTS。 */
export async function assertGuestObjectQuota(guestId: string): Promise<void> {
  if (!demoSettings) return;
  const n = await prisma.objectType.count({ where: { createdById: guestId } });
  if (n >= demoSettings.maxObjects) throw demoLimit(demoSettings.maxObjects);
}

/** 访客给办公室加楼层前：每个办公室的楼层数有上限。 */
export async function assertGuestFloorQuota(officeId: string): Promise<void> {
  if (!demoSettings) return;
  const n = await prisma.floor.count({ where: { officeId } });
  if (n >= demoSettings.maxFloorsPerOffice) throw demoLimit(demoSettings.maxFloorsPerOffice);
}

/** 访客保存布局后：本层座位数有上限（在保存事务里调用，超出则整批回滚）。 */
export function assertGuestSeatQuota(seatCount: number): void {
  if (demoSettings && seatCount > demoSettings.maxSeatsPerFloor) throw demoLimit(demoSettings.maxSeatsPerFloor);
}
