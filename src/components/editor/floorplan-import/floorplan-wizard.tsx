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
import { errorMessage } from "@/lib/labels";
import { computeEdgeMap, downscaleImage, workstationCrops, snapToEdge, type DownscaledImage, type EdgeMap } from "@/lib/image/downscale";
import { normalizeRecognized, rectilinearize, scaleHintMeters, ROOM_TYPES, toFloorElements, type Recognized } from "@/lib/ai/floorplan";
import { mergeWorkstations } from "@/lib/ai/workstations";
import { WorkstationReview } from "./workstation-review";
import { ImportWizard } from "@/components/import/import-wizard";
import { floorplanPackageSchema } from "@/lib/ai/floorplan-package";
import type { RoomType } from "@/lib/map/types";
import { useT } from "@/i18n/client";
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

type Step = "upload" | "recognize" | "review" | "seats" | "calibrate" | "done";
type Pt = [number, number];

const EMPTY: Recognized = { rooms: [], walls: [], doors: [], scaleHints: [] };
const BAR_STEPS: { key: Exclude<Step, "recognize">; label: string }[] = [
  { key: "upload", label: "上传" },
  { key: "review", label: "房间" },
  { key: "seats", label: "工位" },
  { key: "calibrate", label: "比例与生成" },
  { key: "done", label: "员工落座" },
];

function describeError(e: unknown): string {
  if (e instanceof ApiClientError) return typeof e.body?.message === "string" ? e.body.message : errorMessage(e.code);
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
      if (f.size > 20 * 1024 * 1024) throw new Error("文件不能超过 20 MB");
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
      toast.error(`读取图片失败：${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  }, []);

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
    setProgress("读取完整户型、房间和工位区…");
    try {
      const res = await api<{ result: Recognized }>("/api/ai/floorplan/recognize", { method: "POST", headers: aiHeaders(), json: { floorId, image: { mime: img.mime, base64: img.base64 }, hints: hints || undefined }, signal: abort.signal });
      if (abort.signal.aborted) return;
      let next = normalizeRecognized(res.result);
      setResult(next);
      if (deepScan && file) {
        const crops = await workstationCrops(file);
        for (let start = 0; start < crops.length; start += 2) {
          if (abort.signal.aborted) return;
          setProgress(`精读工位编号 ${start + 1}–${Math.min(start + 2, crops.length)}/${crops.length} · 已找到 ${next.workstations?.length ?? 0} 个工位`);
          const batch = crops.slice(start, start + 2);
          const responses = await Promise.allSettled(batch.map((crop) => api<{ result: Recognized }>("/api/ai/floorplan/recognize", { method: "POST", headers: aiHeaders(), signal: abort.signal, json: { floorId, image: crop.image, pass: "workstations", hints: hints || undefined } })));
          if (abort.signal.aborted) return;
          responses.forEach((response, i) => {
            if (response.status === "fulfilled") {
              next = { ...next, workstations: mergeWorkstations(next.workstations ?? [], response.value.result.workstations ?? [], batch[i].box) };
            } else toast.message(`第 ${start + i + 1} 块精读未完成，保留已有结果：${describeError(response.reason)}`);
          });
          setResult(next);
        }
      }
      const usableHint = res.result.scaleHints.findIndex((h) => scaleHintMeters(h) !== null);
      if (usableHint >= 0) { setHintIndex(usableHint); setScaleMode("hint"); }
      setStep("review");
    } catch (e) {
      if (abort.signal.aborted) return;
      setError(describeError(e));
    } finally {
      if (controller.current === abort) setBusy(false);
    }
  }, [aiHeaders, deepScan, file, floorId, hints, img]);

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

  const generated = useMemo(() => (cmPerUnit ? toFloorElements(result, { cmPerUnit, aspect, gridSize: useEditorStore.getState().meta.gridSize }) : null), [aspect, cmPerUnit, result]);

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
        toast.message(`底图上传失败（不影响生成）：${describeError(e)}`);
      }
      const elements = { ...st.elements };
      if (replace) for (const [id, el] of Object.entries(elements)) if (el.kind !== "seat" && el.kind !== "zone") delete elements[id];
      const existingCodes = new Set(Object.values(elements).flatMap((e) => (e.kind === "seat" ? [e.code.toUpperCase()] : [])));
      const duplicates = generated.elements.filter((e) => e.kind === "seat" && existingCodes.has(e.code.toUpperCase()));
      if (duplicates.length) throw new Error(`${duplicates.length} 个编号已存在于本楼层，请返回校对，避免重复导入`);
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
        toast.success("底图已按比例铺好，用左侧「房间」工具描房间");
        onOpenChange(false);
        reset();
        return;
      }
      const seats = generated.elements.filter((e) => e.kind === "seat").length;
      toast.success(`已生成 ${rooms} 个房间、${walls} 段墙、${doors} 扇门、${seats} 个工位${generated.skippedDoors ? `（${generated.skippedDoors} 扇门找不到所在的边，已跳过）` : ""}`);
      setStep("done");
      if (!(await onSave())) toast.error("布局已放入编辑器，但保存未完成。请先重试保存，再匹配花名册。");
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }, [aspect, cmPerUnit, file, floorId, generated, onOpenChange, onSave, replace, reset]);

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
            导入户型图
          </DialogTitle>
          <Steps
            steps={BAR_STEPS}
            current={step === "recognize" ? "review" : step}
            done={(k) => BAR_STEPS.findIndex((s) => s.key === k) < BAR_STEPS.findIndex((s) => s.key === (step === "recognize" ? "review" : step))}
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
                <img src={img.dataUrl} alt="户型图" className="max-h-96 max-w-full object-contain" />
              ) : (
                <div className="text-center text-sm text-muted-foreground">
                  {busy ? <Loader2 className="mx-auto mb-2 h-8 w-8 animate-spin" /> : <ImagePlus className="mx-auto mb-2 h-8 w-8" />}
                  拖入或点击选择 PNG / JPG 户型图（或导入包 .json）
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
            </div>
            <div className="flex flex-col gap-2">
              <Button className="w-full justify-start" disabled={!img || busy} onClick={() => setStep("review")} data-tour="floorplan-trace">
                <PenLine className="h-4 w-4" />
                描摹房间
              </Button>
              {ai && (
                <div className="space-y-1.5 rounded-xl border border-border p-2.5">
                  <Button variant="outline" className="w-full justify-start" disabled={!aiReady || !img || busy} onClick={() => void recognize()} data-tour="floorplan-ai">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    AI 识别房间与工位
                  </Button>
                  {aiReady ? (
                    <>
                      <Input value={hints} onChange={(e) => setHints(e.target.value)} placeholder="补充说明（可选）：如 3F，灰色是走廊" className="h-8 text-xs" />
                      <label className="flex items-center gap-2 text-[11px] text-muted-foreground" title="另外读取 4 块重叠的高清局部，合并重复检测；多 4 次模型调用">
                        <Switch checked={deepScan} onCheckedChange={setDeepScan} />
                        分块精读工位编号
                      </label>
                    </>
                  ) : (
                    // AI 只在顶栏「AI 模型」里配置：这里只有一句话
                    <AiReminder className="border-none px-1 py-0.5" />
                  )}
                </div>
              )}
              <Button variant="ghost" className="w-full justify-start" disabled={!img || busy} onClick={() => setStep("calibrate")} title="不描摹，按比例铺成底图，之后在编辑器里画">
                <ImagePlus className="h-4 w-4" />
                只作底图
              </Button>
              {img && (
                <Button variant="link" size="sm" className="mt-auto self-start px-0" onClick={() => fileRef.current?.click()}>
                  换一张图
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
                  停止，校对已有结果
                </Button>
              </>
            ) : (
              <>
                <p className="max-w-lg text-center text-danger">{error}</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setStep("upload")}>
                    返回
                  </Button>
                  <Button onClick={() => void recognize()}>重试</Button>
                  <Button variant="ghost" onClick={() => setStep("review")}>
                    改为手动描摹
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
            <p className="font-medium">布局已生成。用名单按座位编号批量落座</p>
            <div className="flex flex-wrap justify-center gap-2">
              {saveStatus === "saved" && !busy ? (
                <ImportWizard
                  defaultOfficeId={officeId}
                  defaultFloorId={floorId}
                  onDone={() => void onRefresh()}
                  trigger={
                    <Button>
                      <FileSpreadsheet className="h-4 w-4" />
                      导入名单（Excel / CSV）
                    </Button>
                  }
                />
              ) : (
                <Button disabled={busy || saveStatus === "saving"} onClick={() => void onSave()}>
                  {saveStatus === "saving" && <Loader2 className="h-4 w-4 animate-spin" />}
                  重试保存布局
                </Button>
              )}
              <Button variant="outline" onClick={exportDraft}>
                <Download className="h-4 w-4" />
                下载导入包
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  onOpenChange(false);
                  reset();
                }}
              >
                回到编辑器
              </Button>
            </div>
          </div>
        )}
        {step === "calibrate" && img && (
          <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
            <ScaleCanvas img={img} line={scaleLine} onLine={(l) => { setScaleLine(l); setScaleMode("line"); }} result={result} />
            <div className="space-y-3 text-sm">
              {result.notes && <p className="text-xs text-warning">{result.notes}</p>}
              <p className="text-xs text-muted-foreground">用已知墙长或图上的尺寸标注校准；默认总宽只是估计。</p>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={scaleMode === "width"} onChange={() => setScaleMode("width")} />
                  楼层图总宽
                  <Input value={totalWidthM} onChange={(e) => setTotalWidthM(e.target.value)} className="h-7 w-20 text-xs" /> m
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={scaleMode === "line"} onChange={() => setScaleMode("line")} />
                  在图上拉一条线，长度
                  <Input value={scaleMeters} onChange={(e) => setScaleMeters(e.target.value)} className="h-7 w-16 text-xs" /> m
                </label>
                {result.scaleHints.length > 0 && (
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={scaleMode === "hint"} onChange={() => setScaleMode("hint")} />
                    用图上的尺寸标注
                    <Select value={String(hintIndex)} onValueChange={(v) => setHintIndex(Number(v))}>
                      <SelectTrigger className="h-7 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {result.scaleHints.map((h, i) => (
                          <SelectItem key={i} value={String(i)}>
                            {h.text}（{scaleHintMeters(h) ?? "单位待确认"} m）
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
                    图宽 {((cmPerUnit * 1000) / 100).toFixed(1)} m × {((cmPerUnit * 1000 * aspect) / 100).toFixed(1)} m
                    <br />
                    {generated.elements.length > 0 ? (
                      <>
                        将生成 {generated.elements.filter((e) => e.kind === "room").length} 个房间、{generated.elements.filter((e) => e.kind === "wall").length} 段墙、{generated.elements.filter((e) => e.kind === "door").length} 扇门、
                        {generated.elements.filter((e) => e.kind === "seat").length} 个工位、{generated.elements.filter((e) => e.kind === "zone").length} 个工位区
                        {(generated.provisionalCodes > 0 || generated.skippedSeats > 0) && (
                          <>
                            <br />
                            待确认编号 {generated.provisionalCodes} 个 · 跳过 {generated.skippedSeats} 个异常工位
                          </>
                        )}
                      </>
                    ) : (
                      "只铺底图，不生成房间"
                    )}
                  </>
                ) : (
                  "请先确定比例"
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
                  替换现有的房间 / 墙 / 门 / 物件（座位与部门区域保留）
                </label>
              )}
              {traced && (
                <Button variant="link" size="sm" className="h-auto px-0 text-xs" disabled={!cmPerUnit} onClick={exportDraft}>
                  <Download className="h-3.5 w-3.5" />
                  下载导入包（换电脑或楼层可继续）
                </Button>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setStep(traced ? "seats" : "upload")}>
                  返回
                </Button>
                <Button disabled={!generated || busy || saveStatus === "saving" || generated.width > 50000 || generated.height > 50000} onClick={() => void apply()}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {generated && generated.elements.length === 0 ? "设为底图" : "生成到楼层"}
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
  const tl = useT("labels");
  const [selected, setSelected] = useState<number | null>(null);
  // 手动描摹（还没有房间）时直接进入画房间
  const [mode, setMode] = useState<"select" | "room" | "door">(() => (result.rooms.length === 0 ? "room" : "select"));
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ kind: "vertex"; room: number; index: number } | { kind: "door"; index: number } | { kind: "draw"; start: Pt; current: Pt } | null>(null);
  const [draw, setDraw] = useState<{ start: Pt; current: Pt } | null>(null);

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
        onChange({ ...result, rooms: [...result.rooms, { name: `房间 ${result.rooms.length + 1}`, type: "office", polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }] });
        setSelected(result.rooms.length);
      }
      // 停留在房间模式，可以接着描下一个
    }
  };
  const modes = [
    { key: "select" as const, label: "选择", icon: MousePointer2 },
    { key: "room" as const, label: "房间", icon: PenLine },
    { key: "door" as const, label: "门", icon: DoorOpen },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="relative select-none overflow-hidden rounded-xl border border-border bg-muted/40" style={{ aspectRatio: `${img.width} / ${img.height}`, maxHeight: "60vh" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.dataUrl} alt="户型图" className="absolute inset-0 h-full w-full object-fill opacity-90" draggable={false} />
        <svg ref={svgRef} viewBox="0 0 1000 1000" preserveAspectRatio="none" className={`absolute inset-0 h-full w-full touch-none ${mode === "select" ? "" : "cursor-crosshair"}`} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {result.walls.map((w, i) => (
            <line key={i} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke="#1d4ed8" strokeWidth={4} vectorEffect="non-scaling-stroke" opacity={0.7} />
          ))}
          {result.rooms.map((room, i) => (
            <g key={i}>
              <polygon data-room={i} points={room.polygon.map((p) => p.join(",")).join(" ")} fill={selected === i ? "rgba(37,99,235,0.28)" : "rgba(37,99,235,0.12)"} stroke="#2563eb" strokeWidth={selected === i ? 3 : 2} vectorEffect="non-scaling-stroke" className="cursor-pointer" />
              <text x={room.polygon.reduce((s, p) => s + p[0], 0) / room.polygon.length} y={room.polygon.reduce((s, p) => s + p[1], 0) / room.polygon.length} textAnchor="middle" fontSize={22} fill="#1e3a8a" style={{ pointerEvents: "none" }}>
                {room.name || tl(`roomType.${room.type}`)}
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
          <div className="flex items-center rounded-lg border border-border bg-muted p-0.5" role="radiogroup" aria-label="描摹工具">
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
          <label className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground" title="拖动顶点吸附到图上的线条（按住 ⌥ 临时关闭）">
            <Switch checked={magnetic} onCheckedChange={onMagnetic} />
            吸附
          </label>
        </div>
        <div className="thin-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {result.rooms.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">在图上拖出房间</p>}
          {result.rooms.map((room, i) => (
            <div key={i} className={`rounded-lg border p-2 ${selected === i ? "border-(--info)" : "border-border"}`} onClick={() => setSelected(i)}>
              <div className="flex items-center gap-1">
                <Input value={room.name} placeholder={tl(`roomType.${room.type}`)} onChange={(e) => updateRoom(i, { name: e.target.value })} className="h-7 text-xs" />
                <Select value={room.type} onValueChange={(v) => updateRoom(i, { type: v as RoomType })}>
                  <SelectTrigger className="h-7 w-28 shrink-0 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROOM_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {tl(`roomType.${t}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="icon-sm" className="h-7 w-7 text-danger" onClick={() => onChange({ ...result, rooms: result.rooms.filter((_, j) => j !== i) })} aria-label="删除">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {room.confidence !== undefined && room.confidence < 0.6 && <p className="mt-1 text-[10px] text-warning">识别把握不高（{Math.round(room.confidence * 100)}%），请核对</p>}
            </div>
          ))}
          {result.doors.length > 0 && (
            <p className="pt-1 text-[11px] text-muted-foreground">
              {result.doors.length} 扇门（橙点，可拖动）
              <Button variant="link" size="sm" className="h-auto px-1 text-[11px]" onClick={() => onChange({ ...result, doors: [] })}>
                清空
              </Button>
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onBack}>
            返回
          </Button>
          <Button onClick={onNext}>下一步：工位</Button>
        </div>
      </div>
    </div>
  );
}

// ── 标定：在图上拉线 ────────────────────────────────────────────────────────
function ScaleCanvas({ img, line, onLine, result }: { img: DownscaledImage; line: { a: Pt; b: Pt } | null; onLine: (l: { a: Pt; b: Pt }) => void; result: Recognized }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const startRef = useRef<Pt | null>(null);
  const toUnits = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000];
  };
  return (
    <div className="relative select-none overflow-hidden rounded-xl border border-border bg-muted/40" style={{ aspectRatio: `${img.width} / ${img.height}`, maxHeight: "60vh" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img.dataUrl} alt="户型图" className="absolute inset-0 h-full w-full object-fill opacity-90" draggable={false} />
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
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-surface/90 px-2 py-1 text-[11px] text-muted-foreground">在图上按住拖出一条已知长度的线（如一面墙），或直接填写总宽</div>
    </div>
  );
}
