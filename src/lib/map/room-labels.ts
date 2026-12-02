/**
 * 房间标签的摆放：名称（+ 尺寸 · 面积）放在房间里不压物件 / 工位 / 区域 / 门扇的空地上。
 * 依次试：质心 → 最大内接矩形的中心 / 上下左右带 / 四角 → 房间内网格（离质心由近到远）；
 * 放不下就去掉尺寸行，再缩小字号；实在没有空地，取压得最少的位置。
 * 纯函数：2D 查看器 / 编辑器与 3D 共用（导出直接复制 2D 的 DOM，天然一致）。
 */
import { boundsIntersect, rotatedRectBounds, type Bounds } from "./geometry";
import { largestInscribedRect, pointInPolygon, polygonArea, polygonBounds, polygonCentroid, type Pt } from "./rectilinear";
import type { DoorGeom } from "./doors";
import type { MapElement, RoomEl, RoomType, SeatEl } from "./types";
import { ROOM_TYPE_LABELS } from "./types";

/** 尺寸行字号 = 名称字号 × 0.62；两行之间留 0.15 个字高 */
export const DIMS_SCALE = 0.62;
const LINE_GAP = 0.15;
/** 工位椅子一侧的净空（直桌 / 长条桌的椅子在桌外；L 形桌的椅子在缺口里，不另占地） */
const CHAIR_CLEARANCE = 55;
/** 离墙（房间边线）至少这么远：外墙半厚 12 + 缝 */
const WALL_INSET = 16;
/** 字号依次尝试的缩放 */
const SHRINK = [0.8, 0.65];
const MAX_GRID = 600;

/** 估算文字宽度：中日韩 / 全角按 1em，其余按 0.6em（等宽数字也是 0.6em）。 */
export function textWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    em += c >= 0x2e80 || (c >= 0xff00 && c <= 0xffef) ? 1 : 0.6;
  }
  return em * fontSize;
}

/** The room's name, or its type when unnamed — pass `(type) => t(`labels.roomType.${type}`)` (the default is Chinese only). */
export function roomDisplayName(room: RoomEl, typeName: (type: RoomType) => string = (type) => ROOM_TYPE_LABELS[type]): string {
  return room.name || typeName(room.type);
}

/** 「10.0×6.0 m · 60.0 m²」：外接矩形尺寸 + 实际面积。 */
export function roomDimsText(room: RoomEl): string {
  const b = polygonBounds(room.points);
  const area = polygonArea(room.points) / 10000;
  return `${(b.w / 100).toFixed(1)}×${(b.h / 100).toFixed(1)} m · ${area.toFixed(1)} m²`;
}

// ── 障碍物 ──────────────────────────────────────────────────────────────────

/** 座位占地：桌面 + 椅子一侧净空（局部 +y），再绕桌面中心旋转后取包围盒。 */
export function seatObstacle(s: Pick<SeatEl, "x" | "y" | "w" | "h" | "rotation" | "style">): Bounds {
  const ext = s.style === "desk-l" || s.style === "desk-l-left" ? 0 : CHAIR_CLEARANCE;
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const a = (s.rotation * Math.PI) / 180;
  // 加长后的矩形中心沿局部 +y 偏移 ext / 2
  const ox = (-Math.sin(a) * ext) / 2;
  const oy = (Math.cos(a) * ext) / 2;
  const h = s.h + ext;
  return rotatedRectBounds(cx + ox - s.w / 2, cy + oy - h / 2, s.w, h, s.rotation);
}

/** 门扇扫过的方块。 */
export function doorSwingBounds(g: Pick<DoorGeom, "a" | "b" | "w" | "swingSign">): Bounds {
  const ux = (g.b[0] - g.a[0]) / (g.w || 1);
  const uy = (g.b[1] - g.a[1]) / (g.w || 1);
  const nx = -uy * g.w * g.swingSign;
  const ny = ux * g.w * g.swingSign;
  const pts: Pt[] = [g.a, g.b, [g.b[0] + nx, g.b[1] + ny], [g.a[0] + nx, g.a[1] + ny]];
  return polygonBounds(pts);
}

/**
 * 楼层上会挡住房间标签的东西：物件、工位（含椅子）、部门区域及其标签、文字、门扇。
 * zoneLabelSize = 区域名字号（与 ZoneShape 一致，标签画在区域左上角外侧）。
 */
export function labelObstacles(elements: Iterable<MapElement>, opts: { zoneLabelSize: number; doors?: DoorGeom[] }): Bounds[] {
  const out: Bounds[] = [];
  for (const el of elements) {
    switch (el.kind) {
      case "furniture":
        out.push(rotatedRectBounds(el.x, el.y, el.w, el.h, el.rotation));
        break;
      case "seat":
        out.push(seatObstacle(el));
        break;
      case "zone": {
        const g = el.geometry;
        const b = g.type === "rect" ? rotatedRectBounds(g.x, g.y, g.w, g.h, g.rotation ?? 0) : polygonBounds(g.points);
        out.push(b);
        if (el.name) {
          const [lx, ly] = g.type === "rect" ? [g.x, g.y] : (g.points[0] ?? [b.x, b.y]);
          const zs = opts.zoneLabelSize;
          out.push({ x: lx, y: ly - zs * 1.3, w: textWidth(el.name, zs) + 8, h: zs * 1.3 });
        }
        break;
      }
      case "label":
        out.push({ x: el.x, y: el.y - el.fontSize, w: textWidth(el.text, el.fontSize) * 1.06, h: el.fontSize * 1.3 });
        break;
      default:
        break;
    }
  }
  for (const d of opts.doors ?? []) out.push(doorSwingBounds(d));
  return out;
}

// ── 摆放 ────────────────────────────────────────────────────────────────────

export interface RoomLabelPlacement {
  /** 标签块中心 */
  x: number;
  y: number;
  fontSize: number;
  /** 是否带尺寸行 */
  dims: boolean;
  /** 标签块尺寸（不含留白） */
  w: number;
  h: number;
  /** 找不到空地时为 true（压得最少的位置） */
  overlapping: boolean;
}

export interface PlaceOptions {
  fontSize: number;
  name: string;
  /** 尺寸行文字；null = 不显示尺寸 */
  dims: string | null;
  /** 至少要缩到的字号（再小就不显示）；默认 fontSize × 0.65 */
  minFontSize?: number;
}

/** 标签块的尺寸。 */
export function labelBlockSize(name: string, dims: string | null, fontSize: number): { w: number; h: number } {
  const nameW = textWidth(name, fontSize);
  if (!dims) return { w: nameW, h: fontSize };
  const ds = fontSize * DIMS_SCALE;
  return { w: Math.max(nameW, textWidth(dims, ds)), h: fontSize * (1 + LINE_GAP) + ds };
}

/** 名称 / 尺寸两行相对标签块中心的 y 偏移（文字用 dominant-baseline: central）。 */
export function labelLineOffsets(fontSize: number, dims: boolean): { name: number; dims: number } {
  if (!dims) return { name: 0, dims: 0 };
  const ds = fontSize * DIMS_SCALE;
  const total = fontSize * (1 + LINE_GAP) + ds;
  return { name: -total / 2 + fontSize / 2, dims: total / 2 - ds / 2 };
}

/** 矩形是否完整落在直角多边形内（中心在内，且没有边穿过矩形内部）。 */
export function rectInsideRoom(r: Bounds, pts: Pt[]): boolean {
  if (!pointInPolygon([r.x + r.w / 2, r.y + r.h / 2], pts)) return false;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    if (Math.abs(y1 - y2) < 0.5) {
      if (y1 > r.y && y1 < r.y + r.h && Math.max(Math.min(x1, x2), r.x) < Math.min(Math.max(x1, x2), r.x + r.w)) return false;
    } else if (x1 > r.x && x1 < r.x + r.w && Math.max(Math.min(y1, y2), r.y) < Math.min(Math.max(y1, y2), r.y + r.h)) return false;
  }
  return true;
}

function overlapArea(a: Bounds, b: Bounds): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 候选中心点（按优先级排好）：质心 → 内接矩形中心 → 上下左右带 → 四角 → 网格（离质心由近到远）。 */
function candidates(room: RoomEl, bw: number, bh: number): Pt[] {
  const [gx, gy] = polygonCentroid(room.points);
  const inner = largestInscribedRect(room.points);
  const out: Pt[] = [[gx, gy]];
  const fx0 = inner.x + WALL_INSET + bw / 2;
  const fx1 = inner.x + inner.w - WALL_INSET - bw / 2;
  const fy0 = inner.y + WALL_INSET + bh / 2;
  const fy1 = inner.y + inner.h - WALL_INSET - bh / 2;
  if (fx0 <= fx1 && fy0 <= fy1) {
    const cx = Math.min(fx1, Math.max(fx0, gx));
    const cy = Math.min(fy1, Math.max(fy0, gy));
    const mx = (fx0 + fx1) / 2;
    const my = (fy0 + fy1) / 2;
    out.push([cx, cy], [mx, my], [cx, fy0], [cx, fy1], [fx0, cy], [fx1, cy], [fx0, fy0], [fx1, fy0], [fx0, fy1], [fx1, fy1]);
  }
  // 网格：覆盖整个房间外接矩形，交给 rectInsideRoom 过滤
  const b = polygonBounds(room.points);
  const x0 = b.x + WALL_INSET + bw / 2;
  const x1 = b.x + b.w - WALL_INSET - bw / 2;
  const y0 = b.y + WALL_INSET + bh / 2;
  const y1 = b.y + b.h - WALL_INSET - bh / 2;
  if (x0 <= x1 && y0 <= y1) {
    let step = Math.max(20, bh / 2);
    while (((x1 - x0) / step + 1) * ((y1 - y0) / step + 1) > MAX_GRID) step *= 1.25;
    const grid: Pt[] = [];
    for (let y = y0; y <= y1 + 0.01; y += step) for (let x = x0; x <= x1 + 0.01; x += step) grid.push([x, y]);
    grid.sort((p, q) => Math.hypot(p[0] - gx, p[1] - gy) - Math.hypot(q[0] - gx, q[1] - gy));
    out.push(...grid);
  }
  return out;
}

/**
 * 给一个房间找标签位置。obstacles 用整层的（函数内按房间外接矩形筛一遍）。
 * 返回 null = 房间里放不下（连最小字号的名称都放不进去）。
 */
export function placeRoomLabel(room: RoomEl, obstacles: Bounds[], opts: PlaceOptions): RoomLabelPlacement | null {
  const rb = polygonBounds(room.points);
  const near = obstacles.filter((o) => boundsIntersect(o, rb));
  const minFont = opts.minFontSize ?? opts.fontSize * SHRINK[SHRINK.length - 1];
  const variants: { fontSize: number; dims: boolean }[] = [];
  if (opts.dims) variants.push({ fontSize: opts.fontSize, dims: true });
  variants.push({ fontSize: opts.fontSize, dims: false });
  for (const s of SHRINK) if (opts.fontSize * s >= minFont - 0.01) variants.push({ fontSize: opts.fontSize * s, dims: false });

  let fallback: { p: RoomLabelPlacement; cost: number } | null = null;
  for (const v of variants) {
    const size = labelBlockSize(opts.name, v.dims ? opts.dims : null, v.fontSize);
    // 留白：左右 0.25 字宽、上下 0.15 字高
    const padX = v.fontSize * 0.25;
    const padY = v.fontSize * 0.15;
    const bw = size.w + padX * 2;
    const bh = size.h + padY * 2;
    for (const [x, y] of candidates(room, bw, bh)) {
      const box: Bounds = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
      const wallBox: Bounds = { x: box.x - WALL_INSET, y: box.y - WALL_INSET, w: box.w + WALL_INSET * 2, h: box.h + WALL_INSET * 2 };
      if (!rectInsideRoom(wallBox, room.points)) continue;
      // 代价 = 被压住的面积占标签块的比例
      const limit = fallback?.cost ?? Infinity;
      let cost = 0;
      for (const o of near) {
        cost += overlapArea(box, o) / (bw * bh);
        if (cost >= limit) break;
      }
      const p: RoomLabelPlacement = { x, y, fontSize: v.fontSize, dims: v.dims, w: size.w, h: size.h, overlapping: cost > 0 };
      if (cost === 0) return p;
      // 回退只考虑不带尺寸行的（压住的比例最小）
      if (!v.dims && cost < limit) fallback = { p, cost };
    }
  }
  return fallback?.p ?? null;
}
