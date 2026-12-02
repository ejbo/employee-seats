import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { isLlmTimeout, LLMNetworkError } from "@/lib/llm";
import { requestAi } from "@/lib/llm/byok";
import { recognizeObject } from "@/lib/ai/object-recognize";
import { generatedObjectSchema, toObjectSpec } from "@/lib/ai/object-spec-schema";

export const maxDuration = 300;

const bodySchema = z.object({
  image: z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(100).max(12_000_000) }),
  prompt: z.string().max(300).optional(),
  previous: generatedObjectSchema.optional(),
  feedback: z.string().max(300).optional(),
});

/** 照片 → 参数化物件（办公室管理员及以上：能编辑布局的人才需要建物件；演示访客只在 DEMO_AI=byok 时用自己的 key）。 */
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    if (gate.actor.role === "USER") {
      const anyOffice = await prisma.officePermission.count({ where: { userId: gate.actor.id, role: "MANAGER" } });
      if (!anyOffice) throw new ApiError(403, "forbidden");
    }
    const body = await parseBody(req, bodySchema);
    const provider = await requestAi(gate.actor, req.headers, "vision", { required: true });
    const { result } = await recognizeObject({ image: body.image, prompt: body.prompt, previous: body.previous, feedback: body.feedback, signal: req.signal, provider, t: translatorForHeaders(req.headers) });
    const spec = toObjectSpec(result, `custom-${Date.now().toString(36)}`);
    return NextResponse.json({ result, spec });
  } catch (e) {
    if (e instanceof ApiError) return apiError(e);
    if (e instanceof LLMNetworkError || isLlmTimeout(e) || (e instanceof Error && !(e instanceof ZodError))) {
      // 模型侧的任何失败（鉴权 / 限流 / 网络 / 没返回 JSON）都以可读信息返回给前端（访客的 key 已在 byok.ts 里抹掉）
      return apiError(new ApiError(502, "ai_failed", { message: (e as Error).message }));
    }
    return apiError(e);
  }
}
