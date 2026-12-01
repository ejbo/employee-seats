/**
 * 常见房间的陈设：会议室、董事会议室、前台大堂、茶水间、休息区、储物间、卫生间、经理室、培训室、核心筒。
 * 只用物件库里的内置物件；坐标是楼体局部坐标（与 FloorPlan 一致）。
 */
import type { RoomEl } from "../map/types";
import { facingRotation, rect, type Facing, type FloorPlan, type PlanSeat } from "./plan";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 物件离墙（房间边线）的距离：外墙半厚 12cm + 2cm 缝 */
export const WALL_GAP = 14;
const CHAIR = 55;

/**
 * 办公椅：物件库约定 rotation 0 时正面朝 +y（与 3D 椅子一致），人朝哪边椅子就朝哪边。
 */
export function chairRotation(personFaces: Facing): number {
  return facingRotation(personFaces);
}

function chair(f: FloorPlan, cx: number, cy: number, personFaces: Facing): void {
  f.item("chair", cx, cy, { rotation: chairRotation(personFaces) });
}

/** 矩形会议桌 + 四周的椅子。horizontal = 桌子长边沿 x。 */
export function tableWithChairs(f: FloorPlan, cx: number, cy: number, opts: { tables: ("meeting-table-6" | "meeting-table-8")[]; horizontal: boolean; ends?: boolean }): Box {
  const len = opts.tables.reduce((s, t) => s + (t === "meeting-table-8" ? 300 : 240), 0);
  const depth = 120;
  let cursor = -len / 2;
  for (const t of opts.tables) {
    const tl = t === "meeting-table-8" ? 300 : 240;
    const mid = cursor + tl / 2;
    if (opts.horizontal) f.item(t, cx + mid, cy, { face: "s" });
    else f.item(t, cx, cy + mid, { rotation: 90 });
    cursor += tl;
  }
  const perSide = Math.max(2, Math.floor(len / 85));
  const step = len / perSide;
  const off = depth / 2 + CHAIR / 2 + 6;
  for (let i = 0; i < perSide; i++) {
    const along = -len / 2 + step * (i + 0.5);
    if (opts.horizontal) {
      chair(f, cx + along, cy - off, "s");
      chair(f, cx + along, cy + off, "n");
    } else {
      chair(f, cx - off, cy + along, "e");
      chair(f, cx + off, cy + along, "w");
    }
  }
  if (opts.ends !== false) {
    const endOff = len / 2 + CHAIR / 2 + 6;
    if (opts.horizontal) {
      chair(f, cx - endOff, cy, "e");
      chair(f, cx + endOff, cy, "w");
    } else {
      chair(f, cx, cy - endOff, "s");
      chair(f, cx, cy + endOff, "n");
    }
  }
  const reach = depth / 2 + CHAIR + 6;
  const endReach = opts.ends !== false ? len / 2 + CHAIR + 6 : len / 2;
  return opts.horizontal ? { x: cx - endReach, y: cy - reach, w: endReach * 2, h: reach * 2 } : { x: cx - reach, y: cy - endReach, w: reach * 2, h: endReach * 2 };
}

/** 圆桌 + 4 把椅子 */
export function roundTable(f: FloorPlan, cx: number, cy: number, chairs: Facing[] = ["n", "s", "e", "w"]): void {
  f.item("round-table-4", cx, cy);
  const off = 60 + CHAIR / 2 + 6;
  for (const side of chairs) {
    if (side === "n") chair(f, cx, cy - off, "s");
    if (side === "s") chair(f, cx, cy + off, "n");
    if (side === "w") chair(f, cx - off, cy, "e");
    if (side === "e") chair(f, cx + off, cy, "w");
  }
}

/** 沿某面墙放一个物件（正面朝房间内）。t = 沿墙位置（0..1）。 */
export function onWall(f: FloorPlan, b: Box, wall: Facing, t: number, typeKey: string, opts: { w?: number; h?: number; name?: string; gap?: number; at?: number } = {}): void {
  const def = { w: opts.w, h: opts.h };
  const sizes: Record<string, [number, number]> = {
    "tv-screen": [160, 10],
    whiteboard: [180, 10],
    bookshelf: [120, 35],
    cabinet: [90, 45],
    locker: [40, 50],
    printer: [60, 60],
    fridge: [60, 65],
    "water-dispenser": [35, 35],
    "reception-counter": [240, 80],
    "sofa-2": [160, 85],
    "sofa-3": [220, 85],
    armchair: [85, 85],
    plant: [50, 50],
    partition: [120, 5],
    "phone-booth": [110, 110],
    "desk-straight": [120, 60],
    "coffee-table": [100, 60],
  };
  const [dw, dd] = sizes[typeKey] ?? [100, 50];
  const w = def.w ?? dw;
  const d = def.h ?? dd;
  const gap = opts.gap ?? WALL_GAP;
  const face: Facing = wall === "n" ? "s" : wall === "s" ? "n" : wall === "w" ? "e" : "w";
  let cx: number;
  let cy: number;
  if (wall === "n" || wall === "s") {
    cx = opts.at !== undefined ? b.x + opts.at : b.x + w / 2 + gap + (b.w - w - gap * 2) * t;
    cy = wall === "n" ? b.y + gap + d / 2 : b.y + b.h - gap - d / 2;
  } else {
    cy = opts.at !== undefined ? b.y + opts.at : b.y + w / 2 + gap + (b.h - w - gap * 2) * t;
    cx = wall === "w" ? b.x + gap + d / 2 : b.x + b.w - gap - d / 2;
  }
  // 竖墙上的物件旋转 90°：w 仍是物件自身宽度，包围盒由旋转得到
  f.item(typeKey, cx, cy, { face, w, h: d, name: opts.name });
}

/** 墙角绿植：corner = "nw" | "ne" | "sw" | "se" */
export function cornerPlant(f: FloorPlan, b: Box, corner: "nw" | "ne" | "sw" | "se", inset = 40): void {
  const x = corner.includes("w") ? b.x + inset : b.x + b.w - inset;
  const y = corner.includes("n") ? b.y + inset : b.y + b.h - inset;
  // 尺寸写死：示例数据不跟着物件库默认尺寸变（否则靠墙的绿植会压到墙）
  f.item("plant", x, y, { w: 50, h: 50 });
}

// ── 房间 + 陈设 ─────────────────────────────────────────────────────────────

/** 会议室：按容量放桌椅，电视在短墙，白板在长墙（避开门所在的墙）。 */
export function meetingRoom(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number; w?: number }, capacity: 4 | 6 | 8 | 12 | 16, opts: { floorStyle?: "wood" | "carpet"; plants?: ("nw" | "ne" | "sw" | "se")[] } = {}): RoomEl {
  const room = f.room(name, "meeting", rect(b.x, b.y, b.w, b.h), { floorStyle: opts.floorStyle });
  doorOn(f, room, b, door.wall, door.at, door.w ?? 90);
  const horizontal = b.w >= b.h;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  if (capacity === 4) roundTable(f, cx, cy);
  else if (capacity === 6) tableWithChairs(f, cx, cy, { tables: ["meeting-table-6"], horizontal, ends: true });
  else if (capacity === 8) tableWithChairs(f, cx, cy, { tables: ["meeting-table-8"], horizontal, ends: true });
  else if (capacity === 12) tableWithChairs(f, cx, cy, { tables: ["meeting-table-8", "meeting-table-8"], horizontal, ends: true });
  else tableWithChairs(f, cx, cy, { tables: ["meeting-table-8", "meeting-table-8", "meeting-table-6"], horizontal, ends: true });
  // 电视：在远离门的那面短墙
  const shortWalls: Facing[] = horizontal ? ["w", "e"] : ["n", "s"];
  const longWalls: Facing[] = horizontal ? ["n", "s"] : ["w", "e"];
  const tvWall = shortWalls.find((w) => w !== door.wall && w !== opposite(door.wall)) ?? shortWalls.find((w) => w !== door.wall)!;
  onWall(f, b, tvWall === door.wall ? opposite(tvWall) : tvWall, 0.5, "tv-screen", { w: capacity >= 12 ? 200 : 160 });
  const wbWall = longWalls.find((w) => w !== door.wall);
  if (wbWall && capacity >= 6) onWall(f, b, wbWall, 0.5, "whiteboard");
  for (const c of opts.plants ?? []) cornerPlant(f, b, c);
  return room;
}

export function opposite(w: Facing): Facing {
  return w === "n" ? "s" : w === "s" ? "n" : w === "e" ? "w" : "e";
}

/** 在矩形房间的某面墙上开门；at = 门中心沿墙的位置（cm，自该墙的左 / 上端点量）。 */
export function doorOn(f: FloorPlan, room: RoomEl, b: Box, wall: Facing, at: number, w = 90, swing: "in" | "out" = "in") {
  const p: [number, number] = wall === "n" ? [b.x + at, b.y] : wall === "s" ? [b.x + at, b.y + b.h] : wall === "w" ? [b.x, b.y + at] : [b.x + b.w, b.y + at];
  return f.door(room, p, { w, swing });
}

/** 小电话间：单人沙发 + 边几。 */
export function phoneRoom(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number }): RoomEl {
  const room = f.room(name, "meeting", rect(b.x, b.y, b.w, b.h), { floorStyle: "carpet" });
  doorOn(f, room, b, door.wall, door.at, 80);
  const far = opposite(door.wall);
  onWall(f, b, far, 0.5, "armchair");
  return room;
}

/** 储物间：沿两面墙放柜子。 */
export function storageRoom(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number }, kind: "storage" | "it" = "storage"): RoomEl {
  const room = f.room(name, "storage", rect(b.x, b.y, b.w, b.h));
  doorOn(f, room, b, door.wall, door.at, 90);
  const far = opposite(door.wall);
  const along = far === "n" || far === "s" ? b.w : b.h;
  const unit = kind === "it" ? 60 : 90;
  const n = Math.max(1, Math.floor((along - 2 * WALL_GAP - 20) / (unit + 4)));
  for (let i = 0; i < n; i++) onWall(f, b, far, n === 1 ? 0.5 : i / (n - 1), "cabinet", { w: unit, h: kind === "it" ? 100 : 45, name: kind === "it" ? "机柜" : "" });
  return room;
}

/** 卫生间：靠里墙一排隔断（隔间）。 */
export function restroom(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number }): RoomEl {
  const room = f.room(name, "restroom", rect(b.x, b.y, b.w, b.h));
  doorOn(f, room, b, door.wall, door.at, 90);
  const far = opposite(door.wall);
  const vertical = far === "e" || far === "w";
  const along = vertical ? b.h : b.w;
  const stall = 100;
  const n = Math.min(4, Math.floor((along - 40) / stall));
  const depth = 140;
  for (let i = 1; i < n; i++) {
    const pos = (along - n * stall) / 2 + i * stall;
    if (vertical) {
      const x = far === "e" ? b.x + b.w - WALL_GAP - depth / 2 : b.x + WALL_GAP + depth / 2;
      f.item("partition", x, b.y + pos, { w: depth, h: 5, face: "s" });
    } else {
      const y = far === "s" ? b.y + b.h - WALL_GAP - depth / 2 : b.y + WALL_GAP + depth / 2;
      f.item("partition", b.x + pos, y, { w: depth, h: 5, rotation: 90 });
    }
  }
  return room;
}

/** 茶水间：吧台 + 冰箱 + 饮水机沿一面墙，中间几张圆桌。 */
export function pantry(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number; w?: number }, counterWall: Facing, tables: [number, number][], opts: { sofaWall?: Facing; plants?: ("nw" | "ne" | "sw" | "se")[] } = {}): RoomEl {
  const room = f.room(name, "pantry", rect(b.x, b.y, b.w, b.h), { floorStyle: "tile" });
  doorOn(f, room, b, door.wall, door.at, door.w ?? 120);
  // 茶水台、冰箱、饮水机、垃圾桶沿墙依次排开（从墙的左 / 上端起）
  const len = counterWall === "n" || counterWall === "s" ? b.w : b.h;
  const counter = Math.min(240, len - 2 * WALL_GAP - 175);
  let at = WALL_GAP + 20;
  onWall(f, b, counterWall, 0, "kitchen-counter", { w: counter, h: 60, at: at + counter / 2 });
  at += counter + 12;
  onWall(f, b, counterWall, 0, "fridge", { at: at + 30 });
  at += 60 + 12;
  onWall(f, b, counterWall, 0, "water-dispenser", { at: at + 18 });
  at += 35 + 10;
  onWall(f, b, counterWall, 0, "trash-bin", { w: 30, h: 30, at: at + 15 });
  for (const [x, y] of tables) roundTable(f, b.x + x, b.y + y);
  if (opts.sofaWall) onWall(f, b, opts.sofaWall, 0.5, "sofa-3");
  for (const c of opts.plants ?? []) cornerPlant(f, b, c);
  return room;
}

/** 休息区：地毯 + 沙发组 + 茶几 + 落地灯。 */
export function loungeSet(f: FloorPlan, cx: number, cy: number, face: Facing = "s"): void {
  // 沙发靠背一侧在 face 的反方向；单人沙发在两侧
  const back = opposite(face);
  if (face === "s" || face === "n") {
    const sy = back === "n" ? cy - 95 : cy + 95;
    f.item("rug", cx, cy + (sy - cy) / 3, { w: 280, h: 200 });
    f.item("sofa-3", cx, sy, { face });
    f.item("coffee-table", cx, cy);
    f.item("armchair", cx - 150, cy, { face: "e" });
    f.item("armchair", cx + 150, cy, { face: "w" });
    f.item("floor-lamp", cx + 150, sy);
  } else {
    const sx = back === "w" ? cx - 95 : cx + 95;
    f.item("rug", cx + (sx - cx) / 3, cy, { w: 200, h: 280 });
    f.item("sofa-3", sx, cy, { face });
    f.item("coffee-table", cx, cy, { rotation: 90 });
    f.item("armchair", cx, cy - 150, { face: "s" });
    f.item("armchair", cx, cy + 150, { face: "n" });
    f.item("floor-lamp", sx, cy + 150);
  }
}

/** 经理室：L 形工位（作为座位，可分配）+ 书架 + 会客椅。返回该座位。 */
export function execOffice(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number }, opts: { zone?: string | null; deskFaces?: Facing; bookshelf?: Facing } = {}): { room: RoomEl; seat: PlanSeat } {
  const room = f.room(name, "office", rect(b.x, b.y, b.w, b.h), { floorStyle: "wood" });
  doorOn(f, room, b, door.wall, door.at, 90);
  const faces = opts.deskFaces ?? door.wall;
  // 桌子放在门对面那半间，人朝门
  const far = opposite(faces);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  // 椅子在桌子与远端墙（书架）之间：墙缝 + 书架 35 + 椅子净空 60 + 半个桌深 60
  const back = WALL_GAP + 35 + 60 + 6 + 60;
  let sx = cx;
  let sy = cy;
  if (far === "n") sy = b.y + back;
  if (far === "s") sy = b.y + b.h - back;
  if (far === "w") sx = b.x + back;
  if (far === "e") sx = b.x + b.w - back;
  const seat = f.seat(sx, sy, faces, { style: "desk-l", zone: opts.zone ?? null });
  onWall(f, b, opts.bookshelf ?? far, 0.5, "bookshelf");
  // 桌前两把访客椅
  const guest = 60 + 40;
  if (faces === "s" || faces === "n") {
    const gy = faces === "s" ? sy + guest : sy - guest;
    chair(f, sx - 40, gy, opposite(faces));
    chair(f, sx + 40, gy, opposite(faces));
  } else {
    const gx = faces === "e" ? sx + guest : sx - guest;
    chair(f, gx, sy - 40, opposite(faces));
    chair(f, gx, sy + 40, opposite(faces));
  }
  return { room, seat };
}

/** 培训室：多排长桌 + 椅子，朝向大屏。 */
export function trainingRoom(f: FloorPlan, name: string, b: Box, door: { wall: Facing; at: number }, screenWall: Facing, rows: number, perRow: number): RoomEl {
  const room = f.room(name, "meeting", rect(b.x, b.y, b.w, b.h), { floorStyle: "carpet" });
  doorOn(f, room, b, door.wall, door.at, 160);
  onWall(f, b, screenWall, 0.5, "projector-screen", { w: 240, h: 12 });
  onWall(f, b, screenWall, 0.12, "whiteboard");
  const faces = screenWall;
  const horizontalRows = faces === "n" || faces === "s";
  const deskW = 120;
  const pitch = 170;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < perRow; c++) {
      const along = (c - (perRow - 1) / 2) * (deskW + 10);
      if (horizontalRows) {
        const cx = b.x + b.w / 2 + along;
        const cy = faces === "n" ? b.y + 200 + r * pitch : b.y + b.h - 200 - r * pitch;
        f.item("desk-straight", cx, cy, { face: faces === "n" ? "s" : "n" });
        chair(f, cx, faces === "n" ? cy + 62 : cy - 62, faces);
      } else {
        const cy = b.y + b.h / 2 + along;
        const cx = faces === "w" ? b.x + 200 + r * pitch : b.x + b.w - 200 - r * pitch;
        f.item("desk-straight", cx, cy, { face: faces === "w" ? "e" : "w" });
        chair(f, faces === "w" ? cx + 62 : cx - 62, cy, faces);
      }
    }
  }
  return room;
}

/**
 * 塔楼核心筒（800 × 1250）：西侧 4 部电梯 + 弱电间，中间南北向电梯厅，东侧楼梯 + 男 / 女卫生间。
 * 电梯厅南端开口由调用方在相邻房间上开门。
 */
export function towerCore(f: FloorPlan, x: number, y: number): { hall: RoomEl; hallBox: Box } {
  const hallBox: Box = { x: x + 250, y, w: 300, h: 1250 };
  const hall = f.room("电梯厅", "corridor", rect(hallBox.x, hallBox.y, hallBox.w, hallBox.h), { floorStyle: "tile" });
  for (let i = 0; i < 4; i++) f.room(`电梯 ${i + 1}`, "elevator", rect(x, y + i * 230, 250, 230));
  storageRoom(f, "弱电间", { x, y: y + 920, w: 250, h: 330 }, { wall: "e", at: 165 }, "it");
  const stairs = f.room("楼梯间", "stairs", rect(x + 550, y, 250, 450));
  f.door(stairs, [x + 550, y + 330], { w: 90 });
  restroom(f, "男卫生间", { x: x + 550, y: y + 450, w: 250, h: 400 }, { wall: "w", at: 300 });
  restroom(f, "女卫生间", { x: x + 550, y: y + 850, w: 250, h: 400 }, { wall: "w", at: 300 });
  return { hall, hallBox };
}
