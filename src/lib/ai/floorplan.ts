/**
 * 户型图识别：提示词、模型输出 schema（图片归一化坐标 0–1000）、直角化整理、换算成楼层元素。
 * 纯函数部分（normalize / toFloorElements）可测试；调用模型在 recognizeFloorPlan。
 */
import { z } from "zod";
import type { TranslatorFor } from "@/i18n/core";
import type { DoorEl, MapElement, RoomEl, RoomType, WallEl, SeatEl } from "@/lib/map/types";
import { DEFAULT_DOOR_WIDTH } from "@/lib/map/types";
import { normalizeRectilinear, polygonArea, type Pt } from "@/lib/map/rectilinear";
import { hostEdges, nearestHostEdge } from "@/lib/map/doors";

import { seatAreaSchema, workstationSchema, expandWorkstations, requestedWorkstationCount } from "./workstations";
import { normalizeSeatCode } from "@/lib/employee-key";

export const ROOM_TYPES: RoomType[] = ["office", "meeting", "pantry", "restroom", "elevator", "stairs", "storage", "reception", "corridor", "other"];

const pt = z.tuple([z.number(), z.number()]);
export const recognizedSchema = z.object({
  outline: z.preprocess((v) => v === null || (Array.isArray(v) && v.length === 0) ? undefined : v, z.array(pt).min(3).optional()),
  rooms: z
    .array(
      z.object({
        name: z.string().default(""),
        type: z.enum(ROOM_TYPES).catch("other"),
        polygon: z.array(pt).min(3),
        confidence: z.number().min(0).max(1).optional(),
        enclosed: z.boolean().optional(),
      }),
    )
    .default([]),
  walls: z.array(z.object({ a: pt, b: pt })).default([]),
  doors: z.array(z.object({ x: z.number(), y: z.number(), width: z.number().optional() })).default([]),
  scaleHints: z.array(z.object({ text: z.string(), from: pt, to: pt, meters: z.number().optional() })).default([]),
  seatAreas: z.array(seatAreaSchema).max(300).optional(),
  workstations: z.array(workstationSchema).max(2500).optional(),
  notes: z.string().optional(),
});
export type Recognized = z.infer<typeof recognizedSchema>;

// ── 整理 ────────────────────────────────────────────────────────────────────
/** 把近似水平 / 垂直的边拉直：相邻两点若 |dx| < |dy| 则对齐 x，否则对齐 y（取平均）。 */
export function rectilinearize(points: Pt[], tolerance = 25): Pt[] {
  if (points.length < 3) return points;
  const pts = points.map(([x, y]) => [x, y] as Pt);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = Math.abs(a[0] - b[0]);
      const dy = Math.abs(a[1] - b[1]);
      if (dx <= dy && dx <= tolerance) {
        const x = (a[0] + b[0]) / 2;
        a[0] = x;
        b[0] = x;
      } else if (dy < dx && dy <= tolerance) {
        const y = (a[1] + b[1]) / 2;
        a[1] = y;
        b[1] = y;
      }
    }
  }
  return normalizeRectilinear(pts.map(([x, y]) => [Math.round(x), Math.round(y)] as Pt));
}

export function normalizeRecognized(r: Recognized): Recognized {
  const seatAreas = [...(r.seatAreas ?? [])];
  const isOpenOffice = (room: Recognized["rooms"][number]) => room.type === "office" && (room.enclosed === false || /开放|open[\s-]*(?:plan|office)/i.test(room.name));
  for (const room of r.rooms.filter(isOpenOffice)) {
    const xs = room.polygon.map((p) => p[0]), ys = room.polygon.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    if (w > 0 && h > 0 && !seatAreas.some((a) => x + w / 2 >= a.x && x + w / 2 <= a.x + a.w && y + h / 2 >= a.y && y + h / 2 <= a.y + a.h)) {
      const parsed = seatAreaSchema.safeParse({ name: room.name, x, y, w, h, confidence: room.confidence });
      if (parsed.success) seatAreas.push(parsed.data);
    }
  }
  return {
    ...r,
    seatAreas,
    outline: r.outline ? rectilinearize(r.outline) : undefined,
    rooms: r.rooms
      .filter((room) => !isOpenOffice(room))
      .map((room) => ({ ...room, polygon: rectilinearize(room.polygon) }))
      .filter((room) => room.polygon.length >= 4 && polygonArea(room.polygon) > 50),
    walls: r.walls.filter((w) => Math.hypot(w.a[0] - w.b[0], w.a[1] - w.b[1]) > 5),
  };
}

// ── 生成楼层元素 ─────────────────────────────────────────────────────────────
export interface GenerateOptions {
  /** 每个归一化单位对应多少 cm（由比例标定得到） */
  cmPerUnit: number;
  /** 图片宽高比（高 / 宽），用来把 y 的归一化换回真实比例 */
  aspect: number;
  /** 楼层网格（吸附顶点） */
  gridSize?: number;
  /** 门宽 cm */
  doorWidth?: number;
  /** 当前语言（useT("ai") / translatorFor(locale, "ai")）：生成的区域名、临时编号、备注与提示 */
  t: TranslatorFor<"ai">;
}

function toCm(p: Pt, o: GenerateOptions): Pt {
  const g = o.gridSize ?? 10;
  return [Math.round((p[0] * o.cmPerUnit) / g) * g, Math.round((p[1] * o.cmPerUnit * o.aspect) / g) * g];
}

export interface Generated {
  elements: MapElement[];
  width: number;
  height: number;
  skippedDoors: number;
  skippedSeats: number;
  provisionalCodes: number;
  warnings: string[];
}

export function toFloorElements(input: Recognized, o: GenerateOptions, idPrefix = "ai"): Generated {
  const r = normalizeRecognized(input);
  const elements: MapElement[] = [];
  let n = 0;
  const id = (k: string) => `${idPrefix}-${k}-${++n}-${Math.random().toString(36).slice(2, 7)}`;
  const rooms: RoomEl[] = [];
  for (const room of r.rooms) {
    const points = normalizeRectilinear(room.polygon.map((p) => toCm(p, o)));
    if (points.length < 4 || polygonArea(points) < 10000) continue;
    const el: RoomEl = { kind: "room", id: id("room"), name: room.name || "", type: room.type, points, floorStyle: null, wallHeight: null };
    rooms.push(el);
    elements.push(el);
  }
  const walls: WallEl[] = [];
  for (const w of r.walls) {
    const a = toCm(w.a, o);
    const b = toCm(w.b, o);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 30) continue;
    const el: WallEl = { kind: "wall", id: id("wall"), points: [a, b], thickness: 20 };
    walls.push(el);
    elements.push(el);
  }
  if (r.outline && r.outline.length >= 4 && walls.length === 0) {
    const pts = r.outline.map((p) => toCm(p, o));
    elements.push({ kind: "wall", id: id("wall"), points: [...pts, pts[0]], thickness: 20 });
  }
  const edges = hostEdges(elements);
  const doorW = o.doorWidth ?? DEFAULT_DOOR_WIDTH;
  let skippedDoors = 0;
  for (const d of r.doors) {
    const c = toCm([d.x, d.y], o);
    const hit = nearestHostEdge(c, edges, 80, doorW);
    if (!hit) {
      skippedDoors++;
      continue;
    }
    const el: DoorEl = { kind: "door", id: id("door"), anchor: hit.edge.anchor, offset: hit.offset, w: doorW, swing: "in", hinge: "start" };
    elements.push(el);
  }
  const warnings: string[] = [];
  let skippedSeats = 0, provisionalCodes = 0, temporaryIndex = 0;
  const zoneIds = (r.seatAreas ?? []).map((a, i) => {
    if (!a.enabled) return null;
    const zoneId = id("zone");
    const [x, y] = toCm([a.x, a.y], o);
    const [right, bottom] = toCm([Math.min(1000, a.x + a.w), Math.min(1000, a.y + a.h)], o);
    elements.push({ kind: "zone", id: zoneId, name: a.name || o.t("floorplan.zoneName", { n: i + 1 }), departmentId: null, color: "#60a5fa", sortOrder: i, geometry: { type: "rect", x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) } });
    return zoneId;
  });
  const codes = new Set<string>();
  const desks = expandWorkstations(r.seatAreas ?? [], r.workstations ?? []);
  const overflow = requestedWorkstationCount(r.seatAreas ?? [], r.workstations ?? []) - desks.length;
  if (overflow > 0) { skippedSeats += overflow; warnings.push(o.t("floorplan.tooManySeats", { max: "2500", count: overflow })); }
  const knownCodes = new Set(desks.map((s) => normalizeSeatCode(s.code)).filter(Boolean));
  for (const desk of desks) {
    let code = normalizeSeatCode(desk.code);
    if (code && codes.has(code)) { warnings.push(o.t("floorplan.duplicateCode", { code })); skippedSeats++; continue; }
    if (!code) {
      provisionalCodes++;
      do { code = o.t("floorplan.provisionalCode", { n: String(++temporaryIndex).padStart(3, "0") }); } while (knownCodes.has(code) || codes.has(code));
    }
    const bw = desk.w * o.cmPerUnit, bh = desk.h * o.cmPerUnit * o.aspect;
    const vertical = desk.rotation === 90 || desk.rotation === 270;
    const w = Math.round(vertical ? bh : bw), h = Math.round(vertical ? bw : bh);
    if (w < 20 || h < 20 || w > 1000 || h > 1000 || desk.x + desk.w > 1001 || desk.y + desk.h > 1001) {
      warnings.push(o.t("floorplan.sizeOutOfRange", { code })); skippedSeats++; continue;
    }
    const cx = (desk.x + desk.w / 2) * o.cmPerUnit, cy = (desk.y + desk.h / 2) * o.cmPerUnit * o.aspect;
    const seat: SeatEl = { kind: "seat", id: id("seat"), code, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, rotation: desk.rotation, style: desk.style, zoneId: zoneIds[desk.areaIndex] ?? null, employeeId: null, status: "ACTIVE", note: !desk.code ? o.t("floorplan.noteProvisional") : desk.confidence < 0.7 ? o.t("floorplan.noteReview") : "" };
    codes.add(code);
    elements.push(seat);
  }
  // 楼层尺寸：外轮廓或全部元素的包围盒 + 1m 边距
  let maxX = 0;
  let maxY = 0;
  const consider = (p: Pt) => {
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  };
  if (r.outline) r.outline.forEach((p) => consider(toCm(p, o)));
  for (const el of elements) {
    if (el.kind === "room" || el.kind === "wall") el.points.forEach(consider);
    if (el.kind === "seat") {
      const vertical = el.rotation === 90 || el.rotation === 270;
      consider([el.x + el.w / 2 + (vertical ? el.h : el.w) / 2, el.y + el.h / 2 + (vertical ? el.w : el.h) / 2]);
    }
    if (el.kind === "zone" && el.geometry.type === "rect") consider([el.geometry.x + el.geometry.w, el.geometry.y + el.geometry.h]);
  }
  return { elements, width: Math.max(500, Math.ceil((maxX + 100) / 100) * 100), height: Math.max(500, Math.ceil((maxY + 100) / 100) * 100), skippedDoors, skippedSeats, provisionalCodes, warnings };
}

/** Dimensions without a unit are ambiguous; do not silently treat feet as millimetres. */
export function scaleHintMeters(hint: Recognized["scaleHints"][number]): number | null {
  if (hint.meters !== undefined) return Number.isFinite(hint.meters) && hint.meters > 0 ? hint.meters : null;
  const text = hint.text.trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  const metric = /^(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)$/.exec(text);
  if (metric) return Number(metric[1]) * ({ mm: 0.001, cm: 0.01, m: 1, 毫米: 0.001, 厘米: 0.01, 米: 1 }[metric[2]] ?? 1);
  const imperial = /^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)(?:\s*-?\s*(\d+(?:\.\d+)?)\s*(?:"|in|inches))?$/.exec(text);
  if (imperial) return Number(imperial[1]) * 0.3048 + Number(imperial[2] ?? 0) * 0.0254;
  return null;
}
