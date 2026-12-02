/** Shared, side-effect-free geometry for direct manipulation in the 3D editor. */
import type { DoorEl, FurnitureEl, MapElement, RoomEl, SeatEl, ZoneEl } from "./types";
import { elementBounds, rotateVec, snap, type Bounds } from "./geometry";
import { pointInPolygon, rectToPoints, roomsOverlap, type Pt } from "./rectilinear";
import { hostEdges, projectOnSegment, resolveDoor } from "./doors";
import { mayOverlap, solidRects } from "./mount";
import zhMap from "@/i18n/messages/zh/map";

export function buildRect(a: Pt, b: Pt, grid: number): Bounds {
  const [ax, ay, bx, by] = [snap(a[0], grid), snap(a[1], grid), snap(b[0], grid), snap(b[1], grid)];
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

export function footprint(el: MapElement): Pt[] {
  if (el.kind === "room" || el.kind === "wall") return el.points;
  if (el.kind === "zone" && el.geometry.type === "polygon") return el.geometry.points;
  const r = el.kind === "zone" && el.geometry.type === "rect" ? el.geometry : el;
  if ("w" in r && "h" in r && "x" in r && "y" in r) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return rectToPoints(-r.w / 2, -r.h / 2, r.w, r.h).map(([x, y]) => {
      const [rx, ry] = rotateVec(x, y, "rotation" in r ? r.rotation ?? 0 : 0);
      return [cx + rx, cy + ry];
    });
  }
  const b = elementBounds(el);
  return rectToPoints(b.x, b.y, b.w, b.h);
}

/** SAT uses actual rotated footprints, so adjacent or rotated objects can sit flush. */
export function footprintsOverlap(a: Pt[], b: Pt[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const nx = q[1] - p[1], ny = p[0] - q[0];
      const pa = a.map(([x, y]) => x * nx + y * ny);
      const pb = b.map(([x, y]) => x * nx + y * ny);
      if (Math.max(...pa) <= Math.min(...pb) + 0.01 || Math.max(...pb) <= Math.min(...pa) + 0.01) return false;
    }
  }
  return true;
}

function segmentCrossesFootprint(a: Pt, b: Pt, poly: Pt[]): boolean {
  const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const strictInside = (p: Pt) => pointInPolygon(p, poly) && poly.every((q, i) => projectOnSegment(p, q, poly[(i + 1) % poly.length]).dist > 0.5);
  return strictInside(a) || strictInside(b) || poly.some((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return cross(a, b, p) * cross(a, b, q) < -0.01 && cross(p, q, a) * cross(p, q, b) < -0.01;
  });
}

/** Why an element can't go where it is — text: `t(`map.placement.${problem}`)`. */
export type PlacementProblem = keyof typeof zhMap.placement;

/** @deprecated Chinese text — use `placementProblem` + `t(`map.placement.${problem}`)`. */
export function placementIssue(candidate: MapElement, elements: MapElement[], floor: { width: number; height: number }, ignore: Set<string> = new Set()): string | null {
  const problem = placementProblem(candidate, elements, floor, ignore);
  return problem && zhMap.placement[problem];
}

export function placementProblem(candidate: MapElement, elements: MapElement[], floor: { width: number; height: number }, ignore: Set<string> = new Set()): PlacementProblem | null {
  if (candidate.kind === "door") {
    const byId = (id: string) => elements.find((e) => e.id === id);
    const g = resolveDoor(candidate, byId);
    if (!g) return "doorOffWall";
    for (const e of elements) {
      if (e.kind !== "door" || e.id === candidate.id || ignore.has(e.id)) continue;
      const other = resolveDoor(e, byId);
      if (!other) continue;
      const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], length = Math.hypot(dx, dy);
      const distanceToLine = (p: Pt) => Math.abs((p[0] - g.a[0]) * dy - (p[1] - g.a[1]) * dx) / length;
      if (distanceToLine(other.a) > 1 || distanceToLine(other.b) > 1) continue;
      const along = (p: Pt) => ((p[0] - g.a[0]) * dx + (p[1] - g.a[1]) * dy) / length;
      const t1 = along(other.a), t2 = along(other.b);
      if (Math.min(length, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)) > 1) return "doorTaken";
    }
    return null;
  }
  const poly = footprint(candidate);
  if (poly.some(([x, y]) => x < -0.1 || y < -0.1 || x > floor.width + 0.1 || y > floor.height + 0.1)) return "outOfBounds";
  if (candidate.kind === "room") {
    if (elements.some((el) => el.kind === "room" && el.id !== candidate.id && !ignore.has(el.id) && roomsOverlap(candidate.points, el.points))) return "roomOverlap";
    if (candidate.type !== "corridor" && elements.some((el) => !ignore.has(el.id) && (el.kind === "seat" || el.kind === "furniture") && hostEdges([candidate]).some((edge) => segmentCrossesFootprint(edge.a, edge.b, footprint(el))))) return "roomWallCrossesItem";
  }
  if (candidate.kind === "seat" || candidate.kind === "furniture") {
    const others = elements.filter((e) => e.id !== candidate.id && !ignore.has(e.id));
    // 叠放规则（地毯、吊灯、挂画、台面上的物件）见 mount.ts
    const inside = (inner: Pt[], outer: Pt[]) => inner.every((p) => pointInPolygon(p, outer) || outer.some((q, i) => projectOnSegment(p, q, outer[(i + 1) % outer.length]).dist < 0.5));
    // L 形物件（转角沙发）拆成两块，缺角里可以放东西
    const pieces = (el: SeatEl | FurnitureEl): Pt[][] => (el.kind === "furniture" ? solidRects(el).map((r) => footprint({ ...el, ...r })) : [footprint(el)]);
    const mine = pieces(candidate);
    const clash = others.some((e) => {
      if (e.kind !== "seat" && e.kind !== "furniture") return false;
      const theirs = pieces(e);
      const hit = mine.some((a) => theirs.some((b) => footprintsOverlap(a, b)));
      return hit && !mayOverlap(candidate, e, inside(poly, footprint(e)), inside(footprint(e), poly));
    });
    if (clash) return "itemOverlap";
    if (hostEdges(others.filter((e) => e.kind !== "room" || e.type !== "corridor")).some((edge) => segmentCrossesFootprint(edge.a, edge.b, poly))) return "itemCrossesWall";
  }
  return null;
}

/** Resizing keeps furniture already inside the room inside its new boundary. */
export function roomContentsFit(before: RoomEl, after: RoomEl, elements: MapElement[]): boolean {
  const inside = (p: Pt, room: RoomEl) => pointInPolygon(p, room.points) || hostEdges([room]).some((edge) => projectOnSegment(p, edge.a, edge.b).dist < 0.5);
  return elements.every((el) => {
    if (el.kind !== "seat" && el.kind !== "furniture") return true;
    if (!inside([el.x + el.w / 2, el.y + el.h / 2], before)) return true;
    return footprint(el).every((point) => inside(point, after));
  });
}

/** Corner resizing preserves edge indices, so entrances move with their wall. */
export function doorsAfterRoomResize(room: RoomEl, doors: DoorEl[]): DoorEl[] {
  return doors.map((door) => {
    if (door.anchor.kind !== "room" || door.anchor.roomId !== room.id) return door;
    const a = room.points[door.anchor.edgeIndex], b = room.points[(door.anchor.edgeIndex + 1) % room.points.length];
    if (!a || !b) return door;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { ...door, offset: Math.max(0, Math.min(door.offset, length - door.w)) };
  });
}

/** Fallback floor picking, with furnishings ahead of rooms and department overlays. */
export function pickAt(point: Pt, elements: MapElement[]): MapElement | undefined {
  const priority = { seat: 5, furniture: 5, door: 4, wall: 3, label: 2, room: 1, zone: 0 };
  return [...elements].sort((a, b) => priority[b.kind] - priority[a.kind]).find((el) => {
    if (el.kind === "wall") return el.points.slice(1).some((b, i) => projectOnSegment(point, el.points[i], b).dist <= Math.max(12, el.thickness));
    if (el.kind === "door") {
      const g = resolveDoor(el, (id) => elements.find((e) => e.id === id));
      return g ? projectOnSegment(point, g.a, g.b).dist < 18 : false;
    }
    return pointInPolygon(point, footprint(el));
  });
}

export function containingZone(point: Pt, elements: MapElement[]): ZoneEl | undefined {
  return elements.find((el): el is ZoneEl => el.kind === "zone" && pointInPolygon(point, footprint(el)));
}

export function roomFromRect(rect: Bounds, type: RoomEl["type"], name: string): RoomEl {
  return { kind: "room", id: crypto.randomUUID(), name, type, points: rectToPoints(rect.x, rect.y, rect.w, rect.h), floorStyle: null, wallHeight: null };
}
