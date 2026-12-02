"use client";

/**
 * 物件编辑器：新建 / 编辑自定义 3D 物件。
 *  - 手动：从模板开始，增删部件（方块 / 圆角块 / 圆柱 / 球），改尺寸 / 位置 / 旋转 / 颜色，实时 3D + 俯视预览
 *  - 照片（可选，需要 AI）：上传照片生成部件，可带反馈重做，生成结果同样可以逐个部件微调
 * 保存进物件库（ObjectType）；编辑已有物件会更新所有已放置的实例。
 */
import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Box, Circle, Cone, Copy, Cylinder, ImagePlus, Loader2, Plus, RefreshCw, Scan, Sparkles, Square, Trash2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";
import { downscaleImage, type DownscaledImage } from "@/lib/image/downscale";
import { OBJECT_CATEGORIES, toObjectSpec, type GeneratedObject } from "@/lib/ai/object-spec-schema";
import { COLOR_TOKENS, specHeight, type ObjectSpec, type Part, type PartShape } from "@/lib/map/object-spec";
import { categoryName, type ObjectCategory } from "@/lib/map/catalog";
import { cleanSpec, cloneSpec, fitToParts, newPart, OBJECT_TEMPLATES, scaleSpec, specBounds, specProblems, SPEC_LIMITS } from "@/lib/map/object-builder";
import { readPalette } from "@/lib/map3d/palette";
import type { ObjectTypeSummary } from "@/lib/map/types";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useTheme } from "@/components/theme/theme-provider";
import { resolveColor } from "@/components/map3d/procedural-object";
import { AiReminder } from "@/components/ai-settings/ai-reminder";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { TopDownPreview } from "./top-down-preview";

function PreviewLoading() {
  const t = useT("objects.studio");
  return <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{t("loadingPreview")}</div>;
}
const ObjectPreview = dynamic(() => import("@/components/map3d/object-preview").then((m) => m.ObjectPreview), {
  ssr: false,
  loading: () => <PreviewLoading />,
});

export interface StudioObject {
  id: string;
  name: string;
  category: string;
  spec: ObjectSpec;
}
export type StudioTarget = { kind: "new"; source?: "parts" | "photo" } | { kind: "edit"; object: StudioObject };
export type SavedObject = ObjectTypeSummary & { key: string; canEdit?: boolean };

const SHAPES: { key: PartShape; icon: typeof Box }[] = [
  { key: "box", icon: Square },
  { key: "rbox", icon: Box },
  { key: "cylinder", icon: Cylinder },
  { key: "cone", icon: Cone },
  { key: "sphere", icon: Circle },
];

/** 服务端给的话（已按请求的语言）优先，其次按错误码。 */
function describeError(e: unknown, t: Pick<Translator, "error">): string {
  if (e instanceof ApiClientError) return typeof e.body?.message === "string" ? e.body.message : t.error(e);
  return e instanceof Error ? e.message : String(e);
}

export function ObjectStudio({ target, onOpenChange, onSaved }: { target: StudioTarget | null; onOpenChange: (open: boolean) => void; onSaved: (obj: SavedObject) => void }) {
  // 每次打开按目标重新初始化（key 让内部状态从 props 派生，不用 effect）
  const key = target ? (target.kind === "edit" ? `edit:${target.object.id}` : `new:${target.source ?? "parts"}`) : "closed";
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl gap-3" aria-describedby={undefined} onPointerDownOutside={(e) => e.preventDefault()}>
        {target && <StudioBody key={key} target={target} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function StudioBody({ target, onClose, onSaved }: { target: StudioTarget; onClose: () => void; onSaved: (obj: SavedObject) => void }) {
  const t = useT("objects");
  const editing = target.kind === "edit" ? target.object : null;
  const [name, setName] = useState(editing?.name ?? "");
  const [category, setCategory] = useState<string>(editing?.category ?? "decor");
  const [spec, setSpec] = useState<ObjectSpec>(() => (editing ? cloneSpec(editing.spec) : cloneSpec(OBJECT_TEMPLATES[0].spec, "custom")));
  const [selected, setSelected] = useState<number | null>(editing ? null : 0);
  const [tab, setTab] = useState<"parts" | "photo">(target.kind === "new" && target.source === "photo" ? "photo" : "parts");
  const [busy, setBusy] = useState(false);
  const problems = specProblems(spec, name);
  // 总高 = 部件最高点（加了高部件后 spec.height 会过时）
  const top = specBounds(spec)?.maxY ?? specHeight(spec);
  const h = Math.round(top);

  const updatePart = useCallback((i: number, patch: Partial<Part>) => setSpec((s) => ({ ...s, parts: s.parts.map((p, j) => (j === i ? { ...p, ...patch } : p)) })), []);
  const setDim = (k: "w" | "d" | "h", v: number) => {
    if (!(v > 0)) return;
    setSpec((s) => scaleSpec(s, k === "w" ? v : s.footprint[0], k === "d" ? v : s.footprint[1], k === "h" ? v : (specBounds(s)?.maxY ?? specHeight(s))));
  };

  const save = async () => {
    if (problems.length) return;
    setBusy(true);
    try {
      const clean = cleanSpec({ ...spec, height: top }, "custom");
      const body = { name: name.trim(), category, w: Math.round(clean.footprint[0]), d: Math.round(clean.footprint[1]), h: Math.max(2, Math.round(clean.height ?? 2)), spec: clean };
      const res = editing
        ? await api<{ object: SavedObject }>(`/api/objects/${editing.id}`, { method: "PATCH", json: body })
        : await api<{ object: SavedObject }>("/api/objects", { method: "POST", json: body });
      toast.success(editing ? t("studio.saved", { name: res.object.name }) : t("studio.added", { name: res.object.name }));
      onSaved(res.object);
      onClose();
    } catch (e) {
      toast.error(describeError(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing ? t("studio.editTitle", { name: editing.name }) : t("studio.newTitle")}</DialogTitle>
      </DialogHeader>
      <div className="grid min-h-0 grid-cols-[1fr_360px] gap-4">
        {/* 左：预览 + 基本信息 */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="relative h-[52vh] min-h-72 overflow-hidden rounded-xl border border-border" data-tour="object-studio-preview">
            <ObjectPreview spec={spec} highlightPart={tab === "parts" ? selected : null} />
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-surface/90 p-2 shadow-sm">
              <TopDownPreview spec={spec} size={72} highlightPart={tab === "parts" ? selected : null} />
            </div>
          </div>
          <div className="grid grid-cols-[1fr_8rem_repeat(3,4.5rem)_auto] items-end gap-2">
            <div>
              <Label className="text-xs">{t("studio.name")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("studio.namePlaceholder")} className="h-8 text-xs" maxLength={40} />
            </div>
            <div>
              <Label className="text-xs">{t("studio.category")}</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OBJECT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {categoryName(c, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DimInput label={t("studio.width")} value={Math.round(spec.footprint[0])} onCommit={(v) => setDim("w", v)} />
            <DimInput label={t("studio.depth")} value={Math.round(spec.footprint[1])} onCommit={(v) => setDim("d", v)} />
            <DimInput label={t("studio.height")} value={h} onCommit={(v) => setDim("h", v)} />
            <Button variant="outline" size="icon-sm" title={t("studio.fitHint")} aria-label={t("studio.fit")} onClick={() => setSpec((s) => fitToParts(s))}>
              <Scan className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* 右：部件 / 照片 */}
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1 text-sm">
            {(
              [
                { key: "parts", label: t("studio.partsTab", { count: spec.parts.length }), icon: Box },
                { key: "photo", label: t("studio.photoTab"), icon: Sparkles },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                data-tour={`object-studio-${key}`}
                className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition", tab === key ? "bg-surface shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          {tab === "parts" ? (
            <PartsPanel
              spec={spec}
              selected={selected}
              onSelect={setSelected}
              onUpdate={updatePart}
              onReplace={(next, sel) => {
                setSpec(next);
                setSelected(sel);
              }}
              showTemplates={!editing}
              onTemplate={(tpl) => {
                setSpec(cloneSpec(tpl.spec, "custom"));
                setSelected(null);
                if (!name.trim() || OBJECT_TEMPLATES.some((x) => t(`templates.${x.key}`) === name)) setName(t(`templates.${tpl.key}`));
                setCategory(tpl.category);
              }}
            />
          ) : (
            <PhotoPanel
              current={{ name, category, spec }}
              onGenerated={(g) => {
                setSpec(toObjectSpec(g, "custom"));
                setName(g.name);
                setCategory(g.category);
                setSelected(null);
              }}
              onManual={() => setTab("parts")}
            />
          )}
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
        {problems.length > 0 && <span className="mr-auto text-xs text-muted-foreground">{problems.map((p) => t(`problems.${p}`, { max: SPEC_LIMITS.maxParts })).join(" · ")}</span>}
        <Button variant="outline" onClick={onClose}>
          {t("studio.cancel")}
        </Button>
        <Button disabled={busy || problems.length > 0} onClick={() => void save()} data-tour="object-studio-save">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {editing ? t("studio.saveChanges") : t("studio.saveToLibrary")}
        </Button>
      </div>
    </>
  );
}

/** 失焦 / 回车才提交的数字框（避免边打字边按比例缩放） */
function DimInput({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null) onCommit(Number(draft));
    setDraft(null);
  };
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        min={1}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="h-8 font-mono text-xs"
      />
    </div>
  );
}

/** 实时生效的数字框；输入「-」「1.」这类中间态时先保留草稿，不打断输入 */
function NumField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-1 rounded-md border border-border bg-surface pl-1.5 focus-within:border-border-strong">
      <span className="w-3 shrink-0 text-[10px] text-subtle">{label}</span>
      <input
        type="number"
        step={step}
        value={draft ?? String(Math.round(value * 10) / 10)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const v = Number(raw);
          if (raw.trim() !== "" && Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => setDraft(null)}
        className="h-7 w-full min-w-0 bg-transparent pr-1 font-mono text-xs outline-none"
      />
    </label>
  );
}

function PartsPanel({
  spec,
  selected,
  onSelect,
  onUpdate,
  onReplace,
  showTemplates,
  onTemplate,
}: {
  spec: ObjectSpec;
  selected: number | null;
  onSelect: (i: number | null) => void;
  onUpdate: (i: number, patch: Partial<Part>) => void;
  onReplace: (spec: ObjectSpec, selected: number | null) => void;
  showTemplates: boolean;
  onTemplate: (t: (typeof OBJECT_TEMPLATES)[number]) => void;
}) {
  const t = useT("objects");
  const { theme } = useTheme();
  // 主题切换时重新取色（读 CSS 变量，不是 effect 里的 setState）
  const palette = useMemo(() => {
    void theme;
    return readPalette();
  }, [theme]);
  const atLimit = spec.parts.length >= 40;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {showTemplates && (
        <div className="flex flex-wrap gap-1" data-tour="object-studio-templates">
          {OBJECT_TEMPLATES.map((tpl) => (
            <button key={tpl.key} type="button" onClick={() => onTemplate(tpl)} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition hover:border-border-strong hover:bg-muted hover:text-foreground">
              {t(`templates.${tpl.key}`)}
            </button>
          ))}
        </div>
      )}
      <div className="thin-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto pr-1" style={{ maxHeight: "46vh" }}>
        {spec.parts.map((p, i) => {
          const active = selected === i;
          const swatch = resolveColor(p.color, palette);
          const rotY = Math.round(((p.rot?.[1] ?? 0) * 180) / Math.PI);
          return (
            <div key={i} className={cn("rounded-lg border transition", active ? "border-(--info) bg-info/5" : "border-border hover:border-border-strong")}>
              <button type="button" className="flex w-full items-center gap-2 px-2 py-1.5 text-left" onClick={() => onSelect(active ? null : i)}>
                <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10" style={{ background: swatch }} />
                <span className="text-xs font-medium">{p.name || t(`shapes.${p.shape}`)}</span>
                <span className="ml-auto font-mono text-[10px] text-muted-foreground">{p.size.map((v) => Math.round(v)).join("×")}</span>
              </button>
              {active && (
                <div className="space-y-1.5 border-t border-border px-2 pb-2 pt-1.5">
                  <div className="flex items-center gap-1">
                    {SHAPES.map(({ key, icon: Icon }) => (
                      <button
                        key={key}
                        type="button"
                        title={t(`shapes.${key}`)}
                        aria-label={t(`shapes.${key}`)}
                        onClick={() => onUpdate(i, { shape: key, ...(key === "sphere" ? { size: [p.size[0], p.size[0], p.size[0]] as Part["size"] } : {}) })}
                        className={cn("flex h-7 w-7 items-center justify-center rounded-md border transition", p.shape === key ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-muted")}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    ))}
                    <div className="ml-auto flex gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-7 w-7"
                        title={t("studio.copyPart")}
                        aria-label={t("studio.copyPart")}
                        disabled={atLimit}
                        onClick={() => {
                          const copy: Part = { ...p, size: [...p.size] as Part["size"], pos: [(p.pos?.[0] ?? 0) + 10, p.pos?.[1] ?? p.size[1] / 2, p.pos?.[2] ?? 0] };
                          onReplace({ ...spec, parts: [...spec.parts, copy] }, spec.parts.length);
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="h-7 w-7 text-danger hover:text-danger" title={t("studio.deletePart")} aria-label={t("studio.deletePart")} onClick={() => onReplace({ ...spec, parts: spec.parts.filter((_, j) => j !== i) }, null)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <FieldRow label={t("studio.size")}>
                    {p.shape === "sphere" ? (
                      <NumField label="⌀" value={p.size[0]} onChange={(v) => onUpdate(i, { size: [Math.max(0.5, v), Math.max(0.5, v), Math.max(0.5, v)] })} />
                    ) : (
                      (["X", "Y", "Z"] as const).map((ax, k) => <NumField key={ax} label={ax} value={p.size[k]} onChange={(v) => onUpdate(i, { size: p.size.map((s, j) => (j === k ? Math.max(0.5, v) : s)) as Part["size"] })} />)
                    )}
                  </FieldRow>
                  <FieldRow label={t("studio.position")}>
                    {(["X", "Y", "Z"] as const).map((ax, k) => (
                      <NumField
                        key={ax}
                        label={ax}
                        value={(p.pos ?? [0, 0, 0])[k]}
                        onChange={(v) => onUpdate(i, { pos: (p.pos ?? [0, 0, 0]).map((s, j) => (j === k ? v : s)) as [number, number, number] })}
                      />
                    ))}
                  </FieldRow>
                  <FieldRow label={t("studio.rotation")}>
                    <NumField label="°" step={15} value={rotY} onChange={(v) => onUpdate(i, { rot: [p.rot?.[0] ?? 0, (v * Math.PI) / 180, p.rot?.[2] ?? 0] })} />
                  </FieldRow>
                  <FieldRow label={t("studio.color")}>
                    <div className="col-span-3 flex flex-wrap items-center gap-1">
                      {COLOR_TOKENS.map((token) => (
                        <button
                          key={token}
                          type="button"
                          title={t.maybe(`colors.${token.slice(1)}`) ?? token}
                          aria-label={t.maybe(`colors.${token.slice(1)}`) ?? token}
                          onClick={() => onUpdate(i, { color: token })}
                          className={cn("h-5 w-5 rounded border transition", p.color === token ? "border-foreground ring-2 ring-foreground/20" : "border-black/10 hover:scale-110")}
                          style={{ background: resolveColor(token, palette) }}
                        />
                      ))}
                      <label className={cn("relative h-5 w-5 cursor-pointer overflow-hidden rounded border", p.color.startsWith("#") ? "border-foreground ring-2 ring-foreground/20" : "border-dashed border-border-strong")} title={t("studio.customColor")}>
                        <input type="color" value={p.color.startsWith("#") ? p.color : swatch.slice(0, 7)} onChange={(e) => onUpdate(i, { color: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                        <span className="block h-full w-full" style={{ background: p.color.startsWith("#") ? p.color : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }} />
                      </label>
                    </div>
                  </FieldRow>
                </div>
              )}
            </div>
          );
        })}
        {spec.parts.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("studio.emptyParts")}</p>}
      </div>
      <div className="flex flex-wrap gap-1" data-tour="object-studio-add-part">
        {SHAPES.map(({ key, icon: Icon }) => (
          <Button key={key} variant="outline" size="sm" className="h-8 flex-auto gap-1 px-1.5 text-[11px]" disabled={atLimit} onClick={() => onReplace({ ...spec, parts: [...spec.parts, newPart(spec, key)] }, spec.parts.length)}>
            <Plus className="h-3 w-3" />
            <Icon className="h-3.5 w-3.5" />
            {t(`shapes.${key}`)}
          </Button>
        ))}
      </div>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[3rem_1fr_1fr_1fr] items-center gap-1">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function PhotoPanel({ current, onGenerated, onManual }: { current: { name: string; category: string; spec: ObjectSpec }; onGenerated: (g: GeneratedObject) => void; onManual: () => void }) {
  const t = useT("objects");
  const { ai, vision: configured, headers: aiHeaders } = useAiStatus();
  const [img, setImg] = useState<DownscaledImage | null>(null);
  const [prompt, setPrompt] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedOnce, setGeneratedOnce] = useState(false);
  const [assumptions, setAssumptions] = useState<string | null>(null);

  const pick = async (f: File) => {
    try {
      setImg(await downscaleImage(f, 1280));
      setError(null);
    } catch (e) {
      toast.error(t("studio.readImageFailed", { message: describeError(e, t) }));
    }
  };

  const generate = async (withFeedback: boolean) => {
    if (!img) return;
    setBusy(true);
    setError(null);
    try {
      const previous = withFeedback
        ? { name: current.name || t("studio.defaultName"), category: current.category as ObjectCategory, footprint: current.spec.footprint, height: specHeight(current.spec), parts: current.spec.parts }
        : undefined;
      const res = await api<{ result: GeneratedObject }>("/api/ai/object/recognize", {
        method: "POST",
        headers: aiHeaders(),
        json: { image: { mime: img.mime, base64: img.base64 }, prompt: prompt || undefined, ...(previous && feedback ? { previous, feedback } : {}) },
      });
      onGenerated(res.result);
      setAssumptions(res.result.assumptions ?? null);
      setGeneratedOnce(true);
      setFeedback("");
    } catch (e) {
      setError(describeError(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label
        className="flex min-h-44 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/40 p-2"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) void pick(f);
        }}
      >
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img.dataUrl} alt={t("studio.photo")} className="max-h-52 max-w-full rounded object-contain" />
        ) : (
          <span className="text-center text-xs text-muted-foreground">
            <ImagePlus className="mx-auto mb-1 h-6 w-6" />
            {t("studio.dropPhoto")}
          </span>
        )}
      </label>
      {configured ? (
        <>
          <Input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={t("studio.promptPlaceholder")} className="h-8 text-xs" />
          <Button disabled={!img || busy} onClick={() => void generate(false)} data-tour="object-studio-generate">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generatedOnce ? t("studio.regenerate") : t("studio.generate")}
          </Button>
          {generatedOnce && (
            <div className="flex gap-1">
              <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={t("studio.feedbackPlaceholder")} className="h-8 text-xs" />
              <Button variant="outline" size="icon-sm" disabled={!feedback || busy} onClick={() => void generate(true)} aria-label={t("studio.redo")} title={t("studio.redo")}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          {assumptions && <p className="text-[11px] text-muted-foreground">{assumptions}</p>}
          {generatedOnce && (
            <Button variant="link" size="sm" className="self-start px-0" onClick={onManual}>
              {t("studio.tweakParts")}
            </Button>
          )}
        </>
      ) : (
        ai && (
          <>
            {/* AI 只在顶栏「AI 模型」里配置：这里只有一句话 */}
            <Button disabled>
              <Sparkles className="h-4 w-4" />
              {t("studio.generate")}
            </Button>
            <AiReminder />
            <Button variant="outline" size="sm" onClick={onManual}>
              {t("studio.buildManually")}
            </Button>
          </>
        )
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
