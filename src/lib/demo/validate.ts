/* i18n-exempt-file: developer checks of the bundled sample floors (test diagnostics, never shown in the app) */
/**
 * 示例楼层的自检：应用自身的校验（decor v2 schema、座位 / 区域输入 schema、直角多边形、房间不重叠）
 * 加上「看起来合理」的约束（门在边内、门扇不撞东西、座位 / 物件不重叠也不穿墙、椅子有空间、房间都走得到）。
 * 返回问题列表；空数组 = 通过。测试与加载器共用。
 */
import { floorDecorSchema, seatInputSchema, zoneInputSchema } from "../map/schema";
import { isClockwise, isRectilinear, normalizeRectilinear, pointInPolygon, polygonArea, polygonBounds, polygonCentroid, roomEdges, roomsOverlap, type Pt } from "../map/rectilinear";
import { resolveDoor, type DoorGeom } from "../map/doors";
import { boundsIntersect, rotatedRectBounds, type Bounds } from "../map/geometry";
import { textWidth } from "../map/room-labels";
import { normalizeSeatCode } from "../employee-key";
import type { MapElement, RoomEl } from "../map/types";
import { blocksPassage, mayOverlap, mountOf, solidRects, surfaceOf, type Placed } from "../map/mount";
import { chairZone, type DemoFloor } from "./plan";

const HALF_WALL = 6;
const EPS = 0.5;

function contains(outer: Bounds, inner: Bounds): boolean {
  return inner.x >= outer.x - EPS && inner.y >= outer.y - EPS && inner.x + inner.w <= outer.x + outer.w + EPS && inner.y + inner.h <= outer.y + outer.h + EPS;
}

function grow(b: Bounds, d: number): Bounds {
  return { x: b.x - d, y: b.y - d, w: b.w + d * 2, h: b.h + d * 2 };
}

/** 矩形（含 clearance）是否完全在直角多边形内部：中心在内，且没有任何一条边穿过矩形内部。 */
export function rectInsidePolygon(b: Bounds, pts: Pt[], clearance = HALF_WALL): boolean {
  const r = grow(b, clearance);
  if (!pointInPolygon([r.x + r.w / 2, r.y + r.h / 2], pts)) return false;
  for (const e of roomEdges(pts)) {
    if (e.horizontal) {
      const y = e.a[1];
      const x1 = Math.min(e.a[0], e.b[0]);
      const x2 = Math.max(e.a[0], e.b[0]);
      if (y > r.y + EPS && y < r.y + r.h - EPS && Math.max(x1, r.x) < Math.min(x2, r.x + r.w) - EPS) return false;
    } else {
      const x = e.a[0];
      const y1 = Math.min(e.a[1], e.b[1]);
      const y2 = Math.max(e.a[1], e.b[1]);
      if (x > r.x + EPS && x < r.x + r.w - EPS && Math.max(y1, r.y) < Math.min(y2, r.y + r.h) - EPS) return false;
    }
  }
  return true;
}

/** 门段所在的另一侧房间（共享这段边的房间）。 */
function roomsAcross(geom: DoorGeom, rooms: RoomEl[]): RoomEl[] {
  const out: RoomEl[] = [];
  const horizontal = Math.abs(geom.a[1] - geom.b[1]) <= EPS;
  const line = horizontal ? geom.a[1] : geom.a[0];
  const s = horizontal ? Math.min(geom.a[0], geom.b[0]) : Math.min(geom.a[1], geom.b[1]);
  const e = horizontal ? Math.max(geom.a[0], geom.b[0]) : Math.max(geom.a[1], geom.b[1]);
  for (const r of rooms) {
    if (r.id === geom.hostId) continue;
    for (const ed of roomEdges(r.points)) {
      if (ed.horizontal !== horizontal) continue;
      const l2 = horizontal ? ed.a[1] : ed.a[0];
      if (Math.abs(l2 - line) > EPS) continue;
      const s2 = horizontal ? Math.min(ed.a[0], ed.b[0]) : Math.min(ed.a[1], ed.b[1]);
      const e2 = horizontal ? Math.max(ed.a[0], ed.b[0]) : Math.max(ed.a[1], ed.b[1]);
      if (s >= s2 - EPS && e <= e2 + EPS) {
        out.push(r);
        break;
      }
    }
  }
  return out;
}

/** 门扇扫过的方块（摆动侧）与门外侧 60cm 的通行区。 */
function doorClearances(g: DoorGeom): Bounds[] {
  const ux = (g.b[0] - g.a[0]) / g.w;
  const uy = (g.b[1] - g.a[1]) / g.w;
  // 右手法线（顺时针房间的内侧）
  const nx = -uy;
  const ny = ux;
  const box = (depth: number, sign: number): Bounds => {
    const pts: Pt[] = [g.a, g.b, [g.b[0] + nx * depth * sign, g.b[1] + ny * depth * sign], [g.a[0] + nx * depth * sign, g.a[1] + ny * depth * sign]];
    return polygonBounds(pts);
  };
  return [box(g.w, g.swingSign), box(60, -g.swingSign)];
}

export function validateFloor(floor: DemoFloor): string[] {
  const issues: string[] = [];
  const add = (msg: string) => issues.push(`[${floor.key}] ${msg}`);

  // ── 应用自身的 schema ──
  const parsed = floorDecorSchema.safeParse(floor.decor);
  if (!parsed.success) add(`decor schema: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  else if (JSON.stringify(parsed.data) !== JSON.stringify(floor.decor)) add("decor 不是规范形状（解析后与原文不同，编辑器会误判为有改动）");
  if (!Number.isInteger(floor.width) || !Number.isInteger(floor.height) || floor.width < 500 || floor.height < 500 || floor.width > 50000 || floor.height > 50000) add("楼层尺寸越界");
  for (const s of floor.seats) {
    const r = seatInputSchema.safeParse({ ...s });
    if (!r.success) add(`座位 ${s.code} schema: ${r.error.issues.map((i) => i.message).join("; ")}`);
    if (normalizeSeatCode(s.code) !== s.code || !s.code) add(`座位编号不规范：「${s.code}」`);
  }
  for (const z of floor.zones) {
    const r = zoneInputSchema.safeParse({ id: z.id, name: z.name, departmentId: null, color: null, geometry: z.geometry, sortOrder: z.sortOrder });
    if (!r.success) add(`区域 ${z.name} schema: ${r.error.issues.map((i) => i.message).join("; ")}`);
  }

  const els = floor.decor.elements;
  const byId = new Map<string, MapElement>(els.map((e) => [e.id, e]));
  const ids = new Set<string>();
  for (const e of els) {
    if (ids.has(e.id)) add(`重复的元素 id ${e.id}`);
    ids.add(e.id);
  }
  const rooms = els.filter((e): e is RoomEl => e.kind === "room");

  // ── 房间 ──
  for (const r of rooms) {
    if (!isRectilinear(r.points, 0)) add(`房间「${r.name}」不是直角多边形`);
    if (!isClockwise(r.points)) add(`房间「${r.name}」不是顺时针`);
    if (JSON.stringify(normalizeRectilinear(r.points)) !== JSON.stringify(r.points)) add(`房间「${r.name}」有重复点 / 共线点`);
    const b = polygonBounds(r.points);
    if (b.x < 0 || b.y < 0 || b.x + b.w > floor.width || b.y + b.h > floor.height) add(`房间「${r.name}」超出楼层`);
    if (b.w < 100 || b.h < 100) add(`房间「${r.name}」太小`);
  }
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) if (roomsOverlap(rooms[i].points, rooms[j].points)) add(`房间重叠：「${rooms[i].name}」与「${rooms[j].name}」`);

  // ── 门 ──
  const doorGeoms: DoorGeom[] = [];
  const doorsByLine = new Map<string, DoorGeom[]>();
  for (const e of els) {
    if (e.kind !== "door") continue;
    if (e.anchor.kind !== "room") {
      add(`门 ${e.id} 应挂在房间边上`);
      continue;
    }
    const host = byId.get(e.anchor.roomId);
    if (!host || host.kind !== "room") {
      add(`门 ${e.id} 的宿主不存在`);
      continue;
    }
    const edge = roomEdges(host.points)[e.anchor.edgeIndex];
    if (!edge) {
      add(`门 ${e.id} 的边序号越界`);
      continue;
    }
    if (e.offset < 15 || e.offset + e.w > edge.length - 15) add(`门 ${e.id}（「${host.name}」）离墙角太近或超出边长`);
    const g = resolveDoor(e, (id) => byId.get(id));
    if (!g) continue;
    doorGeoms.push(g);
    const horizontal = Math.abs(g.a[1] - g.b[1]) <= EPS;
    const key = `${horizontal ? "h" : "v"}:${Math.round(horizontal ? g.a[1] : g.a[0])}`;
    doorsByLine.set(key, [...(doorsByLine.get(key) ?? []), g]);
  }
  for (const list of doorsByLine.values()) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = polygonBounds([list[i].a, list[i].b]);
        const b = polygonBounds([list[j].a, list[j].b]);
        const horizontal = a.h === 0;
        const [s1, e1, s2, e2] = horizontal ? [a.x, a.x + a.w, b.x, b.x + b.w] : [a.y, a.y + a.h, b.y, b.y + b.h];
        if (Math.max(s1, s2) < Math.min(e1, e2) + 30) add(`门 ${list[i].id} 与 ${list[j].id} 重叠或贴得太近`);
      }
  }

  // ── 座位 / 物件 ──
  // 叠放规则见 map/mount.ts：地毯可以被压、吊灯下面随便放、挂画下面放矮家具、桌面物件整个落在台面上
  type Solid = { id: string; label: string; b: Bounds; kind: "seat" | "chair" | "furniture"; placed: Placed };
  const solids: Solid[] = [];
  const codes = new Set<string>();
  for (const s of floor.seats) {
    if (codes.has(s.code)) add(`座位编号重复：${s.code}`);
    codes.add(s.code);
    solids.push({ id: s.id, label: `座位 ${s.code}`, b: rotatedRectBounds(s.x, s.y, s.w, s.h, s.rotation), kind: "seat", placed: { kind: "seat" } });
    solids.push({ id: `${s.id}:chair`, label: `座位 ${s.code} 的椅子`, b: chairZone(s), kind: "chair", placed: { kind: "seat" } });
  }
  for (const e of els) {
    if (e.kind !== "furniture") continue;
    // L 形物件（转角沙发）按两块算，缺角可以放东西
    const rects = solidRects(e);
    rects.forEach((r, i) => solids.push({ id: rects.length > 1 ? `${e.id}#${i}` : e.id, label: `物件 ${e.typeKey}(${e.id})`, b: rotatedRectBounds(r.x, r.y, r.w, r.h, r.rotation), kind: "furniture", placed: e }));
  }
  for (const so of solids) {
    const { b } = so;
    if (b.x < 0 || b.y < 0 || b.x + b.w > floor.width || b.y + b.h > floor.height) add(`${so.label} 超出楼层`);
    const c: Pt = [b.x + b.w / 2, b.y + b.h / 2];
    const room = rooms.find((r) => pointInPolygon(c, r.points));
    if (!room) add(`${so.label} 不在任何房间里`);
    else if (!rectInsidePolygon(b, room.points)) add(`${so.label} 穿墙（房间「${room.name}」）`);
    else if (so.kind === "seat" && !["office", "reception", "other"].includes(room.type)) add(`${so.label} 放在了「${room.name}」（${room.type}）里`);
  }
  for (let i = 0; i < solids.length; i++)
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i];
      const b = solids[j];
      if (a.kind === "chair" && b.id === a.id.replace(/:chair$/, "")) continue;
      if (b.kind === "chair" && a.id === b.id.replace(/:chair$/, "")) continue;
      if (a.id.split("#")[0] === b.id.split("#")[0]) continue;
      if (!boundsIntersect(a.b, b.b)) continue;
      // 椅子净空不是台面
      const aIn = b.kind !== "chair" && contains(b.b, a.b);
      const bIn = a.kind !== "chair" && contains(a.b, b.b);
      if (!mayOverlap(a.placed, b.placed, aIn, bIn)) add(`重叠：${a.label} 与 ${b.label}`);
    }
  // 桌面物件要放在台面上（不放在地上）
  for (const so of solids) {
    if (so.kind !== "furniture" || mountOf(so.placed) !== "table") continue;
    if (!solids.some((o) => o !== so && o.kind !== "chair" && surfaceOf(o.placed) !== null && contains(o.b, so.b))) add(`${so.label} 没有放在台面上`);
  }
  // 独立墙（外墙）按厚度算一条带
  for (const e of els) {
    if (e.kind !== "wall") continue;
    for (let i = 0; i < e.points.length - 1; i++) {
      const band = grow(polygonBounds([e.points[i], e.points[i + 1]]), e.thickness / 2);
      for (const so of solids) if (boundsIntersect(grow(band, -0.5), so.b)) add(`${so.label} 压在墙 ${e.id} 上`);
    }
  }
  for (const g of doorGeoms) {
    for (const clear of doorClearances(g)) {
      for (const so of solids) if (blocksPassage(so.placed) && boundsIntersect(grow(clear, -2), so.b)) add(`门 ${g.id} 被 ${so.label} 挡住`);
    }
  }

  // ── 区域 ──
  const zoneIds = new Set(floor.zones.map((z) => z.id));
  for (const z of floor.zones) {
    const g = z.geometry;
    if (g.x < 0 || g.y < 0 || g.x + g.w > floor.width || g.y + g.h > floor.height) add(`区域「${z.name}」超出楼层`);
  }
  // 区域互不重叠；区域名画在左上角外侧（常用缩放下约 55cm 字高），也不能压到别的区域
  for (let i = 0; i < floor.zones.length; i++)
    for (let j = i + 1; j < floor.zones.length; j++) if (boundsIntersect(floor.zones[i].geometry, floor.zones[j].geometry)) add(`区域重叠：「${floor.zones[i].name}」与「${floor.zones[j].name}」`);
  for (const z of floor.zones) {
    const g = z.geometry;
    const nameBox: Bounds = { x: g.x, y: g.y - 70, w: textWidth(z.name, 55), h: 70 };
    for (const o of floor.zones) if (o !== z && boundsIntersect(nameBox, o.geometry)) add(`区域「${z.name}」的名称压在区域「${o.name}」上`);
  }
  for (const s of floor.seats) {
    if (!s.zoneId) continue;
    if (!zoneIds.has(s.zoneId)) {
      add(`座位 ${s.code} 指向不存在的区域`);
      continue;
    }
    const z = floor.zones.find((zz) => zz.id === s.zoneId)!.geometry;
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    if (cx < z.x || cx > z.x + z.w || cy < z.y || cy > z.y + z.h) add(`座位 ${s.code} 不在其区域「${s.zoneId}」内`);
  }

  // ── 房间标签不被工位压住（100 m² 以上的办公区；小房间的标签在常用缩放下本来就隐藏） ──
  for (const r of rooms) {
    if (r.type !== "office" || polygonArea(r.points) < 1000000) continue;
    const [cx, cy] = polygonCentroid(r.points);
    const labelBox: Bounds = { x: cx - 110, y: cy - 45, w: 220, h: 90 };
    if (!pointInPolygon([cx, cy], r.points)) continue;
    for (const so of solids) if (so.kind !== "chair" && blocksPassage(so.placed) && boundsIntersect(labelBox, so.b)) add(`房间「${r.name}」的名称被 ${so.label} 压住`);
  }

  // ── 连通性：从入口房间出发，经门（走廊之间直接相通）能走到每个房间（电梯井除外） ──
  if (!floor.entryRoomId || !byId.has(floor.entryRoomId)) add("缺少入口房间");
  else {
    const adj = new Map<string, Set<string>>();
    const link = (a: string, b: string) => {
      adj.set(a, (adj.get(a) ?? new Set()).add(b));
      adj.set(b, (adj.get(b) ?? new Set()).add(a));
    };
    for (const g of doorGeoms) for (const other of roomsAcross(g, rooms)) link(g.hostId, other.id);
    const corridors = rooms.filter((r) => r.type === "corridor");
    for (let i = 0; i < corridors.length; i++)
      for (let j = i + 1; j < corridors.length; j++) if (sharesEdge(corridors[i].points, corridors[j].points)) link(corridors[i].id, corridors[j].id);
    const seen = new Set<string>([floor.entryRoomId]);
    const queue = [floor.entryRoomId];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const n of adj.get(cur) ?? []) {
        if (seen.has(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    for (const r of rooms) if (r.type !== "elevator" && !seen.has(r.id)) add(`房间「${r.name}」走不到（没有门连到入口）`);
  }
  return issues;
}

function sharesEdge(a: Pt[], b: Pt[]): boolean {
  for (const e1 of roomEdges(a))
    for (const e2 of roomEdges(b)) {
      if (e1.horizontal !== e2.horizontal) continue;
      if (e1.horizontal && Math.abs(e1.a[1] - e2.a[1]) > EPS) continue;
      if (!e1.horizontal && Math.abs(e1.a[0] - e2.a[0]) > EPS) continue;
      const k = e1.horizontal ? 0 : 1;
      const s = Math.max(Math.min(e1.a[k], e1.b[k]), Math.min(e2.a[k], e2.b[k]));
      const e = Math.min(Math.max(e1.a[k], e1.b[k]), Math.max(e2.a[k], e2.b[k]));
      if (e - s > 80) return true;
    }
  return false;
}
