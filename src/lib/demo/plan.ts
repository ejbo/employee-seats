/**
 * 示例楼层的搭建器：用「房间 / 门 / 物件 / 工位组 / 区域」这些小积木拼出一层，而不是手写大段 JSON。
 * 所有坐标都是楼体局部坐标（cm，y 向下），搭建器统一加上画布边距；id 全部确定性生成。
 * 纯函数模块：种子脚本、服务端路由、测试都能直接引用（不依赖数据库 / server-only）。
 */
import type { DecorElement, DoorEl, FloorDecor, FloorStyle, FurnitureEl, LabelEl, RoomEl, RoomType, SeatStatus, SeatStyle, WallEl } from "../map/types";
import { CATALOG_BY_KEY, SEAT_PRESET_BY_STYLE } from "../map/catalog";
import { roomEdges, type Pt } from "../map/rectilinear";
import { rotatedRectBounds, type Bounds } from "../map/geometry";

/** 画布四周留白（cm） */
export const CANVAS_MARGIN = 200;
/** 外墙厚度（房间派生墙是 12cm） */
export const EXTERIOR_WALL = 24;
/** 工位椅子一侧需要的净空（椅子 + 桌下 L 翼，见 map3d/workstations.tsx） */
export const CHAIR_CLEARANCE = 60;

export interface PlanSeat {
  id: string;
  code: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  style: SeatStyle;
  status: SeatStatus;
  note: string;
  zoneId: string | null;
  /** 不在区域里的座位（经理室 / 前台）用它决定坐哪个部门的人；不写库 */
  dept?: string;
  /** 指定职位（如「研发总监」「前台」）；不写库 */
  title?: string;
}

export interface PlanZone {
  id: string;
  name: string;
  /** 部门名（写库时换成部门 id） */
  department: string;
  geometry: { type: "rect"; x: number; y: number; w: number; h: number };
  sortOrder: number;
}

export interface DemoFloor {
  key: string;
  name: string;
  width: number;
  height: number;
  gridSize: number;
  decor: FloorDecor;
  seats: PlanSeat[];
  zones: PlanZone[];
  /** 连通性检查的起点房间（电梯厅 / 大堂） */
  entryRoomId: string;
}

export type Facing = "n" | "s" | "e" | "w";

/** 物件「正面」朝向 → rotation。约定：rotation 0 时正面朝 +y（图上朝下）。 */
export function facingRotation(f: Facing): number {
  return f === "s" ? 0 : f === "n" ? 180 : f === "w" ? 90 : 270;
}

/** 工位「人脸」朝向 → rotation：rotation 0 时显示器在 -y、椅子在 +y，即人朝北。 */
export function deskRotation(personFaces: Facing): number {
  return personFaces === "n" ? 0 : personFaces === "s" ? 180 : personFaces === "e" ? 90 : 270;
}

export function rect(x: number, y: number, w: number, h: number): Pt[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

/**
 * 直角多边形：从 (x, y) 出发，依次给出交替的水平 / 垂直位移（第一步水平），最后一条边自动闭合。
 * 例：L 形 `poly(0, 0, [600, 300, -200, 300, -400])`。顺时针（屏幕坐标）由调用方保证。
 */
export function poly(x: number, y: number, moves: number[]): Pt[] {
  const pts: Pt[] = [[x, y]];
  let cx = x;
  let cy = y;
  moves.forEach((d, i) => {
    if (i % 2 === 0) cx += d;
    else cy += d;
    pts.push([cx, cy]);
  });
  if (cx !== x && cy !== y) throw new Error(`poly: the closing edge is neither horizontal nor vertical (${cx},${cy} → ${x},${y})`);
  return pts;
}

export interface SeatOpts {
  style?: SeatStyle;
  w?: number;
  h?: number;
  zone?: string | null;
  status?: SeatStatus;
  note?: string;
}

export interface PodOpts extends SeatOpts {
  /** 每侧桌数 */
  n: number;
  /** 「h」= 桌子沿 x 排、人朝南北；「v」= 沿 y 排、人朝东西 */
  dir?: "h" | "v";
  /** 只要一侧（贴墙 / 单排），给出人朝向 */
  single?: Facing;
}

export class FloorPlan {
  readonly elements: DecorElement[] = [];
  readonly seats: PlanSeat[] = [];
  readonly zones: PlanZone[] = [];
  private seq = new Map<string, number>();
  private seatSeq = 0;
  entryRoomId = "";

  constructor(
    readonly key: string,
    readonly name: string,
    /** 楼体外廓尺寸（cm） */
    readonly bw: number,
    readonly bh: number,
  ) {}

  get ox(): number {
    return CANVAS_MARGIN;
  }
  get oy(): number {
    return CANVAS_MARGIN;
  }

  private nextId(prefix: string): string {
    const n = (this.seq.get(prefix) ?? 0) + 1;
    this.seq.set(prefix, n);
    return `${prefix}-${n}`;
  }

  private w(p: Pt): Pt {
    return [p[0] + this.ox, p[1] + this.oy];
  }

  /** 外墙（独立墙，闭合折线）。 */
  exterior(points: Pt[]): WallEl {
    const pts = points.map((p) => this.w(p));
    const wall: WallEl = { kind: "wall", id: "wall-exterior", points: [...pts, pts[0]], thickness: EXTERIOR_WALL };
    this.elements.push(wall);
    return wall;
  }

  room(name: string, type: RoomType, points: Pt[], opts: { floorStyle?: FloorStyle; wallHeight?: number } = {}): RoomEl {
    const room: RoomEl = {
      kind: "room",
      id: this.nextId(`room-${type}`),
      name,
      type,
      points: points.map((p) => this.w(p)),
      floorStyle: opts.floorStyle ?? null,
      wallHeight: opts.wallHeight ?? null,
    };
    this.elements.push(room);
    return room;
  }

  /**
   * 在房间边上开门：`at` 是门洞中心（局部坐标，必须落在该房间的某条边上）。
   * 默认朝房间内开、铰链靠近较近的墙角。
   */
  door(room: RoomEl, at: Pt, opts: { w?: number; swing?: "in" | "out"; hinge?: "start" | "end" } = {}): DoorEl {
    const p = this.w(at);
    const w = opts.w ?? 90;
    const edge = roomEdges(room.points).find((e) => {
      if (e.horizontal) return Math.abs(p[1] - e.a[1]) < 0.5 && p[0] >= Math.min(e.a[0], e.b[0]) && p[0] <= Math.max(e.a[0], e.b[0]);
      return Math.abs(p[0] - e.a[0]) < 0.5 && p[1] >= Math.min(e.a[1], e.b[1]) && p[1] <= Math.max(e.a[1], e.b[1]);
    });
    if (!edge) throw new Error(`[${this.key}] door ${at.join(",")} is not on an edge of room "${room.name}"`);
    const along = Math.hypot(p[0] - edge.a[0], p[1] - edge.a[1]);
    const offset = Math.round(along - w / 2);
    const distStart = offset;
    const distEnd = edge.length - offset - w;
    const hinge = opts.hinge ?? (distStart <= distEnd ? "start" : "end");
    const door: DoorEl = { kind: "door", id: this.nextId("door"), anchor: { kind: "room", roomId: room.id, edgeIndex: edge.index }, offset, w, swing: opts.swing ?? "in", hinge };
    this.elements.push(door);
    return door;
  }

  /** 放一个物件：(cx, cy) 是中心点；尺寸默认取物件库。 */
  item(typeKey: string, cx: number, cy: number, opts: { face?: Facing; rotation?: number; w?: number; h?: number; name?: string; flip?: boolean } = {}): FurnitureEl {
    const def = CATALOG_BY_KEY[typeKey];
    if (!def) throw new Error(`unknown object type ${typeKey}`);
    const w = opts.w ?? def.w;
    const h = opts.h ?? def.d;
    const [x, y] = this.w([Math.round(cx - w / 2), Math.round(cy - h / 2)]);
    const el: FurnitureEl = {
      kind: "furniture",
      id: this.nextId(`f-${typeKey}`),
      x,
      y,
      rotation: opts.rotation ?? facingRotation(opts.face ?? "s"),
      typeKey,
      typeId: null,
      w,
      h,
      name: opts.name ?? "",
      flip: opts.flip ?? false,
    };
    this.elements.push(el);
    return el;
  }

  label(text: string, x: number, y: number, fontSize = 40): LabelEl {
    const [wx, wy] = this.w([x, y]);
    const el: LabelEl = { kind: "label", id: this.nextId("label"), x: wx, y: wy, rotation: 0, text, fontSize, color: null };
    this.elements.push(el);
    return el;
  }

  /** 单个工位：(cx, cy) 是桌面中心，faces = 人坐着朝向（显示器一侧）。 */
  seat(cx: number, cy: number, faces: Facing, opts: SeatOpts = {}): PlanSeat {
    const style = opts.style ?? "desk-basic";
    const preset = SEAT_PRESET_BY_STYLE[style];
    const w = opts.w ?? preset.w;
    const h = opts.h ?? preset.h;
    const [x, y] = this.w([Math.round(cx - w / 2), Math.round(cy - h / 2)]);
    const seat: PlanSeat = {
      id: `${this.key}-seat-${++this.seatSeq}`,
      code: "",
      x,
      y,
      w,
      h,
      rotation: deskRotation(faces),
      style,
      status: opts.status ?? "ACTIVE",
      note: opts.note ?? "",
      zoneId: opts.zone ?? null,
    };
    this.seats.push(seat);
    return seat;
  }

  /**
   * 工位组：两排面对面（中线是显示器），或单排。返回座位（按行、从左到右 / 从上到下）。
   * (x, y) 是桌面块的左上角（不含椅子净空）。
   */
  pod(x: number, y: number, opts: PodOpts): PlanSeat[] {
    const style = opts.style ?? "desk-basic";
    const preset = SEAT_PRESET_BY_STYLE[style];
    const dw = opts.w ?? preset.w;
    const dd = opts.h ?? preset.h;
    const dir = opts.dir ?? "h";
    const out: PlanSeat[] = [];
    const sides: Facing[] = opts.single ? [opts.single] : dir === "h" ? ["s", "n"] : ["e", "w"];
    sides.forEach((faces, si) => {
      for (let i = 0; i < opts.n; i++) {
        // 面对面：上排人朝南（显示器在下沿），下排人朝北
        const cx = dir === "h" ? x + i * dw + dw / 2 : x + si * dd + dd / 2;
        const cy = dir === "h" ? y + si * dd + dd / 2 : y + i * dw + dw / 2;
        let style2 = style;
        // L 形桌成对镜像，翼朝外
        if (style === "desk-l" && i % 2 === 1) style2 = "desk-l-left";
        out.push(this.seat(cx, cy, faces, { ...opts, style: style2, w: dw, h: dd }));
      }
    });
    return out;
  }

  /** 部门区域：包住给定座位（含椅子净空）再外扩 pad。 */
  zoneAround(name: string, department: string, seats: PlanSeat[], pad = 40): PlanZone {
    const b = seatsBounds(seats);
    return this.zoneRect(name, department, b.x - this.ox - pad, b.y - this.oy - pad, b.w + pad * 2, b.h + pad * 2, seats);
  }

  /** 部门区域（局部坐标矩形），并把 seats 归到这个区域。 */
  zoneRect(name: string, department: string, x: number, y: number, w: number, h: number, seats: PlanSeat[] = []): PlanZone {
    const zone: PlanZone = {
      id: `${this.key}-zone-${this.zones.length + 1}`,
      name,
      department,
      geometry: { type: "rect", x: Math.round(x + this.ox), y: Math.round(y + this.oy), w: Math.round(w), h: Math.round(h) },
      sortOrder: this.zones.length,
    };
    this.zones.push(zone);
    for (const s of seats) s.zoneId = zone.id;
    return zone;
  }

  /** 把某个编号的座位设为预留 / 停用。 */
  mark(code: string, status: SeatStatus, note: string): void {
    const s = this.seats.find((x) => x.code === code);
    if (!s) throw new Error(`[${this.key}] no seat ${code}`);
    s.status = status;
    s.note = note;
  }

  /** 按区域依次编号：前缀 + 两位序号，行优先（同一行从左到右）。 */
  number(seats: PlanSeat[], prefix: string, start = 1): void {
    const rows = clusterRowsOf(seats);
    let n = start;
    for (const row of rows) for (const s of row) s.code = `${prefix}${String(n++).padStart(2, "0")}`;
  }

  build(): DemoFloor {
    const width = this.bw + CANVAS_MARGIN * 2;
    const height = this.bh + CANVAS_MARGIN * 2;
    return {
      key: this.key,
      name: this.name,
      width,
      height,
      gridSize: 20,
      decor: { schemaVersion: 2, background: null, elements: this.elements },
      seats: this.seats,
      zones: this.zones,
      entryRoomId: this.entryRoomId,
    };
  }
}

/** 座位的包围盒（含椅子一侧净空）。 */
export function seatFootprint(s: Pick<PlanSeat, "x" | "y" | "w" | "h" | "rotation">): Bounds {
  // 在座位局部坐标里，椅子在 +y 一侧：把矩形向 +y 延长 CHAIR_CLEARANCE，再绕原中心旋转
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const ext = { x: -s.w / 2, y: -s.h / 2, w: s.w, h: s.h + CHAIR_CLEARANCE };
  const lcx = ext.x + ext.w / 2;
  const lcy = ext.y + ext.h / 2;
  const a = (s.rotation * Math.PI) / 180;
  const wcx = cx + lcx * Math.cos(a) - lcy * Math.sin(a);
  const wcy = cy + lcx * Math.sin(a) + lcy * Math.cos(a);
  return rotatedRectBounds(wcx - ext.w / 2, wcy - ext.h / 2, ext.w, ext.h, s.rotation);
}

/** 椅子净空区（不含桌面）。 */
export function chairZone(s: Pick<PlanSeat, "x" | "y" | "w" | "h" | "rotation">): Bounds {
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const lcx = 0;
  const lcy = s.h / 2 + CHAIR_CLEARANCE / 2;
  const a = (s.rotation * Math.PI) / 180;
  const wcx = cx + lcx * Math.cos(a) - lcy * Math.sin(a);
  const wcy = cy + lcx * Math.sin(a) + lcy * Math.cos(a);
  return rotatedRectBounds(wcx - s.w / 2, wcy - CHAIR_CLEARANCE / 2, s.w, CHAIR_CLEARANCE, s.rotation);
}

export function seatsBounds(seats: PlanSeat[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of seats) {
    const b = seatFootprint(s);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function clusterRowsOf(seats: PlanSeat[]): PlanSeat[][] {
  const sorted = [...seats].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x);
  const rows: PlanSeat[][] = [];
  let key = -Infinity;
  for (const s of sorted) {
    const cy = s.y + s.h / 2;
    const last = rows[rows.length - 1];
    if (last && Math.abs(cy - key) <= 20) last.push(s);
    else {
      rows.push([s]);
      key = cy;
    }
  }
  for (const r of rows) r.sort((a, b) => a.x - b.x);
  return rows;
}
