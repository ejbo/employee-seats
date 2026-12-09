import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi, guestPrecheck } from "@/lib/auth/guards";
import { fileLimits } from "@/lib/demo/guest";
import { ApiError, apiError } from "@/lib/api";
import { isAdmin } from "@/lib/permissions";
import { hasBlockingProblems, ImportFileError, mappingProblems, parsePastedTable, parseUpload, type ParseResult, type TableOptions } from "@/lib/import/parse";
import { computeImportDiff, type ImportMode, type ImportT } from "@/lib/import/diff";
import { loadImportSnapshot } from "@/lib/import/apply";
import { canonicalizeDemoImportRows, localizeDemoImportDiff } from "@/lib/demo/i18n";
import { isDemoOfficeDescription } from "@/lib/demo/marker";
import { getLocale, getT } from "@/i18n/server";

export const runtime = "nodejs";

function readColumns(raw: FormDataEntryValue | null, t: ImportT): unknown {
  if (typeof raw !== "string" || !raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ApiError(400, "invalid_input", { message: t("request.badColumns") });
  }
}

/**
 * 上传（或粘贴）→ 解析 → 与当前数据比对 → 预览。
 * 可选 `columns`（JSON 数组：第 i 列 → 字段 / null）手动指定列对应；`headerRow=0` 表示第一行就是数据。
 * 列对应不可用（缺工号与座位编号 / 字段重复 / 读不到任何行）时返回 `diff: null`，前端进入「对应列」步骤。
 * 预览的错误 / 提醒与出错时的 `message` 都按请求的语言生成。
 */
export async function POST(req: Request) {
  try {
    const refused = await guestPrecheck();
    if (refused) return refused;
    const t = await getT("import");
    const form = await req.formData();
    const officeId = String(form.get("officeId") ?? "");
    const mode: ImportMode = form.get("mode") === "replace" ? "replace" : "merge";
    if (!officeId) throw new ApiError(400, "invalid_input", { message: t("request.missingOffice") });
    const gate = await gateApi({ office: officeId, need: "MANAGER" });
    if (!gate.ok) return gate.response;
    const office = await prisma.office.findUnique({ where: { id: officeId }, select: { id: true, description: true } });
    if (!office) throw new ApiError(404, "not_found");
    const isDemo = isDemoOfficeDescription(office.description);
    const locale = await getLocale();

    const opts: TableOptions = { columns: readColumns(form.get("columns"), t) as TableOptions["columns"], headerRow: form.get("headerRow") !== "0" };
    const file = form.get("file");
    const text = form.get("text");
    let parsed: ParseResult;
    if (file instanceof File && file.size > 0) {
      if (file.size > fileLimits.maxUploadMb * 1024 * 1024) throw new ApiError(413, "file_too_large", { maxMb: fileLimits.maxUploadMb });
      try {
        parsed = await parseUpload(file.name, new Uint8Array(await file.arrayBuffer()), opts);
      } catch (e) {
        const message =
          e instanceof ImportFileError
            ? e.code === "unsupported_format"
              ? t("request.unsupportedFormat", { name: e.filename })
              : t("request.noWorksheet")
            : t("request.unreadable");
        throw new ApiError(400, "unsupported_file", { message });
      }
    } else if (typeof text === "string" && text.trim()) {
      parsed = parsePastedTable(text, opts);
    } else throw new ApiError(400, "invalid_input", { message: t("request.missingInput") });

    if (parsed.headers.length === 0) throw new ApiError(400, "no_rows", { matched: [], unknownHeaders: [] });
    if (parsed.rows.length > fileLimits.maxImportRows) throw new ApiError(413, "too_many_rows", { max: fileLimits.maxImportRows, message: t("request.tooManyRows", { max: fileLimits.maxImportRows }) });

    // 从刚导入户型的楼层打开：「楼层」留空的行按这一层匹配座位编号（返回给前端的 rows 已补好，应用时哈希一致）
    const floorId = String(form.get("floorId") ?? "");
    if (floorId) {
      const floor = await prisma.floor.findUnique({ where: { id: floorId }, select: { name: true, officeId: true } });
      if (!floor || floor.officeId !== officeId) throw new ApiError(400, "invalid_input", { message: t("request.floorMismatch") });
      parsed.rows = parsed.rows.map((row) => ({ ...row, floor: row.floor || floor.name }));
    }

    if (isDemo) parsed.rows = canonicalizeDemoImportRows(parsed.rows);
    const problems = mappingProblems(parsed.columns);
    const base = { officeId, mode, rows: parsed.rows, matched: parsed.matched, unknownHeaders: parsed.unknownHeaders, headers: parsed.headers, columns: parsed.columns, sample: parsed.sample, problems };
    if (parsed.rows.length === 0 || hasBlockingProblems(problems)) return NextResponse.json({ ...base, diff: null });

    const snapshot = await loadImportSnapshot(prisma, officeId);
    const rawDiff = computeImportDiff({ rows: parsed.rows, mode, snapshot, actorIsAdmin: isAdmin(gate.actor.role) && !gate.actor.guest, t });
    const diff = isDemo ? localizeDemoImportDiff(rawDiff, locale) : rawDiff;
    return NextResponse.json({ ...base, diff });
  } catch (e) {
    return apiError(e);
  }
}
