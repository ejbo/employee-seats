import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { currentLLMConfig, isLLMConfigured } from "@/lib/llm";

/** AI 能力是否可用（前端据此决定走识别向导还是手动描摹）。 */
export async function GET() {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const cfg = currentLLMConfig();
    // 演示访客用不了 AI（路由一律拒绝），前端按「未配置」退化为手动。
    const configured = isLLMConfigured() && !gate.actor.guest;
    return NextResponse.json({ configured, provider: configured ? cfg.provider : null, model: configured ? cfg.model : null });
  } catch (e) {
    return apiError(e);
  }
}
