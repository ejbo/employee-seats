import "server-only";
import { ApiError } from "@/lib/api";
import type { Actor } from "@/lib/auth/guards";

export const GUEST_NO_KEY = "先填写你自己的 API key";
export const SERVER_NOT_CONFIGURED = "AI 模型未配置：管理员在「管理 → AI 模型」设置";

/** 没有可用模型：503 ai_not_configured。访客的带 byok: true（前端据此显示自带 key 的表单）。 */
export function notConfiguredFor(actor: Pick<Actor, "guest">): ApiError {
  return actor.guest ? new ApiError(503, "ai_not_configured", { byok: true, message: GUEST_NO_KEY }) : new ApiError(503, "ai_not_configured", { message: SERVER_NOT_CONFIGURED });
}
