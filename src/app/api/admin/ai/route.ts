import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { aiSettingsView, removeSetting, saveSchema, saveSetting } from "@/lib/llm/admin";

/**
 * 「管理 → AI 模型」（ADMIN）。演示访客一律 403：服务器的模型对访客不可见也不可用，
 * 访客在同一页面看到的是自带 key 的表单（key 只存在访客浏览器里，见 llm/byok.ts）。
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
    await saveSetting(gate.actor, await parseBody(req, saveSchema));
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
