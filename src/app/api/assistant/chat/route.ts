import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { answerAssistant, chatInputSchema } from "@/lib/assistant/chat";
import { requestAi } from "@/lib/llm/byok";
import { translatorForHeaders } from "@/i18n/for-locale";
export const maxDuration = 300;
export async function POST(req: Request) {
  // 我们说的话与模型的回复都用这次请求的语言
  const t = translatorForHeaders(req.headers);
  try {
    // 演示访客：公开演示不运行 AI 时拒绝；自带 key 时用自己的 key（llm/byok.ts），工具按访客的办公室权限收窄。
    // 其余人按工具各自的办公室权限再查
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, chatInputSchema);
    const provider = await requestAi(gate.actor, req.headers, "chat");
    return Response.json(await answerAssistant(gate.actor, input, provider, req.signal, undefined, t));
  } catch (e) {
    if (e instanceof ApiError) return apiError(e);
    return apiError(new ApiError(502, "ai_failed", { message: e instanceof Error ? e.message : t("assistant.server.unavailable") }));
  }
}
