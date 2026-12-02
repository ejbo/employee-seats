import { z } from "zod";
import { normalizeSeatCode } from "@/lib/employee-key";

const box = {
  x: z.number().min(0).max(1000), y: z.number().min(0).max(1000),
  w: z.number().positive().max(1000), h: z.number().positive().max(1000),
};
export const workstationSchema = z.object({
  ...box,
  code: z.string().max(32).default(""),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  style: z.enum(["desk-basic", "desk-l", "desk-l-left", "bench"]).default("desk-basic"),
  confidence: z.number().min(0).max(1).default(0.5),
  enabled: z.boolean().default(true),
});
export const seatAreaSchema = z.object({
  // 没有名字的区域在生成时按序号起名（floorplan.ts::toFloorElements，按当前语言）
  ...box, name: z.string().max(64).default(""),
  rows: z.number().int().min(0).max(50).default(0),
  columns: z.number().int().min(0).max(50).default(0),
  rotation: workstationSchema.shape.rotation,
  mode: z.enum(["detected", "grid"]).default("detected"),
  enabled: z.boolean().default(true),
  codes: z.array(z.string().max(32)).max(2500).default([]),
  confidence: z.number().min(0).max(1).default(0.5),
});
export type Workstation = z.infer<typeof workstationSchema>;
export type SeatArea = z.infer<typeof seatAreaSchema>;
export type ImageBox = Pick<Workstation, "x" | "y" | "w" | "h">;

export function containsDesk(area: ImageBox, seat: ImageBox) {
  const x = seat.x + seat.w / 2, y = seat.y + seat.h / 2;
  return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h;
}

/** Overlapping crops use image-space boxes. Identical codes far apart stay visible for review. */
export function mergeWorkstations(existing: Workstation[], incoming: Workstation[], crop: ImageBox = { x: 0, y: 0, w: 1000, h: 1000 }): Workstation[] {
  const merged = [...existing];
  for (const raw of incoming) {
    const s = { ...raw, code: normalizeSeatCode(raw.code), x: crop.x + raw.x * crop.w / 1000, y: crop.y + raw.y * crop.h / 1000, w: raw.w * crop.w / 1000, h: raw.h * crop.h / 1000 };
    if (s.x + s.w > 1001 || s.y + s.h > 1001) continue;
    const refinedIndex = crop.w < 1000 && s.code && s.confidence >= 0.5 ? merged.findIndex((a) => normalizeSeatCode(a.code) === s.code && Math.hypot(a.x + a.w / 2 - s.x - s.w / 2, a.y + a.h / 2 - s.y - s.h / 2) <= Math.max(60, Math.hypot(a.w, a.h) * 1.5)) : -1;
    if (refinedIndex >= 0) { merged[refinedIndex] = s; continue; }
    const index = merged.findIndex((a) => {
      const intersection = Math.max(0, Math.min(a.x + a.w, s.x + s.w) - Math.max(a.x, s.x)) * Math.max(0, Math.min(a.y + a.h, s.y + s.h) - Math.max(a.y, s.y));
      return Math.max(a.w * a.h, s.w * s.h) / Math.min(a.w * a.h, s.w * s.h) < 2.2 && intersection / Math.min(a.w * a.h, s.w * s.h) > 0.65;
    });
    if (index < 0) merged.push(s);
    else if ((s.code ? 1 : 0) + s.confidence > (merged[index].code ? 1 : 0) + merged[index].confidence) merged[index] = s;
  }
  return merged;
}

/** A group is filled only when the user explicitly chooses grid mode. No inferred desk counts. */
export function expandWorkstations(areas: SeatArea[], detected: Workstation[]): (Workstation & { areaIndex: number })[] {
  const result: (Workstation & { areaIndex: number })[] = [];
  detected.forEach((s) => {
    const areaIndex = areas.findIndex((a) => containsDesk(a, s));
    const a = areas[areaIndex];
    if (s.enabled && (!a || (a.enabled && a.mode === "detected"))) result.push({ ...s, areaIndex });
  });
  areas.forEach((a, areaIndex) => {
    if (!a.enabled || a.mode !== "grid" || !a.rows || !a.columns) return;
    const w = a.w / a.columns, h = a.h / a.rows;
    for (let row = 0; row < a.rows; row++) for (let col = 0; col < a.columns; col++) {
      if (result.length >= 2500) return;
      result.push({ x: a.x + col * w, y: a.y + row * h, w: w * 0.9, h: h * 0.8, code: a.codes[row * a.columns + col] ?? "", rotation: a.rotation, style: "desk-basic", confidence: a.confidence, enabled: true, areaIndex });
    }
  });
  return result.slice(0, 2500);
}

/** Report the full requested count even when a preview is capped at 2500. */
export function requestedWorkstationCount(areas: SeatArea[], detected: Workstation[]) {
  return detected.filter((s) => { const a = areas.find((a) => containsDesk(a, s)); return s.enabled && (!a || (a.enabled && a.mode === "detected")); }).length
    + areas.reduce((n, a) => n + (a.enabled && a.mode === "grid" ? a.rows * a.columns : 0), 0);
}
