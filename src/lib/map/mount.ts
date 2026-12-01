/**
 * 物件的安放方式（catalog.ts 的 mount / surface / elevation）决定什么可以叠在一起：
 *  - 地毯（flat）贴地，什么都可以压在上面；
 *  - 吊灯（ceiling）悬在头顶，下面什么都可以放（两盏吊灯之间仍不能重叠）；
 *  - 挂墙（wall）的物件下沿 elevation 以下可以放更矮的落地家具（挂画下的沙发、矮柜）；
 *  - 桌面物件（table）只能整个落在一个台面（有 surface 的物件或工位桌）里，3D 里按台面高度抬起；
 *  - 其余落地物件之间不能重叠。
 * 3D 编辑器的放置检查（build.ts）、示例楼层自检（demo/validate.ts）、2D 绘制顺序与 3D 抬高都用这里。纯函数。
 */
import { catalogDef, type Mount, type ObjectDef } from "./catalog";
import type { MapElement } from "./types";

/** 工位（桌 + 显示器）的总高，挂墙物件下面能不能放工位按它算 */
export const SEAT_HEIGHT = 120;
/** 工位桌面高度 */
export const SEAT_SURFACE = 74;

export interface Placed {
  kind: "seat" | "furniture";
  typeKey?: string;
  /** 自定义物件：没有安放信息，按落地处理 */
  typeId?: string | null;
}

export function defOf(el: Placed): ObjectDef | null {
  if (el.kind !== "furniture" || !el.typeKey || el.typeId) return null;
  return catalogDef(el.typeKey);
}

export function mountOf(el: Placed): Mount {
  return defOf(el)?.mount ?? "floor";
}

/** 物件顶高（cm） */
export function heightOf(el: Placed): number {
  if (el.kind === "seat") return SEAT_HEIGHT;
  return defOf(el)?.h ?? 100;
}

/** 台面高度：工位桌 74cm；有 surface 的物件；其余 null（不能放桌面物件） */
export function surfaceOf(el: Placed): number | null {
  if (el.kind === "seat") return SEAT_SURFACE;
  return defOf(el)?.surface ?? null;
}

/** 2D 绘制层级：地毯 → 落地 → 桌面物件 → 挂墙 → 吊顶 */
export function drawLayer(el: Placed): number {
  if (el.kind !== "furniture") return 1;
  switch (mountOf(el)) {
    case "flat":
      return 0;
    case "table":
      return 2;
    case "wall":
      return 3;
    case "ceiling":
      return 4;
    default:
      return 1;
  }
}

/** 按绘制层级稳定排序（同层保持原顺序，编辑器的「置顶 / 置底」仍然有效） */
export function byDrawLayer<T extends MapElement>(els: T[]): T[] {
  return els
    .map((el, i) => ({ el, i, layer: el.kind === "seat" || el.kind === "furniture" ? drawLayer(el) : 1 }))
    .sort((a, b) => a.layer - b.layer || a.i - b.i)
    .map((x) => x.el);
}

/**
 * 两件东西的占地重叠时，是否允许（叠放）。`aInsideB` / `bInsideA`：一方的占地是否完全落在另一方的占地里
 * （桌面物件必须整个放在台面上）。
 */
export function mayOverlap(a: Placed, b: Placed, aInsideB: boolean, bInsideA: boolean): boolean {
  const ma = mountOf(a);
  const mb = mountOf(b);
  if (ma === "flat" || mb === "flat") return true;
  if (ma === "ceiling" || mb === "ceiling") return ma !== mb;
  if (ma === "wall" || mb === "wall") {
    if (ma === mb) return false;
    const [wall, other] = ma === "wall" ? [a, b] : [b, a];
    if (mountOf(other) === "table") return false;
    return heightOf(other) <= (defOf(wall)?.elevation ?? 0);
  }
  if (ma === "table" && mb === "table") return false;
  if (ma === "table") return aInsideB && surfaceOf(b) !== null;
  if (mb === "table") return bInsideA && surfaceOf(a) !== null;
  return false;
}

/** 吊顶 / 地毯不挡门、不压房间名 */
export function blocksPassage(el: Placed): boolean {
  const m = mountOf(el);
  return m !== "flat" && m !== "ceiling";
}

export interface Footprint {
  /** 局部矩形中心（cm）与尺寸、旋转（度） */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

/** 点是否在（旋转的）矩形占地里 */
export function pointInFootprint(px: number, py: number, f: Footprint, pad = 0): boolean {
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const a = (-f.rotation * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= f.w / 2 + pad && Math.abs(ly) <= f.h / 2 + pad;
}

/**
 * 桌面物件的离地高度（cm）：中心点下面最高的台面；没有台面就是 0（放在地上）。
 * others 里可以包含物件与工位。
 */
export function surfaceElevation(item: Placed & Footprint, others: (Placed & Footprint & { id: string })[]): number {
  if (mountOf(item) !== "table") return 0;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  let best = 0;
  for (const o of others) {
    const top = surfaceOf(o);
    if (top === null || top <= best) continue;
    if (pointInFootprint(cx, cy, o)) best = top;
  }
  return best;
}

/**
 * 参与重叠检查的矩形（与 Footprint 同一表示：未旋转的左上角 + 尺寸 + 绕物件中心的旋转）。
 * 普通物件就是自身；L 形物件（notch）拆成两块，缺角留空。
 */
export function solidRects(el: Placed & Footprint & { flip?: boolean }): Footprint[] {
  const notch = defOf(el)?.notch;
  if (!notch) return [{ x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation }];
  const [fx, ny, nw, nh] = notch;
  const nx = el.flip ? 1 - fx - nw : fx;
  // 缺角之外的两块：缺角上方 / 下方的整条，缺角左 / 右的剩余
  const W = el.w;
  const H = el.h;
  const local: { x: number; y: number; w: number; h: number }[] = [];
  const top = ny * H;
  const bottom = (ny + nh) * H;
  if (top > 0.5) local.push({ x: 0, y: 0, w: W, h: top });
  if (H - bottom > 0.5) local.push({ x: 0, y: bottom, w: W, h: H - bottom });
  const left = nx * W;
  const right = (nx + nw) * W;
  if (left > 0.5) local.push({ x: 0, y: top, w: left, h: bottom - top });
  if (W - right > 0.5) local.push({ x: right, y: top, w: W - right, h: bottom - top });
  // 子矩形的中心绕物件中心旋转，尺寸不变
  const a = (el.rotation * Math.PI) / 180;
  const cx = el.x + W / 2;
  const cy = el.y + H / 2;
  return local.map((r) => {
    const lx = r.x + r.w / 2 - W / 2;
    const ly = r.y + r.h / 2 - H / 2;
    const wx = cx + lx * Math.cos(a) - ly * Math.sin(a);
    const wy = cy + lx * Math.sin(a) + ly * Math.cos(a);
    return { x: wx - r.w / 2, y: wy - r.h / 2, w: r.w, h: r.h, rotation: el.rotation };
  });
}
