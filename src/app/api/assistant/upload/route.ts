import { gateApi } from "@/lib/auth/guards";
import { ApiError, apiError } from "@/lib/api";
import { fileLimits } from "@/lib/demo/guest";
import { prisma } from "@/lib/db";
import { parseUpload } from "@/lib/import/parse";
import { answerAssistant, chatInputSchema } from "@/lib/assistant/chat";
import { requireOffice } from "@/lib/assistant/service";
import { requestAi } from "@/lib/llm/byok";
export const maxDuration = 300;
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    const fd = await req.formData();
    const file = fd.get("file"), officeId = String(fd.get("officeId") ?? ""), floorId = String(fd.get("floorId") ?? "");
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "no_file");
    if (file.size > fileLimits.maxUploadMb * 1024 * 1024) throw new ApiError(413, "file_too_large", { maxMb: fileLimits.maxUploadMb });
    if (!officeId) throw new ApiError(400, "invalid_input", { message: "请选择办公室" });
    await requireOffice(prisma, gate.actor, officeId);
    if (!/\.(csv|xlsx|txt)$/i.test(file.name)) throw new ApiError(400, "unsupported_file", { message: "员工表支持 CSV / XLSX / TXT；图纸请从户型导入入口上传" });
    const parsed = await parseUpload(file.name, new Uint8Array(await file.arrayBuffer()));
    if (!parsed.rows.length) throw new ApiError(400, "no_rows", { message: `没有识别到员工或座位行。未识别表头：${parsed.unknownHeaders.join("、")}` });
    if (parsed.rows.length > fileLimits.maxImportRows) throw new ApiError(413, "too_many_rows", { max: fileLimits.maxImportRows });
    const floor = floorId ? await prisma.floor.findUnique({ where: { id: floorId } }) : null;
    if (floorId && (!floor || floor.officeId !== officeId)) throw new ApiError(400, "invalid_input");
    const rows = parsed.rows.map((r) => ({ ...r, floor: r.floor || floor?.name || "" }));
    const input = chatInputSchema.parse({ officeId, floorId: floorId || undefined, message: String(fd.get("message") || "按文件内容合并导入花名册和工位") });
    const reply = await answerAssistant(gate.actor, input, await requestAi(gate.actor, req.headers, "chat"), req.signal, rows);
    return Response.json({ ...reply, message: `${reply.message}${parsed.unknownHeaders.length ? ` 未识别的列：${parsed.unknownHeaders.join("、")}。` : ""}` });
  } catch (e) { return apiError(e); }
}
