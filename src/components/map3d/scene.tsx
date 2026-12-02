"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, CameraControls } from "@react-three/drei";
import * as THREE from "three";
import { Maximize2, Minus, Plus, RotateCcw, RotateCw, Layers, Scan } from "lucide-react";
import type { FloorScene, ZoneEl } from "@/lib/map/types";
import { deriveWalls } from "@/lib/map/walls";
import { Lighting, ToneMappingSync } from "./lighting";
import { Doors, ROOM_LABEL_3D, RoomFloor, WallsInstanced } from "./rooms";
import { labelObstacles, placeRoomLabel, roomDisplayName } from "@/lib/map/room-labels";
import { Furniture } from "./furniture";
import { BuildGrid } from "./build-grid";
import { FloorLabel } from "./floor-label";
import { Workstations } from "./workstations";
import { NEUTRAL_ZONE_COLOR } from "@/lib/map/colors";
import { useViewStore } from "@/stores/view-store";
import { useTheme } from "@/components/theme/theme-provider";
import { labelTexture } from "@/lib/map3d/label-texture";
import { clayPalette, readPalette, type Palette3D } from "@/lib/map3d/palette";
import { collectFixtures } from "@/lib/map/fixtures";
import type { RenderStyle } from "@/lib/map/render-style";
import { useRenderPrefs } from "@/stores/render-prefs-store";
import { Fixtures3D } from "./fixtures-3d";
import { DrawingUnderlay } from "./drawing-underlay";
import { GrowIn } from "./grow-in";
import { SeatTooltip } from "@/components/floor/seat-tooltip";
import { CameraRig, fitFloor } from "./camera-rig";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/** 厘米 → 米；2D 的 y（向下）→ 3D 的 z */
const M = 0.01;

function rectCenter(x: number, y: number, w: number, h: number): [number, number] {
  return [(x + w / 2) * M, (y + h / 2) * M];
}

// ── 地板 + 网格 ──────────────────────────────────────────────────────────────
function FloorSlab({ w, h, p, grid, showGrid }: { w: number; h: number; p: Palette3D; grid: number; showGrid: boolean }) {
  const W = w * M;
  const H = h * M;
  const gridTex = useMemo(() => {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = p.floor;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = p.grid;
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    if (showGrid) ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    const step = Math.max(50, grid * 5) * M;
    t.repeat.set(W / step, H / step);
    return t;
  }, [W, H, grid, p.floor, p.grid, showGrid]);
  useEffect(() => () => gridTex.dispose(), [gridTex]);
  return (
    <group>
      <mesh position={[W / 2, -0.02, H / 2]} receiveShadow>
        <boxGeometry args={[W, 0.04, H]} />
        <meshStandardMaterial color={p.floor} map={gridTex} roughness={0.95} />
      </mesh>
    </group>
  );
}

// ── 区域淡色 ────────────────────────────────────────────────────────────────
function ZonePatch({ zone, color, dimmed, p }: { zone: ZoneEl; color: string; dimmed: boolean; p: Palette3D }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    if (zone.geometry.type === "rect") {
      const { x, y, w, h } = zone.geometry;
      shape.moveTo(x * M, y * M);
      shape.lineTo((x + w) * M, y * M);
      shape.lineTo((x + w) * M, (y + h) * M);
      shape.lineTo(x * M, (y + h) * M);
      shape.closePath();
    } else {
      zone.geometry.points.forEach(([px, py], i) => (i === 0 ? shape.moveTo(px * M, py * M) : shape.lineTo(px * M, py * M)));
      shape.closePath();
    }
    return new THREE.ShapeGeometry(shape);
  }, [zone.geometry]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const rot = zone.geometry.type === "rect" ? ((zone.geometry.rotation ?? 0) * Math.PI) / 180 : 0;
  const [cx, cz] = zone.geometry.type === "rect" ? rectCenter(zone.geometry.x, zone.geometry.y, zone.geometry.w, zone.geometry.h) : [0, 0];
  const label = useMemo(() => labelTexture(zone.name, "", { fg: color, sub: color, bg: "rgba(0,0,0,0)" }), [zone.name, color]);
  useEffect(() => () => label.dispose(), [label]);
  const labelPos = zone.geometry.type === "rect" ? [zone.geometry.x * M + 0.9, 0.02, zone.geometry.y * M - 0.25] : [zone.geometry.points[0][0] * M + 0.9, 0.02, zone.geometry.points[0][1] * M - 0.25];
  return (
    <group>
      {/* ShapeGeometry 在 XY 平面，旋转到 XZ 平面（贴地） */}
      <group position={[cx, 0.006, cz]} rotation={[0, -rot, 0]}>
        <mesh geometry={geometry} position={[-cx, 0, -cz]} rotation={[Math.PI / 2, 0, 0]}>
          <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.06 : p.isDark ? 0.22 : 0.16} depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      </group>
      <mesh position={labelPos as [number, number, number]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.8, 0.9]} />
        <meshBasicMaterial map={label} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

// ── 墙 / 门 / 家具 ──────────────────────────────────────────────────────────
// ── 相机：等轴测默认视角 + 定位飞行 ────────────────────────────────────────────
export interface Scene3DProps {
  scene: FloorScene;
  onSeatClick?: (seatId: string) => void;
  editing?: boolean;
  /** 编辑器「平移」工具：左键拖动平移镜头 */
  panMode?: boolean;
  showGrid?: boolean;
  /** 显示风格：标准 / 图纸（白模 + 原图纸地面）/ 渲染（材质 + 电梯动画） */
  renderStyle?: RenderStyle;
  children?: React.ReactNode;
}

export function Scene3D({ scene, onSeatClick, editing = false, panMode = false, showGrid = true, renderStyle = "standard", children }: Scene3DProps) {
  const { theme } = useTheme();
  const t = useT("map3d");
  const [wallMode, setWallMode] = useState<"low" | "full" | "hidden">("low");
  const [basePalette, setPalette] = useState<Palette3D>(() => readPalette());
  const palette = useMemo(() => (renderStyle === "drawing" ? clayPalette(basePalette) : basePalette), [basePalette, renderStyle]);
  const drawingOpacity = useRenderPrefs((s) => s.drawingOpacity);
  const enhance = useRenderPrefs((s) => s.enhance);
  /** 入场动画结束后重新烘焙接触阴影 */
  const [grown, setGrown] = useState("");
  useEffect(() => {
    // 主题切换后 CSS 变量已经变了，重新读取
    const id = requestAnimationFrame(() => setPalette(readPalette()));
    return () => cancelAnimationFrame(id);
  }, [theme]);

  const hoveredSeatId = useViewStore((s) => s.hoveredSeatId);
  const selectedSeatId = useViewStore((s) => s.selectedSeatId);
  const highlightDeptId = useViewStore((s) => s.highlightDeptId);
  const setHovered = useViewStore((s) => s.setHovered);
  const controlsRef = useRef<CameraControls | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<{ seatId: string; left: number; top: number; containerW: number } | null>(null);

  const { floor, seats, zones, decor, employees, departments } = scene;
  const tl = useT("labels");
  const derived = useMemo(() => deriveWalls(decor.elements), [decor.elements]);
  const fixtures = useMemo(() => collectFixtures(decor.elements), [decor.elements]);
  // 房间名与 2D 同一套摆放：避开物件 / 工位 / 区域 / 门扇
  const roomLabels = useMemo(() => {
    const obstacles = labelObstacles([...decor.elements, ...seats, ...zones], { zoneLabelSize: ROOM_LABEL_3D, doors: derived.doors });
    const out = new Map<string, { x: number; y: number; fontSize: number } | null>();
    for (const el of decor.elements) {
      if (el.kind !== "room") continue;
      out.set(el.id, placeRoomLabel(el, obstacles, { fontSize: ROOM_LABEL_3D, name: roomDisplayName(el, (type) => tl(`roomType.${type}`)), dims: null }));
    }
    return out;
  }, [decor.elements, derived.doors, seats, zones, tl]);
  const background = floor.backgroundKey && decor.background ? { key: floor.backgroundKey, ...decor.background } : null;
  const roomVariant = renderStyle === "drawing" ? (background ? "drawing" : "clay") : "textured";
  const wallH = wallMode === "full" ? 2.4 : 0.65;
  const zoneColor = (z: ZoneEl) => z.color ?? (z.departmentId ? departments[z.departmentId]?.color : undefined) ?? NEUTRAL_ZONE_COLOR;
  const hoveredSeat = hoveredSeatId ? seats.find((s) => s.id === hoveredSeatId) : null;

  const onMove = (e: React.PointerEvent) => {
    if (editing || !hoveredSeatId) return;
    const rect = containerRef.current?.getBoundingClientRect();
    setTooltip({ seatId: hoveredSeatId, left: e.clientX - (rect?.left ?? 0), top: e.clientY - (rect?.top ?? 0), containerW: rect?.width ?? 0 });
  };

  return (
    <div ref={containerRef} className="relative h-full w-full bg-map-canvas" onPointerMove={onMove}>
      <Canvas
        orthographic
        frameloop="demand"
        dpr={[1, 1.5]}
        shadows
        camera={{ zoom: 40, position: [20, 20, 20], near: -200, far: 400 }}
        gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping }}
        onPointerMissed={() => setHovered(null)}
        style={{ background: palette.canvas }}
      >
        <color attach="background" args={[palette.canvas]} />
        <AdaptiveDpr pixelated />
        <ToneMappingSync isDark={palette.isDark} />
        <Lighting p={palette} floorW={floor.width} floorH={floor.height} bakeKey={`${floor.id}:${floor.version}:${palette.isDark ? "d" : "l"}:${renderStyle}:${grown === renderStyle ? "ok" : "growing"}`} editing={editing} />
        <CameraRig scene={scene} controlsRef={controlsRef} editing={editing} panMode={panMode} />

        <FloorSlab w={floor.width} h={floor.height} p={palette} grid={floor.gridSize} showGrid={showGrid && renderStyle !== "render"} />
        {renderStyle === "drawing" && background && (
          <DrawingUnderlay fileKey={background.key} x={background.x} y={background.y} w={background.w} h={background.h} opacity={drawingOpacity} enhance={enhance} isDark={palette.isDark} />
        )}
        {zones.map((z) => (
          <ZonePatch key={z.id} zone={z} color={zoneColor(z)} dimmed={Boolean(highlightDeptId && z.departmentId !== highlightDeptId)} p={palette} />
        ))}
        {decor.elements.map((el) => el.kind === "room" ? <RoomFloor key={el.id} room={el} p={palette} variant={roomVariant} label={roomLabels.get(el.id) ?? null} /> : el.kind === "label" ? <FloorLabel key={el.id} label={el} color={palette.text} /> : null)}
        {editing && showGrid && <BuildGrid width={floor.width} height={floor.height} step={floor.gridSize} color={palette.sub} />}
        <GrowIn trigger={`${floor.id}:${renderStyle}`} onDone={() => setGrown(renderStyle)}>
        {wallMode !== "hidden" && <WallsInstanced derived={derived} p={palette} height={wallH} baseboard={renderStyle === "render"} />}
        {wallMode !== "hidden" && <Doors doors={derived.doors} p={palette} height={wallMode === "full" ? 2.1 : 0.65} />}
        <Fixtures3D fixtures={fixtures} p={palette} wallHeight={wallMode === "hidden" ? 2.4 : wallH} animate={renderStyle === "render"} detailed={renderStyle !== "drawing"} />
        <Furniture decor={decor} seats={seats} objectTypes={scene.objectTypes} p={palette} />
        <Workstations
          seats={seats}
          employees={employees}
          departments={departments}
          p={palette}
          hoveredSeatId={hoveredSeatId}
          selectedSeatId={selectedSeatId}
          highlightDeptId={highlightDeptId}
          interactive={!editing}
          onOver={setHovered}
          onOut={() => setHovered(null)}
          onClick={(id) => onSeatClick?.(id)}
        />
        </GrowIn>
        {children}
      </Canvas>
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.18) 100%)" }} />

      {!editing && hoveredSeat && tooltip && tooltip.seatId === hoveredSeat.id && (
        <SeatTooltip
          seat={hoveredSeat}
          employee={hoveredSeat.employeeId ? (employees[hoveredSeat.employeeId] ?? null) : null}
          departments={departments}
          left={tooltip.left}
          top={tooltip.top}
          containerWidth={tooltip.containerW}
        />
      )}

      <div data-ui className={`absolute bottom-3 flex gap-1 rounded-xl border border-border bg-surface/90 p-1 shadow-lift backdrop-blur ${editing ? "right-[4.5rem] flex-row" : "left-3 flex-col"}`}>
        <Button variant="ghost" size="icon-sm" aria-label={t("zoomIn")} onClick={() => void controlsRef.current?.zoom(controlsRef.current.camera.zoom * 0.4, true)}>
          <Plus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("zoomOut")} onClick={() => void controlsRef.current?.zoom(-controlsRef.current.camera.zoom * 0.3, true)}>
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("reset")}
          onClick={() => {
            const c = controlsRef.current;
            if (!c) return;
            fitFloor(c, floor.width, floor.height, containerRef.current?.clientWidth ?? 800, containerRef.current?.clientHeight ?? 600);
          }}
        >
          <Maximize2 className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("rotateLeft")} title={t("rotateLeftTitle")} onClick={() => void controlsRef.current?.rotate(-Math.PI / 4, 0, true)}><RotateCcw className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("rotateRight")} title={t("rotateRightTitle")} onClick={() => void controlsRef.current?.rotate(Math.PI / 4, 0, true)}><RotateCw className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("topDown")} title={t("topDownTitle")} onClick={() => void controlsRef.current?.rotateTo(0, 0.04, true)}><Scan className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("walls", { mode: t(`wallMode.${wallMode}`) })} title={t("wallsTitle")} onClick={() => setWallMode((v) => v === "low" ? "full" : v === "full" ? "hidden" : "low")}><Layers className="h-4 w-4" /></Button>
      </div>
      <div data-ui className={`pointer-events-none absolute bottom-3 ${editing ? "left-3 max-w-[calc(100%-21rem)]" : "left-14"} hidden xl:block rounded-md bg-surface/80 px-2 py-1 font-mono text-[10px] text-muted-foreground backdrop-blur`}>
        {editing && !panMode ? t("hintBuild") : t("hintView")}
      </div>
    </div>
  );
}
