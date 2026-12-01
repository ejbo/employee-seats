/**
 * 工位的「生活痕迹」：按座位 id 确定性地决定桌上摆什么（绿植、台灯、杯子、相框、书、双屏）以及椅子拉开 / 转动多少，
 * 让一排排工位看起来不像复制出来的。3D（map3d/workstations.tsx）与 2D「渲染」风格（map2d/render-glyphs.tsx）共用，
 * 所以两边看到的是同一张桌子。有人的工位最丰富；空工位干净整齐；预留 / 停用的工位不摆私人物品。
 * 坐标是座位局部坐标（cm，桌面中心为原点，+z = 椅子一侧），rot 是绕竖直轴的弧度（three 的约定）。
 */
import type { ObjectSpec } from "./object-spec";
import type { SeatStyle } from "./types";
import { PLANT_SMALL, seatLayout } from "./object-specs";
import { BOOK_STACK, DESK_LAMP_ON_DESK, MUG_COLORS, mugSpec, NOTEBOOK, PEN_CUP, PHOTO_FRAME, SUCCULENT } from "./prop-specs";

export type DressingKind = "plant" | "succulent" | "photo" | "books" | "lamp" | "pen-cup" | "mug" | "notebook";
export type SeatLook = "occupied" | "free" | "reserved" | "disabled";

export interface DressingItem {
  kind: DressingKind;
  x: number;
  z: number;
  rot: number;
  /** 杯子的颜色 */
  color?: string;
}

export interface SeatDressing {
  /** 双屏显示器（代替单屏），中心 x */
  dual: { x: number } | null;
  /** 椅子相对标准位置的偏移（cm）与转角（弧度） */
  chair: { dx: number; dz: number; rot: number };
  items: DressingItem[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** mulberry32：同一个座位每次得到同一串随机数 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: number, table: [number, T][]): T | null {
  let acc = 0;
  for (const [p, v] of table) {
    acc += p;
    if (r < acc) return v;
  }
  return null;
}

const cache = new Map<string, SeatDressing>();

export function dressSeat(seat: { id: string; style: SeatStyle; w: number; h: number }, look: SeatLook): SeatDressing {
  const key = `${seat.id}:${seat.style}:${seat.w}x${seat.h}:${look}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rand = rng(hash(seat.id));
  const lay = seatLayout(seat.style, seat.w, seat.h);
  const lShape = seat.style === "desk-l" || seat.style === "desk-l-left";
  // 角上的物件朝桌子中间转一点
  const toward = (x: number) => (x < 0 ? 1 : -1);
  const items: DressingItem[] = [];
  const r = Array.from({ length: 8 }, () => rand());
  let dual: SeatDressing["dual"] = null;
  let chair = { dx: 0, dz: -6, rot: (r[7] - 0.5) * 0.1 };

  if (look === "occupied") {
    chair = { dx: (r[5] - 0.5) * 8, dz: -4 + r[6] * 14, rot: (r[7] - 0.5) * 0.7 };
    if (seat.w >= 115 && r[0] < 0.3) dual = { x: lay.deco.dualX };
    const [ax, az] = lay.deco.a;
    const [bx, bz] = lay.deco.b;
    const [cx, cz] = lay.deco.c;
    // 双屏占满后沿（直桌两个后角都放不下）；L 形桌的侧翼角仍然可以放
    const backFree = !dual || lShape;
    if (backFree) {
      const a = pick<DressingKind>(r[1], [
        [0.3, "plant"],
        [0.25, "lamp"],
        [0.12, "books"],
        [0.08, "photo"],
      ]);
      if (a) items.push({ kind: a, x: ax, z: az, rot: a === "lamp" ? toward(ax) * 0.7 : a === "photo" ? toward(ax) * 0.35 : (r[2] - 0.5) * 0.8 });
    }
    if (!dual) {
      const b = pick<DressingKind>(r[3], [
        [0.22, "photo"],
        [0.2, "pen-cup"],
        [0.15, "succulent"],
      ]);
      if (b) items.push({ kind: b, x: bx, z: bz, rot: b === "photo" ? toward(bx) * 0.35 : 0 });
    }
    const c = pick<DressingKind>(r[4], [
      [0.45, "mug"],
      [0.15, "notebook"],
    ]);
    if (c) items.push({ kind: c, x: cx, z: cz, rot: (r[2] - 0.5) * 3, color: MUG_COLORS[Math.floor(r[6] * MUG_COLORS.length)] });
  } else if (look === "free") {
    // 空工位：收拾干净，偶尔留一盆绿植
    if (r[1] < 0.22) items.push({ kind: "plant", x: lay.deco.a[0], z: lay.deco.a[1], rot: r[2] * 3 });
  } else if (look === "reserved") {
    if (r[1] < 0.5) items.push({ kind: "notebook", x: lay.deco.c[0], z: lay.deco.c[1], rot: 0 });
  } else {
    chair = { dx: 0, dz: -8, rot: 0 };
  }
  const out = { dual, chair, items };
  cache.set(key, out);
  if (cache.size > 4000) cache.delete(cache.keys().next().value!);
  return out;
}

/** 装饰物的 3D 规格（按桌面高度建模） */
export function dressingSpec(item: DressingItem): ObjectSpec {
  switch (item.kind) {
    case "plant":
      return PLANT_SMALL;
    case "succulent":
      return SUCCULENT;
    case "photo":
      return PHOTO_FRAME;
    case "books":
      return BOOK_STACK;
    case "lamp":
      return DESK_LAMP_ON_DESK;
    case "pen-cup":
      return PEN_CUP;
    case "mug":
      return mugSpec(item.color ?? MUG_COLORS[0]);
    case "notebook":
      return NOTEBOOK;
  }
}
