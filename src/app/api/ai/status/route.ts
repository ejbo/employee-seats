import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { effectiveAi } from "@/lib/llm";
import { isEffectiveConfigured } from "@/lib/llm/settings";
import { isAdmin } from "@/lib/permissions";

/**
 * AI 能力是否可用：configured = 主模型（助手），vision = 识图模型（户型图 / 照片识别，前端据此决定走识别还是手动）。
 * canConfigure：当前用户能去「管理 → AI 模型」设置；demo：演示访客（不运行 AI）。
 */
export async function GET() {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const guest = gate.actor.guest;
    const ai = await effectiveAi();
    // 演示访客用不了 AI（路由一律拒绝），前端按「未配置」退化为手动。
    const configured = !guest && isEffectiveConfigured(ai.chat);
    const vision = !guest && isEffectiveConfigured(ai.vision);
    return NextResponse.json({
      configured,
      vision,
      provider: configured ? ai.chat.name : null,
      model: configured ? ai.chat.model : null,
      canConfigure: !guest && isAdmin(gate.actor.role),
      demo: guest,
    });
  } catch (e) {
    return apiError(e);
  }
}
