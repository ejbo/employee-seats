/**
 * 建筑构件（楼梯 / 电梯）的几何规划，2D 与 3D 渲染共用，纯函数。
 *
 * 来源有两种：
 * - 房间：type = stairs 的房间画梯段；type = elevator 且尺寸像轿厢的房间画电梯（大的算电梯厅，只换地面）。
 * - 物件：物件库里的「电梯」「直跑楼梯」「双跑楼梯」。
 *
 * 统一用局部坐标系 Frame 描述：中心 (cx, cy)，宽 W（局部 x）、深 D（局部 y），rot（度，同 rectTransform 绕中心旋转）。
 * 局部 +y 是「正面」：电梯门所在的一侧 / 楼梯的入口端。局部坐标原点在中心，x ∈ [-W/2, W/2]，y ∈ [-D/2, D/2]。
 */
import type { Bounds } from "./geometry";
import type { DoorEl, FurnitureEl, MapElement, RoomEl } from "./types";
import { largestInscribedRect, polygonBounds, type Pt } from "./rectilinear";
import { resolveDoor } from "./doors";

export interface Frame {
  cx: number;
  cy: number;
  W: number;
  D: number;
  rot: number;
}

/** 踏步深（cm） */
export const TREAD = 28;
/** 层高（cm）：双跑楼梯每跑上升一半 */
export const FLOOR_TO_FLOOR = 300;
const RISER = 17;
/** 房间内的构件离墙中线的距离（半墙厚 + 余量） */
const ROOM_INSET = 8;

export const FIXTURE_TYPE_KEYS = new Set(["elevator", "stairs-straight", "stairs-u"]);
export const isFixtureType = (typeKey: string) => FIXTURE_TYPE_KEYS.has(typeKey);

// ── 楼梯 ────────────────────────────────────────────────────────────────────
export interface StairStep {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 踏面高度（cm） */
  top: number;
  /** 踏步前缘（较低一侧）在局部 y 上的位置 */
  nose: number;
}

export interface StairFlight {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 上行方向：-1 = 朝局部 -y（离开入口），+1 = 朝 +y（折返回入口端） */
  dir: 1 | -1;
  from: number;
  to: number;
  steps: StairStep[];
}

export interface StairPlan {
  flights: StairFlight[];
  /** 休息平台（局部坐标、高度） */
  landings: (Bounds & { top: number })[];
  /** 梯井（双跑之间的缝） */
  well: Bounds | null;
  /** 行进路线（局部坐标，起点 = 入口处第一级） */
  path: Pt[];
}

function buildSteps(x: number, w: number, y0: number, y1: number, dir: 1 | -1, from: number, to: number, count: number): StairStep[] {
  const steps: StairStep[] = [];
  for (let i = 0; i < count; i++) {
    const top = from + ((to - from) * (i + 1)) / (count + 1);
    // dir = -1：第一级在 y1 端（最大 y），往 -y 走越来越高
    const y = dir === -1 ? y1 - (i + 1) * TREAD : y0 + i * TREAD;
    steps.push({ x, y, w, h: TREAD, top, nose: dir === -1 ? y + TREAD : y });
  }
  return steps;
}

/**
 * 在 W × D 的矩形里规划梯段。宽 ≥ 200 做双跑（中间梯井、远端休息平台），否则单跑。
 * entry：入口端留出的楼层平台深度（房间里需要；单独摆放的楼梯物件为 0）。
 */
export function stairPlan(W: number, D: number, opts: { entry?: number; switchback?: boolean } = {}): StairPlan | null {
  if (W < 60 || D < TREAD * 4) return null;
  const switchback = opts.switchback ?? W >= 200;
  const entry = Math.max(0, Math.min(opts.entry ?? 0, D * 0.3));
  if (switchback && W >= 120) {
    const well = Math.min(30, Math.max(10, W * 0.06));
    const fw = (W - well) / 2;
    const far = Math.min(Math.max(fw, 90), D * 0.35);
    const run = D - far - entry;
    const n = Math.floor(run / TREAD);
    if (n >= 3) {
      const yEnd = D / 2 - entry - (run - n * TREAD); // 多余的长度并进入口平台
      const yStart = yEnd - n * TREAD;
      const half = FLOOR_TO_FLOOR / 2;
      const ax = -W / 2;
      const bx = -W / 2 + fw + well;
      const a: StairFlight = { x: ax, y: yStart, w: fw, h: n * TREAD, dir: -1, from: 0, to: half, steps: buildSteps(ax, fw, yStart, yEnd, -1, 0, half, n) };
      const b: StairFlight = { x: bx, y: yStart, w: fw, h: n * TREAD, dir: 1, from: half, to: FLOOR_TO_FLOOR, steps: buildSteps(bx, fw, yStart, yEnd, 1, half, FLOOR_TO_FLOOR, n) };
      const landing = { x: -W / 2, y: -D / 2, w: W, h: yStart + D / 2, top: half };
      const cxA = ax + fw / 2;
      const cxB = bx + fw / 2;
      const midY = (-D / 2 + yStart) / 2;
      return {
        flights: [a, b],
        landings: [landing],
        well: { x: ax + fw, y: yStart, w: well, h: n * TREAD },
        path: [[cxA, yEnd], [cxA, midY], [cxB, midY], [cxB, yEnd]],
      };
    }
  }
  const run = D - entry;
  const n = Math.min(Math.floor(run / TREAD), Math.floor(FLOOR_TO_FLOOR / RISER) - 1);
  if (n < 3) return null;
  const yEnd = D / 2 - entry;
  const yStart = yEnd - n * TREAD;
  const to = Math.min(FLOOR_TO_FLOOR, (n + 1) * RISER);
  const flight: StairFlight = { x: -W / 2, y: yStart, w: W, h: n * TREAD, dir: -1, from: 0, to, steps: buildSteps(-W / 2, W, yStart, yEnd, -1, 0, to, n) };
  return { flights: [flight], landings: [], well: null, path: [[0, yEnd], [0, yStart + TREAD * 0.4]] };
}

// ── 电梯 ────────────────────────────────────────────────────────────────────
export interface ElevatorPlan {
  /** 轿厢（局部坐标） */
  car: Bounds;
  /** 门洞宽（cm），居中在正面 */
  doorW: number;
  /** 门所在的局部 y（正面边） */
  frontY: number;
}

export function elevatorPlan(W: number, D: number): ElevatorPlan {
  const side = Math.min(14, W * 0.08);
  const back = Math.min(14, D * 0.08);
  const front = Math.min(8, D * 0.05);
  const car = { x: -W / 2 + side, y: -D / 2 + back, w: W - side * 2, h: D - back - front };
  const doorW = Math.max(Math.min(110, car.w * 0.62, W - 30), Math.min(70, car.w));
  return { car, doorW, frontY: D / 2 };
}

/** 尺寸像单部电梯（轿厢 / 井道）的房间；更大的电梯房间按电梯厅处理。 */
export function isElevatorCar(room: Pick<RoomEl, "type" | "points">): boolean {
  if (room.type !== "elevator") return false;
  const b = polygonBounds(room.points);
  return Math.max(b.w, b.h) <= 360 && b.w * b.h <= 100_000;
}

// ── 房间 → 局部坐标系 ───────────────────────────────────────────────────────
type Side = "top" | "right" | "bottom" | "left";

/** rot 让局部 +y（正面）朝向给定的一侧。 */
const SIDE_ROT: Record<Side, number> = { bottom: 0, left: 90, top: 180, right: -90 };

function frameFor(r: Bounds, front: Side): Frame {
  const horizontal = front === "left" || front === "right";
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, W: horizontal ? r.h : r.w, D: horizontal ? r.w : r.h, rot: SIDE_ROT[front] };
}

function inset(b: Bounds, d: number): Bounds {
  const dx = Math.min(d, b.w / 4);
  const dy = Math.min(d, b.h / 4);
  return { x: b.x + dx, y: b.y + dy, w: b.w - dx * 2, h: b.h - dy * 2 };
}

/** 门在房间上的中点（锚在该房间边上的门） */
function doorMidpoints(room: RoomEl, elements: MapElement[], byId: (id: string) => MapElement | undefined): Pt[] {
  const out: Pt[] = [];
  for (const el of elements) {
    if (el.kind !== "door" || el.anchor.kind !== "room" || el.anchor.roomId !== room.id) continue;
    const g = resolveDoor(el as DoorEl, byId);
    if (g) out.push([(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2]);
  }
  return out;
}

function nearestSide(p: Pt, r: Bounds, sides: Side[]): Side {
  const dist: Record<Side, number> = { top: Math.abs(p[1] - r.y), bottom: Math.abs(p[1] - (r.y + r.h)), left: Math.abs(p[0] - r.x), right: Math.abs(p[0] - (r.x + r.w)) };
  return sides.reduce((best, s) => (dist[s] < dist[best] ? s : best), sides[0]);
}

/** 每一侧和其他房间贴边的长度（可按房间类型加权） */
function contactBySide(r: Bounds, rooms: RoomEl[], selfId: string, weight: (room: RoomEl) => number = () => 1): Record<Side, number> {
  const tol = 25;
  const out: Record<Side, number> = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const other of rooms) {
    if (other.id === selfId) continue;
    const o = polygonBounds(other.points);
    const k = weight(other);
    const overlapX = Math.max(0, Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x)) * k;
    const overlapY = Math.max(0, Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y)) * k;
    if (Math.abs(o.y + o.h - r.y) <= tol) out.top += overlapX;
    if (Math.abs(o.y - (r.y + r.h)) <= tol) out.bottom += overlapX;
    if (Math.abs(o.x + o.w - r.x) <= tol) out.left += overlapY;
    if (Math.abs(o.x - (r.x + r.w)) <= tol) out.right += overlapY;
  }
  return out;
}

/** 电梯门朝向：电梯厅最优先，其次走廊，其他房间只算一点 */
const elevatorFacing = (room: RoomEl) => (room.type === "elevator" ? 3 : room.type === "corridor" ? 2 : 1);
/** 锚在某一侧的门：强信号，但贴着电梯厅的一侧仍然更可信（导入的门常常放错边） */
const DOOR_SCORE = 150;

export function stairsRoomFrame(room: RoomEl, elements: MapElement[], byId: (id: string) => MapElement | undefined): Frame {
  const r = inset(largestInscribedRect(room.points), ROOM_INSET);
  const vertical = r.h >= r.w;
  const ends: Side[] = vertical ? ["bottom", "top"] : ["left", "right"];
  const doors = doorMidpoints(room, elements, byId);
  let front: Side = ends[0];
  if (doors.length) front = nearestSide(doors[0], r, ends);
  else {
    const contact = contactBySide(r, elements.filter((e): e is RoomEl => e.kind === "room"), room.id);
    if (contact[ends[1]] > contact[ends[0]]) front = ends[1];
  }
  return frameFor(r, front);
}

export function elevatorRoomFrame(room: RoomEl, elements: MapElement[], byId: (id: string) => MapElement | undefined): Frame {
  const r = inset(polygonBounds(room.points), ROOM_INSET);
  const all: Side[] = ["bottom", "top", "left", "right"];
  // 每一侧打分：贴着的非轿厢房间（按类型加权）+ 门
  const rooms = elements.filter((e): e is RoomEl => e.kind === "room" && !isElevatorCar(e));
  const score = contactBySide(r, rooms, room.id, elevatorFacing);
  for (const d of doorMidpoints(room, elements, byId)) score[nearestSide(d, r, all)] += DOOR_SCORE;
  const front = all.reduce((best, s) => (score[s] > score[best] ? s : best), "bottom" as Side);
  return frameFor(r, front);
}

export function objectFrame(el: Pick<FurnitureEl, "x" | "y" | "w" | "h" | "rotation">): Frame {
  return { cx: el.x + el.w / 2, cy: el.y + el.h / 2, W: el.w, D: el.h, rot: el.rotation };
}

// ── 汇总 ────────────────────────────────────────────────────────────────────
export type Fixture =
  | { kind: "stairs"; id: string; source: "room" | "object"; frame: Frame; plan: StairPlan }
  | { kind: "elevator"; id: string; source: "room" | "object"; frame: Frame; plan: ElevatorPlan };

export function fixtureForObject(el: FurnitureEl): Fixture | null {
  const frame = objectFrame(el);
  if (el.typeKey === "elevator") return { kind: "elevator", id: el.id, source: "object", frame, plan: elevatorPlan(frame.W, frame.D) };
  if (el.typeKey === "stairs-straight" || el.typeKey === "stairs-u") {
    const plan = stairPlan(frame.W, frame.D, { switchback: el.typeKey === "stairs-u" });
    return plan ? { kind: "stairs", id: el.id, source: "object", frame, plan } : null;
  }
  return null;
}

export function fixtureForRoom(room: RoomEl, elements: MapElement[], byId: (id: string) => MapElement | undefined): Fixture | null {
  if (room.type === "stairs") {
    const frame = stairsRoomFrame(room, elements, byId);
    const plan = stairPlan(frame.W, frame.D, { entry: Math.min(150, Math.max(60, frame.D * 0.15)) });
    return plan ? { kind: "stairs", id: room.id, source: "room", frame, plan } : null;
  }
  if (isElevatorCar(room)) {
    const frame = elevatorRoomFrame(room, elements, byId);
    return { kind: "elevator", id: room.id, source: "room", frame, plan: elevatorPlan(frame.W, frame.D) };
  }
  return null;
}

/** 楼层上所有楼梯 / 电梯（房间派生 + 物件）。 */
export function collectFixtures(elements: MapElement[]): Fixture[] {
  const byIdMap = new Map(elements.map((e) => [e.id, e]));
  const byId = (id: string) => byIdMap.get(id);
  const out: Fixture[] = [];
  for (const el of elements) {
    const f = el.kind === "room" ? fixtureForRoom(el, elements, byId) : el.kind === "furniture" && isFixtureType(el.typeKey) ? fixtureForObject(el) : null;
    if (f) out.push(f);
  }
  return out;
}

/** 局部 → 世界（cm，y 向下） */
export function toWorld(f: Frame, x: number, y: number): Pt {
  const a = (f.rot * Math.PI) / 180;
  return [f.cx + x * Math.cos(a) - y * Math.sin(a), f.cy + x * Math.sin(a) + y * Math.cos(a)];
}

/** 每部电梯的动画相位（秒），让一排电梯不同步开门 */
export function fixturePhase(id: string, period: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 * period;
}

/** 电梯门开合曲线：周期内 0 = 关、1 = 全开 */
export function doorOpenAt(t: number, period: number): number {
  const u = (((t % period) + period) % period) / period;
  const ease = (x: number) => x * x * (3 - 2 * x);
  if (u < 0.5) return 0;
  if (u < 0.58) return ease((u - 0.5) / 0.08);
  if (u < 0.84) return 1;
  if (u < 0.92) return 1 - ease((u - 0.84) / 0.08);
  return 0;
}
