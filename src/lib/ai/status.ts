/**
 * AI 状态（GET /api/ai/status）与「AI 没法用时」的一句提示。纯数据，前后端共用。
 *
 * AI 模型只在一个地方配置：顶栏的「AI 模型」（components/ai-settings/ai-dialog.tsx）。别处需要 AI 而用不了时，
 * 只放一句话指回那里（components/ai-settings/ai-reminder.tsx），服务端的报错用同样的话。
 */

/** server = 用服务器配置的模型；byok = 公开演示的访客用自己的 key；off = 公开演示不运行 AI。 */
export type AiMode = "server" | "byok" | "off";

/** 正在用的模型：哪家、哪个模型（没有地址与 key）。 */
export interface AiModelSummary {
  name: string;
  preset: string | null;
  model: string;
}

export interface AiStatus {
  mode: AiMode;
  /** 服务器的主模型可用（AI 助手）；访客恒为 false */
  configured: boolean;
  /** 服务器的识图模型可用（户型图 / 照片识别；未单独设置时同主模型）；访客恒为 false */
  vision: boolean;
  chat: AiModelSummary | null;
  visionModel: AiModelSummary | null;
  /** 识图模型就是主模型 */
  visionSame: boolean;
  /** 能在顶栏「AI 模型」里修改服务器的设置（管理员） */
  canConfigure: boolean;
}

/** 唯一的入口（顶栏按钮的文字）。 */
export const AI_ENTRY = "AI 模型";
/** 提示语里指向入口的那一段（界面上渲染成打开对话框的按钮）。 */
export const AI_ENTRY_MARK = `「${AI_ENTRY}」`;

/** 项目源码：公开演示不运行 AI，想用就下载源码自己部署。 */
export const SOURCE_REPO_URL = "https://github.com/ejbo/employee-seats";
/** 提示语里指向源码的那一段（界面上渲染成链接）。 */
export const SOURCE_MARK = "下载源码";

export type AiReminderKind = "setup" | "ask-admin" | "guest-key" | "demo-off";

export const AI_REMINDERS: Record<AiReminderKind, string> = {
  setup: `尚未配置 AI，请在顶栏${AI_ENTRY_MARK}里设置`,
  "ask-admin": `尚未配置 AI，请管理员在顶栏${AI_ENTRY_MARK}里设置`,
  "guest-key": `请在顶栏${AI_ENTRY_MARK}里填入你自己的 API key`,
  "demo-off": `公开演示不运行 AI，可${SOURCE_MARK}自行部署`,
};

/** 演示访客的 AI 调用全站同时进行的数量满了。 */
export const AI_BUSY = "演示环境的 AI 正忙，请稍后再试";

/** 这个人在需要 AI 却用不了时看到哪句话。 */
export function aiReminderKind(s: Pick<AiStatus, "mode" | "canConfigure">): AiReminderKind {
  if (s.mode === "off") return "demo-off";
  if (s.mode === "byok") return "guest-key";
  return s.canConfigure ? "setup" : "ask-admin";
}
