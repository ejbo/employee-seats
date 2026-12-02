import "server-only";
import { ApiError } from "@/lib/api";
import type { Actor } from "@/lib/auth/guards";
import { AI_REMINDERS } from "@/lib/ai/status";
import { isAdmin } from "@/lib/permissions";

/** 没有可用模型：503 ai_not_configured，报错指回顶栏「AI 模型」（访客 = 填自己的 key，管理员 = 去设置，其他人 = 找管理员）。 */
export function notConfiguredFor(actor: Pick<Actor, "guest" | "role">): ApiError {
  const kind = actor.guest ? "guest-key" : isAdmin(actor.role) ? "setup" : "ask-admin";
  return new ApiError(503, "ai_not_configured", { message: AI_REMINDERS[kind] });
}
