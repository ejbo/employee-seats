import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { demoAiMode } from "@/lib/demo/guest";
import { effectiveAi } from "@/lib/llm";
import { isEffectiveConfigured, type EffectiveConfig } from "@/lib/llm/settings";
import type { AiModelSummary, AiStatus } from "@/lib/ai/status";
import { isAdmin } from "@/lib/permissions";

const summary = (cfg: EffectiveConfig): AiModelSummary => ({ name: cfg.name, preset: cfg.preset, model: cfg.model });

/**
 * AI 状态（lib/ai/status.ts::AiStatus）。登录用户看得到正在用哪家、哪个模型（顶栏「AI 模型」的只读视图），
 * 看不到地址与 key；canConfigure = 管理员可以修改。
 * 演示访客：mode = off（DEMO_AI=off，公开演示不运行 AI）或 byok（用自己的 key，可用与否由浏览器自己判断），
 * 服务器的模型对访客不可见。
 */
export async function GET() {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    if (gate.actor.guest) {
      const status: AiStatus = { mode: demoAiMode === "byok" ? "byok" : "off", configured: false, vision: false, chat: null, visionModel: null, visionSame: true, canConfigure: false };
      return NextResponse.json(status);
    }
    const ai = await effectiveAi();
    const configured = isEffectiveConfigured(ai.chat);
    const vision = isEffectiveConfigured(ai.vision);
    const status: AiStatus = {
      mode: "server",
      configured,
      vision,
      chat: configured ? summary(ai.chat) : null,
      visionModel: vision ? summary(ai.vision) : null,
      visionSame: ai.visionSame,
      canConfigure: isAdmin(gate.actor.role),
    };
    return NextResponse.json(status);
  } catch (e) {
    return apiError(e);
  }
}
