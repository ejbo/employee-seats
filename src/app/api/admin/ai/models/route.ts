import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { discoverModels, draftSchema } from "@/lib/llm/admin";

export const maxDuration = 60;

/** 列出可用模型：草稿（地址 + 可选的新 key），或某个槽位当前生效的配置（只传 slot）。 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, z.union([draftSchema, z.object({ slot: z.enum(["chat", "vision"]) }).strict()]));
    return NextResponse.json(await discoverModels(gate.actor, input, translatorForHeaders(req.headers)));
  } catch (e) {
    return apiError(e);
  }
}
