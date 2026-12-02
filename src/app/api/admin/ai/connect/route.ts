import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { aiSettingsView, connectSchema, quickConnect } from "@/lib/llm/admin";

export const maxDuration = 60;

/** 服务商列表里粘贴 key：认出服务商、找到能用的地址与起步模型、保存。 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const result = await quickConnect(gate.actor, await parseBody(req, connectSchema), translatorForHeaders(req.headers));
    return NextResponse.json({ ...result, settings: await aiSettingsView(gate.actor) });
  } catch (e) {
    return apiError(e);
  }
}
