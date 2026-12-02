"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ImagePlus, Loader2, Lock, Trash2, Unlock, Wand2 } from "lucide-react";
import type { DepartmentSummary, MapElement, RoomEl, SeatEl, SeatStatus, SeatStyle, ZoneEl } from "@/lib/map/types";
import { DEFAULT_WALL_HEIGHT, FLOOR_STYLE_KEYS, ROOM_TYPE_KEYS, SEAT_STYLE_KEYS } from "@/lib/map/types";
import { CATALOG, CATEGORIES, categoryName, objectName } from "@/lib/map/catalog";
import { polygonArea, polygonBounds } from "@/lib/map/rectilinear";
import { resolveDoor } from "@/lib/map/doors";
import { zoneFromRoom } from "@/lib/map/rooms";
import { DEPARTMENT_PALETTE } from "@/lib/map/colors";
import { api } from "@/lib/api-client";
import { withBasePath } from "@/lib/base-path";
import { useEditorStore } from "@/stores/editor-store";
import { useEditorUiStore } from "@/stores/editor-ui-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/i18n/client";

const SEAT_STATUSES: SeatStatus[] = ["ACTIVE", "RESERVED", "DISABLED"];

export function PropertiesPanel({ departments, floorId }: { departments: Record<string, DepartmentSummary>; floorId: string }) {
  const selection = useEditorStore((s) => s.selection);
  const elements = useEditorStore((s) => s.elements);
  const selected = selection.map((id) => elements[id]).filter((e): e is MapElement => Boolean(e));

  return (
    <aside data-ui className="thin-scrollbar absolute bottom-[4.5rem] right-3 top-3 z-10 flex w-80 flex-col overflow-y-auto rounded-2xl border border-border bg-surface/95 shadow-pop backdrop-blur">
      {selected.length === 0 && <FloorProps floorId={floorId} />}
      {selected.length === 1 && <ElementProps el={selected[0]} departments={departments} />}
      {selected.length > 1 && <MultiProps els={selected} departments={departments} />}
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border px-4 py-3 last:border-0">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">{title}</div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function NumInput({ value, onChange, step = 1, min, suffix }: { value: number; onChange: (v: number) => void; step?: number; min?: number; suffix?: string }) {
  return (
    <div className="relative">
      <Input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        step={step}
        min={min}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="h-8 pr-8 font-mono text-xs"
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-subtle">{suffix}</span>}
    </div>
  );
}

// ── 楼层设置 + 底图 ─────────────────────────────────────────────────────────
function FloorProps({ floorId }: { floorId: string }) {
  const meta = useEditorStore((s) => s.meta);
  const setMeta = useEditorStore((s) => s.setMeta);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const t = useT("editor.props");
  const tAll = useT();

  async function upload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api<{ backgroundKey: string }>(`/api/floors/${floorId}/background`, { method: "POST", body: fd });
      // 读取图片尺寸，按楼层宽度铺满
      const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error(t("imageUnreadable")));
        img.src = URL.createObjectURL(file);
      });
      const w = meta.width;
      const h = Math.round((w * dims.h) / Math.max(1, dims.w));
      setMeta({ backgroundKey: res.backgroundKey, background: { x: 0, y: 0, w, h, opacity: 0.6, locked: true } });
      toast.success(t("uploaded"));
    } catch (err) {
      toast.error(tAll.error(err, t("uploadFailed")));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const bg = meta.background;
  return (
    <>
      <Section title={t("floor")}>
        <Row label={t("width")}>
          <NumInput value={meta.width / 100} step={0.5} min={5} suffix="m" onChange={(v) => setMeta({ width: Math.max(500, Math.round(v * 100)) })} />
        </Row>
        <Row label={t("height")}>
          <NumInput value={meta.height / 100} step={0.5} min={5} suffix="m" onChange={(v) => setMeta({ height: Math.max(500, Math.round(v * 100)) })} />
        </Row>
        <Row label={t("grid")}>
          <NumInput value={meta.gridSize} step={5} min={5} suffix="cm" onChange={(v) => setMeta({ gridSize: Math.min(200, Math.max(5, Math.round(v))) })} />
        </Row>
      </Section>
      <Section title={t("background")}>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        <Button variant="default" size="sm" className="w-full" onClick={() => useEditorUiStore.getState().setFloorplanWizardOpen(true)}>
          <Wand2 className="h-3.5 w-3.5" />
          {t("importFloorplan")}
        </Button>
        {!meta.backgroundKey ? (
          <Button variant="outline" size="sm" className="w-full" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {t("uploadPlan")}
          </Button>
        ) : (
          bg && (
            <>
              <div className="overflow-hidden rounded-lg border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element -- 用户上传的底图，走本应用受保护的文件接口 */}
                <img src={withBasePath(`/api/files/${meta.backgroundKey}`)} alt={t("background")} className="max-h-28 w-full object-contain bg-muted" />
              </div>
              <Row label={t("opacity")}>
                <input type="range" min={0.1} max={1} step={0.05} value={bg.opacity} onChange={(e) => setMeta({ background: { ...bg, opacity: Number(e.target.value) } })} className="w-full accent-(--info)" />
              </Row>
              <Row label={t("width")}>
                <NumInput value={bg.w / 100} step={0.5} min={1} suffix="m" onChange={(v) => setMeta({ background: { ...bg, w: Math.max(100, Math.round(v * 100)), h: Math.max(100, Math.round((v * 100 * bg.h) / bg.w)) } })} />
              </Row>
              <Row label={t("offset")}>
                <div className="flex gap-1">
                  <NumInput value={bg.x / 100} step={0.5} suffix="m" onChange={(v) => setMeta({ background: { ...bg, x: Math.round(v * 100) } })} />
                  <NumInput value={bg.y / 100} step={0.5} suffix="m" onChange={(v) => setMeta({ background: { ...bg, y: Math.round(v * 100) } })} />
                </div>
              </Row>
              <div className="flex gap-2 pt-1">
                <Button variant="outline" size="sm" className="flex-1" onClick={() => setMeta({ background: { ...bg, locked: !bg.locked } })}>
                  {bg.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {bg.locked ? t("locked") : t("unlocked")}
                </Button>
                <Button variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {t("replace")}
                </Button>
                <Button variant="ghost" size="sm" className="text-danger hover:text-danger" aria-label={t("removeBackground")} title={t("removeBackground")} onClick={() => setMeta({ backgroundKey: null, background: null })}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </>
          )
        )}
      </Section>
    </>
  );
}

// ── 单个元素 ──────────────────────────────────────────────────────────────────
function ElementProps({ el, departments }: { el: MapElement; departments: Record<string, DepartmentSummary> }) {
  const tObj = useT("objects");
  const patchMany = useEditorStore((s) => s.patchMany);
  const remove = useEditorStore((s) => s.remove);
  const reorder = useEditorStore((s) => s.reorder);
  const elements = useEditorStore((s) => s.elements);
  const set = (changes: Partial<MapElement>) => patchMany([el.id], (cur) => ({ ...cur, ...changes }) as MapElement);
  const zones = Object.values(elements).filter((e): e is ZoneEl => e.kind === "zone");
  const t = useT("editor");
  const tl = useT("labels");

  const geometryRows =
    el.kind === "seat" || el.kind === "furniture" ? (
      <>
        <Row label={t("props.position")}>
          <div className="flex gap-1">
            <NumInput value={el.x} onChange={(v) => set({ x: v })} suffix="cm" />
            <NumInput value={el.y} onChange={(v) => set({ y: v })} suffix="cm" />
          </div>
        </Row>
        <Row label={t("props.size")}>
          <div className="flex gap-1">
            <NumInput value={el.w} min={10} onChange={(v) => set({ w: Math.max(10, v) })} suffix="cm" />
            <NumInput value={el.h} min={10} onChange={(v) => set({ h: Math.max(10, v) })} suffix="cm" />
          </div>
        </Row>
        <Row label={t("props.rotation")}>
          <NumInput value={el.rotation} step={15} onChange={(v) => set({ rotation: ((v % 360) + 360) % 360 })} suffix="°" />
        </Row>
      </>
    ) : null;

  return (
    <>
      {el.kind === "seat" && (
        <Section title={t("props.seat")}>
          <Row label={t("props.deskType")}>
            <Select value={el.style} onValueChange={(v) => set({ style: v as SeatStyle })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEAT_STYLE_KEYS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {tl(`seatStyle.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.code")}>
            <Input value={el.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className="h-8 font-mono text-xs" />
          </Row>
          <Row label={t("props.status")}>
            <Select value={el.status} onValueChange={(v) => set({ status: v as SeatStatus })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEAT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {tl(`seatStatus.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.zone")}>
            <Select value={el.zoneId ?? "none"} onValueChange={(v) => set({ zoneId: v === "none" ? null : v })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("props.none")}</SelectItem>
                {zones.map((z) => (
                  <SelectItem key={z.id} value={z.id}>
                    {z.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.note")}>
            <Textarea value={el.note} rows={2} onChange={(e) => set({ note: e.target.value })} className="text-xs" />
          </Row>
          {el.employeeId && <p className="text-[11px] text-muted-foreground">{t("props.seatOccupied")}</p>}
          {geometryRows}
        </Section>
      )}

      {el.kind === "zone" && (
        <Section title={t("props.zone")}>
          <Row label={t("props.name")}>
            <Input value={el.name} onChange={(e) => set({ name: e.target.value })} className="h-8 text-xs" />
          </Row>
          <Row label={t("props.department")}>
            <Select value={el.departmentId ?? "none"} onValueChange={(v) => set({ departmentId: v === "none" ? null : v })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("props.noDepartment")}</SelectItem>
                {Object.values(departments).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: d.color }} />
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.color")}>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                title={t("props.followDepartment")}
                aria-label={t("props.followDepartment")}
                onClick={() => set({ color: null })}
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[9px] ${el.color === null ? "border-foreground" : "border-border"}`}
              >
                {t("props.autoColor")}
              </button>
              {DEPARTMENT_PALETTE.map((c) => (
                <button key={c} type="button" title={c} onClick={() => set({ color: c })} className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: c }}>
                  {el.color?.toLowerCase() === c.toLowerCase() && <Check className="h-3 w-3 text-white" />}
                </button>
              ))}
            </div>
          </Row>
          {el.geometry.type === "rect" && (
            <>
              <Row label={t("props.position")}>
                <div className="flex gap-1">
                  <NumInput value={el.geometry.x} suffix="cm" onChange={(v) => set({ geometry: { ...el.geometry, x: v } as ZoneEl["geometry"] })} />
                  <NumInput value={el.geometry.y} suffix="cm" onChange={(v) => set({ geometry: { ...el.geometry, y: v } as ZoneEl["geometry"] })} />
                </div>
              </Row>
              <Row label={t("props.size")}>
                <div className="flex gap-1">
                  <NumInput value={el.geometry.w} min={10} suffix="cm" onChange={(v) => set({ geometry: { ...el.geometry, w: Math.max(10, v) } as ZoneEl["geometry"] })} />
                  <NumInput value={el.geometry.h} min={10} suffix="cm" onChange={(v) => set({ geometry: { ...el.geometry, h: Math.max(10, v) } as ZoneEl["geometry"] })} />
                </div>
              </Row>
            </>
          )}
          <p className="text-[11px] text-muted-foreground">{t("props.seatsInZone", { count: Object.values(elements).filter((e): e is SeatEl => e.kind === "seat" && e.zoneId === el.id).length })}</p>
        </Section>
      )}

      {el.kind === "room" && <RoomProps el={el} set={set} />}

      {el.kind === "furniture" && (
        <Section title={t("props.object")}>
          <Row label={t("props.type")}>
            <Select value={el.typeKey} onValueChange={(v) => set({ typeKey: v })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                {CATEGORIES.map((cat) => (
                  <SelectGroup key={cat}>
                    <SelectLabel>{categoryName(cat, tObj)}</SelectLabel>
                    {CATALOG.filter((d) => d.category === cat).map((d) => (
                      <SelectItem key={d.key} value={d.key}>
                        {objectName(d.key, tObj)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.name")}>
            <Input value={el.name} placeholder={objectName(el.typeKey, tObj)} onChange={(e) => set({ name: e.target.value })} className="h-8 text-xs" />
          </Row>
          <Row label={t("props.mirror")}>
            <div className="flex items-center gap-2">
              <Switch checked={el.flip} onCheckedChange={(v) => set({ flip: v })} />
              <span className="text-xs text-muted-foreground">{el.flip ? t("props.mirrored") : t("props.defaultFacing")}</span>
            </div>
          </Row>
          {geometryRows}
        </Section>
      )}

      {el.kind === "label" && (
        <Section title={t("props.text")}>
          <Row label={t("props.content")}>
            <Input value={el.text} onChange={(e) => set({ text: e.target.value })} className="h-8 text-xs" />
          </Row>
          <Row label={t("props.fontSize")}>
            <NumInput value={el.fontSize} min={8} step={2} suffix="cm" onChange={(v) => set({ fontSize: Math.max(8, v) })} />
          </Row>
          <Row label={t("props.color")}>
            <div className="flex items-center gap-2">
              <input type="color" value={el.color ?? "#6b6b76"} onChange={(e) => set({ color: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-border bg-transparent" />
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => set({ color: null })}>
                {t("props.default")}
              </Button>
            </div>
          </Row>
          <Row label={t("props.rotation")}>
            <NumInput value={el.rotation} step={15} onChange={(v) => set({ rotation: ((v % 360) + 360) % 360 })} suffix="°" />
          </Row>
        </Section>
      )}

      {el.kind === "wall" && (
        <Section title={t("props.wall")}>
          <Row label={t("props.thickness")}>
            <NumInput value={el.thickness} min={1} step={5} suffix="cm" onChange={(v) => set({ thickness: Math.max(1, v) })} />
          </Row>
          <p className="text-[11px] text-muted-foreground">{t("props.wallPoints", { count: el.points.length })}</p>
        </Section>
      )}

      {el.kind === "door" && <DoorProps el={el} set={set} />}

      <Section title={t("props.actions")}>
        {(el.kind === "room" || el.kind === "wall" || el.kind === "door" || el.kind === "furniture" || el.kind === "label") && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={() => reorder(el.id, "front")}>
              {t("selection.bringToFront")}
            </Button>
            <Button variant="outline" size="sm" className="flex-1" onClick={() => reorder(el.id, "back")}>
              {t("selection.sendToBack")}
            </Button>
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          className="w-full text-danger hover:text-danger"
          onClick={() => {
            if (el.kind === "seat" && el.employeeId) {
              toast.error(t("props.occupiedDelete"));
              return;
            }
            remove([el.id]);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("shortcuts.delete")}
        </Button>
      </Section>
    </>
  );
}

// ── 多选 ──────────────────────────────────────────────────────────────────────
function MultiProps({ els, departments }: { els: MapElement[]; departments: Record<string, DepartmentSummary> }) {
  const tObj = useT("objects");
  const patchMany = useEditorStore((s) => s.patchMany);
  const remove = useEditorStore((s) => s.remove);
  const elements = useEditorStore((s) => s.elements);
  const seats = els.filter((e): e is SeatEl => e.kind === "seat");
  const zones = Object.values(elements).filter((e): e is ZoneEl => e.kind === "zone");
  const ids = els.map((e) => e.id);
  const t = useT("editor");
  const tl = useT("labels");
  const summary = [seats.length > 0 ? t("props.seatCount", { count: seats.length }) : null, els.length > seats.length ? t("props.otherCount", { count: els.length - seats.length }) : null].filter(Boolean);
  void departments;
  return (
    <>
      <Section title={t("props.selectedCount", { count: els.length })}>
        <p className="text-xs text-muted-foreground">{summary.join(t("listSep"))}</p>
      </Section>
      {(seats.length > 0 || els.some((e) => e.kind === "furniture")) && (
        <Section title={t("props.batchGeometry")}>
          <Row label={t("props.rotation")}>
            <NumInput value={0} step={15} suffix="°" onChange={(v) => patchMany(ids, (e) => (e.kind === "seat" || e.kind === "furniture" || e.kind === "label" ? { ...e, rotation: ((v % 360) + 360) % 360 } : e))} />
          </Row>
          <Row label={t("props.size")}>
            <div className="flex gap-1">
              <NumInput value={0} min={10} suffix="cm" onChange={(v) => v >= 10 && patchMany(ids, (e) => (e.kind === "seat" || e.kind === "furniture" ? { ...e, w: v } : e))} />
              <NumInput value={0} min={10} suffix="cm" onChange={(v) => v >= 10 && patchMany(ids, (e) => (e.kind === "seat" || e.kind === "furniture" ? { ...e, h: v } : e))} />
            </div>
          </Row>
          <p className="text-[11px] text-muted-foreground">{t("props.batchHint")}</p>
        </Section>
      )}
      {els.some((e) => e.kind === "furniture") && (
        <Section title={t("props.batchObjects")}>
          <Row label={t("props.type")}>
            <Select onValueChange={(v) => patchMany(ids, (e) => (e.kind === "furniture" ? { ...e, typeKey: v } : e))}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={t("props.choose")} />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                {CATEGORIES.map((cat) => (
                  <SelectGroup key={cat}>
                    <SelectLabel>{categoryName(cat, tObj)}</SelectLabel>
                    {CATALOG.filter((d) => d.category === cat).map((d) => (
                      <SelectItem key={d.key} value={d.key}>
                        {objectName(d.key, tObj)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </Section>
      )}
      {seats.length > 0 && (
        <Section title={t("props.batchSeats")}>
          <Row label={t("props.deskType")}>
            <Select onValueChange={(v) => patchMany(seats.map((s) => s.id), (e) => (e.kind === "seat" ? { ...e, style: v as SeatStyle } : e))}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={t("props.choose")} />
              </SelectTrigger>
              <SelectContent>
                {SEAT_STYLE_KEYS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {tl(`seatStyle.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.status")}>
            <Select onValueChange={(v) => patchMany(seats.map((s) => s.id), (e) => (e.kind === "seat" ? { ...e, status: v as SeatStatus } : e))}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={t("props.choose")} />
              </SelectTrigger>
              <SelectContent>
                {SEAT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {tl(`seatStatus.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("props.zone")}>
            <Select onValueChange={(v) => patchMany(seats.map((s) => s.id), (e) => (e.kind === "seat" ? { ...e, zoneId: v === "none" ? null : v } : e))}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={t("props.choose")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("props.none")}</SelectItem>
                {zones.map((z) => (
                  <SelectItem key={z.id} value={z.id}>
                    {z.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </Section>
      )}
      <Section title={t("props.actions")}>
        <Button
          variant="outline"
          size="sm"
          className="w-full text-danger hover:text-danger"
          onClick={() => {
            const occupied = seats.filter((s) => s.employeeId).length;
            if (occupied) toast.error(t("props.occupiedSkipped", { count: occupied }));
            remove(ids.filter((id) => !(elements[id]?.kind === "seat" && (elements[id] as SeatEl).employeeId)));
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("props.deleteSelected")}
        </Button>
      </Section>
    </>
  );
}

// ── 房间 ──────────────────────────────────────────────────────────────────────
function RoomProps({ el, set }: { el: RoomEl; set: (changes: Partial<RoomEl>) => void }) {
  const b = polygonBounds(el.points);
  const area = polygonArea(el.points) / 10000;
  const lastCreatedId = useEditorStore((s) => s.lastCreatedId);
  const setTool = useEditorStore((s) => s.setTool);
  const add = useEditorStore((s) => s.add);
  const elements = useEditorStore((s) => s.elements);
  const t = useT("editor");
  const tl = useT("labels");
  const tMap = useT("map");
  return (
    <Section title={t("props.room")}>
      <Row label={t("props.name")}>
        <Input
          key={el.id}
          autoFocus={lastCreatedId === el.id}
          onFocus={(e) => e.currentTarget.select()}
          value={el.name}
          placeholder={tl(`roomType.${el.type}`)}
          onChange={(e) => set({ name: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          className="h-8 text-xs"
        />
      </Row>
      <Row label={t("props.type")}>
        <Select value={el.type} onValueChange={(v) => set({ type: v as RoomEl["type"] })}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROOM_TYPE_KEYS.map((rt) => (
              <SelectItem key={rt} value={rt}>
                {tl(`roomType.${rt}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
      <Row label={t("props.flooring")}>
        <Select value={el.floorStyle ?? "auto"} onValueChange={(v) => set({ floorStyle: v === "auto" ? null : (v as RoomEl["floorStyle"]) })}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">{t("props.flooringByType")}</SelectItem>
            {FLOOR_STYLE_KEYS.map((fs) => (
              <SelectItem key={fs} value={fs}>
                {tl(`floorStyle.${fs}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
      <Row label={t("props.wallHeight")}>
        <NumInput value={el.wallHeight ?? DEFAULT_WALL_HEIGHT} min={0} step={10} suffix="cm" onChange={(v) => set({ wallHeight: v === DEFAULT_WALL_HEIGHT ? null : Math.max(0, v) })} />
      </Row>
      <p className="text-[11px] text-muted-foreground">
        {t("props.roomInfo", { w: (b.w / 100).toFixed(2), h: (b.h / 100).toFixed(2), area: area.toFixed(1), count: el.points.length })}
        {el.type === "corridor" ? ` · ${t("props.corridorNoWalls")}` : ""}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => setTool("room-add")} title={t("props.addShapeTip")}>
          {t("props.addShape")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => {
            const count = Object.values(elements).filter((e) => e.kind === "zone").length;
            add(zoneFromRoom(el, count, tMap("zoneName")));
            toast.success(t("props.zoneCreated"));
          }}
        >
          {t("props.makeZone")}
        </Button>
      </div>
    </Section>
  );
}

// ── 门 ────────────────────────────────────────────────────────────────────────
function DoorProps({ el, set }: { el: Extract<MapElement, { kind: "door" }>; set: (changes: Partial<Extract<MapElement, { kind: "door" }>>) => void }) {
  const elements = useEditorStore((s) => s.elements);
  const geom = resolveDoor(el, (id) => elements[id]);
  const hostLen = geom ? Math.hypot(geom.b[0] - geom.a[0], geom.b[1] - geom.a[1]) : 0;
  void hostLen;
  const t = useT("editor.props");
  return (
    <Section title={t("door")}>
      <Row label={t("doorWidth")}>
        <NumInput value={el.w} min={20} step={10} suffix="cm" onChange={(v) => set({ w: Math.max(20, v) })} />
      </Row>
      <Row label={t("doorOffset")}>
        <NumInput value={Math.round(el.offset)} min={0} step={10} suffix="cm" onChange={(v) => set({ offset: Math.max(0, v) })} />
      </Row>
      <Row label={t("swing")}>
        <div className="flex items-center gap-2">
          <Switch checked={el.swing === "out"} onCheckedChange={(v) => set({ swing: v ? "out" : "in" })} />
          <span className="text-xs text-muted-foreground">{el.swing === "in" ? t("swingIn") : t("swingOut")}</span>
        </div>
      </Row>
      <Row label={t("hinge")}>
        <div className="flex items-center gap-2">
          <Switch checked={el.hinge === "end"} onCheckedChange={(v) => set({ hinge: v ? "end" : "start" })} />
          <span className="text-xs text-muted-foreground">{el.hinge === "start" ? t("hingeStart") : t("hingeEnd")}</span>
        </div>
      </Row>
      <p className="text-[11px] text-muted-foreground">{geom ? t(geom.hostKind === "room" ? "onRoomEdge" : "onWall") : t("hostMissing")}</p>
    </Section>
  );
}
