"use client";

/**
 * 物件库面板：顶部两个入口（从照片生成 / 自定义物件），搜索 + 分类，卡片是 3D 缩略图（与 3D 视图一致）。
 * 点击卡片进入盖章模式（在画布上点击放置，⇧ 连续），按住拖到画布上则直接落位；自定义物件可编辑。
 */
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Pencil, Plus, Search, Sparkles, X } from "lucide-react";
import { fetcher } from "@/lib/api-client";
import type { ObjectTypeSummary, SeatStyle } from "@/lib/map/types";
import { useObjectTypesStore } from "@/stores/object-types-store";
import { CATALOG, categoryName, objectName, SEAT_PRESETS, seatPresetName, specFor, type ObjectCategory, type ObjectDef } from "@/lib/map/catalog";
import { useT } from "@/i18n/client";
import { workstationSpec } from "@/lib/map/object-specs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ObjectGlyph, SeatGlyph } from "@/components/map2d/glyphs";
import { ObjectThumbnail, specKey, type ThumbSource } from "@/components/map3d/object-thumbnail";
import { ObjectStudio, type SavedObject, type StudioTarget } from "@/components/objects/object-studio";
import { TopDownPreview } from "@/components/objects/top-down-preview";
import { beginLibraryDrag, type LibraryPayload } from "@/stores/library-drag-store";
import { cn } from "@/lib/cn";

export type Placement = LibraryPayload;
type CustomRow = ObjectTypeSummary & { key: string; canEdit?: boolean };

const CATS: (ObjectCategory | "seat" | "custom")[] = ["seat", "custom", "desk", "seating", "table", "storage", "office", "kitchen", "plant", "lighting", "decor", "leisure", "partition", "building"];

// 缩略图来源按 key 缓存，保证引用稳定
const sourceCache = new Map<string, ThumbSource>();
function catalogSource(def: ObjectDef): ThumbSource {
  const k = `cat:${def.key}`;
  let s = sourceCache.get(k);
  if (!s) {
    s = { kind: "spec", spec: specFor(def) };
    sourceCache.set(k, s);
  }
  return s;
}
function customSource(id: string, spec: ObjectTypeSummary["spec"]): { key: string; source: ThumbSource } {
  const key = `custom:${id}:${specKey(spec)}`;
  let s = sourceCache.get(key);
  if (!s) {
    s = { kind: "spec", spec };
    sourceCache.set(key, s);
  }
  return { key, source: s };
}
function seatSource(style: SeatStyle, w: number, h: number): ThumbSource {
  const k = `seat:${style}:${w}x${h}`;
  let s = sourceCache.get(k);
  if (!s) {
    s = { kind: "spec", spec: workstationSpec(style, w, h) };
    sourceCache.set(k, s);
  }
  return s;
}

function Card({
  active,
  name,
  dims,
  thumb,
  onPick,
  onPointerDown,
  onEdit,
}: {
  active: boolean;
  name: string;
  dims: string;
  thumb: React.ReactNode;
  onPick: () => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onEdit?: () => void;
}) {
  const t = useT();
  return (
    <div className="group relative">
      <button
        type="button"
        className={cn("flex w-full flex-col overflow-hidden rounded-xl border text-left transition-colors", active ? "border-(--info) bg-(--info)/10" : "border-border hover:border-border-strong hover:bg-muted/60")}
        onClick={onPick}
        onPointerDown={onPointerDown}
        title={t("editor.library.cardTitle", { name, dims })}
      >
        <div className="flex h-20 items-center justify-center bg-muted/40">{thumb}</div>
        <div className="px-2 py-1">
          <div className="truncate text-xs font-medium">{name}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{dims}</div>
        </div>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface/95 text-muted-foreground opacity-0 shadow-sm transition hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={t("editor.library.editName", { name })}
          title={t("common.edit")}
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function Glyph2D({ w, h, children }: { w: number; h: number; children: React.ReactNode }) {
  const pad = 8;
  return (
    <svg width={72} height={56} viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`} preserveAspectRatio="xMidYMid meet">
      {children}
    </svg>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-2">
      <div className="px-1 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{title}</div>
      <div className="grid grid-cols-2 gap-1.5">{children}</div>
    </div>
  );
}

export function LibraryPanel({ placement, onPick, onClose }: { placement: Placement | null; onPick: (p: Placement) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<ObjectCategory | "seat" | "custom" | "all">("all");
  const [studio, setStudio] = useState<StudioTarget | null>(null);
  const tObj = useT("objects");
  const t = useT();
  const { data: customData, mutate: refetchCustom } = useSWR<{ objects: CustomRow[] }>("/api/objects", fetcher);
  const merge = useObjectTypesStore((s) => s.merge);
  useEffect(() => {
    if (customData?.objects) merge(customData.objects);
  }, [customData, merge]);
  const query = q.trim().toLowerCase();
  const customs = useMemo(() => (customData?.objects ?? []).filter((t) => (cat === "all" || cat === "custom") && (!query || t.name.toLowerCase().includes(query))), [cat, customData, query]);
  const objects = useMemo(
    () => CATALOG.filter((d) => d.key !== "custom" && (cat === "all" || d.category === cat) && (!query || objectName(d.key, tObj).toLowerCase().includes(query) || d.key.includes(query))),
    [cat, query, tObj],
  );
  const seats = useMemo(() => (cat === "all" || cat === "seat" ? SEAT_PRESETS.filter((p) => !query || seatPresetName(p.style, tObj).toLowerCase().includes(query)) : []), [cat, query, tObj]);
  const groups = useMemo(() => {
    const m = new Map<ObjectCategory, ObjectDef[]>();
    for (const d of objects) m.set(d.category, [...(m.get(d.category) ?? []), d]);
    return m;
  }, [objects]);

  const onSaved = (t: SavedObject) => {
    merge([t]);
    void refetchCustom();
    onPick({ kind: "object", typeKey: "custom", typeId: t.id });
  };

  return (
    <aside data-ui data-tour="library-panel" className="absolute bottom-3 left-16 top-3 z-10 flex w-80 flex-col overflow-hidden rounded-2xl border border-border bg-surface/95 shadow-pop backdrop-blur">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <div className="text-sm font-semibold">{t("editor.tools.furniture")}</div>
        <Button variant="ghost" size="icon-sm" className="-mr-1 ml-auto h-6 w-6" onClick={onClose} aria-label={t("common.close")}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="space-y-2 px-3 pt-2">
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2" onClick={() => setStudio({ kind: "new", source: "photo" })} data-tour="library-photo">
            <Sparkles className="h-3.5 w-3.5" />
            {t("editor.library.fromPhoto")}
          </Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2" onClick={() => setStudio({ kind: "new", source: "parts" })} data-tour="library-custom">
            <Plus className="h-3.5 w-3.5" />
            {t("editor.library.newCustom")}
          </Button>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("editor.library.search")} className="h-8 pl-7 text-xs" />
        </div>
        <div className="flex flex-wrap gap-1">
          {(["all", ...CATS] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px]", cat === c ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-muted")}
            >
              {c === "all" ? t("editor.library.all") : categoryName(c, tObj)}
            </button>
          ))}
        </div>
      </div>
      <div className="thin-scrollbar flex-1 overflow-y-auto px-3 pb-3">
        {(cat === "all" || cat === "custom") && customs.length > 0 && (
          <Section title={categoryName("custom", tObj)}>
            {customs.map((t) => {
              const thumb = customSource(t.id, t.spec);
              return (
              <Card
                key={t.id}
                active={placement?.kind === "object" && placement.typeId === t.id}
                name={t.name}
                dims={`${t.w}×${t.d}×${t.h}`}
                thumb={<ObjectThumbnail thumbKey={thumb.key} source={thumb.source} className="h-20 w-auto" fallback={<TopDownPreview spec={t.spec} size={48} />} />}
                onPick={() => onPick({ kind: "object", typeKey: "custom", typeId: t.id })}
                onPointerDown={(e) => beginLibraryDrag(e, { kind: "object", typeKey: "custom", typeId: t.id })}
                onEdit={t.canEdit ? () => setStudio({ kind: "edit", object: { id: t.id, name: t.name, category: t.category, spec: t.spec } }) : undefined}
              />
              );
            })}
          </Section>
        )}
        {cat === "custom" && customs.length === 0 && (
          <div className="py-6 text-center text-xs text-muted-foreground">
            {t("editor.library.noCustom")}
            <div className="mt-2 flex justify-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setStudio({ kind: "new", source: "parts" })}>
                <Plus className="h-3.5 w-3.5" />
                {t("editor.library.newCustom")}
              </Button>
            </div>
          </div>
        )}
        {seats.length > 0 && (
          <Section title={categoryName("seat", tObj)}>
            {seats.map((p) => {
              const seat = { kind: "seat" as const, id: `lib-${p.style}`, code: "", x: 0, y: 0, w: p.w, h: p.h, rotation: 0, zoneId: null, status: "ACTIVE" as const, note: "", employeeId: null, style: p.style };
              return (
                <Card
                  key={p.style}
                  active={placement?.kind === "seat" && placement.style === p.style}
                  name={seatPresetName(p.style, tObj)}
                  dims={`${p.w}×${p.h}`}
                  thumb={
                    <ObjectThumbnail
                      thumbKey={`seat:${p.style}`}
                      source={seatSource(p.style, p.w, p.h)}
                      className="h-20 w-auto"
                      fallback={
                        <Glyph2D w={p.w} h={p.h}>
                          <SeatGlyph seat={seat} employee={null} department={null} lod={0} hovered={false} selected={false} dimmed={false} interactive={false} />
                        </Glyph2D>
                      }
                    />
                  }
                  onPick={() => onPick({ kind: "seat", style: p.style })}
                  onPointerDown={(e) => beginLibraryDrag(e, { kind: "seat", style: p.style })}
                />
              );
            })}
          </Section>
        )}
        {[...groups.entries()].map(([c, defs]) => (
          <Section key={c} title={categoryName(c, tObj)}>
            {defs.map((d) => {
              const item = { kind: "furniture" as const, id: `lib-${d.key}`, typeKey: d.key, typeId: null, x: 0, y: 0, w: d.w, h: d.d, rotation: 0, name: "", flip: false };
              return (
                <Card
                  key={d.key}
                  active={placement?.kind === "object" && placement.typeKey === d.key}
                  name={objectName(d.key, tObj)}
                  dims={`${d.w}×${d.d}×${d.h}`}
                  thumb={
                    <ObjectThumbnail
                      thumbKey={`cat:${d.key}`}
                      source={catalogSource(d)}
                      className="h-20 w-auto"
                      fallback={
                        <Glyph2D w={d.w} h={d.d}>
                          <ObjectGlyph item={item} def={d} lod={0} k={0.5} />
                        </Glyph2D>
                      }
                    />
                  }
                  onPick={() => onPick({ kind: "object", typeKey: d.key })}
                  onPointerDown={(e) => beginLibraryDrag(e, { kind: "object", typeKey: d.key })}
                />
              );
            })}
          </Section>
        ))}
        {seats.length === 0 && objects.length === 0 && customs.length === 0 && cat !== "custom" && <div className="py-6 text-center text-xs text-muted-foreground">{t("editor.library.noMatch")}</div>}
      </div>
      <ObjectStudio target={studio} onOpenChange={(o) => !o && setStudio(null)} onSaved={onSaved} />
    </aside>
  );
}
