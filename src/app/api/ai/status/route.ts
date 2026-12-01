import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { effectiveAi } from "@/lib/llm";
import { isEffectiveConfigured } from "@/lib/llm/settings";
import { isAdmin } from "@/lib/permissions";

/**
 * AI 能力是否可用：configured = 主模型（助手），vision = 识图模型（户型图 / 照片识别，前端据此决定走识别还是手动）。
 * canConfigure：当前用户能在「管理 → AI 模型」设置服务器的模型。
 * byok：演示访客 —— 服务器的模型对访客不可用，访客用自己的 key（浏览器里保存，见 lib/ai/byok-client.ts），
 * 是否可用由浏览器自己判断；这里的 configured / vision 恒为 false。
 */
export async function GET() {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const guest = gate.actor.guest;
    if (guest) return NextResponse.json({ configured: false, vision: false, provider: null, model: null, canConfigure: false, demo: true, byok: true });
    const ai = await effectiveAi();
    const configured = isEffectiveConfigured(ai.chat);
    return NextResponse.json({
      configured,
      vision: isEffectiveConfigured(ai.vision),
      provider: configured ? ai.chat.name : null,
      model: configured ? ai.chat.model : null,
      canConfigure: isAdmin(gate.actor.role),
      demo: false,
      byok: false,
    });
  } catch (e) {
    return apiError(e);
  }
}
