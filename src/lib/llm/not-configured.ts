import "server-only";
import type { Translator } from "@/i18n/core";
import { ApiError } from "@/lib/api";
import type { Actor } from "@/lib/auth/guards";
import type { AiReminderKind } from "@/lib/ai/status";
import { isAdmin } from "@/lib/permissions";

/**
 * 没有可用模型：503 ai_not_configured，报错指回顶栏「AI 模型」（访客 = 填自己的 key，管理员 = 去设置，其他人 = 找管理员），
 * 用请求的语言（与界面上的 AiReminder 同一句话）。
 */
export function notConfiguredFor(actor: Pick<Actor, "guest" | "role">, t: Translator): ApiError {
  const kind: AiReminderKind = actor.guest ? "guest-key" : isAdmin(actor.role) ? "setup" : "ask-admin";
  return new ApiError(503, "ai_not_configured", { message: t(`ai.reminders.${kind}`) });
}
