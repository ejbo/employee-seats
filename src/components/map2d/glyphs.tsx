"use client";

import type { DepartmentSummary, EmployeeSummary, FurnitureEl, LabelEl, RoomEl, SeatEl, WallEl, ZoneEl } from "@/lib/map/types";
import { seatState } from "@/lib/map/types";
import { rectTransform, shortName } from "@/lib/map/geometry";
import { NEUTRAL_ZONE_COLOR } from "@/lib/map/colors";
import type { DoorGeom } from "@/lib/map/doors";
import { catalogDef, specFor, type ObjectDef } from "@/lib/map/catalog";
import { L_PROP, L_SEAT, lDeskOutline } from "@/lib/map/object-specs";
import type { ObjectSpec } from "@/lib/map/object-spec";
import { projectTopDown } from "@/lib/ai/object-spec-schema";
import type { RenderStyle } from "@/lib/map/render-style";
import { fixtureForObject, isFixtureType } from "@/lib/map/fixtures";
import { FixtureBody } from "./fixtures-2d";
import { RenderedSeatBody, SpecTopDown } from "./render-glyphs";
import { useT } from "@/i18n/client";

/** 细节层级：0 只画色块；1 姓名；2 姓名 + 编号/工号 */
export type Lod = 0 | 1 | 2;

/** 区域名字号（世界单位 cm）：屏幕上约 12px，限制在 18–60cm。房间标签避让时也用它估算区域名占地。 */
export function zoneLabelSize(k: number): number {
  return Math.max(18, Math.min(60, 12 / k));
}

export function zoneColor(zone: ZoneEl, departments: Record<string, DepartmentSummary>): string {
  return zone.color ?? (zone.departmentId ? departments[zone.departmentId]?.color : undefined) ?? NEUTRAL_ZONE_COLOR;
}

export function ZoneShape({
  zone,
  departments,
  dimmed,
  selected,
  interactive,
  k = 1,
}: {
  zone: ZoneEl;
  departments: Record<string, DepartmentSummary>;
  dimmed: boolean;
  selected?: boolean;
  interactive?: boolean;
  /** 当前缩放，用来让区域名在屏幕上保持约 13px */
  k?: number;
}) {
  const color = zoneColor(zone, departments);
  const labelSize = zoneLabelSize(k);
  const g = zone.geometry;
  const shapeProps = { fill: color, className: "zone-tint" as const };
  const outlineProps = { fill: "none", stroke: color, strokeOpacity: selected ? 0.9 : 0.35, strokeWidth: selected ? 4 : 2, strokeDasharray: selected ? undefined : "10 8" };
  let labelPos: { x: number; y: number };
  let shape: React.ReactNode;
  let outline: React.ReactNode;
  if (g.type === "rect") {
    const t = rectTransform(g.x, g.y, g.w, g.h, g.rotation ?? 0);
    shape = <rect width={g.w} height={g.h} rx={12} transform={t} {...shapeProps} />;
    outline = <rect width={g.w} height={g.h} rx={12} transform={t} {...outlineProps} />;
    labelPos = { x: g.x + 4, y: g.y - labelSize * 0.35 };
  } else {
    const pts = g.points.map((p) => p.join(",")).join(" ");
    shape = <polygon points={pts} {...shapeProps} />;
    outline = <polygon points={pts} {...outlineProps} />;
    const first = g.points[0] ?? [0, 0];
    labelPos = { x: first[0] + 4, y: first[1] - labelSize * 0.35 };
  }
  return (
    <g data-zone-id={zone.id} opacity={dimmed ? 0.3 : 1} className={interactive ? "cursor-pointer" : undefined}>
      {shape}
      {outline}
      <text x={labelPos.x} y={labelPos.y} fontSize={labelSize} fontWeight={600} fill={color} opacity={0.85} style={{ pointerEvents: "none" }}>
        {zone.name}
      </text>
    </g>
  );
}

// ── 房间 ────────────────────────────────────────────────────────────────────
export const ROOM_FILL: Record<RoomEl["type"], string> = {
  office: "var(--bp-room-office)",
  meeting: "var(--bp-room-meeting)",
  pantry: "var(--bp-room-pantry)",
  restroom: "var(--bp-room-restroom)",
  elevator: "var(--bp-room-elevator)",
  stairs: "var(--bp-room-stairs)",
  storage: "var(--bp-room-storage)",
  reception: "var(--bp-room-reception)",
  corridor: "var(--bp-room-corridor)",
  other: "var(--bp-room-other)",
};

// ── 墙 / 门 ─────────────────────────────────────────────────────────────────
export function WallPath({ wall, selected }: { wall: WallEl; selected?: boolean }) {
  const pts = wall.points.map((p) => p.join(",")).join(" ");
  return (
    <g data-decor-id={wall.id}>
      {selected && (
        <polyline points={pts} fill="none" stroke="var(--info)" strokeOpacity={0.5} strokeWidth={wall.thickness + 12} strokeLinejoin="round" strokeLinecap="round" />
      )}
      <polyline points={pts} fill="none" stroke="var(--bp-wall)" strokeWidth={wall.thickness} strokeLinejoin="miter" strokeLinecap="square" />
    </g>
  );
}

/** 门：门套 + 门扇 + 四分之一圆弧。geom 由 resolveDoor 得到。 */
export function DoorGlyph({ geom, selected, k = 1, style = "standard" }: { geom: DoorGeom; selected?: boolean; k?: number; style?: RenderStyle }) {
  const render = style === "render";
  const w = geom.w;
  const s = geom.swingSign; // +1 = 边右侧（屏幕坐标里向下 = +y）
  const hingeAtEnd = geom.hinge === "end";
  const t = Math.max(8, geom.thickness);
  // 本地坐标：边沿 +x，门段 0..w；门扇从铰链出发，打开 90° 指向摆动侧
  const hx = hingeAtEnd ? w : 0;
  const leafEndX = hx;
  const leafEndY = s * w;
  const arcEndX = hingeAtEnd ? 0 : w;
  const sweep = (s > 0) !== hingeAtEnd ? 1 : 0;
  return (
    <g data-decor-id={geom.id} transform={`translate(${geom.a[0]} ${geom.a[1]}) rotate(${geom.rotation})`}>
      {/* 开口：用地板色盖住墙（渲染风格是门槛石） */}
      <line x1={0} y1={0} x2={w} y2={0} stroke={render ? "var(--rd-threshold)" : "var(--bp-paper)"} strokeWidth={render ? t + 2 : t + 6} />
      {/* 门套 */}
      <rect x={-3} y={-t / 2} width={6} height={t} fill={render ? "var(--rd-wall)" : "var(--bp-wall)"} />
      <rect x={w - 3} y={-t / 2} width={6} height={t} fill={render ? "var(--rd-wall)" : "var(--bp-wall)"} />
      {/* 门扇 */}
      {render && <line x1={hx + 3} y1={5} x2={leafEndX + 3} y2={leafEndY + 5} stroke="#000" strokeOpacity={0.16} strokeWidth={5} strokeLinecap="round" />}
      <line x1={hx} y1={0} x2={leafEndX} y2={leafEndY} stroke={render ? "var(--rd-wood-obj)" : "var(--bp-wall)"} strokeWidth={render ? 5 : 4} strokeLinecap="round" />
      {/* 弧 */}
      <path d={`M ${arcEndX} 0 A ${w} ${w} 0 0 ${sweep} ${leafEndX} ${leafEndY}`} fill="none" stroke={render ? "var(--rd-wall-edge)" : "var(--bp-line)"} strokeWidth={1.2 / k} strokeDasharray={`${5 / k} ${4 / k}`} opacity={render ? 0.45 : 0.8} />
      {selected && <rect x={-8} y={s > 0 ? -8 : -w - 8} width={w + 16} height={w + 16} fill="none" stroke="var(--info)" strokeWidth={2 / k} strokeDasharray={`${8 / k} ${6 / k}`} />}
      <rect x={-6} y={-t} width={w + 12} height={t * 2} fill="transparent" />
    </g>
  );
}

// ── 物件（物件库） ──────────────────────────────────────────────────────────
/** L 形轮廓 → SVG path */
function outlinePath(pts: [number, number][]): string {
  return `M ${pts.map((p) => p.join(" ")).join(" L ")} Z`;
}

/**
 * 物件符号：只画形状，不画文字（名称在提示 / 属性面板 / 物件库里）。
 * flip = 左右镜像（与 3D 的 scale x -1 一致）。lod 仅为兼容旧调用保留。
 * 楼梯 / 电梯走构件画法（fixtures-2d，含动画）；「渲染」风格画 3D 规格的俯视投影。
 */
export function ObjectGlyph({ item, def, k = 1, selected, custom, style = "standard" }: { item: FurnitureEl; def?: ObjectDef; lod?: Lod; k?: number; selected?: boolean; /** 自定义物件：用规格的俯视投影画 */ custom?: { name: string; spec: ObjectSpec } | null; style?: RenderStyle }) {
  const d = def ?? catalogDef(item.typeKey);
  if (isFixtureType(item.typeKey)) {
    const fixture = fixtureForObject(item);
    return (
      <g data-decor-id={item.id} transform={rectTransform(item.x, item.y, item.w, item.h, item.rotation)}>
        <rect x={0} y={0} width={item.w} height={item.h} fill="transparent" />
        {fixture && (
          <g transform={`translate(${item.w / 2} ${item.h / 2})`} style={{ pointerEvents: "none" }}>
            <FixtureBody fixture={fixture} style={style} k={k} />
          </g>
        )}
        {selected && <rect x={0} y={0} width={item.w} height={item.h} fill="none" stroke="var(--info)" strokeWidth={3 / k} />}
      </g>
    );
  }
  if (style === "render") {
    const spec = custom?.spec ?? specFor(d);
    return (
      <g data-decor-id={item.id} transform={rectTransform(item.x, item.y, item.w, item.h, item.rotation)}>
        <SpecTopDown spec={spec} w={item.w} h={item.h} rotation={item.rotation} flip={item.flip} stroke={selected ? "var(--info)" : undefined} strokeWidth={3 / k} />
      </g>
    );
  }
  const stroke = selected ? "var(--info)" : "var(--bp-line)";
  const sw = selected ? 3 / k : 1.25 / k;
  const { w, h } = item;
  const body = (() => {
    if (custom) {
      const [fw, fd] = custom.spec.footprint;
      const sx = w / fw;
      const sy = h / fd;
      return (
        <>
          <rect x={0} y={0} width={w} height={h} fill="var(--bp-object)" fillOpacity={0.5} stroke={stroke} strokeWidth={sw} strokeDasharray={`${4 / k} ${3 / k}`} />
          {projectTopDown(custom.spec).map((s, i) =>
            s.kind === "circle" ? (
              <ellipse key={i} cx={(s.x + s.w / 2) * sx} cy={(s.y + s.h / 2) * sy} rx={(s.w / 2) * sx} ry={(s.h / 2) * sy} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw * 0.8} />
            ) : (
              <rect key={i} x={s.x * sx} y={s.y * sy} width={s.w * sx} height={s.h * sy} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw * 0.8} />
            ),
          )}
        </>
      );
    }
    const O = "var(--bp-object)";
    const O2 = "var(--bp-object-2)";
    const PL = "var(--bp-plant)";
    const base = { stroke, strokeWidth: sw };
    const thin = { stroke, strokeWidth: sw * 0.7 };
    const dashed = { stroke, strokeWidth: sw, strokeDasharray: `${5 / k} ${4 / k}` };
    const count = (len: number, step: number, min = 2) => Math.max(min, Math.round(len / step));
    // 三角函数在服务端 / 浏览器的末位可能不同：取两位小数，避免水合不一致
    const r2 = (v: number) => Math.round(v * 100) / 100;
    switch (d.glyph) {
      case "desk-standing":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill={O} {...base} />
            {[0.13, 0.87].map((t) => <rect key={t} x={w * t - 4} y={h * 0.2} width={8} height={h * 0.6} rx={2} fill={O2} {...thin} />)}
            <rect x={w * 0.3} y={h * 0.08} width={w * 0.4} height={h * 0.08} fill="var(--bp-line)" opacity={0.6} />
          </>
        );
      case "bench-desk":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill={O} {...base} />
            <line x1={4} y1={h / 2} x2={w - 4} y2={h / 2} stroke={stroke} strokeWidth={sw * 2.2} />
            <line x1={w / 2} y1={0} x2={w / 2} y2={h} {...thin} strokeDasharray={`${4 / k} ${3 / k}`} />
          </>
        );
      case "monitor":
        return (
          <>
            <rect x={w * 0.36} y={h * 0.15} width={w * 0.28} height={h * 0.5} rx={2} fill={O2} {...thin} />
            <rect x={0} y={h * 0.55} width={w} height={h * 0.25} rx={1.5} fill="var(--bp-line)" />
          </>
        );
      case "monitor-dual":
        return (
          <>
            <rect x={w * 0.43} y={0} width={w * 0.14} height={h * 0.45} rx={2} fill={O2} {...thin} />
            {[-1, 1].map((sd) => (
              <rect key={sd} x={sd < 0 ? w * 0.01 : w * 0.51} y={h * 0.5} width={w * 0.48} height={h * 0.2} rx={1.5} fill="var(--bp-line)" transform={`rotate(${sd * 10} ${w / 2 + sd * w * 0.25} ${h * 0.6})`} />
            ))}
          </>
        );
      case "laptop":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={2} fill={O} {...base} />
            <line x1={0} y1={h * 0.12} x2={w} y2={h * 0.12} {...thin} />
            <rect x={w * 0.1} y={h * 0.3} width={w * 0.8} height={h * 0.35} rx={1} fill={O2} {...thin} />
          </>
        );
      case "sofa-l": {
        // 与 3D 规格同一轮廓：靠背沿上沿，右侧是贵妃位
        const cw = w * 0.336;
        const md = h * 0.46;
        const back = h * 0.09;
        const outline = `M 0 0 L ${w} 0 L ${w} ${h} L ${w - cw} ${h} L ${w - cw} ${md} L 0 ${md} Z`;
        const seat = `M ${w * 0.06} ${back} L ${w * 0.93} ${back} L ${w * 0.93} ${h - 6} L ${w - cw + 6} ${h - 6} L ${w - cw + 6} ${md - 6} L ${w * 0.06} ${md - 6} Z`;
        return (
          <>
            <path d={outline} fill={O} {...base} strokeLinejoin="round" />
            <path d={seat} fill={O2} {...thin} strokeLinejoin="round" />
            {[0.34, 0.64].map((t) => <line key={t} x1={w * t} y1={back} x2={w * t} y2={md - 6} {...thin} />)}
          </>
        );
      }
      case "lounge-chair":
        return (
          <>
            <rect x={0} y={h * 0.05} width={w} height={h * 0.9} rx={w * 0.22} fill={O} {...base} />
            <rect x={w * 0.13} y={h * 0.3} width={w * 0.74} height={h * 0.6} rx={w * 0.18} fill={O2} {...thin} />
            <path d={`M ${w * 0.12} ${h * 0.2} Q ${w / 2} ${h * 0.02} ${w * 0.88} ${h * 0.2}`} fill="none" {...thin} />
          </>
        );
      case "beanbag":
        return (
          <>
            <ellipse cx={w / 2} cy={h * 0.52} rx={w * 0.48} ry={h * 0.46} fill={O} {...base} />
            <ellipse cx={w / 2} cy={h * 0.28} rx={w * 0.4} ry={h * 0.2} fill={O2} {...thin} />
          </>
        );
      case "booth-seat":
        return (
          <>
            <rect x={0} y={0} width={w} height={h * 0.29} rx={6} fill={O2} {...base} />
            <rect x={0} y={h * 0.71} width={w} height={h * 0.29} rx={6} fill={O2} {...base} />
            <line x1={4} y1={h * 0.07} x2={w - 4} y2={h * 0.07} {...thin} />
            <line x1={4} y1={h * 0.93} x2={w - 4} y2={h * 0.93} {...thin} />
            <rect x={w * 0.04} y={h * 0.31} width={w * 0.92} height={h * 0.38} rx={3} fill={O} {...base} />
          </>
        );
      case "locker-bank":
      case "shelf-grid":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill={O} {...base} />
            {(d.glyph === "locker-bank" ? [1 / 3, 2 / 3] : [0.25, 0.5, 0.75]).map((t) => <line key={t} x1={w * t} y1={0} x2={w * t} y2={h} {...thin} />)}
            {d.glyph === "shelf-grid" && <line x1={0} y1={h * 0.85} x2={w} y2={h * 0.85} {...thin} />}
          </>
        );
      case "appliance":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={3} fill={O} {...base} />
            <rect x={w * 0.12} y={h * 0.6} width={w * 0.76} height={h * 0.3} rx={2} fill={O2} {...thin} />
            <circle cx={w * 0.72} cy={h * 0.3} r={Math.min(w, h) * 0.12} fill="none" {...thin} />
          </>
        );
      case "island":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={3} fill={O} {...base} />
            <line x1={4} y1={h * 0.73} x2={w - 4} y2={h * 0.73} {...thin} strokeDasharray={`${4 / k} ${3 / k}`} />
            <rect x={w * 0.15} y={h * 0.15} width={w * 0.21} height={h * 0.34} rx={4} fill={O2} {...thin} />
          </>
        );
      case "bowl":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={O} {...base} />
            {[
              [0.38, 0.42],
              [0.62, 0.55],
              [0.48, 0.68],
            ].map(([x, y]) => (
              <circle key={x} cx={w * x} cy={h * y} r={Math.min(w, h) * 0.13} fill={O2} {...thin} />
            ))}
          </>
        );
      case "plant-tree":
      case "plant-palm":
      case "plant-spiky": {
        const n = d.glyph === "plant-palm" ? 8 : d.glyph === "plant-spiky" ? 7 : 6;
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={PL} {...base} />
            {Array.from({ length: n }, (_, i) => {
              const a = (i / n) * Math.PI * 2 + 0.3;
              if (d.glyph === "plant-tree") return <circle key={i} cx={r2(w / 2 + Math.cos(a) * w * 0.3)} cy={r2(h / 2 + Math.sin(a) * h * 0.3)} r={Math.min(w, h) * 0.15} fill={PL} {...thin} />;
              return <line key={i} x1={w / 2} y1={h / 2} x2={r2(w / 2 + Math.cos(a) * w * 0.46)} y2={r2(h / 2 + Math.sin(a) * h * 0.46)} {...thin} opacity={0.8} />;
            })}
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.1} fill={O2} {...thin} />
          </>
        );
      }
      case "planter": {
        const n = count(w, 28);
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={3} fill={O} {...base} />
            {Array.from({ length: n }, (_, i) => (
              <circle key={i} cx={(w / n) * (i + 0.5)} cy={h / 2} r={Math.min(h * 0.4, w / n / 2)} fill={PL} {...thin} />
            ))}
          </>
        );
      }
      case "green-wall":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill={PL} {...base} />
            <path d={Array.from({ length: count(w, 20) }, (_, i) => `M ${i * 20 + 4} ${h * 0.2} l 8 ${h * 0.6}`).join(" ")} {...thin} fill="none" opacity={0.7} />
          </>
        );
      case "glass":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill="var(--bp-paper)" {...base} />
            <line x1={0} y1={h / 2} x2={w} y2={h / 2} {...thin} opacity={0.7} />
          </>
        );
      case "acoustic": {
        const n = count(w, 20, 1);
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill={O2} {...base} />
            {Array.from({ length: n - 1 }, (_, i) => (
              <line key={i} x1={(w / n) * (i + 1)} y1={0} x2={(w / n) * (i + 1)} y2={h} {...thin} />
            ))}
          </>
        );
      }
      case "booth":
      case "pod":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill={O} {...base} />
            <line x1={w * 0.06} y1={h - 3} x2={w * 0.94} y2={h - 3} stroke="var(--bp-line)" strokeWidth={sw * 2} opacity={0.5} />
            {d.glyph === "pod" ? (
              <>
                {[0.08, 0.7].map((t) => <rect key={t} x={w * t} y={h * 0.08} width={w * 0.22} height={h * 0.7} rx={4} fill={O2} {...thin} />)}
                <rect x={w * 0.38} y={h * 0.2} width={w * 0.24} height={h * 0.45} rx={2} fill={O} {...thin} />
              </>
            ) : (
              <>
                <rect x={w * 0.1} y={h * 0.08} width={w * 0.8} height={h * 0.32} rx={3} fill={O2} {...thin} />
                <circle cx={w / 2} cy={h * 0.62} r={Math.min(w, h) * 0.16} fill={O2} {...thin} />
              </>
            )}
          </>
        );
      case "pendant":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="none" {...dashed} />
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.12} fill="var(--bp-line)" opacity={0.7} />
          </>
        );
      case "pendant-linear":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={Math.min(w, h) / 2} fill="none" {...dashed} />
            <line x1={h / 2} y1={h / 2} x2={w - h / 2} y2={h / 2} stroke="var(--bp-line)" strokeWidth={sw * 1.5} opacity={0.6} />
          </>
        );
      case "rug-round":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={O2} fillOpacity={0.6} {...base} />
            <ellipse cx={w / 2} cy={h / 2} rx={w * 0.4} ry={h * 0.4} fill="none" {...thin} strokeDasharray={`${6 / k} ${4 / k}`} />
          </>
        );
      case "art":
        return <rect x={0} y={0} width={w} height={h} fill="var(--bp-line)" opacity={0.75} />;
      case "logo-wall": {
        const n = count(w, 15);
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill={O2} {...base} />
            {Array.from({ length: n - 1 }, (_, i) => (
              <line key={i} x1={(w / n) * (i + 1)} y1={h * 0.15} x2={(w / n) * (i + 1)} y2={h * 0.85} {...thin} opacity={0.5} />
            ))}
            <rect x={w * 0.3} y={h * 0.45} width={w * 0.4} height={h * 0.55} fill="var(--bp-line)" opacity={0.75} />
          </>
        );
      }
      case "coat-rack":
        return (
          <>
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.42} fill={O} {...base} />
            {[0.785, 2.356, 3.927, 5.498].map((a) => <line key={a} x1={w / 2} y1={h / 2} x2={r2(w / 2 + Math.cos(a) * w * 0.3)} y2={r2(h / 2 + Math.sin(a) * h * 0.3)} {...thin} />)}
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.08} fill="var(--bp-line)" />
          </>
        );
      case "ping-pong":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={2} fill={O} {...base} />
            <rect x={w * 0.02} y={h * 0.03} width={w * 0.96} height={h * 0.94} fill="none" {...thin} />
            <line x1={w * 0.02} y1={h / 2} x2={w * 0.98} y2={h / 2} {...thin} />
            <line x1={w / 2} y1={-h * 0.02} x2={w / 2} y2={h * 1.02} stroke={stroke} strokeWidth={sw * 2.2} />
          </>
        );
      case "foosball":
        return (
          <>
            <rect x={w * 0.07} y={h * 0.1} width={w * 0.86} height={h * 0.8} rx={3} fill={O} {...base} />
            <rect x={w * 0.1} y={h * 0.14} width={w * 0.8} height={h * 0.72} fill={O2} {...thin} />
            {Array.from({ length: 8 }, (_, i) => (
              <line key={i} x1={w * (0.125 + i * 0.107)} y1={0} x2={w * (0.125 + i * 0.107)} y2={h} {...thin} />
            ))}
          </>
        );
      case "screen":
        // 细长的（挂墙电视 / 投影幕）画成实心条；带支架的大屏画出底座
        if (h < 25)
          return (
            <>
              <rect x={0} y={0} width={w} height={h} fill="var(--bp-line)" stroke={stroke} strokeWidth={sw} />
              <line x1={w * 0.04} y1={h / 2} x2={w * 0.96} y2={h / 2} stroke="var(--bp-paper)" strokeWidth={Math.min(h * 0.25, 2)} opacity={0.5} />
            </>
          );
        return (
          <>
            <rect x={w * 0.2} y={h * 0.15} width={w * 0.6} height={h * 0.75} rx={3} fill={O} {...thin} />
            <rect x={0} y={0} width={w} height={Math.min(h * 0.25, 12)} fill="var(--bp-line)" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case "toilet":
        return <><rect x={w * 0.05} y={0} width={w * 0.9} height={h * 0.28} rx={3} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} /><ellipse cx={w / 2} cy={h * 0.62} rx={w * 0.46} ry={h * 0.35} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} /><ellipse cx={w / 2} cy={h * 0.62} rx={w * 0.3} ry={h * 0.23} fill="var(--bp-object-2)" stroke={stroke} strokeWidth={sw} /></>;
      case "table-round":
        return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />;
      case "plant":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="var(--bp-plant)" stroke={stroke} strokeWidth={sw} />
            <path d={`M ${w / 2} ${h * 0.15} L ${w / 2} ${h * 0.85} M ${w * 0.2} ${h / 2} L ${w * 0.8} ${h / 2} M ${w * 0.28} ${h * 0.28} L ${w * 0.72} ${h * 0.72} M ${w * 0.72} ${h * 0.28} L ${w * 0.28} ${h * 0.72}`} stroke={stroke} strokeWidth={sw} opacity={0.6} />
          </>
        );
      case "chair":
        return (
          <>
            <rect x={w * 0.1} y={h * 0.15} width={w * 0.8} height={h * 0.7} rx={w * 0.2} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            <rect x={w * 0.15} y={h * 0.05} width={w * 0.7} height={h * 0.18} rx={w * 0.08} fill="var(--bp-object-2)" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case "sofa":
      case "armchair":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={8} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            <rect x={w * 0.08} y={h * 0.3} width={w * 0.84} height={h * 0.62} rx={6} fill="var(--bp-object-2)" stroke={stroke} strokeWidth={sw} />
            {d.glyph === "sofa" && <line x1={w / 2} y1={h * 0.3} x2={w / 2} y2={h * 0.92} stroke={stroke} strokeWidth={sw} />}
          </>
        );
      case "desk":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            <rect x={w * 0.3} y={h * 0.08} width={w * 0.4} height={h * 0.08} fill="var(--bp-line)" opacity={0.6} />
          </>
        );
      case "desk-l":
        // 与 3D（deskSpec + L_PROP）同一轮廓：主桌面在上沿，侧翼在右
        return (
          <>
            <path d={outlinePath(lDeskOutline(w, h, true, L_PROP))} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
            <rect x={w * 0.15} y={h * L_PROP.main * 0.18} width={w * 0.3} height={h * 0.05} fill="var(--bp-line)" opacity={0.6} />
          </>
        );
      case "whiteboard":
      case "partition":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            <line x1={0} y1={h / 2} x2={w} y2={h / 2} {...thin} opacity={0.6} />
          </>
        );
      case "table-rect":
      case "coffee-table":
      case "counter": {
        const inset = Math.min(w, h) * 0.12;
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={d.glyph === "coffee-table" ? 6 : 3} fill={O} {...base} />
            {d.glyph === "counter" ? <line x1={0} y1={h * 0.45} x2={w} y2={h * 0.45} {...thin} /> : <rect x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} rx={2} fill="none" {...thin} opacity={0.5} />}
          </>
        );
      }
      case "printer":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={3} fill={O} {...base} />
            <rect x={w * 0.12} y={h * 0.12} width={Math.min(w * 0.76, h * 0.9)} height={h * 0.42} rx={2} fill={O2} {...thin} />
          </>
        );
      case "water":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill={O} {...base} />
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.32} fill={O2} {...thin} />
          </>
        );
      case "locker":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill={O} {...base} />
            <line x1={w * 0.15} y1={h * 0.82} x2={w * 0.85} y2={h * 0.82} {...thin} />
          </>
        );
      case "bookshelf":
      case "cabinet":
      case "fridge":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            {d.glyph === "cabinet" || d.glyph === "fridge" ? <line x1={w / 2} y1={0} x2={w / 2} y2={h} stroke={stroke} strokeWidth={sw} /> : null}
            {d.glyph === "bookshelf" ? <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke={stroke} strokeWidth={sw} /> : null}
          </>
        );
      case "stool":
      case "bin":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            <ellipse cx={w / 2} cy={h / 2} rx={w * 0.3} ry={h * 0.3} fill={d.glyph === "bin" ? "var(--bp-object-2)" : "none"} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case "lamp":
        return (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="var(--bp-object-2)" stroke={stroke} strokeWidth={sw} />
            <path d={`M ${w * 0.2} ${h * 0.2} L ${w * 0.8} ${h * 0.8} M ${w * 0.8} ${h * 0.2} L ${w * 0.2} ${h * 0.8}`} stroke={stroke} strokeWidth={sw} opacity={0.7} />
          </>
        );
      case "sink":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />
            {/* 茶水台的水槽在左侧，洗手台居中（与 3D 规格一致） */}
            <rect x={d.key === "kitchen-counter" ? w * 0.12 : (w - Math.min(w * 0.4, 60)) / 2} y={h * 0.2} width={d.key === "kitchen-counter" ? Math.min(w * 0.3, 60) : Math.min(w * 0.4, 60)} height={h * 0.6} rx={6} fill="var(--bp-object-2)" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case "rug":
        return (
          <>
            <rect x={0} y={0} width={w} height={h} rx={4} fill="var(--bp-object-2)" fillOpacity={0.6} stroke={stroke} strokeWidth={sw} />
            <rect x={Math.min(8, w / 6)} y={Math.min(8, h / 6)} width={w - 2 * Math.min(8, w / 6)} height={h - 2 * Math.min(8, h / 6)} rx={3} fill="none" stroke={stroke} strokeWidth={sw * 0.8} strokeDasharray={`${6 / k} ${4 / k}`} />
          </>
        );
      default:
        return <rect x={0} y={0} width={w} height={h} rx={d.glyph === "box" ? 0 : 6} fill="var(--bp-object)" stroke={stroke} strokeWidth={sw} />;
    }
  })();
  return (
    <g data-decor-id={item.id} transform={rectTransform(item.x, item.y, w, h, item.rotation)}>
      {item.flip ? <g transform={`translate(${w} 0) scale(-1 1)`}>{body}</g> : body}
    </g>
  );
}

export function LabelText({ label, selected }: { label: LabelEl; selected?: boolean }) {
  return (
    <g data-decor-id={label.id} transform={`translate(${label.x} ${label.y}) rotate(${label.rotation})`}>
      {selected && <rect x={-6} y={-label.fontSize - 4} width={label.text.length * label.fontSize + 12} height={label.fontSize * 1.4 + 8} fill="none" stroke="var(--info)" strokeWidth={2} strokeDasharray="6 5" />}
      <text fontSize={label.fontSize} fontWeight={600} fill={label.color ?? "var(--muted-foreground)"} letterSpacing={label.fontSize * 0.06}>
        {label.text}
      </text>
    </g>
  );
}

// ── 座位 ────────────────────────────────────────────────────────────────────
export interface SeatGlyphProps {
  seat: SeatEl;
  employee: EmployeeSummary | null;
  department: DepartmentSummary | null;
  lod: Lod;
  hovered: boolean;
  selected: boolean;
  dimmed: boolean;
  dropTarget?: boolean;
  interactive?: boolean;
  style?: RenderStyle;
}

export function SeatGlyph({ seat, employee, department, lod, hovered, selected, dimmed, dropTarget, interactive = true, style = "standard" }: SeatGlyphProps) {
  const render = style === "render";
  const state = seatState(seat);
  const stateLabel = useT("labels.seatState");
  const { w, h } = seat;
  const deptColor = department?.color ?? NEUTRAL_ZONE_COLOR;
  const rot = ((seat.rotation % 360) + 360) % 360;
  const flipText = rot > 90 && rot < 270;
  const stroke = selected ? "var(--info)" : dropTarget ? "var(--success)" : hovered ? "var(--border-strong)" : "var(--seat-stroke)";
  const strokeWidth = selected || dropTarget ? 4 : hovered ? 2.5 : 1.5;
  const name = employee ? shortName(employee.name) : "";
  const fontSize = Math.min(18, Math.max(10, h * 0.3));
  const subSize = Math.max(8, fontSize * 0.62);
  const lShape = seat.style === "desk-l" || seat.style === "desk-l-left";
  const rx = Math.min(8, h / 6);
  // L 形：与 3D 同一轮廓（主桌面在上沿，侧翼伸到下沿）；文字 / 部门色条放在主桌面那一条里
  const lPath = lShape ? outlinePath(lDeskOutline(w, h, seat.style === "desk-l", L_SEAT)) : null;
  const bandH = lShape ? h * L_SEAT.main : h;
  const stripeH = seat.style === "desk-l" ? bandH : h;
  const textY = bandH / 2;

  return (
    <g
      data-seat-id={seat.id}
      transform={rectTransform(seat.x, seat.y, w, h, seat.rotation)}
      opacity={dimmed ? 0.28 : state === "disabled" ? 0.55 : 1}
      className={interactive ? "cursor-pointer" : undefined}
      style={{ filter: hovered && !selected ? "drop-shadow(0 2px 3px rgba(0,0,0,.18))" : undefined }}
    >
      {render ? (
        <RenderedSeatBody seat={seat} deptColor={department?.color ?? null} occupied={state === "occupied"} reserved={state === "reserved"} disabled={state === "disabled"} stroke={selected || dropTarget || hovered ? stroke : "var(--rd-desk-edge)"} strokeWidth={selected || dropTarget || hovered ? strokeWidth : 1} lod={lod} />
      ) : <>
      {lPath ? (
        <path d={lPath} fill="var(--seat-fill)" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      ) : (
        <rect width={w} height={h} rx={rx} fill="var(--seat-fill)" stroke={stroke} strokeWidth={strokeWidth} />
      )}
      {seat.style === "bench" && <line x1={w / 2} y1={2} x2={w / 2} y2={h - 2} stroke="var(--seat-stroke)" strokeWidth={1} strokeDasharray="4 3" />}
      {state === "occupied" && lod === 0 && (lPath ? <path d={lPath} fill={deptColor} opacity={0.4} /> : <rect x={2} y={2} width={w - 4} height={h - 4} rx={5} fill={deptColor} opacity={0.4} />)}
      {state === "occupied" && lod >= 1 && <rect x={4} y={4} width={5} height={stripeH - 8} rx={2.5} fill={deptColor} />}
      {state === "reserved" && (lPath ? <path d={lPath} fill="url(#seat-hatch)" /> : <rect width={w} height={h} rx={rx} fill="url(#seat-hatch)" />)}
      {state === "disabled" && (
        <>
          <line x1={6} y1={6} x2={w - 6} y2={bandH - 6} stroke="var(--seat-sub)" strokeWidth={1.5} />
          <line x1={w - 6} y1={6} x2={6} y2={bandH - 6} stroke="var(--seat-sub)" strokeWidth={1.5} />
        </>
      )}
      </>}
      {lod >= 1 && (
        <g
          transform={flipText ? `rotate(180 ${w / 2} ${textY})` : undefined}
          style={{ pointerEvents: "none" }}
          {...(render ? { stroke: "var(--rd-desk)", strokeWidth: 3, paintOrder: "stroke" } : {})}
        >
          {state === "occupied" && employee ? (
            <>
              <text x={w / 2 + 3} y={lod >= 2 ? textY - subSize * 0.55 : textY} textAnchor="middle" dominantBaseline="central" fontSize={fontSize} fontWeight={600} fill="var(--seat-text)">
                {name}
              </text>
              {lod >= 2 && (
                <text x={w / 2 + 3} y={textY + fontSize * 0.62} textAnchor="middle" dominantBaseline="central" fontSize={subSize} fill="var(--seat-sub)" fontFamily="var(--font-mono)">
                  {seat.code} · {employee.employeeNo}
                </text>
              )}
            </>
          ) : (
            <text x={w / 2} y={textY} textAnchor="middle" dominantBaseline="central" fontSize={subSize + 1} fill="var(--seat-sub)" fontFamily="var(--font-mono)">
              {seat.code}
              {state === "reserved" || state === "disabled" ? ` ${stateLabel(state)}` : ""}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

/** 蓝图图层里通用的 pattern 定义（放在 <defs> 里）。 */
export function BlueprintDefs({ k }: { k: number }) {
  return (
    <>
      <pattern id="seat-hatch" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={8} stroke="var(--seat-sub)" strokeOpacity={0.35} strokeWidth={2} />
      </pattern>
      <pattern id="room-hatch" width={24} height={24} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={24} stroke="var(--bp-line)" strokeOpacity={0.12} strokeWidth={1.5 / Math.max(0.2, k)} />
      </pattern>
      <pattern id="room-stripes" width={40} height={40} patternUnits="userSpaceOnUse">
        <line x1={0} y1={0} x2={40} y2={0} stroke="var(--bp-line)" strokeOpacity={0.18} strokeWidth={2 / Math.max(0.2, k)} />
      </pattern>
    </>
  );
}
