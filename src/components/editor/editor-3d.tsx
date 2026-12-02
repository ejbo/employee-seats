"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Html, Line, MeshDiscardMaterial } from "@react-three/drei";
import * as THREE from "three";
import { Copy, DoorOpen, RotateCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Scene3D } from "@/components/map3d/scene";
import { ProceduralObject } from "@/components/map3d/procedural-object";
import { isTyping } from "@/components/map3d/camera-rig";
import { readPalette } from "@/lib/map3d/palette";
import { useTheme } from "@/components/theme/theme-provider";
import { catalogDef, objectName, SEAT_PRESET_BY_STYLE, seatPresetName, specFor } from "@/lib/map/catalog";
import { useT } from "@/i18n/client";
import { CHAIR, deskSpec, MONITOR, seatLayout } from "@/lib/map/object-specs";
import { surfaceElevation } from "@/lib/map/mount";
import { buildRect, containingZone, doorsAfterRoomResize, footprint, pickAt, placementProblem, roomContentsFit, roomFromRect } from "@/lib/map/build";
import { elementBounds, nextSeatCode, snap } from "@/lib/map/geometry";
import { moveRoomVertex, polygonArea, rectToPoints, unionRectilinear, type Pt } from "@/lib/map/rectilinear";
import { hostEdges, nearestHostEdge, resolveDoor } from "@/lib/map/doors";
import { elementsInRoom, reanchorDoors } from "@/lib/map/rooms";
import { collectCandidates, snapMove, type Guide } from "@/lib/map/snap";
import { groupBounds, translateEl, withRotation, rotationOf } from "@/lib/map/transform";
import { decorOf, seatsOf, zonesOf } from "@/lib/map/diff";
import { type DoorEl, type FloorScene, type FurnitureEl, type MapElement, type RoomType, type SeatEl } from "@/lib/map/types";
import { redo, undo, useEditorStore, type Tool } from "@/stores/editor-store";
import { useObjectTypesStore } from "@/stores/object-types-store";
import { useLibraryDragStore, type LibraryPayload } from "@/stores/library-drag-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { RenderStyle } from "@/lib/map/render-style";
import type { TranslatorFor } from "@/i18n/core";

interface Editor3DProps {
  scene: FloorScene;
  renderStyle?: RenderStyle;
  placement: LibraryPayload;
  onPlacementChange: (placement: LibraryPayload) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  onToggleLibrary: () => void;
  onToggleHelp: () => void;
  onSaveNow: () => void;
  onFillRoom: (id: string) => void;
  previewSeats?: SeatEl[] | null;
  libraryOpen?: boolean;
}

type Preview = { elements: MapElement[]; issue: string | null; label: string; guides?: Guide[] };
type Gesture = { pointerId: number; start: Pt; screen: Pt; kind: "draw" | "move" | "resize" | "place"; originals: MapElement[]; vertex?: number; tool: Tool };
const EMPTY: Preview = { elements: [], issue: null, label: "" };
const ROOM_TYPES: RoomType[] = ["office", "meeting", "pantry", "reception", "storage", "restroom", "corridor"];

function makeItem(payload: LibraryPayload, point: Pt, rotation: number, grid: number): MapElement {
  const elements = Object.values(useEditorStore.getState().elements);
  if (payload.kind === "seat") {
    const preset = SEAT_PRESET_BY_STYLE[payload.style];
    const x = snap(point[0] - preset.w / 2, grid), y = snap(point[1] - preset.h / 2, grid);
    return { kind: "seat", id: "preview", x, y, w: preset.w, h: preset.h, rotation, code: nextSeatCode(new Set(elements.filter((e) => e.kind === "seat").map((e) => e.code))), style: payload.style, zoneId: containingZone([x + preset.w / 2, y + preset.h / 2], elements)?.id ?? null, status: "ACTIVE", note: "", employeeId: null };
  }
  const def = catalogDef(payload.typeKey), custom = payload.typeId ? useObjectTypesStore.getState().types[payload.typeId] : null;
  const w = custom?.w ?? def.w, h = custom?.d ?? def.d;
  return { kind: "furniture", id: "preview", typeKey: payload.typeKey, typeId: payload.typeId ?? null, name: "", x: snap(point[0] - w / 2, grid), y: snap(point[1] - h / 2, grid), w, h, rotation, flip: false };
}

function rotateSelected(tMap: TranslatorFor<"map">) {
  const st = useEditorStore.getState(), all = Object.values(st.elements);
  const next = st.selection.flatMap((id) => {
    const el = st.elements[id], r = el && rotationOf(el);
    return el && r !== null ? [withRotation(el, (r + 90) % 360)] : [];
  });
  const problem = next.map((el) => placementProblem(el, all, st.meta, new Set(st.selection))).find(Boolean);
  if (problem) toast.error(tMap(`placement.${problem}`));
  else if (next.length) st.patchMany(next.map((e) => e.id), (el) => next.find((e) => e.id === el.id)!);
}

export function Editor3D(props: Editor3DProps) {
  const elements = useEditorStore((s) => s.elements), order = useEditorStore((s) => s.order), meta = useEditorStore((s) => s.meta);
  const selection = useEditorStore((s) => s.selection), tool = useEditorStore((s) => s.tool);
  const objectTypes = useObjectTypesStore((s) => s.types);
  const tObj = useT("objects");
  const tMap = useT("map");
  const t = useT("editor");
  const roomTypeLabel = useT("labels.roomType");
  const [roomType, setRoomType] = useState<RoomType>("office");
  const [autoDoor, setAutoDoor] = useState(true);
  const [continuous, setContinuous] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [preview, setPreview] = useState<Preview>(EMPTY);
  const [copySource, setCopySource] = useState<{ item: MapElement; placement: LibraryPayload } | null>(null);
  const copyItem = copySource?.placement === props.placement ? copySource.item : null;
  const scene = useMemo(() => {
    const snapshot = { elements, order, meta };
    return { ...props.scene, floor: { ...props.scene.floor, ...meta }, seats: seatsOf(snapshot), zones: zonesOf(snapshot), decor: decorOf(snapshot), objectTypes };
  }, [props.scene, elements, order, meta, objectTypes]);
  const selected = selection.map((id) => elements[id]).filter(Boolean);
  const single = selected.length === 1 ? selected[0] : null;
  const drawing = tool === "room" || tool === "room-add" || tool === "zone";
  const placing = tool === "seat" || tool === "furniture" || Boolean(copyItem);
  const cancel = () => { setCopySource(null); setPreview(EMPTY); useEditorStore.getState().setTool("select"); };
  const duplicate = () => {
    if (single?.kind !== "seat" && single?.kind !== "furniture") return;
    setCopySource({ item: single, placement: props.placement });
    setRotation(single.rotation);
    useEditorStore.getState().setTool(single.kind);
  };
  const name = (copyItem ? t("build3d.duplicating") : tool === "seat" ? seatPresetName(props.placement.kind === "seat" ? props.placement.style : "desk-basic", tObj) : props.placement.kind === "object" ? (props.placement.typeId ? objectTypes[props.placement.typeId]?.name : objectName(props.placement.typeKey, tObj)) : null) ?? t("build3d.item");
  const title = drawing ? t(tool === "zone" ? "build3d.mode.zone" : tool === "room-add" ? "build3d.mode.roomAdd" : "build3d.mode.room") : placing ? t("build3d.mode.placing", { name }) : tool === "pan" ? t("build3d.mode.pan") : tool === "door" ? t("build3d.mode.door") : tool === "wall" ? t("build3d.mode.wall") : tool === "label" ? t("build3d.mode.label") : t("build3d.mode.idle");
  const hint = t(drawing ? "build3d.hint.drawing" : placing ? "build3d.hint.placing" : tool === "pan" ? "build3d.hint.pan" : tool === "door" ? "build3d.hint.door" : tool === "wall" ? "build3d.hint.wall" : "build3d.hint.select");
  return (
    <>
      <Scene3D scene={scene} editing panMode={tool === "pan"} showGrid={props.showGrid} renderStyle={props.renderStyle}>
        <BuildInteraction {...props} roomType={roomType} autoDoor={autoDoor} continuous={continuous} rotation={rotation} setRotation={setRotation} copyItem={copyItem} onDuplicate={duplicate} onCancel={cancel} onPreview={setPreview} />
        <BuildOverlay preview={tool === "pan" ? EMPTY : preview} selected={selected} />
        {props.previewSeats?.map((seat) => <GhostObject key={seat.id} el={seat} />)}
      </Scene3D>
      <div data-ui className={cn("absolute top-14 z-10 max-w-[calc(100%-23rem)] rounded-xl border border-border bg-surface/95 p-3 shadow-lift backdrop-blur", props.libraryOpen ? "left-[21rem]" : "left-16")}>
        <div className="flex items-center gap-3">
          <div className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="text-xs font-semibold">{title}</span>
          {tool !== "select" && <button type="button" aria-label={t("build3d.finish")} onClick={cancel} className="ml-auto rounded p-1 hover:bg-muted"><X className="h-3.5 w-3.5" /></button>}
        </div>
        {tool === "room" && <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={t("build3d.roomType")}>{ROOM_TYPES.map((rt) => <button key={rt} type="button" aria-pressed={roomType === rt} onClick={() => setRoomType(rt)} className={cn("rounded-md px-2 py-1.5 text-xs transition-colors", roomType === rt ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{roomTypeLabel(rt)}</button>)}</div>}
        {tool === "room" && roomType !== "corridor" && <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={autoDoor} onChange={(e) => setAutoDoor(e.target.checked)} className="accent-(--primary)" />{t("build3d.autoDoor")}</label>}
        {placing && <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" onClick={() => setRotation((v) => (v + 90) % 360)}><RotateCw className="h-3.5 w-3.5" />{t("build3d.rotate", { deg: rotation })}</Button><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={continuous} onChange={(e) => setContinuous(e.target.checked)} />{t("build3d.continuous")}</label></div>}
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
      </div>
      {single && tool === "select" && <div data-ui className="absolute bottom-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-surface/95 p-1.5 shadow-lift backdrop-blur">
        <span className="max-w-36 truncate px-2 text-xs font-medium">{single.kind === "seat" ? single.code : single.kind === "furniture" ? single.name || (single.typeId ? objectTypes[single.typeId]?.name : objectName(single.typeKey, tObj)) : "name" in single ? single.name : single.kind === "door" ? t("build3d.door") : t("build3d.selected")}</span>
        {(single.kind === "seat" || single.kind === "furniture") && <><Button variant="ghost" size="icon-sm" aria-label={t("build3d.rotateItem")} onClick={() => rotateSelected(tMap)}><RotateCw className="h-4 w-4" /></Button><Button variant="ghost" size="icon-sm" aria-label={t("build3d.duplicate")} onClick={duplicate}><Copy className="h-4 w-4" /></Button></>}
        {single.kind === "room" && <><Button size="sm" variant="ghost" onClick={() => useEditorStore.getState().setTool("room-add")}>{t("build3d.extend")}</Button><Button size="sm" variant="ghost" onClick={() => useEditorStore.getState().setTool("door")}><DoorOpen className="h-4 w-4" />{t("build3d.addDoor")}</Button><Button size="sm" variant="ghost" onClick={() => props.onFillRoom(single.id)}>{t("build3d.fillRoom")}</Button></>}
        <Button variant="ghost" size="icon-sm" aria-label={t("build3d.deleteSelected")} onClick={() => useEditorStore.getState().remove(selection)}><Trash2 className="h-4 w-4 text-danger" /></Button>
      </div>}
      <div data-ui role="status" className={cn("pointer-events-none absolute bottom-14 left-16 max-w-md rounded-lg px-3 py-2 text-xs shadow-sm", preview.issue ? "bg-red-950 text-red-50" : "bg-surface/95 text-foreground")}>
        {preview.issue ?? (preview.label || t("build3d.idle"))}
      </div>
    </>
  );
}

interface InteractionProps extends Editor3DProps {
  roomType: RoomType; autoDoor: boolean; continuous: boolean; rotation: number;
  setRotation: React.Dispatch<React.SetStateAction<number>>;
  copyItem: MapElement | null; onDuplicate: () => void; onCancel: () => void; onPreview: (p: Preview) => void;
}

function BuildInteraction(props: InteractionProps) {
  const { camera, gl } = useThree();
  const { onPreview } = props;
  const gesture = useRef<Gesture | null>(null), last = useRef<Pt | null>(null), draft = useRef<Preview>(EMPTY);
  const space = useRef(false), doorSwing = useRef<"in" | "out">("in");
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const picks = useRef<THREE.Group>(null);
  const elements = useEditorStore((s) => s.elements);
  const tool = useEditorStore((s) => s.tool);
  const libraryDrag = useLibraryDragStore((s) => s.drag);
  const t = useT("editor");
  const tMap = useT("map");
  const roomTypeLabel = useT("labels.roomType");

  const project = (e: { clientX: number; clientY: number }): Pt | null => {
    const rect = gl.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    return hit ? [hit.x * 100, hit.z * 100] : null;
  };
  const show = (els: MapElement[], label: string, issue?: string | null, guides?: Guide[]) => {
    const st = useEditorStore.getState(), ignore = new Set(gesture.current?.originals.map((el) => el.id) ?? []);
    const code = els.map((el) => placementProblem(el, Object.values(st.elements), st.meta, ignore)).find(Boolean);
    const problem = issue ?? (code ? tMap(`placement.${code}`) : null);
    draft.current = { elements: els, issue: problem, label, guides };
    props.onPreview(draft.current);
  };
  const cancel = useEffectEvent(() => {
    const g = gesture.current;
    if (g && gl.domElement.hasPointerCapture(g.pointerId)) gl.domElement.releasePointerCapture(g.pointerId);
    gesture.current = null;
    draft.current = EMPTY;
    props.onPreview(EMPTY);
    useLibraryDragStore.getState().end();
  });

  const refresh = useEffectEvent((point: Pt, alt = false, shift = false) => {
    const st = useEditorStore.getState(), all = Object.values(st.elements), grid = alt ? 1 : st.meta.gridSize;
    const g = gesture.current;
    const p: Pt = [snap(point[0], grid), snap(point[1], grid)];
    last.current = point;
    if (g?.kind === "move") {
      let dx = snap(point[0] - g.start[0], grid), dy = snap(point[1] - g.start[1], grid);
      let guides: Guide[] = [];
      const bounds = groupBounds(g.originals);
      if (!alt && bounds && g.originals.every((el) => el.kind !== "door")) {
        const candidates = collectCandidates({ elements: all, excludeIds: new Set(g.originals.map((el) => el.id)), floor: { w: st.meta.width, h: st.meta.height }, dragged: bounds });
        const aligned = snapMove(bounds, point[0] - g.start[0], point[1] - g.start[1], candidates, Math.min(18, 700 / camera.zoom), grid);
        dx = aligned.dx; dy = aligned.dy; guides = aligned.guides;
      }
      if (shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const moved = g.originals.map((el) => {
        if (el.kind === "door" && g.originals.some((host) => host.id === (el.anchor.kind === "room" ? el.anchor.roomId : el.anchor.wallId))) return el;
        return translateEl(el, dx, dy, { byId: (id) => st.elements[id] });
      });
      show(moved, t("build3d.moving", { dx: Math.abs(dx / 100).toFixed(1), dy: Math.abs(dy / 100).toFixed(1) }), null, shift ? [] : guides);
      return;
    }
    if (g?.kind === "resize") {
      const el = g.originals[0];
      let resized: MapElement = el;
      if (el.kind === "room") {
        const v = el.points[g.vertex!];
        resized = { ...el, points: moveRoomVertex(el.points, g.vertex!, p[0] - v[0], p[1] - v[1], 100) };
      } else if (el.kind === "zone" && el.geometry.type === "rect") {
        const vertices = footprint(el), opposite = vertices[(g.vertex! + 2) % 4], rect = buildRect(opposite, p, grid);
        if (rect.w >= 50 && rect.h >= 50) resized = { ...el, geometry: { type: "rect", ...rect } };
      }
      const b = elementBounds(resized);
      const issue = el.kind === "room" && resized.kind === "room" && !roomContentsFit(el, resized, all) ? t("build3d.shrinkBlocked") : null;
      show([resized], `${(b.w / 100).toFixed(1)} × ${(b.h / 100).toFixed(1)} m`, issue);
      return;
    }
    if (g?.kind === "draw") {
      const rect = buildRect(g.start, p, grid);
      if (g.tool === "wall") {
        const end: Pt = [...p];
        if (shift) { if (Math.abs(end[0] - g.start[0]) > Math.abs(end[1] - g.start[1])) end[1] = g.start[1]; else end[0] = g.start[0]; }
        show([{ kind: "wall", id: "preview", points: [g.start, end], thickness: 12 }], t("build3d.wallLength", { length: (Math.hypot(end[0] - g.start[0], end[1] - g.start[1]) / 100).toFixed(1) }), Math.hypot(end[0] - g.start[0], end[1] - g.start[1]) < 50 ? t("build3d.wallTooShort") : null);
        return;
      }
      const min = g.tool === "zone" ? 50 : 100;
      const tooSmall = rect.w < min || rect.h < min ? t("build3d.tooSmall", { min: String(min / 100) }) : null;
      const label = `${(rect.w / 100).toFixed(1)} × ${(rect.h / 100).toFixed(1)} m · ${(rect.w * rect.h / 10000).toFixed(1)} m²`;
      if (g.tool === "zone") show([{ kind: "zone", id: "preview", name: t("newZone", { n: String(all.filter((e) => e.kind === "zone").length + 1) }), departmentId: null, color: null, sortOrder: all.filter((e) => e.kind === "zone").length, geometry: { type: "rect", ...rect } }], label, tooSmall);
      else if (g.tool === "room-add" && g.originals[0]?.kind === "room") {
        const room = g.originals[0], points = unionRectilinear(room.points, rectToPoints(rect.x, rect.y, rect.w, rect.h));
        show([{ ...room, points: points ?? room.points }], label, tooSmall ?? (!points ? t("build3d.mustConnect") : null));
      } else show([{ ...roomFromRect(rect, props.roomType, t("build3d.newRoom", { type: roomTypeLabel(props.roomType), n: String(all.filter((e) => e.kind === "room" && e.type === props.roomType).length + 1) })), id: "preview" }], label, tooSmall);
      return;
    }
    const payload = useLibraryDragStore.getState().drag ?? (st.tool === "seat" ? { kind: "seat" as const, style: props.placement.kind === "seat" ? props.placement.style : "desk-basic" as const } : st.tool === "furniture" ? props.placement.kind === "object" ? props.placement : { kind: "object" as const, typeKey: "desk-straight" } : null);
    if (payload) {
      let item = makeItem(payload, point, props.rotation, grid);
      if (props.copyItem && !useLibraryDragStore.getState().drag && (props.copyItem.kind === "seat" || props.copyItem.kind === "furniture")) {
        item = { ...props.copyItem, id: "preview", x: snap(point[0] - props.copyItem.w / 2, grid), y: snap(point[1] - props.copyItem.h / 2, grid), rotation: props.rotation };
        if (item.kind === "seat") item = { ...item, employeeId: null, code: nextSeatCode(new Set(all.filter((el) => el.kind === "seat").map((el) => el.code))), zoneId: containingZone(point, all)?.id ?? null };
      }
      let guides: Guide[] = [];
      if (!alt) {
        const bounds = elementBounds(item);
        const candidates = collectCandidates({ elements: all, excludeIds: new Set(), floor: { w: st.meta.width, h: st.meta.height }, dragged: bounds });
        const aligned = snapMove(bounds, 0, 0, candidates, Math.min(18, 700 / camera.zoom), grid);
        item = translateEl(item, aligned.dx, aligned.dy);
        guides = aligned.guides;
      }
      show([item], t(props.continuous ? "build3d.placeContinuous" : "build3d.place", { deg: props.rotation }), null, guides);
    } else if (st.tool === "door") {
      const hit = nearestHostEdge(point, hostEdges(all), Math.max(30, grid * 2), 90);
      if (hit) show([{ kind: "door", id: "preview", anchor: hit.edge.anchor, offset: Math.round(hit.offset), w: 90, swing: doorSwing.current, hinge: "start" }], t("build3d.doorPlace"));
      else show([], "", t("build3d.doorNeedsHost"));
    } else if (st.tool === "label") show([{ kind: "label", id: "preview", x: p[0], y: p[1], rotation: 0, text: t("newLabel"), fontSize: 28, color: null }], t("build3d.labelPlace"));
    else { draft.current = EMPTY; props.onPreview(EMPTY); }
  });

  const down = useEffectEvent((e: PointerEvent) => {
    if (e.button !== 0 || space.current || e.target !== gl.domElement || useEditorStore.getState().tool === "pan") return;
    if (gesture.current && gesture.current.pointerId !== e.pointerId) { cancel(); return; }
    const p = project(e);
    if (!p) return;
    const st = useEditorStore.getState(), all = Object.values(st.elements);
    const base = { pointerId: e.pointerId, start: p, screen: [e.clientX, e.clientY] as Pt, originals: [] as MapElement[], tool: st.tool };
    if (st.tool === "select") {
      const selected = st.selection.length === 1 ? st.elements[st.selection[0]] : null;
      const resizable = selected && (selected.kind === "room" || (selected.kind === "zone" && selected.geometry.type === "rect" && !selected.geometry.rotation));
      const vertices = resizable ? footprint(selected) : [];
      const vertex = vertices.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < Math.min(35, 1100 / camera.zoom));
      if (selected && vertex >= 0) gesture.current = { ...base, kind: "resize", originals: [selected], vertex };
      else {
        const hitId = picks.current && raycaster.intersectObject(picks.current, true).find((hit) => hit.object.userData.elementId)?.object.userData.elementId;
        const hit = e.altKey ? containingZone(p, all) ?? (hitId ? st.elements[hitId] : pickAt(p, all)) : hitId ? st.elements[hitId] : pickAt(p, all);
        if (!hit) { st.clearSelection(); cancel(); return; }
        if (e.shiftKey) { st.select([hit.id], true); return; }
        if (!st.selection.includes(hit.id)) st.select([hit.id]);
        const ids = new Set(useEditorStore.getState().selection);
        for (const id of [...ids]) {
          const el = st.elements[id];
          if (el?.kind === "room" && !e.metaKey && !e.ctrlKey) elementsInRoom(el, all).forEach((child) => ids.add(child.id));
        }
        gesture.current = { ...base, kind: "move", originals: all.filter((el) => ids.has(el.id)) };
      }
    } else if (["room", "zone", "room-add", "wall"].includes(st.tool)) {
      const originals = st.tool === "room-add" ? st.selection.map((id) => st.elements[id]).filter((el) => el?.kind === "room") : [];
      if (st.tool === "room-add" && originals.length !== 1) return;
      gesture.current = { ...base, start: [snap(p[0], st.meta.gridSize), snap(p[1], st.meta.gridSize)], kind: "draw", originals };
    } else gesture.current = { ...base, kind: "place" };
    e.preventDefault();
    gl.domElement.setPointerCapture(e.pointerId);
    refresh(p, e.altKey, e.shiftKey);
  });

  const move = useEffectEvent((e: PointerEvent) => {
    if (space.current || e.buttons > 1 || (useEditorStore.getState().tool === "pan" && !useLibraryDragStore.getState().drag)) return;
    if (e.target !== gl.domElement && !gesture.current && !useLibraryDragStore.getState().drag) return;
    if (useLibraryDragStore.getState().drag && document.elementFromPoint(e.clientX, e.clientY) !== gl.domElement) { draft.current = EMPTY; props.onPreview(EMPTY); return; }
    const p = project(e);
    if (p) refresh(p, e.altKey, e.shiftKey);
  });

  const up = useEffectEvent((e: PointerEvent) => {
    const g = gesture.current, lib = useLibraryDragStore.getState().drag;
    if (!g && !lib) return;
    if (g && g.pointerId !== e.pointerId) return;
    if (g?.kind === "move" && Math.hypot(e.clientX - g.screen[0], e.clientY - g.screen[1]) < 4) { cancel(); return; }
    if (document.elementFromPoint(e.clientX, e.clientY) !== gl.domElement) { cancel(); return; }
    const p = project(e);
    if (p) refresh(p, e.altKey, e.shiftKey);
    const draftNow = draft.current;
    if (draftNow.issue || !draftNow.elements.length) { if (draftNow.issue) toast.error(draftNow.issue); cancel(); return; }
    const st = useEditorStore.getState();
    if (g?.kind === "move" || g?.kind === "resize" || g?.tool === "room-add") {
      const changes = new Map(draftNow.elements.map((el) => [el.id, el]));
      if (g.kind === "resize" || g.tool === "room-add") {
        const before = g.originals[0], after = draftNow.elements[0];
        if (before?.kind === "room" && after?.kind === "room") {
          const doors = Object.values(st.elements).filter((el): el is DoorEl => el.kind === "door");
          const result = g.kind === "resize" ? { doors: doorsAfterRoomResize(after, doors), removed: [] } : reanchorDoors(before, after, doors, (id) => st.elements[id]);
          // Preserve entrances: shrinking past a door is rejected instead of silently deleting it.
          if (result.removed.length) { toast.error(t("build3d.doorWouldGo")); cancel(); return; }
          result.doors.forEach((door) => changes.set(door.id, door));
          const next = Object.values(st.elements).map((el) => changes.get(el.id) ?? el);
          if (result.doors.some((door) => placementProblem(door, next, st.meta))) { toast.error(t("build3d.doorOverlap")); cancel(); return; }
        }
      }
      st.patchMany([...changes.keys()], (el) => changes.get(el.id)!);
    } else {
      const created = draftNow.elements.map((el) => ({ ...el, id: crypto.randomUUID() }));
      const room = created[0];
      if (room.kind === "room" && props.autoDoor && room.type !== "corridor") {
        const w = room.points[1][0] - room.points[0][0];
        const door: DoorEl = { kind: "door", id: crypto.randomUUID(), anchor: { kind: "room", roomId: room.id, edgeIndex: 2 }, offset: Math.max(0, Math.round((w - 90) / 2)), w: 90, swing: "in", hinge: "start" };
        if (!placementProblem(door, [...Object.values(st.elements), room], st.meta)) created.push(door);
        else toast.info(t("build3d.sharedDoor"));
      }
      const keepPlacing = (st.tool === "seat" || st.tool === "furniture" || Boolean(lib)) && props.continuous;
      st.addMany(created, { select: !keepPlacing });
      if (room.kind === "room") st.select([room.id]);
      if (!keepPlacing && st.tool !== "door") st.setTool("select");
      else if (lib) { props.onPlacementChange(lib); st.setTool(lib.kind === "seat" ? "seat" : "furniture"); }
    }
    cancel();
    if (g?.kind === "place" && props.continuous && p) refresh(p, e.altKey);
  });

  const key = useEffectEvent((e: KeyboardEvent) => {
    if (isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
    const st = useEditorStore.getState(), k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
    if (k === " ") { space.current = true; cancel(); return; }
    if (k === "escape") { cancel(); props.onCancel(); }
    else if (mod && k === "z") { cancel(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && k === "y") { cancel(); redo(); }
    else if (mod && k === "s") props.onSaveNow();
    else if (mod && k === "d") props.onDuplicate();
    else if (mod) return;
    else if (k === "delete" || k === "backspace") { cancel(); st.remove(st.selection); }
    else if (k === "r" && (st.tool === "seat" || st.tool === "furniture")) props.setRotation((v) => (v + 90) % 360);
    else if (k === "r" && e.shiftKey) rotateSelected(tMap);
    else if (k === "x" && st.tool === "door") { doorSwing.current = doorSwing.current === "in" ? "out" : "in"; if (last.current) refresh(last.current); }
    else if (k === "g") props.onToggleGrid();
    else if (k === "f") props.onToggleLibrary();
    else if (k === "?") props.onToggleHelp();
    else {
      const tools: Record<string, Tool> = { v: "select", h: "pan", s: "seat", r: "room", z: "zone", w: "wall", d: "door", t: "label" };
      if (k === "a" && st.selection.some((id) => st.elements[id]?.kind === "room")) st.setTool("room-add");
      else if (tools[k]) { cancel(); st.setTool(tools[k]); }
      else return;
    }
    e.preventDefault();
  });

  useEffect(() => {
    const canvas = gl.domElement;
    let frame = 0;
    const scheduleMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => move(event));
    };
    const finish = (event: PointerEvent) => { cancelAnimationFrame(frame); up(event); };
    const abort = () => { cancelAnimationFrame(frame); cancel(); };
    const keyUp = (e: KeyboardEvent) => { if (e.key === " ") space.current = false; };
    const blur = () => { space.current = false; cancel(); };
    const leave = () => { if (!gesture.current) { draft.current = EMPTY; onPreview(EMPTY); } };
    canvas.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", scheduleMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", abort);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    canvas.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", scheduleMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", abort);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      canvas.removeEventListener("pointerleave", leave);
      useLibraryDragStore.getState().end();
    };
  }, [gl, onPreview]);
  useEffect(() => { cancel(); }, [tool]);
  useEffect(() => { if (last.current && !gesture.current) refresh(last.current); }, [props.rotation, props.placement, props.copyItem, libraryDrag]);

  const placed = Object.values(elements).filter((el): el is SeatEl | FurnitureEl => el.kind === "seat" || el.kind === "furniture");
  return <group ref={picks}>{placed.map((el) => {
    if (el.kind !== "seat" && el.kind !== "furniture") return null;
    const height = el.kind === "seat" ? 0.8 : (el.typeId ? useObjectTypesStore.getState().types[el.typeId]?.h ?? 100 : catalogDef(el.typeKey).h) / 100;
    // 桌面物件的命中盒抬到台面上，才能在桌子上点中它
    const lift = el.kind === "furniture" ? surfaceElevation(el, placed) / 100 : 0;
    return <mesh key={el.id} userData={{ elementId: el.id }} position={[(el.x + el.w / 2) / 100, lift + height / 2, (el.y + el.h / 2) / 100]} rotation={[0, -el.rotation * Math.PI / 180, 0]}><boxGeometry args={[el.w / 100, height, el.h / 100]} /><MeshDiscardMaterial /></mesh>;
  })}</group>;
}

function GhostObject({ el }: { el: MapElement }) {
  const { theme } = useTheme();
  // CSS palette is external state; theme changes invalidate this cached read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const p = useMemo(() => readPalette(), [theme]);
  if (el.kind !== "seat" && el.kind !== "furniture") return null;
  const custom = el.kind === "furniture" && el.typeId ? useObjectTypesStore.getState().types[el.typeId] : null;
  const spec = el.kind === "seat" ? deskSpec(el.style, el.w, el.h) : custom?.spec ?? specFor(catalogDef(el.typeKey));
  const placed = Object.values(useEditorStore.getState().elements).filter((o): o is SeatEl | FurnitureEl => o.id !== el.id && (o.kind === "seat" || o.kind === "furniture"));
  const lift = el.kind === "furniture" ? surfaceElevation(el, placed) / 100 : 0;
  return <group position={[(el.x + el.w / 2) / 100, 0.025 + lift, (el.y + el.h / 2) / 100]} rotation={[0, -el.rotation * Math.PI / 180, 0]}>
    <ProceduralObject spec={spec} position={[0, 0, 0]} scale={[el.w / spec.footprint[0] * (el.kind === "furniture" && el.flip ? -1 : 1), 1, el.h / spec.footprint[1]]} p={p} opacity={0.6} />
    {el.kind === "seat" && (() => {
      const lay = seatLayout(el.style, el.w, el.h);
      return <><ProceduralObject spec={CHAIR} position={[lay.chair[0] / 100, 0, lay.chair[1] / 100]} rotationY={Math.PI} p={p} opacity={0.6} /><ProceduralObject spec={MONITOR} position={[lay.monitor[0] / 100, 0, lay.monitor[1] / 100]} p={p} opacity={0.6} /></>;
    })()}
  </group>;
}

function BuildOverlay({ preview, selected }: { preview: Preview; selected: MapElement[] }) {
  const all = useEditorStore((s) => s.elements);
  const t = useT("editor.build3d");
  const outline = (el: MapElement, color: string, draft: boolean) => {
    let points = footprint(el);
    if (el.kind === "door") { const g = resolveDoor(el, (id) => all[id]); if (!g) return null; points = [g.a, g.b]; }
    const closed = el.kind !== "wall" && el.kind !== "door";
    if (!points.length) return null;
    const line = (closed ? [...points, points[0]] : points).map(([x, y]) => [x / 100, 0.045, y / 100] as [number, number, number]);
    const bounds = elementBounds(el);
    return <group key={`${draft ? "draft" : "selection"}:${el.id}`}>
      <Line points={line} color={color} lineWidth={draft ? 3 : 2} depthTest={false} />
      {draft && <GhostObject el={el} />}
      {draft && el.kind === "room" && points.map(([x, y], i) => { const next = points[(i + 1) % points.length]; const dx = next[0] - x, dy = next[1] - y; return <mesh key={i} position={[(x + next[0]) / 200, 0.32, (y + next[1]) / 200]} rotation={[0, -Math.atan2(dy, dx), 0]}><boxGeometry args={[Math.hypot(dx, dy) / 100, 0.6, 0.1]} /><meshStandardMaterial color={color} transparent opacity={0.3} depthWrite={false} /></mesh>; })}
      {draft && (el.kind === "room" || el.kind === "zone") && <Html center position={[(bounds.x + bounds.w / 2) / 100, 0.8, (bounds.y + bounds.h / 2) / 100]} style={{ pointerEvents: "none" }}><div className="whitespace-nowrap rounded-lg bg-slate-950/90 px-3 py-2 text-center text-xs font-medium text-white shadow-lg"><div>{(bounds.w / 100).toFixed(1)} × {(bounds.h / 100).toFixed(1)} m</div><div className="mt-1 text-[10px] text-slate-300">{t("release", { area: (polygonArea(points) / 10000).toFixed(1) })}</div></div></Html>}
      {!draft && selected.length === 1 && (el.kind === "room" || el.kind === "zone" && el.geometry.type === "rect" && !el.geometry.rotation) && points.map(([x, y], i) => <mesh key={i} position={[x / 100, 0.07, y / 100]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.12, 20]} /><meshBasicMaterial color={color} depthTest={false} /></mesh>)}
    </group>;
  };
  return <group>{preview.guides?.map((g, i) => <Line key={`guide:${i}`} points={g.axis === "x" ? [[g.value / 100, 0.05, g.from / 100], [g.value / 100, 0.05, g.to / 100]] : [[g.from / 100, 0.05, g.value / 100], [g.to / 100, 0.05, g.value / 100]]} color="#d68abb" lineWidth={1} dashed dashSize={0.12} gapSize={0.08} depthTest={false} />)}{selected.map((el) => outline(el, "#4b9cff", false))}{preview.elements.map((el) => outline(el, preview.issue ? "#f87171" : "#34d399", true))}</group>;
}
