"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DownscaledImage } from "@/lib/image/downscale";
import type { Recognized } from "@/lib/ai/floorplan";
import { expandWorkstations, requestedWorkstationCount, seatAreaSchema, type ImageBox, type SeatArea, type Workstation } from "@/lib/ai/workstations";
import { useT } from "@/i18n/client";

export function WorkstationReview({ img, result, onChange, onBack, onNext }: {
  img: DownscaledImage; result: Recognized; onChange: (r: Recognized) => void; onBack: () => void; onNext: () => void;
}) {
  const t = useT("editor.workstations");
  const tAll = useT();
  const [zoom, setZoom] = useState(1);
  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<[number, number, number, number] | null>(null);
  const start = useRef<[number, number] | null>(null);
  const drag = useRef<{ kind: "desk" | "area" | "resize"; index: number; start: [number, number]; box: ImageBox } | null>(null);
  const [selectedArea, setSelectedArea] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const areas = result.seatAreas ?? [], detected = result.workstations ?? [];
  const desks = expandWorkstations(areas, detected);
  const requestedCount = requestedWorkstationCount(areas, detected);
  const patchArea = (i: number, patch: Partial<SeatArea>) => onChange({ ...result, seatAreas: areas.map((a, n) => n === i ? { ...a, ...patch } : a) });
  const patchDesk = (i: number, patch: Partial<Workstation>) => onChange({ ...result, workstations: detected.map((s, n) => n === i ? { ...s, ...patch } : s) });
  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [Math.max(0, Math.min(1000, (e.clientX - rect.left) / rect.width * 1000)), Math.max(0, Math.min(1000, (e.clientY - rect.top) / rect.height * 1000))];
  };
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <strong>{t("areaCount", { count: areas.length })} · {t("seatCount", { count: requestedCount })}</strong>
      <span className="text-muted-foreground">{t("legend")}</span>
      <Button size="sm" variant={drawing ? "default" : "outline"} onClick={() => setDrawing(!drawing)}>{t("addArea")}</Button>
      <label className="ml-auto">{t("zoom")} <input aria-label={t("zoomLabel")} type="range" min="1" max="3" step="0.25" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
    </div>
    {requestedCount > 2500 && <p className="text-xs text-danger">{t("limit")}</p>}
    <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
      <div className="max-h-[55vh] min-h-72 overflow-auto rounded-lg border bg-muted/30">
        <div style={{ width: `${zoom * 100}%`, aspectRatio: `${img.width}/${img.height}` }} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.dataUrl} alt={t("overlayAlt")} className="absolute inset-0 h-full w-full" draggable={false} />
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className={`absolute inset-0 h-full w-full touch-none ${drawing ? "cursor-crosshair" : ""}`}
            onPointerDown={(e) => {
              const p = point(e); e.currentTarget.setPointerCapture(e.pointerId);
              if (drawing) { start.current = p; return; }
              const target = (e.target as Element).closest<SVGElement>("[data-desk], [data-area], [data-resize]");
              if (!target) return;
              const kind = target.dataset.desk !== undefined ? "desk" : target.dataset.resize !== undefined ? "resize" : "area";
              const index = Number(target.dataset.desk ?? target.dataset.resize ?? target.dataset.area);
              const box = kind === "desk" ? detected[index] : areas[index];
              if (!box) return;
              if (kind === "desk") setSelected(index); else setSelectedArea(index);
              drag.current = { kind, index, start: p, box: { x: box.x, y: box.y, w: box.w, h: box.h } };
            }}
            onPointerMove={(e) => {
              const p = point(e), active = drag.current;
              if (active) {
                const dx = p[0] - active.start[0], dy = p[1] - active.start[1], box = active.box;
                if (active.kind === "resize") patchArea(active.index, { w: Math.max(5, Math.min(1000 - box.x, box.w + dx)), h: Math.max(5, Math.min(1000 - box.y, box.h + dy)) });
                else {
                  const patch = { x: Math.max(0, Math.min(1000 - box.w, box.x + dx)), y: Math.max(0, Math.min(1000 - box.h, box.y + dy)) };
                  if (active.kind === "desk") patchDesk(active.index, patch); else patchArea(active.index, patch);
                }
                return;
              }
              if (start.current) setDraft([Math.min(start.current[0], p[0]), Math.min(start.current[1], p[1]), Math.abs(p[0] - start.current[0]), Math.abs(p[1] - start.current[1])]);
            }}
            onPointerCancel={() => { start.current = null; drag.current = null; setDraft(null); }}
            onPointerUp={() => {
              if (start.current && draft && draft[2] > 5 && draft[3] > 5) { onChange({ ...result, seatAreas: [...areas, seatAreaSchema.parse({ name: t("newArea", { n: String(areas.length + 1) }), x: draft[0], y: draft[1], w: draft[2], h: draft[3], rows: 2, columns: 3, mode: "grid" })] }); setDrawing(false); }
              start.current = null; drag.current = null; setDraft(null);
            }}>
            {areas.map((a, i) => a.enabled && <rect data-area={i} key={i} x={a.x} y={a.y} width={a.w} height={a.h} fill="#2563eb10" stroke="#2563eb" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />)}
            {desks.map((s, i) => <g key={i} data-desk={detected.findIndex((d) => d.x === s.x && d.y === s.y)} className="cursor-pointer">
              <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={!s.code || s.confidence < 0.7 ? "#f59e0b44" : "#16a34a33"} stroke={!s.code || s.confidence < 0.7 ? "#b45309" : "#15803d"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              <title>{`${s.code || t("codeUnknown")} · ${t("facing", { deg: s.rotation })}`}</title>
              {zoom >= 1.5 && <text x={s.x + s.w / 2} y={s.y + s.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize="7" fill="#0f172a">{s.code || "?"}</text>}
            </g>)}
            {selectedArea !== null && areas[selectedArea]?.enabled && <rect data-resize={selectedArea} x={areas[selectedArea].x + areas[selectedArea].w - 6} y={areas[selectedArea].y + areas[selectedArea].h - 6} width={12} height={12} fill="#2563eb" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" className="cursor-nwse-resize" />}
            {draft && <rect x={draft[0]} y={draft[1]} width={draft[2]} height={draft[3]} fill="#2563eb22" stroke="#2563eb" />}
          </svg>
        </div>
      </div>
      <div className="max-h-[55vh] space-y-3 overflow-y-auto text-xs">
        <select aria-label={t("listLabel")} className="w-full rounded border bg-surface p-2" value={selected ?? ""} onChange={(e) => setSelected(e.target.value === "" ? null : Number(e.target.value))}>
          <option value="">{t("pick")}</option>
          {detected.map((d, i) => <option key={i} value={i}>{`${i + 1}. ${d.code || t("codeUnknown")}${d.enabled ? "" : t("excluded")}`}</option>)}
        </select>
        {selected !== null && detected[selected] && <div className="space-y-2 rounded-lg border p-3">
          <strong>{t("reviewOne")}</strong>
          <Input aria-label={t("code")} value={detected[selected].code} placeholder={t("codePlaceholder")} onChange={(e) => patchDesk(selected, { code: e.target.value.slice(0, 32), confidence: 1 })} />
          <select aria-label={t("facingLabel")} className="w-full rounded border bg-surface p-2" value={detected[selected].rotation} onChange={(e) => patchDesk(selected, { rotation: Number(e.target.value) as Workstation["rotation"] })}>{[0, 90, 180, 270].map((v) => <option key={v} value={v}>{v}°</option>)}</select>
          <label className="flex gap-2"><input type="checkbox" checked={detected[selected].enabled} onChange={(e) => patchDesk(selected, { enabled: e.target.checked })} />{t("include")}</label>
        </div>}
        {areas.map((a, i) => <div key={i} className="space-y-2 rounded-lg border p-3">
          <div className="flex gap-2"><input aria-label={t("enableArea", { name: a.name })} type="checkbox" checked={a.enabled} onChange={(e) => patchArea(i, { enabled: e.target.checked })} /><Input aria-label={t("areaName")} value={a.name} onChange={(e) => patchArea(i, { name: e.target.value.slice(0, 64) })} className="h-7" /></div>
          <select aria-label={t("fillMode", { name: a.name })} value={a.mode} onChange={(e) => patchArea(i, { mode: e.target.value as SeatArea["mode"] })} className="w-full rounded border bg-surface p-2"><option value="detected">{t("modeDetected")}</option><option value="grid">{t("modeGrid")}</option></select>
          {a.mode === "grid" && <>
            <div className="flex items-center gap-1"><Input aria-label={t("rows")} type="number" min="1" max="50" value={a.rows} onChange={(e) => patchArea(i, { rows: Math.max(1, Math.min(50, Number(e.target.value))) })} className="h-7" /><span className="shrink-0 whitespace-nowrap">{t("rowsUnit")}</span><Input aria-label={t("cols")} type="number" min="1" max="50" value={a.columns} onChange={(e) => patchArea(i, { columns: Math.max(1, Math.min(50, Number(e.target.value))) })} className="h-7" /><span className="shrink-0 whitespace-nowrap">{t("colsUnit")}</span></div>
            <select aria-label={t("groupFacing")} value={a.rotation} onChange={(e) => patchArea(i, { rotation: Number(e.target.value) as SeatArea["rotation"] })} className="w-full rounded border bg-surface p-1">{[0, 90, 180, 270].map((r) => <option value={r} key={r}>{r}°</option>)}</select>
            <textarea aria-label={t("codes")} className="min-h-16 w-full rounded border bg-surface p-2 font-mono" placeholder={t("codesPlaceholder")} defaultValue={a.codes.join("\n")} onBlur={(e) => patchArea(i, { codes: e.target.value.split(/[\s,，;；]+/).filter(Boolean).map((c) => c.slice(0, 32)).slice(0, 2500) })} />
          </>}
        </div>)}
        <p className="text-muted-foreground">{t("footer")}</p>
      </div>
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onBack}>{tAll("common.back")}</Button><Button disabled={requestedCount > 2500} onClick={onNext}>{t("nextScale")}</Button></div>
  </div>;
}
