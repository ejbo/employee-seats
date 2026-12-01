"use client";

/**
 * 「渲染」风格的俯视画法：家具 / 工位直接用 3D 规格（ObjectSpec）的俯视投影上色，2D 与 3D 一致。
 * 投影按部件顶高排序（矮的先画）；阴影统一朝世界坐标右下方，长度随部件高度，所以旋转过的家具影子方向也一致。
 */
import { memo } from "react";
import type { ObjectSpec } from "@/lib/map/object-spec";
import { projectTopDown } from "@/lib/ai/object-spec-schema";
import { L_SEAT, lDeskOutline, seatLayout } from "@/lib/map/object-specs";
import type { SeatEl } from "@/lib/map/types";
import { dressSeat, type DressingItem } from "@/lib/map/workstation-dressing";

const TOKEN_FILL: Record<string, string> = {
  $desk: "var(--rd-desk)",
  $frame: "var(--rd-frame)",
  $chair: "var(--rd-chair)",
  $accent: "var(--info)",
  $screen: "var(--rd-screen)",
  $metal: "var(--rd-metal)",
  $leaf: "var(--rd-leaf)",
  $pot: "var(--rd-pot)",
  $wood: "var(--rd-wood-obj)",
  $fabric: "var(--rd-fabric)",
  $glass: "var(--rd-glass)",
  $stone: "var(--rd-marble)",
  $cushion: "var(--rd-cushion)",
  $light: "var(--rd-light)",
};

const fillOf = (color: string, accent?: string | null) => (color === "$chair" && accent ? accent : (TOKEN_FILL[color] ?? color));

/** 世界方向的阴影偏移换算到物件局部（局部坐标随 rotation 转过） */
export function shadowOffset(length: number, rotation: number): [number, number] {
  const a = (-rotation * Math.PI) / 180;
  const wx = length * 0.55;
  const wy = length * 0.8;
  return [Math.round((wx * Math.cos(a) - wy * Math.sin(a)) * 100) / 100, Math.round((wx * Math.sin(a) + wy * Math.cos(a)) * 100) / 100];
}

const projCache = new WeakMap<ObjectSpec, ReturnType<typeof projectTopDown>>();
function projected(spec: ObjectSpec) {
  let hit = projCache.get(spec);
  if (!hit) {
    hit = projectTopDown(spec);
    projCache.set(spec, hit);
  }
  return hit;
}

/** 规格俯视投影：画到 w × h 的局部矩形（原点左上） */
export const SpecTopDown = memo(function SpecTopDown({ spec, w, h, rotation, flip = false, accent, stroke, strokeWidth }: { spec: ObjectSpec; w: number; h: number; rotation: number; flip?: boolean; accent?: string | null; stroke?: string; strokeWidth?: number }) {
  const [fw, fd] = spec.footprint;
  const sx = w / fw;
  const sy = h / fd;
  const shapes = projected(spec).map((s) => ({ ...s, x: flip ? fw - s.x - s.w : s.x }));
  const shape = (s: (typeof shapes)[number], i: number, dx = 0, dy = 0, fill?: string) => {
    const x = s.x * sx + dx;
    const y = s.y * sy + dy;
    const ww = s.w * sx;
    const hh = s.h * sy;
    const f = fill ?? fillOf(s.color, accent);
    return s.kind === "circle" ? (
      <ellipse key={i} cx={x + ww / 2} cy={y + hh / 2} rx={ww / 2} ry={hh / 2} fill={f} />
    ) : (
      <rect key={i} x={x} y={y} width={ww} height={hh} rx={Math.min(ww, hh) * 0.14} fill={f} />
    );
  };
  return (
    <>
      <g fill="#000" style={{ opacity: "var(--rd-shadow-o, 0.16)" }}>
        {shapes.map((s, i) => {
          const [dx, dy] = shadowOffset(Math.min(28, s.top * 0.16), rotation);
          return shape(s, i, dx, dy, "#000");
        })}
      </g>
      <g stroke="rgba(0,0,0,0.16)" strokeWidth={0.5}>
        {shapes.map((s, i) => shape(s, i))}
      </g>
      {stroke && <rect x={0} y={0} width={w} height={h} fill="none" stroke={stroke} strokeWidth={strokeWidth} rx={3} />}
    </>
  );
});

/** 桌面装饰的俯视画法（与 3D 同一份 dressSeat 结果）；(cx, cy) 是桌面中心 */
function DeskItem({ item, cx, cy }: { item: DressingItem; cx: number; cy: number }) {
  const t = `translate(${cx + item.x} ${cy + item.z}) rotate(${(-item.rot * 180) / Math.PI})`;
  switch (item.kind) {
    case "plant":
      return (
        <g transform={t}>
          <circle r={8} fill="var(--rd-leaf)" />
          <circle cx={2.5} cy={-2} r={4.5} fill="#86af7e" />
        </g>
      );
    case "succulent":
      return <circle transform={t} r={4.5} fill="#7fae6f" stroke="var(--rd-marble)" strokeWidth={1} />;
    case "lamp":
      return (
        <g transform={t}>
          <circle cy={-4} r={6} fill="var(--rd-frame)" />
          <rect x={-0.8} y={-4} width={1.6} height={12} fill="var(--rd-metal)" />
          <circle cy={8} r={6.5} fill="var(--rd-frame)" />
          <circle cy={8} r={3} fill="var(--rd-light)" />
        </g>
      );
    case "photo":
      return <rect transform={t} x={-6.5} y={-2} width={13} height={4} rx={1} fill="var(--rd-frame)" />;
    case "books":
      return (
        <g transform={t}>
          <rect x={-11} y={-8} width={22} height={16} rx={1.5} fill="#8eaaa0" />
          <rect x={-9} y={-7} width={19} height={14} rx={1.5} fill="#748b9e" transform="rotate(-6)" />
        </g>
      );
    case "pen-cup":
      return <circle transform={t} r={3.5} fill="var(--rd-metal)" />;
    case "mug":
      return (
        <g transform={t}>
          <rect x={2.5} y={-1.5} width={4} height={3} rx={1} fill={item.color} />
          <circle r={4} fill={item.color} />
          <circle r={3} fill="#5b3a26" opacity={0.85} />
        </g>
      );
    case "notebook":
      return (
        <g transform={t}>
          <rect x={-7.5} y={-10.5} width={15} height={21} rx={1} fill="#4d5b6a" />
          <rect x={-6.5} y={-10} width={13.5} height={20} fill="#f2efe9" />
        </g>
      );
  }
}

/** 工位俯视：阴影 + 桌面 + 显示器 + 椅子（椅子是部门色）+ 桌面装饰。原点左上，正面（椅子）朝 +y。 */
export function RenderedSeatBody({ seat, deptColor, occupied, reserved, disabled, stroke, strokeWidth, lod }: { seat: SeatEl; deptColor: string | null; occupied: boolean; reserved: boolean; disabled: boolean; stroke: string; strokeWidth: number; lod: 0 | 1 | 2 }) {
  const { w, h } = seat;
  const lShape = seat.style === "desk-l" || seat.style === "desk-l-left";
  // 与 3D 同一轮廓 / 摆法（object-specs.ts 的 lDeskOutline / seatLayout）
  const deskPath = lShape ? `M ${lDeskOutline(w, h, seat.style === "desk-l", L_SEAT).map((p) => p.join(" ")).join(" L ")} Z` : null;
  const layout = seatLayout(seat.style, w, h);
  const dress = dressSeat(seat, disabled ? "disabled" : reserved ? "reserved" : occupied ? "occupied" : "free");
  const chairCx = w / 2 + layout.chair[0] + dress.chair.dx;
  const chairCy = h / 2 + layout.chair[1] + dress.chair.dz;
  const chairRot = (-dress.chair.rot * 180) / Math.PI;
  const monitorCx = w / 2 + layout.monitor[0];
  const [sdx, sdy] = shadowOffset(12, seat.rotation);
  const [cdx, cdy] = shadowOffset(9, seat.rotation);
  const chairFill = occupied ? (deptColor ?? "var(--rd-chair)") : "var(--rd-metal)";
  const monitorW = Math.min(55, (lShape ? w * (1 - L_SEAT.wing) : w) * 0.45);
  return (
    <>
      {/* 阴影 */}
      <g fill="#000" style={{ opacity: "var(--rd-shadow-o, 0.16)" }}>
        {deskPath ? <path d={deskPath} transform={`translate(${sdx} ${sdy})`} /> : <rect x={sdx} y={sdy} width={w} height={h} rx={4} />}
        {!disabled && <rect x={chairCx - 22 + cdx} y={chairCy - 22 + cdy} width={44} height={44} rx={13} />}
      </g>
      {/* 椅子 */}
      {!disabled && (
        <g transform={`rotate(${chairRot} ${chairCx} ${chairCy})`}>
          <rect x={chairCx - 22} y={chairCy - 20} width={44} height={40} rx={13} fill={chairFill} />
          <rect x={chairCx - 20} y={chairCy + 13} width={40} height={9} rx={4} fill={chairFill} stroke="rgba(0,0,0,0.25)" strokeWidth={0.8} />
          <rect x={chairCx - 25} y={chairCy - 12} width={4} height={18} rx={2} fill="var(--rd-frame)" />
          <rect x={chairCx + 21} y={chairCy - 12} width={4} height={18} rx={2} fill="var(--rd-frame)" />
        </g>
      )}
      {/* 桌面 */}
      {deskPath ? <path d={deskPath} fill="var(--rd-desk)" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" /> : <rect width={w} height={h} rx={4} fill="var(--rd-desk)" stroke={stroke} strokeWidth={strokeWidth} />}
      {reserved && (deskPath ? <path d={deskPath} fill="url(#seat-hatch)" /> : <rect width={w} height={h} rx={4} fill="url(#seat-hatch)" />)}
      {occupied && lod === 0 && (deskPath ? <path d={deskPath} fill={deptColor ?? "var(--rd-chair)"} fillOpacity={0.3} /> : <rect width={w} height={h} rx={4} fill={deptColor ?? "var(--rd-chair)"} fillOpacity={0.3} />)}
      {/* 桌面装饰 */}
      {!disabled && lod >= 1 && dress.items.map((item, i) => <DeskItem key={i} item={item} cx={w / 2} cy={h / 2} />)}
      {/* 显示器（屏幕朝人，贴后沿）；双屏两块向内转 */}
      {!disabled && lod >= 1 && !dress.dual && (
        <g>
          <rect x={monitorCx - 9} y={4} width={18} height={9} rx={2} fill="var(--rd-metal)" />
          <rect x={monitorCx - monitorW / 2} y={10} width={monitorW} height={4.5} rx={1.5} fill="var(--rd-screen)" />
          {occupied && <rect x={monitorCx - monitorW / 2 + 2} y={14} width={monitorW - 4} height={1.2} fill="var(--rd-glass)" opacity={0.9} />}
        </g>
      )}
      {!disabled && lod >= 1 && dress.dual && (
        <g transform={`translate(${w / 2 + dress.dual.x} ${h / 2 + layout.monitor[1]})`}>
          <rect x={-8} y={-12} width={16} height={12} rx={2} fill="var(--rd-metal)" />
          {[-1, 1].map((sd) => (
            <g key={sd} transform={`translate(${sd * 27.5} -4) rotate(${sd * 10})`}>
              <rect x={-26.5} y={-1.5} width={53} height={4} rx={1.5} fill="var(--rd-screen)" />
              {occupied && <rect x={-24} y={2.5} width={48} height={1.2} fill="var(--rd-glass)" opacity={0.9} />}
            </g>
          ))}
        </g>
      )}
      {occupied && lod >= 1 && <rect x={lShape && seat.style === "desk-l-left" ? w * L_SEAT.wing + 6 : 6} y={(lShape ? h * L_SEAT.main : h) - 6} width={(lShape ? w * (1 - L_SEAT.wing) : w) - 12} height={3} rx={1.5} fill={deptColor ?? "var(--rd-chair)"} />}
      {disabled && (
        <>
          <line x1={6} y1={6} x2={w - 6} y2={h - 6} stroke="var(--seat-sub)" strokeWidth={1.5} />
          <line x1={w - 6} y1={6} x2={6} y2={h - 6} stroke="var(--seat-sub)" strokeWidth={1.5} />
        </>
      )}
    </>
  );
}
