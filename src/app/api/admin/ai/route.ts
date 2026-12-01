import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { aiSettingsView, removeSetting, saveSchema, saveSetting } from "@/lib/llm/admin";

/**
 * 「管理 → AI 模型」（ADMIN）。GET 演示访客也能读（只读页面要显示服务商与模型），但不含地址与 key 末位；
 * 写操作访客一律 403。
 */
export async function GET() {
  try {
    const gate = await gateApi({ role: "ADMIN", read: true });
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
