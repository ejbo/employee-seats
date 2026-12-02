import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { aiSettingsView, removeSetting, saveSchema, saveSetting } from "@/lib/llm/admin";

/**
 * 顶栏「AI 模型」对话框背后的服务器设置（ADMIN；其他登录用户在对话框里只读，读的是 /api/ai/status）。
 * 演示访客一律 403：服务器的模型对访客不可见也不可用（DEMO_AI=byok 时访客在同一个对话框里填自己的 key，见 llm/byok.ts）。
 */
export async function GET() {
  try {
    const gate = await gateApi({ role: "ADMIN", read: true, guest: "deny" });
    if (!gate.ok) return gate.response;
    return NextResponse.json(await aiSettingsView(gate.actor));
  } catch (e) {
    return apiError(e);
  }
}

/** 保存完整配置（高级 / 自定义表单、换模型）。 */
export async function PUT(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    await saveSetting(gate.actor, await parseBody(req, saveSchema), translatorForHeaders(req.headers));
    return NextResponse.json(await aiSettingsView(gate.actor));
  } catch (e) {
    return apiError(e);
  }
}

/** 移除某个槽位的设置：主模型退回环境变量，识图模型改为同主模型。 */
export async function DELETE(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const { slot } = await parseBody(req, z.object({ slot: z.enum(["chat", "vision"]) }));
    await removeSetting(gate.actor, slot);
    return NextResponse.json(await aiSettingsView(gate.actor));
  } catch (e) {
    return apiError(e);
  }
}
