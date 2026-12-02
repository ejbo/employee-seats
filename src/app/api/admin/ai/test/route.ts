import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { draftSchema, testConnection } from "@/lib/llm/admin";

export const maxDuration = 120;

/** 测试连接：发一句最短的对话（识图模型附一张小图），返回耗时或服务商的报错。 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, z.union([draftSchema.extend({ model: z.string().trim().min(1).max(200) }), z.object({ slot: z.enum(["chat", "vision"]) }).strict()]));
    return NextResponse.json(await testConnection(gate.actor, input, translatorForHeaders(req.headers)));
  } catch (e) {
    return apiError(e);
  }
}
