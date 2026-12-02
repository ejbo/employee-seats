"use client";

/**
 * 蓝图图层：查看器与编辑器共用的底层渲染（纸面 / 网格 / 底图 / 房间地面 / 墙 / 门 / 房间标签）。
 * 编辑器需要命中测试时用 `wrap` 给每个房间 / 门包一层 data-id。
 */
import { useMemo } from "react";
import type { MapElement, RoomEl } from "@/lib/map/types";
import { withBasePath } from "@/lib/base-path";
import { polygonBounds } from "@/lib/map/rectilinear";
import type { DerivedWalls } from "@/lib/map/walls";
import type { DoorGeom } from "@/lib/map/doors";
import { DIMS_SCALE, labelLineOffsets, labelObstacles, placeRoomLabel, roomDimsText, roomDisplayName, textWidth } from "@/lib/map/room-labels";
import type { RenderStyle } from "@/lib/map/render-style";
import { isElevatorCar } from "@/lib/map/fixtures";
import { DoorGlyph, ROOM_FILL, zoneLabelSize } from "./glyphs";
import { materialFill, roomMaterial } from "./style-defs";
import { useT } from "@/i18n/client";

/** 「图纸」风格：把蓝图 / 座位配色换成纸 + 墨（CSS 变量在 SVG 里可继承，所有图层自动跟着变） */
export const DRAWING_VARS = {
  "--bp-paper": "var(--dw-paper)",
  "--bp-line": "var(--dw-ink)",
  "--bp-wall": "var(--dw-ink)",
  "--bp-object": "var(--dw-paper)",
  "--bp-object-2": "var(--dw-paper)",
  "--bp-plant": "var(--dw-paper)",
  "--seat-fill": "var(--dw-paper)",
  "--seat-stroke": "var(--dw-ink-2)",
  "--seat-text": "var(--dw-ink)",
  "--seat-sub": "var(--dw-ink-2)",
} as React.CSSProperties;

export function styleVars(style: RenderStyle): React.CSSProperties | undefined {
  return style === "drawing" ? DRAWING_VARS : undefined;
}

export interface PaperProps {
  width: number;
  height: number;
  gridSize: number;
  k: number;
  showGrid: boolean;
  background?: { key: string; x: number; y: number; w: number; h: number; opacity: number } | null;
  /** pattern id 前缀，避免同页多张图冲突 */
  idPrefix?: string;
  style?: RenderStyle;
  /** 「图纸」风格下原图纸的显示方式 */
  drawing?: { opacity: number; enhance: boolean };
}

/** 纸面 + 1 m 细线 + 网格点 + 底图。 */
export function BlueprintPaper({ width, height, gridSize, k, showGrid, background, idPrefix = "bp", style = "standard", drawing }: PaperProps) {
  const gridStep = k < 0.5 ? gridSize * 5 : gridSize;
  const showDots = showGrid && k >= 0.25;
  const showMeters = k >= 0.12 && style !== "render";
  const paperFill = style === "render" ? "url(#mat-slab) var(--rd-paper)" : "var(--bp-paper)";
  // 渲染风格不显示底图；图纸风格按偏好显示（默认不透明 + 增强）
  const bgOpacity = style === "drawing" ? (drawing?.opacity ?? 1) : style === "render" ? 0 : background?.opacity;
  const bgFilter = style === "drawing" && (drawing?.enhance ?? true) ? "url(#dw-clean)" : undefined;
  return (
    <>
      <defs>
        <pattern id={`${idPrefix}-dots`} width={gridStep} height={gridStep} patternUnits="userSpaceOnUse">
          <circle cx={0} cy={0} r={(1.2 / Math.max(0.3, k)) * 0.8} fill="var(--map-grid)" />
        </pattern>
        <pattern id={`${idPrefix}-meters`} width={100} height={100} patternUnits="userSpaceOnUse">
          <path d="M 100 0 L 0 0 0 100" fill="none" stroke="var(--bp-line)" strokeOpacity={0.06} strokeWidth={1 / Math.max(0.2, k)} />
        </pattern>
      </defs>
      <rect x={0} y={0} width={width} height={height} fill={paperFill} stroke="var(--border-strong)" strokeWidth={2 / k} />
      {showMeters && <rect x={0} y={0} width={width} height={height} fill={`url(#${idPrefix}-meters)`} style={{ pointerEvents: "none" }} />}
      {background && bgOpacity ? (
        <image
          href={withBasePath(`/api/files/${background.key}`)}
          x={background.x}
          y={background.y}
          width={background.w}
          height={background.h}
          opacity={bgOpacity}
          filter={bgFilter}
          preserveAspectRatio="none"
          style={{ pointerEvents: "none" }}
        />
      ) : null}
      {showDots && <rect x={0} y={0} width={width} height={height} fill={`url(#${idPrefix}-dots)`} style={{ pointerEvents: "none" }} />}
    </>
  );
}

/** 房间地面（按类型淡色 + 图案 / 渲染材质），不含标签。 */
export function RoomFloors({
  rooms,
  k,
  selectedIds,
  invalidIds,
  wrap,
  style = "standard",
  overDrawing = false,
  fixtureIds,
}: {
  rooms: RoomEl[];
  k: number;
  selectedIds?: Set<string>;
  /** 与其他房间重叠（拖拽预览变红） */
  invalidIds?: Set<string>;
  wrap?: (room: RoomEl, node: React.ReactNode) => React.ReactNode;
  style?: RenderStyle;
  /** 「图纸」风格且有原图纸：地面透明，露出原图 */
  overDrawing?: boolean;
  /** 已由楼梯 / 电梯构件画内部的房间（不再画条纹 / 叉） */
  fixtureIds?: Set<string>;
}) {
  const render = style === "render";
  const baseFill = (room: RoomEl) => (render ? materialFill(roomMaterial(room)) : style === "drawing" ? (overDrawing ? "transparent" : "var(--dw-paper)") : ROOM_FILL[room.type]);
  return (
    <>
      {rooms.map((room) => {
        const pts = room.points.map((p) => p.join(",")).join(" ");
        const selected = selectedIds?.has(room.id);
        const invalid = invalidIds?.has(room.id);
        const hasFixture = fixtureIds?.has(room.id);
        const pattern = style !== "standard" || hasFixture ? null : room.type === "restroom" || room.type === "storage" ? "url(#room-hatch)" : room.type === "stairs" ? "url(#room-stripes)" : null;
        const lobbyCross = room.type === "elevator" && !hasFixture && !isElevatorCar(room) && !render;
        const node = (
          <g key={room.id} data-room-id={room.id}>
            <polygon points={pts} fill={invalid ? "var(--danger)" : baseFill(room)} fillOpacity={invalid ? 0.25 : 1} stroke={invalid ? "var(--danger)" : selected ? "var(--info)" : "none"} strokeWidth={selected || invalid ? 3 / k : 0} />
            {pattern && <polygon points={pts} fill={pattern} style={{ pointerEvents: "none" }} />}
            {lobbyCross && room.points.length >= 4 && (
              <g style={{ pointerEvents: "none" }} stroke="var(--bp-line)" strokeWidth={1.5 / k} opacity={0.5}>
                <line x1={room.points[0][0]} y1={room.points[0][1]} x2={room.points[2][0]} y2={room.points[2][1]} />
                <line x1={room.points[1][0]} y1={room.points[1][1]} x2={room.points[3][0]} y2={room.points[3][1]} />
              </g>
            )}
          </g>
        );
        return wrap ? wrap(room, node) : node;
      })}
      {/* 渲染风格：沿墙脚的环境光遮蔽（两道半透明描边，墙两侧都会变暗一点） */}
      {render && (
        <g fill="none" stroke="var(--rd-ao)" strokeLinejoin="miter" style={{ pointerEvents: "none" }}>
          {rooms.map((room) => {
            const pts = room.points.map((p) => p.join(",")).join(" ");
            return (
              <g key={room.id}>
                <polygon points={pts} strokeWidth={44} strokeOpacity={0.55} />
                <polygon points={pts} strokeWidth={20} />
              </g>
            );
          })}
        </g>
      )}
    </>
  );
}

/** 墙（一条合并 path）+ 斜墙 + 门。 */
export function WallsAndDoors({
  derived,
  k,
  selectedIds,
  wrapDoor,
  style = "standard",
}: {
  derived: DerivedWalls;
  k: number;
  selectedIds?: Set<string>;
  wrapDoor?: (doorId: string, node: React.ReactNode) => React.ReactNode;
  style?: RenderStyle;
}) {
  const render = style === "render";
  const wall = render ? "var(--rd-wall)" : "var(--bp-wall)";
  return (
    <>
      {/* 渲染风格：墙投影（右下方） */}
      {render && (
        <g transform="translate(6 9)" fill="var(--rd-shadow)" stroke="var(--rd-shadow)" style={{ pointerEvents: "none" }}>
          {derived.pathD && <path d={derived.pathD} stroke="none" fillRule="nonzero" />}
          {derived.diagonals.map((d) => (
            <line key={d.id} x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} strokeWidth={d.thickness} strokeLinecap="square" />
          ))}
        </g>
      )}
      {derived.pathD && <path d={derived.pathD} fill={wall} fillRule="nonzero" stroke={render ? "var(--rd-wall-edge)" : "none"} strokeWidth={render ? 0.8 / k : 0} style={{ pointerEvents: "none" }} />}
      {derived.diagonals.map((d) => (
        <line key={d.id} x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke={wall} strokeWidth={d.thickness} strokeLinecap="square" style={{ pointerEvents: "none" }} />
      ))}
      {derived.doors.map((geom) => {
        const node = <DoorGlyph key={geom.id} geom={geom} k={k} selected={selectedIds?.has(geom.id)} style={style} />;
        return wrapDoor ? wrapDoor(geom.id, node) : node;
      })}
    </>
  );
}

/**
 * 房间标签：名称 + 尺寸 · 面积（画在座位之上，不接收指针）。
 * 位置由 placeRoomLabel 决定：避开物件 / 工位 / 区域 / 门扇，放不下就去掉尺寸行、缩小字号。
 * 渲染风格下垫一块半透明底牌，保证压在材质上也可读。
 */
export function RoomLabels({ rooms, k, elements, doors, style = "standard" }: { rooms: RoomEl[]; k: number; elements: MapElement[]; doors: DoorGeom[]; style?: RenderStyle }) {
  const render = style === "render";
  const textFill = render ? "var(--rd-label)" : "var(--bp-line)";
  const labelSize = Math.max(16, Math.min(48, 13 / k));
  const zoneSize = Math.round(zoneLabelSize(k));
  const obstacles = useMemo(() => labelObstacles(elements, { zoneLabelSize: zoneSize, doors }), [doors, elements, zoneSize]);
  const tl = useT("labels");
  const items = useMemo(
    () =>
      rooms.flatMap((room) => {
        const b = polygonBounds(room.points);
        if (Math.min(b.w, b.h) * k < 70) return [];
        const name = roomDisplayName(room, (type) => tl(`roomType.${type}`));
        const dims = b.w * k > 140 ? roomDimsText(room) : null;
        const p = placeRoomLabel(room, obstacles, { fontSize: labelSize, name, dims });
        return p ? [{ room, name, dims, p }] : [];
      }),
    [k, labelSize, obstacles, rooms, tl],
  );
  return (
    <g style={{ pointerEvents: "none" }}>
      {items.map(({ room, name, dims, p }) => {
        const off = labelLineOffsets(p.fontSize, p.dims);
        const ds = p.fontSize * DIMS_SCALE;
        const pillW = Math.max(textWidth(name, p.fontSize), p.dims && dims ? textWidth(dims, ds) : 0) + p.fontSize * 1.2;
        const pillH = (p.dims ? p.fontSize * 1.15 + ds : p.fontSize) + p.fontSize * 0.55;
        return (
          <g key={room.id}>
            {render && <rect x={p.x - pillW / 2} y={p.y - pillH / 2} width={pillW} height={pillH} rx={p.fontSize * 0.4} fill="var(--rd-label-bg)" />}
            <text x={p.x} y={p.y + off.name} textAnchor="middle" dominantBaseline="central" fontSize={p.fontSize} fontWeight={600} fill={textFill} opacity={0.9}>
              {name}
            </text>
            {p.dims && dims && (
              <text x={p.x} y={p.y + off.dims} textAnchor="middle" dominantBaseline="central" fontSize={ds} fill={textFill} opacity={0.6} fontFamily="var(--font-mono)">
                {dims}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
