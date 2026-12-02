"use client";

/**
 * 导入户型图向导（「快速导入」）：① 上传（图片或导入包 .json）→ ② 房间：描摹 / 校对（手动拖出房间 / 门；
 * AI 识别是可选的加速，同时识别工位区与每张桌面，可分块精读编号；拖顶点会磁性吸附到图上的线条）
 * → ③ 工位：校对桌面位置 / 编号，规则工位组拖框填行列 → ④ 标定比例 → 一步撤销地写入编辑器（图片设为 20% 底图）并保存
 * → ⑤ 用名单按座位编号批量落座。不描摹也可以：「只作底图」直接按比例铺底图，之后在编辑器里用房间工具画。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DoorOpen, Download, FileSpreadsheet, ImagePlus, Loader2, MousePointer2, PenLine, Sparkles, Trash2, Wand2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { computeEdgeMap, downscaleImage, workstationCrops, snapToEdge, type DownscaledImage, type EdgeMap } from "@/lib/image/downscale";
import { normalizeRecognized, rectilinearize, scaleHintMeters, ROOM_TYPES, toFloorElements, type Recognized } from "@/lib/ai/floorplan";
import { mergeWorkstations } from "@/lib/ai/workstations";
import { WorkstationReview } from "./workstation-review";
import { ImportWizard } from "@/components/import/import-wizard";
import { floorplanPackageSchema } from "@/lib/ai/floorplan-package";
import type { RoomType } from "@/lib/map/types";
import { useEditorStore } from "@/stores/editor-store";
import { useAiStatus } from "@/hooks/use-ai-status";
import { AiReminder } from "@/components/ai-settings/ai-reminder";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Steps } from "@/components/ui/steps";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";

type Step = "upload" | "recognize" | "review" | "seats" | "calibrate" | "done";
type Pt = [number, number];

const EMPTY: Recognized = { rooms: [], walls: [], doors: [], scaleHints: [] };
const BAR_STEPS: Exclude<Step, "recognize">[] = ["upload", "review", "seats", "calibrate", "done"];
const GENERATED_KIND = { rooms: "room", walls: "wall", doors: "door", seats: "seat", zones: "zone" } as const;

function describeError(t: Translator, e: unknown): string {
  if (e instanceof ApiClientError) return typeof e.body?.message === "string" ? e.body.message : t.error(e);
  return e instanceof Error ? e.message : String(e);
}

export function FloorplanWizard({
  open,
  onOpenChange,
  floorId,
  officeId,
  onSave,
  onRefresh,
  initialFile,
  initialHints,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  floorId: string;
  officeId: string;
  /** 立即保存编辑器（生成后自动调用，员工落座前必须已保存） */
  onSave: () => Promise<boolean>;
  /** 花名册导入完成后重新载入楼层 */
  onRefresh: () => Promise<void>;
  /** AI 助手带进来的户型图 / 导入包 */
  initialFile?: File | null;
  initialHints?: string;
}) {
  const { ai, vision: aiReady, headers: aiHeaders } = useAiStatus(open);
  const tAll = useT();
  const t = useT("editor.wizard");
  const listSep = tAll("editor.listSep");
  const steps = useMemo(() => BAR_STEPS.map((key) => ({ key, label: t(`steps.${key}`) })), [t]);
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<DownscaledImage | null>(null);
  const [edge, setEdge] = useState<EdgeMap | null>(null);
  const [hints, setHints] = useState(initialHints ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Recognized>(EMPTY);
  const [magnetic, setMagnetic] = useState(true);
  // 标定
  const [scaleLine, setScaleLine] = useState<{ a: Pt; b: Pt } | null>(null);
  const [scaleMeters, setScaleMeters] = useState("6");
  const [totalWidthM, setTotalWidthM] = useState("30");
  const [scaleMode, setScaleMode] = useState<"line" | "hint" | "width">("width");
  const [hintIndex, setHintIndex] = useState(0);
  const [replace, setReplace] = useState(false);
  const [deepScan, setDeepScan] = useState(true);
  const [progress, setProgress] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setStep("upload");
    setFile(null);
    setImg(null);
    setEdge(null);
    setResult(EMPTY);
    setError(null);
    setScaleLine(null);
    setBusy(false);
  }, []);

  const pick = useCallback(async (f: File) => {
    try {
      setBusy(true);
      if (f.size > 20 * 1024 * 1024) throw new Error(t("tooLarge"));
      if (f.name.endsWith(".json")) {
        const pack = floorplanPackageSchema.parse(JSON.parse(await f.text()));
        const bytes = Uint8Array.from(atob(pack.image.dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
        const imageFile = new File([bytes], "floorplan.jpg", { type: "image/jpeg" });
        const d = await downscaleImage(imageFile, 2200, 0.95);
        setImg(d); setFile(imageFile); setResult(normalizeRecognized(pack.result)); setTotalWidthM(String(pack.cmPerUnit * 10)); setScaleMode("width"); setStep("calibrate"); setEdge(await computeEdgeMap(d.dataUrl));
        return;
      }
      const d = await downscaleImage(f, 2200, 0.95);
      setResult(EMPTY); setError(null);
      setFile(f);
      setImg(d);
      setEdge(await computeEdgeMap(d.dataUrl));
    } catch (e) {
      toast.error(t("readFailed", { error: describeError(tAll, e) }));
    } finally {
      setBusy(false);
    }
  }, [t, tAll]);

  // Decode the attachment handed off by the assistant when this dialog mounts.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (initialFile) void pick(initialFile); }, [initialFile, pick]);

  const recognize = useCallback(async () => {
    if (!img) return;
    setBusy(true);
    setError(null);
    setStep("recognize");
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setProgress(t("reading"));
    try {
      const res = await api<{ result: Recognized }>("/api/ai/floorplan/recognize", { method: "POST", headers: aiHeaders(), json: { floorId, image: { mime: img.mime, base64: img.base64 }, hints: hints || undefined }, signal: abort.signal });
      if (abort.signal.aborted) return;
      let next = normalizeRecognized(res.result);
      setResult(next);
      if (deepScan && file) {
        const crops = await workstationCrops(file);
        for (let start = 0; start < crops.length; start += 2) {
          if (abort.signal.aborted) return;
          setProgress(t("deepScanProgress", { from: start + 1, to: Math.min(start + 2, crops.length), total: crops.length, found: next.workstations?.length ?? 0 }));
          const batch = crops.slice(start, start + 2);
          const responses = await Promise.allSettled(batch.map((crop) => api<{ result: Recognized }>("/api/ai/floorplan/recognize", { method: "POST", headers: aiHeaders(), signal: abort.signal, json: { floorId, image: crop.image, pass: "workstations", hints: hints || undefined } })));
          if (abort.signal.aborted) return;
          responses.forEach((response, i) => {
            if (response.status === "fulfilled") {
              next = { ...next, workstations: mergeWorkstations(next.workstations ?? [], response.value.result.workstations ?? [], batch[i].box) };
            } else toast.message(t("chunkFailed", { n: start + i + 1, error: describeError(tAll, response.reason) }));
          });
          setResult(next);
        }
      }
      const usableHint = res.result.scaleHints.findIndex((h) => scaleHintMeters(h) !== null);
      if (usableHint >= 0) { setHintIndex(usableHint); setScaleMode("hint"); }
      setStep("review");
    } catch (e) {
      if (abort.signal.aborted) return;
      setError(describeError(tAll, e));
    } finally {
      if (controller.current === abort) setBusy(false);
    }
  }, [aiHeaders, deepScan, file, floorId, hints, img, t, tAll]);

  const aspect = img ? img.height / img.width : 1;
  const cmPerUnit = useMemo(() => {
    if (scaleMode === "line" && scaleLine) {
      const dx = scaleLine.b[0] - scaleLine.a[0];
      const dy = (scaleLine.b[1] - scaleLine.a[1]) * aspect;
      const len = Math.hypot(dx, dy);
      const m = Number(scaleMeters);
      return len > 1 && m > 0 ? (m * 100) / len : null;
    }
    if (scaleMode === "hint") {
      const h = result.scaleHints[hintIndex];
      if (!h) return null;
      const m = scaleHintMeters(h) ?? 0;
      const len = Math.hypot(h.to[0] - h.from[0], (h.to[1] - h.from[1]) * aspect);
      return len > 1 && m > 0 ? (m * 100) / len : null;
    }
    const w = Number(totalWidthM);
    return w > 0 ? (w * 100) / 1000 : null;
  }, [aspect, hintIndex, result.scaleHints, scaleLine, scaleMeters, scaleMode, totalWidthM]);

  const tAi = useT("ai");
  const generated = useMemo(() => (cmPerUnit ? toFloorElements(result, { cmPerUnit, aspect, gridSize: useEditorStore.getState().meta.gridSize, t: tAi }) : null), [aspect, cmPerUnit, result, tAi]);

  const apply = useCallback(async () => {
    if (!generated || !file || !cmPerUnit) return;
    setBusy(true);
    try {
      const st = useEditorStore.getState();
      // 底图：上传原图，按比例铺满
      let backgroundKey: string | null = st.meta.backgroundKey;
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await api<{ backgroundKey: string }>(`/api/floors/${floorId}/background`, { method: "POST", body: fd });
        backgroundKey = res.backgroundKey;
      } catch (e) {
        toast.message(t("backgroundFailed", { error: describeError(tAll, e) }));
      }
      const elements = { ...st.elements };
      if (replace) for (const [id, el] of Object.entries(elements)) if (el.kind !== "seat" && el.kind !== "zone") delete elements[id];
      const existingCodes = new Set(Object.values(elements).flatMap((e) => (e.kind === "seat" ? [e.code.toUpperCase()] : [])));
      const duplicates = generated.elements.filter((e) => e.kind === "seat" && existingCodes.has(e.code.toUpperCase()));
      if (duplicates.length) throw new Error(t("duplicateCodes", { count: duplicates.length }));
      for (const el of generated.elements) elements[el.id] = el;
      const bgW = Math.round(1000 * cmPerUnit);
      const bgH = Math.round(bgW * aspect);
      // 一次导入 = 一步撤销：房间、区域、工位、底图在同一个快照里
      useEditorStore.setState({
        elements,
        order: [...st.order.filter((id) => Boolean(elements[id])), ...generated.elements.filter((e) => e.kind !== "seat" && e.kind !== "zone").map((e) => e.id)],
        meta: {
          ...st.meta,
          width: Math.max(st.meta.width, generated.width, backgroundKey ? bgW : 0),
          height: Math.max(st.meta.height, generated.height, backgroundKey ? bgH : 0),
          backgroundKey,
        background: backgroundKey ? { x: 0, y: 0, w: bgW, h: bgH, opacity: 0.2, locked: true } : st.meta.background,
      }, saveStatus: "dirty", selection: [] });
      const rooms = generated.elements.filter((e) => e.kind === "room").length;
      const doors = generated.elements.filter((e) => e.kind === "door").length;
      const walls = generated.elements.filter((e) => e.kind === "wall").length;
      if (generated.elements.length === 0) {
        toast.success(t("backgroundReady"));
        onOpenChange(false);
        reset();
        return;
      }
      const seats = generated.elements.filter((e) => e.kind === "seat").length;
      const list = [t("counts.rooms", { count: rooms }), t("counts.walls", { count: walls }), t("counts.doors", { count: doors }), t("counts.seats", { count: seats })].join(listSep);
      toast.success(t("generated", { list }) + (generated.skippedDoors ? t("skippedDoors", { count: generated.skippedDoors }) : ""));
      setStep("done");
      if (!(await onSave())) toast.error(t("saveIncomplete"));
    } catch (e) {
      toast.error(describeError(tAll, e));
    } finally {
      setBusy(false);
    }
  }, [aspect, cmPerUnit, file, floorId, generated, listSep, onOpenChange, onSave, replace, reset, t, tAll]);

  const saveStatus = useEditorStore((s) => s.saveStatus);
  /** 导入包：底图 + 识别 / 校对结果 + 比例（不含员工与数据库 ID），换电脑 / 楼层可继续 */
  function exportDraft() {
    if (!img || !cmPerUnit) return;
    const blob = new Blob([JSON.stringify({ format: "office-floorplan", version: 1, image: { dataUrl: img.dataUrl, width: img.width, height: img.height }, result, cmPerUnit })], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "office-floorplan.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const traced = result.rooms.length > 0 || result.walls.length > 0 || (result.seatAreas?.length ?? 0) > 0 || (result.workstations?.length ?? 0) > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        controller.current?.abort();
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="max-h-[92dvh] max-w-6xl overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader className="gap-3 space-y-0">
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-4 w-4" />
            {t("title")}
          </DialogTitle>
          <Steps
            steps={steps}
            current={step === "recognize" ? "review" : step}
            done={(k) => BAR_STEPS.indexOf(k) < BAR_STEPS.indexOf(step === "recognize" ? "review" : step)}
            // 生成之后不能再回去改（会重复生成）
            onSelect={step === "done" || busy ? undefined : (k) => setStep(k)}
          />
        </DialogHeader>

        {step === "upload" && (
          <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
            <div
              className="flex min-h-72 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/40"
              onClick={() => !img && fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void pick(f);
              }}
            >
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img.dataUrl} alt={t("imageAlt")} className="max-h-96 max-w-full object-contain" />
              ) : (
                <div className="text-center text-sm text-muted-foreground">
                  {busy ? <Loader2 className="mx-auto mb-2 h-8 w-8 animate-spin" /> : <ImagePlus className="mx-auto mb-2 h-8 w-8" />}
                  {t("drop")}
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
            </div>
            <div className="flex flex-col gap-2">
              <Button className="w-full justify-start" disabled={!img || busy} onClick={() => setStep("review")} data-tour="floorplan-trace">
                <PenLine className="h-4 w-4" />
                {t("trace")}
              </Button>
              {ai && (
                <div className="space-y-1.5 rounded-xl border border-border p-2.5">
                  <Button variant="outline" className="w-full justify-start" disabled={!aiReady || !img || busy} onClick={() => void recognize()} data-tour="floorplan-ai">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {t("recognize")}
                  </Button>
                  {aiReady ? (
                    <>
                      <Input value={hints} onChange={(e) => setHints(e.target.value)} placeholder={t("hintsPlaceholder")} className="h-8 text-xs" />
                      <label className="flex items-center gap-2 text-[11px] text-muted-foreground" title={t("deepScanTip")}>
                        <Switch checked={deepScan} onCheckedChange={setDeepScan} />
                        {t("deepScan")}
                      </label>
                    </>
                  ) : (
                    // AI 只在顶栏「AI 模型」里配置：这里只有一句话
                    <AiReminder className="border-none px-1 py-0.5" />
                  )}
                </div>
              )}
              <Button variant="ghost" className="w-full justify-start" disabled={!img || busy} onClick={() => setStep("calibrate")} title={t("backgroundOnlyTip")}>
                <ImagePlus className="h-4 w-4" />
                {t("backgroundOnly")}
              </Button>
              {img && (
                <Button variant="link" size="sm" className="mt-auto self-start px-0" onClick={() => fileRef.current?.click()}>
                  {t("changeImage")}
                </Button>
              )}
            </div>
          </div>
        )}

        {step === "recognize" && (
          <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            {busy ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" />
                {progress}
                <Button
                  variant="ghost"
                  onClick={() => {
                    controller.current?.abort();
                    controller.current = null;
                    setBusy(false);
                    setStep("review");
                  }}
                >
                  {t("stop")}
                </Button>
              </>
            ) : (
              <>
                <p className="max-w-lg text-center text-danger">{error}</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setStep("upload")}>
                    {tAll("common.back")}
                  </Button>
                  <Button onClick={() => void recognize()}>{tAll("common.retry")}</Button>
                  <Button variant="ghost" onClick={() => setStep("review")}>
                    {t("traceManually")}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {step === "review" && img && (
          <ReviewStep img={img} edge={magnetic ? edge : null} result={result} onChange={setResult} magnetic={magnetic} onMagnetic={setMagnetic} onBack={() => setStep("upload")} onNext={() => setStep("seats")} />
        )}

        {step === "seats" && img && <WorkstationReview img={img} result={result} onChange={setResult} onBack={() => setStep("review")} onNext={() => setStep("calibrate")} />}

        {step === "done" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-4 py-6 text-center text-sm">
            <p className="font-medium">{t("doneTitle")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {saveStatus === "saved" && !busy ? (
                <ImportWizard
                  defaultOfficeId={officeId}
                  defaultFloorId={floorId}
                  onDone={() => void onRefresh()}
                  trigger={
                    <Button>
                      <FileSpreadsheet className="h-4 w-4" />
                      {t("importRoster")}
                    </Button>
                  }
                />
              ) : (
                <Button disabled={busy || saveStatus === "saving"} onClick={() => void onSave()}>
                  {saveStatus === "saving" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t("retrySave")}
                </Button>
              )}
              <Button variant="outline" onClick={exportDraft}>
                <Download className="h-4 w-4" />
                {t("downloadPackage")}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  onOpenChange(false);
                  reset();
                }}
              >
                {t("backToEditor")}
              </Button>
            </div>
          </div>
        )}
        {step === "calibrate" && img && (
          <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
            <ScaleCanvas img={img} line={scaleLine} onLine={(l) => { setScaleLine(l); setScaleMode("line"); }} result={result} />
            <div className="space-y-3 text-sm">
              {result.notes && <p className="text-xs text-warning">{result.notes}</p>}
              <p className="text-xs text-muted-foreground">{t("calibrateHint")}</p>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={scaleMode === "width"} onChange={() => setScaleMode("width")} />
                  {t("totalWidth")}
                  <Input value={totalWidthM} onChange={(e) => setTotalWidthM(e.target.value)} className="h-7 w-20 text-xs" /> m
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={scaleMode === "line"} onChange={() => setScaleMode("line")} />
                  {t("lineLength")}
                  <Input value={scaleMeters} onChange={(e) => setScaleMeters(e.target.value)} className="h-7 w-16 text-xs" /> m
                </label>
                {result.scaleHints.length > 0 && (
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={scaleMode === "hint"} onChange={() => setScaleMode("hint")} />
                    {t("useHint")}
                    <Select value={String(hintIndex)} onValueChange={(v) => setHintIndex(Number(v))}>
                      <SelectTrigger className="h-7 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {result.scaleHints.map((h, i) => (
                          <SelectItem key={i} value={String(i)}>
                            {t("hintOption", { text: h.text, meters: scaleHintMeters(h) ?? t("unitUnknown") })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                )}
              </div>
              <div className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                {cmPerUnit && generated ? (
                  <>
                    {t("imageSize", { w: ((cmPerUnit * 1000) / 100).toFixed(1), h: ((cmPerUnit * 1000 * aspect) / 100).toFixed(1) })}
                    <br />
                    {generated.elements.length > 0 ? (
                      <>
                        {t("willGenerate", {
                          list: (["rooms", "walls", "doors", "seats", "zones"] as const)
                            .map((k) => t(`counts.${k}`, { count: generated.elements.filter((e) => e.kind === GENERATED_KIND[k]).length }))
                            .join(listSep),
                        })}
                        {(generated.provisionalCodes > 0 || generated.skippedSeats > 0) && (
                          <>
                            <br />
                            {t("provisional", { codes: generated.provisionalCodes, skipped: generated.skippedSeats })}
                          </>
                        )}
                      </>
                    ) : (
                      t("backgroundOnlyResult")
                    )}
                  </>
                ) : (
                  t("needScale")
                )}
              </div>
              {generated && generated.warnings.length > 0 && (
                <div className="max-h-24 overflow-auto text-xs text-warning">
                  {generated.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
              {generated && generated.elements.length > 0 && (
                <label className="flex items-center gap-2 text-xs">
                  <Switch checked={replace} onCheckedChange={setReplace} />
                  {t("replaceExisting")}
                </label>
              )}
              {traced && (
                <Button variant="link" size="sm" className="h-auto px-0 text-xs" disabled={!cmPerUnit} onClick={exportDraft}>
                  <Download className="h-3.5 w-3.5" />
                  {t("downloadPackageLong")}
                </Button>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setStep(traced ? "seats" : "upload")}>
                  {tAll("common.back")}
                </Button>
                <Button disabled={!generated || busy || saveStatus === "saving" || generated.width > 50000 || generated.height > 50000} onClick={() => void apply()}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {generated && generated.elements.length === 0 ? t("setBackground") : t("generate")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── 校对层 ──────────────────────────────────────────────────────────────────
function ReviewStep({
  img,
  edge,
  result,
  onChange,
  magnetic,
  onMagnetic,
  onBack,
  onNext,
}: {
  img: DownscaledImage;
  edge: EdgeMap | null;
  result: Recognized;
  onChange: (r: Recognized) => void;
  magnetic: boolean;
  onMagnetic: (v: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  // 手动描摹（还没有房间）时直接进入画房间
  const [mode, setMode] = useState<"select" | "room" | "door">(() => (result.rooms.length === 0 ? "room" : "select"));
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ kind: "vertex"; room: number; index: number } | { kind: "door"; index: number } | { kind: "draw"; start: Pt; current: Pt } | null>(null);
  const [draw, setDraw] = useState<{ start: Pt; current: Pt } | null>(null);
  const tAll = useT();
  const t = useT("editor.wizard");
  const roomTypeLabel = useT("labels.roomType");

  const toUnits = useCallback((e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000)), Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000))];
  }, []);
  const snap = useCallback((p: Pt): Pt => (edge ? snapToEdge(edge, p[0], p[1]) : p), [edge]);

  const updateRoom = (i: number, patch: Partial<Recognized["rooms"][number]>) => onChange({ ...result, rooms: result.rooms.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as SVGElement;
    const p = toUnits(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (mode === "room") {
      dragRef.current = { kind: "draw", start: snap(p), current: snap(p) };
      setDraw({ start: snap(p), current: snap(p) });
      return;
    }
    if (mode === "door") {
      onChange({ ...result, doors: [...result.doors, { x: p[0], y: p[1] }] });
      setMode("select");
      return;
    }
    const v = target.dataset.vertex;
    const r = target.dataset.room;
    const d = target.dataset.door;
    if (v !== undefined && r !== undefined) {
      dragRef.current = { kind: "vertex", room: Number(r), index: Number(v) };
      setSelected(Number(r));
      return;
    }
    if (d !== undefined) {
      dragRef.current = { kind: "door", index: Number(d) };
      return;
    }
    if (r !== undefined) {
      setSelected(Number(r));
      return;
    }
    setSelected(null);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = dragRef.current;
    if (!g) return;
    const p = e.altKey ? toUnits(e) : snap(toUnits(e));
    if (g.kind === "vertex") {
      const room = result.rooms[g.room];
      if (!room) return;
      const pts = room.polygon.map((q, i) => (i === g.index ? p : q));
      updateRoom(g.room, { polygon: pts });
    } else if (g.kind === "door") {
      onChange({ ...result, doors: result.doors.map((d, i) => (i === g.index ? { ...d, x: p[0], y: p[1] } : d)) });
    } else {
      g.current = p;
      setDraw({ start: g.start, current: p });
    }
  };
  const onPointerUp = () => {
    const g = dragRef.current;
    dragRef.current = null;
    if (g?.kind === "vertex") {
      const room = result.rooms[g.room];
      if (room) updateRoom(g.room, { polygon: rectilinearize(room.polygon, 12) });
    }
    if (g?.kind === "draw") {
      setDraw(null);
      const x0 = Math.min(g.start[0], g.current[0]);
      const y0 = Math.min(g.start[1], g.current[1]);
      const x1 = Math.max(g.start[0], g.current[0]);
      const y1 = Math.max(g.start[1], g.current[1]);
      if (x1 - x0 > 10 && y1 - y0 > 10) {
        onChange({ ...result, rooms: [...result.rooms, { name: tAll("editor.newRoom", { n: String(result.rooms.length + 1) }), type: "office", polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }] });
        setSelected(result.rooms.length);
      }
      // 停留在房间模式，可以接着描下一个
    }
  };
  const modes = [
    { key: "select" as const, label: tAll("editor.tools.select"), icon: MousePointer2 },
    { key: "room" as const, label: tAll("editor.tools.room"), icon: PenLine },
    { key: "door" as const, label: tAll("editor.tools.door"), icon: DoorOpen },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="relative select-none overflow-hidden rounded-xl border border-border bg-muted/40" style={{ aspectRatio: `${img.width} / ${img.height}`, maxHeight: "60vh" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.dataUrl} alt={t("imageAlt")} className="absolute inset-0 h-full w-full object-fill opacity-90" draggable={false} />
        <svg ref={svgRef} viewBox="0 0 1000 1000" preserveAspectRatio="none" className={`absolute inset-0 h-full w-full touch-none ${mode === "select" ? "" : "cursor-crosshair"}`} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {result.walls.map((w, i) => (
            <line key={i} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke="#1d4ed8" strokeWidth={4} vectorEffect="non-scaling-stroke" opacity={0.7} />
          ))}
          {result.rooms.map((room, i) => (
            <g key={i}>
              <polygon data-room={i} points={room.polygon.map((p) => p.join(",")).join(" ")} fill={selected === i ? "rgba(37,99,235,0.28)" : "rgba(37,99,235,0.12)"} stroke="#2563eb" strokeWidth={selected === i ? 3 : 2} vectorEffect="non-scaling-stroke" className="cursor-pointer" />
              <text x={room.polygon.reduce((s, p) => s + p[0], 0) / room.polygon.length} y={room.polygon.reduce((s, p) => s + p[1], 0) / room.polygon.length} textAnchor="middle" fontSize={22} fill="#1e3a8a" style={{ pointerEvents: "none" }}>
                {room.name || roomTypeLabel(room.type)}
              </text>
              {selected === i &&
                room.polygon.map((p, vi) => <circle key={vi} data-room={i} data-vertex={vi} cx={p[0]} cy={p[1]} r={7} fill="#fff" stroke="#2563eb" strokeWidth={2} vectorEffect="non-scaling-stroke" className="cursor-move" />)}
            </g>
          ))}
          {result.doors.map((d, i) => (
            <circle key={i} data-door={i} cx={d.x} cy={d.y} r={7} fill="#f59e0b" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" className="cursor-move" />
          ))}
          {draw && <rect x={Math.min(draw.start[0], draw.current[0])} y={Math.min(draw.start[1], draw.current[1])} width={Math.abs(draw.current[0] - draw.start[0])} height={Math.abs(draw.current[1] - draw.start[1])} fill="rgba(37,99,235,0.15)" stroke="#2563eb" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
        </svg>
      </div>
      <div className="flex max-h-[60vh] flex-col gap-2 text-sm">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-muted p-0.5" role="radiogroup" aria-label={t("traceTools")}>
            {modes.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                onClick={() => setMode(key)}
                className={cn("flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition", mode === key ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground" title={t("magneticTip")}>
            <Switch checked={magnetic} onCheckedChange={onMagnetic} />
            {t("magnetic")}
          </label>
        </div>
        <div className="thin-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {result.rooms.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("dragRooms")}</p>}
          {result.rooms.map((room, i) => (
            <div key={i} className={`rounded-lg border p-2 ${selected === i ? "border-(--info)" : "border-border"}`} onClick={() => setSelected(i)}>
              <div className="flex items-center gap-1">
                <Input value={room.name} placeholder={roomTypeLabel(room.type)} onChange={(e) => updateRoom(i, { name: e.target.value })} className="h-7 text-xs" />
                <Select value={room.type} onValueChange={(v) => updateRoom(i, { type: v as RoomType })}>
                  <SelectTrigger className="h-7 w-28 shrink-0 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROOM_TYPES.map((rt) => (
                      <SelectItem key={rt} value={rt}>
                        {roomTypeLabel(rt)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="icon-sm" className="h-7 w-7 text-danger" onClick={() => onChange({ ...result, rooms: result.rooms.filter((_, j) => j !== i) })} aria-label={tAll("common.delete")}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {room.confidence !== undefined && room.confidence < 0.6 && <p className="mt-1 text-[10px] text-warning">{t("lowConfidence", { pct: Math.round(room.confidence * 100) })}</p>}
            </div>
          ))}
          {result.doors.length > 0 && (
            <p className="pt-1 text-[11px] text-muted-foreground">
              {t("doorCount", { count: result.doors.length })}
              <Button variant="link" size="sm" className="h-auto px-1 text-[11px]" onClick={() => onChange({ ...result, doors: [] })}>
                {t("clear")}
              </Button>
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onBack}>
            {tAll("common.back")}
          </Button>
          <Button onClick={onNext}>{t("nextSeats")}</Button>
        </div>
      </div>
    </div>
  );
}

// ── 标定：在图上拉线 ────────────────────────────────────────────────────────
function ScaleCanvas({ img, line, onLine, result }: { img: DownscaledImage; line: { a: Pt; b: Pt } | null; onLine: (l: { a: Pt; b: Pt }) => void; result: Recognized }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const startRef = useRef<Pt | null>(null);
  const t = useT("editor.wizard");
  const toUnits = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000];
  };
  return (
    <div className="relative select-none overflow-hidden rounded-xl border border-border bg-muted/40" style={{ aspectRatio: `${img.width} / ${img.height}`, maxHeight: "60vh" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img.dataUrl} alt={t("imageAlt")} className="absolute inset-0 h-full w-full object-fill opacity-90" draggable={false} />
      <svg
        ref={svgRef}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
        onPointerDown={(e) => {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
          startRef.current = toUnits(e);
          onLine({ a: startRef.current, b: startRef.current });
        }}
        onPointerMove={(e) => {
          if (!startRef.current) return;
          onLine({ a: startRef.current, b: toUnits(e) });
        }}
        onPointerUp={() => {
          startRef.current = null;
        }}
      >
        {result.rooms.map((room, i) => (
          <polygon key={i} points={room.polygon.map((p) => p.join(",")).join(" ")} fill="rgba(37,99,235,0.08)" stroke="#2563eb" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        ))}
        {result.scaleHints.map((h, i) => (
          <line key={i} x1={h.from[0]} y1={h.from[1]} x2={h.to[0]} y2={h.to[1]} stroke="#16a34a" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        ))}
        {line && (
          <g>
            <line x1={line.a[0]} y1={line.a[1]} x2={line.b[0]} y2={line.b[1]} stroke="#e11d74" strokeWidth={3} vectorEffect="non-scaling-stroke" />
            <circle cx={line.a[0]} cy={line.a[1]} r={6} fill="#e11d74" vectorEffect="non-scaling-stroke" />
            <circle cx={line.b[0]} cy={line.b[1]} r={6} fill="#e11d74" vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-surface/90 px-2 py-1 text-[11px] text-muted-foreground">{t("scaleHint")}</div>
    </div>
  );
}
