import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/lib/db";
import { gateApi, guestPrecheck } from "@/lib/auth/guards";
import { ApiError, apiError, parseBody } from "@/lib/api";
import { translatorForHeaders } from "@/i18n/for-locale";
import { isLlmTimeout, LLMNetworkError } from "@/lib/llm";
import { requestAi } from "@/lib/llm/byok";
import { recognizeFloorPlan } from "@/lib/ai/floorplan-recognize";
import { writeAudit } from "@/lib/audit";

export const maxDuration = 300;

const bodySchema = z.object({
  floorId: z.string().min(1),
  image: z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(100).max(12_000_000) }),
  pass: z.enum(["layout", "workstations"]).optional(),
  hints: z.string().max(500).optional(),
});

/** 户型图识别：办公室管理员；演示访客只在 DEMO_AI=byok 时、在可编辑的办公室里用自己的 key（llm/byok.ts）。 */
export async function POST(req: Request) {
  try {
    const refused = await guestPrecheck({ ai: true });
    if (refused) return refused;
    const body = await parseBody(req, bodySchema);
    const floor = await prisma.floor.findUnique({ where: { id: body.floorId }, select: { id: true, name: true, officeId: true } });
    if (!floor) throw new ApiError(404, "not_found");
    const gate = await gateApi({ office: floor.officeId, need: "MANAGER", ai: true });
    if (!gate.ok) return gate.response;
    const provider = await requestAi(gate.actor, req.headers, "vision", { required: true });
    const started = Date.now();
    const { result } = await recognizeFloorPlan({ image: body.image, hints: body.hints, pass: body.pass, signal: req.signal, provider, t: translatorForHeaders(req.headers) });
    await writeAudit(prisma, gate.actor, {
      action: "floorplan.recognize",
      targetType: "floor",
      targetId: floor.id,
      officeId: floor.officeId,
      floorId: floor.id,
      // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
      summary: `识别楼层 ${floor.name} 的户型图：${result.rooms.length} 个房间、${result.walls.length} 段墙、${result.doors.length} 扇门、${result.workstations?.length ?? 0} 个工位（${Math.round((Date.now() - started) / 1000)}s）`,
    });
    return NextResponse.json({ result });
  } catch (e) {
    if (e instanceof ApiError) return apiError(e);
    if (e instanceof LLMNetworkError || isLlmTimeout(e) || (e instanceof Error && !(e instanceof ZodError))) {
      // 模型侧的任何失败（鉴权 / 限流 / 网络 / 没返回 JSON）都以可读信息返回给前端（访客的 key 已在 byok.ts 里抹掉）
      return apiError(new ApiError(502, "ai_failed", { message: (e as Error).message }));
    }
    return apiError(e);
  }
}
