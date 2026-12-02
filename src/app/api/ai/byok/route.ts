import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { guestConnect } from "@/lib/llm/byok";

export const maxDuration = 60;

/**
 * 演示访客连接自己的 key（只在 DEMO_AI=byok 时；默认 off 一律 403 demo_ai_off）：key 在请求头（x-ai-key），
 * 请求体只有服务商 id —— 不接受地址（strict，多带字段 400）。只试该服务商的官方地址；什么都不存，返回认出的服务商、
 * 地址序号、起步模型与模型列表。其他人用顶栏「AI 模型」里服务器的设置。
 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    if (!gate.actor.guest) throw new ApiError(403, "forbidden");
    const { preset } = await parseBody(req, z.object({ preset: z.string().min(1).max(40) }).strict());
    return NextResponse.json(await guestConnect(req.headers, preset));
  } catch (e) {
    return apiError(e);
  }
}
