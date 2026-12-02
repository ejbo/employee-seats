import { gateApi } from "@/lib/auth/guards";
import { intlLocale } from "@/i18n/config";
import { ApiError, apiError } from "@/lib/api";
import { fileLimits } from "@/lib/demo/guest";
import { prisma } from "@/lib/db";
import { parseUpload } from "@/lib/import/parse";
import { answerAssistant, chatInputSchema } from "@/lib/assistant/chat";
import { requireOffice } from "@/lib/assistant/service";
import { requestAi } from "@/lib/llm/byok";
import { translatorForHeaders } from "@/i18n/for-locale";
export const maxDuration = 300;
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    const t = translatorForHeaders(req.headers);
    const fd = await req.formData();
    const file = fd.get("file"), officeId = String(fd.get("officeId") ?? ""), floorId = String(fd.get("floorId") ?? "");
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "no_file");
    if (file.size > fileLimits.maxUploadMb * 1024 * 1024) throw new ApiError(413, "file_too_large", { maxMb: fileLimits.maxUploadMb });
    if (!officeId) throw new ApiError(400, "invalid_input", { message: t("assistant.server.chooseOffice") });
    await requireOffice(prisma, gate.actor, officeId, 2, t);
    if (!/\.(csv|xlsx|txt)$/i.test(file.name)) throw new ApiError(400, "unsupported_file", { message: t("assistant.server.unsupportedFile") });
    const parsed = await parseUpload(file.name, new Uint8Array(await file.arrayBuffer()));
    const list = (items: string[]) => new Intl.ListFormat(intlLocale(t.locale), { type: "conjunction" }).format(items);
    if (!parsed.rows.length) throw new ApiError(400, "no_rows", { message: t("assistant.server.noRows", { headers: list(parsed.unknownHeaders) }) });
    if (parsed.rows.length > fileLimits.maxImportRows) throw new ApiError(413, "too_many_rows", { max: fileLimits.maxImportRows });
    const floor = floorId ? await prisma.floor.findUnique({ where: { id: floorId } }) : null;
    if (floorId && (!floor || floor.officeId !== officeId)) throw new ApiError(400, "invalid_input");
    const rows = parsed.rows.map((r) => ({ ...r, floor: r.floor || floor?.name || "" }));
    const input = chatInputSchema.parse({ officeId, floorId: floorId || undefined, message: String(fd.get("message") || t("assistant.panel.defaultFileMessage")) });
    const reply = await answerAssistant(gate.actor, input, await requestAi(gate.actor, req.headers, "chat"), req.signal, rows, t);
    return Response.json({ ...reply, message: `${reply.message}${parsed.unknownHeaders.length ? ` ${t("assistant.server.unknownColumns", { columns: list(parsed.unknownHeaders) })}` : ""}` });
  } catch (e) { return apiError(e); }
}
