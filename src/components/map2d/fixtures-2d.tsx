"use client";

/**
 * 楼梯 / 电梯的 2D 画法（局部坐标：原点在中心，+y 为入口 / 门的一侧）。
 * - 标准 / 图纸：建筑平面图画法（梯段、踏步线、扶手、上行箭头；轿厢 + 对角线 + 门扇）
 * - 渲染：踏步明暗随高度变化、扶手投影、上行箭头依次点亮；电梯门周期性开合、轿厢灯光外溢、到站灯
 * 动画全是 CSS（globals.css 的 fx-*），减弱动态效果时自动停。
 */
import type { CSSProperties } from "react";
import { fixturePhase, FLOOR_TO_FLOOR, type ElevatorPlan, type Fixture, type StairPlan } from "@/lib/map/fixtures";
import type { RenderStyle } from "@/lib/map/render-style";
import type { Pt } from "@/lib/map/rectilinear";
import { useT } from "@/i18n/client";

const DOOR_PERIOD = 10;

export function fixtureTransform(f: Fixture): string {
  const { cx, cy, rot } = f.frame;
  return rot ? `translate(${cx} ${cy}) rotate(${rot})` : `translate(${cx} ${cy})`;
}

/** 房间派生的楼梯 / 电梯（物件来源的由 ObjectGlyph 画） */
export function RoomFixtures({ fixtures, style, k }: { fixtures: Fixture[]; style: RenderStyle; k: number }) {
  return (
    <g style={{ pointerEvents: "none" }}>
      {fixtures.map((f) =>
        f.source === "room" ? (
          <g key={f.id} transform={fixtureTransform(f)}>
            <FixtureBody fixture={f} style={style} k={k} />
          </g>
        ) : null,
      )}
    </g>
  );
}

export function FixtureBody({ fixture, style, k }: { fixture: Fixture; style: RenderStyle; k: number }) {
  return fixture.kind === "stairs" ? (
    <StairsBody plan={fixture.plan} style={style} k={k} W={fixture.frame.W} D={fixture.frame.D} rot={fixture.frame.rot} standalone={fixture.source === "object"} />
  ) : (
    <ElevatorBody plan={fixture.plan} style={style} k={k} W={fixture.frame.W} D={fixture.frame.D} id={fixture.id} standalone={fixture.source === "object"} />
  );
}

// ── 楼梯 ────────────────────────────────────────────────────────────────────
/** 沿折线等距取点和方向 */
function samplePath(pts: Pt[], step: number): { p: Pt; angle: number }[] {
  const out: { p: Pt; angle: number }[] = [];
  let carry = step / 2;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    let d = carry;
    for (; d < len; d += step) out.push({ p: [ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len], angle });
    carry = d - len;
  }
  return out;
}

function StairsBody({ plan, style, k, W, D, rot, standalone }: { plan: StairPlan; style: RenderStyle; k: number; W: number; D: number; rot: number; standalone: boolean }) {
  const up = useT("floor.map")("up");
  const ink = style === "drawing" ? "var(--dw-ink)" : "var(--bp-line)";
  const hair = 1.2 / k;
  const start = plan.path[0];
  const end = plan.path[plan.path.length - 1];
  const prev = plan.path[plan.path.length - 2];
  const arrowAngle = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
  const head = Math.min(26, W * 0.12);
  const arrowHead = `M ${end[0] - head * Math.cos(arrowAngle - 0.45)} ${end[1] - head * Math.sin(arrowAngle - 0.45)} L ${end[0]} ${end[1]} L ${end[0] - head * Math.cos(arrowAngle + 0.45)} ${end[1] - head * Math.sin(arrowAngle + 0.45)}`;
  const label = Math.max(14, Math.min(30, 12 / k));
  const rails = plan.well
    ? [plan.well.x - 5, plan.well.x + plan.well.w + 5].map((x) => ({ x, y1: plan.well!.y, y2: plan.well!.y + plan.well!.h }))
    : standalone
      ? [-W / 2 + 5, W / 2 - 5].map((x) => ({ x, y1: plan.flights[0].y, y2: plan.flights[0].y + plan.flights[0].h }))
      : [];

  if (style !== "render") {
    return (
      <g fill="none" stroke={ink} strokeWidth={hair}>
        {standalone && <rect x={-W / 2} y={-D / 2} width={W} height={D} />}
        {plan.flights.map((f, i) => (
          <g key={i}>
            <rect x={f.x} y={f.y} width={f.w} height={f.h} />
            {f.steps.map((s, j) => (
              <line key={j} x1={s.x} y1={s.nose} x2={s.x + s.w} y2={s.nose} strokeOpacity={0.75} />
            ))}
          </g>
        ))}
        {plan.well && <rect x={plan.well.x} y={plan.well.y} width={plan.well.w} height={plan.well.h} />}
        {rails.map((r, i) => (
          <line key={i} x1={r.x} y1={r.y1} x2={r.x} y2={r.y2} strokeWidth={hair * 1.6} />
        ))}
        <polyline points={plan.path.map((p) => p.join(",")).join(" ")} strokeWidth={hair * 1.3} />
        <path d={arrowHead} strokeWidth={hair * 1.3} />
        <circle cx={start[0]} cy={start[1]} r={4 / k + 2} fill={ink} stroke="none" />
        {/* 文字反向旋转，任何朝向都正着读 */}
        <text transform={`translate(${start[0]} ${start[1] + label * 1.1}) rotate(${-rot})`} textAnchor="middle" dominantBaseline="central" fontSize={label} fontWeight={600} fill={ink} stroke="none">
          {up}
        </text>
      </g>
    );
  }

  const chevrons = samplePath(plan.path, 52);
  const total = chevrons.length;
  return (
    <g>
      {standalone && <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="var(--rd-concrete)" />}
      {plan.well && <rect x={plan.well.x} y={plan.well.y} width={plan.well.w} height={plan.well.h} fill="var(--rd-shaft)" fillOpacity={0.75} />}
      {plan.landings.map((l, i) => (
        <g key={i}>
          <rect x={l.x} y={l.y} width={l.w} height={l.h} fill="var(--rd-stone)" />
          <rect x={l.x} y={l.y} width={l.w} height={l.h} fill="#fff" fillOpacity={(l.top / FLOOR_TO_FLOOR) * 0.3} />
        </g>
      ))}
      {plan.flights.map((f, i) => (
        <g key={i}>
          {f.steps.map((s, j) => {
            const shadowY = f.dir === -1 ? s.nose : s.nose - 5;
            return (
              <g key={j}>
                <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="var(--rd-stone)" />
                <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="#fff" fillOpacity={(s.top / FLOOR_TO_FLOOR) * 0.32} />
                <rect x={s.x} y={shadowY} width={s.w} height={5} fill="#000" fillOpacity={0.1} />
                <line x1={s.x} y1={s.nose} x2={s.x + s.w} y2={s.nose} stroke="var(--rd-stone-nose)" strokeWidth={2.4} />
              </g>
            );
          })}
        </g>
      ))}
      {rails.map((r, i) => (
        <g key={i}>
          <line x1={r.x + 4} y1={r.y1 + 6} x2={r.x + 4} y2={r.y2 + 6} stroke="#000" strokeOpacity={0.18} strokeWidth={5} strokeLinecap="round" />
          <line x1={r.x} y1={r.y1} x2={r.x} y2={r.y2} stroke="var(--rd-rail)" strokeWidth={5} strokeLinecap="round" />
        </g>
      ))}
      <g fill="none" stroke="var(--info)" strokeWidth={Math.max(3, 1.6 / k)} strokeLinecap="round" strokeLinejoin="round">
        {chevrons.map((c, i) => (
          <path
            key={i}
            className="fx-chevron"
            d="M -9 -12 L 3 0 L -9 12"
            transform={`translate(${c.p[0]} ${c.p[1]}) rotate(${c.angle})`}
            opacity={0.15}
            style={{ animationDelay: `${((i - total) * 2.4) / Math.max(total, 1)}s` } as CSSProperties}
          />
        ))}
      </g>
      <g transform={`translate(${start[0]} ${start[1] + label * 0.9}) rotate(${-rot})`}>
        <rect x={-label * 0.75} y={-label * 0.62} width={label * 1.5} height={label * 1.24} rx={label * 0.3} fill="var(--rd-label-bg)" />
        <text textAnchor="middle" dominantBaseline="central" fontSize={label * 0.85} fontWeight={700} fill="var(--rd-label)">
          {up}
        </text>
      </g>
    </g>
  );
}

// ── 电梯 ────────────────────────────────────────────────────────────────────
function ElevatorBody({ plan, style, k, W, D, id, standalone }: { plan: ElevatorPlan; style: RenderStyle; k: number; W: number; D: number; id: string; standalone: boolean }) {
  const { car, doorW, frontY } = plan;
  const half = doorW / 2;
  const wallT = 10;
  // 物件来源的电梯自己画井道墙（房间来源的墙由房间派生）
  const shaftWalls = standalone
    ? [
        { x: -W / 2, y: -D / 2, w: W, h: wallT },
        { x: -W / 2, y: -D / 2, w: wallT, h: D },
        { x: W / 2 - wallT, y: -D / 2, w: wallT, h: D },
        { x: -W / 2, y: D / 2 - wallT, w: W / 2 - half, h: wallT },
        { x: half, y: D / 2 - wallT, w: W / 2 - half, h: wallT },
      ]
    : [];

  if (style !== "render") {
    const ink = style === "drawing" ? "var(--dw-ink)" : "var(--bp-line)";
    const hair = 1.2 / k;
    return (
      <g fill="none" stroke={ink} strokeWidth={hair}>
        {shaftWalls.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={style === "drawing" ? "var(--dw-ink)" : "var(--bp-wall)"} stroke="none" />
        ))}
        <rect x={car.x} y={car.y} width={car.w} height={car.h} />
        <line x1={car.x} y1={car.y} x2={car.x + car.w} y2={car.y + car.h} strokeOpacity={0.55} />
        <line x1={car.x + car.w} y1={car.y} x2={car.x} y2={car.y + car.h} strokeOpacity={0.55} />
        <rect x={-half} y={frontY - 9} width={half - 1} height={4} fill={ink} stroke="none" />
        <rect x={1} y={frontY - 9} width={half - 1} height={4} fill={ink} stroke="none" />
      </g>
    );
  }

  const phase = fixturePhase(id, DOOR_PERIOD);
  const anim = (slide: number): CSSProperties => ({ animationDelay: `${-phase}s`, ["--slide" as string]: `${slide}px` });
  const lamp = Math.max(8, Math.min(16, 7 / k));
  return (
    <g>
      {standalone && <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="var(--rd-shaft)" />}
      {shaftWalls.map((r, i) => (
        <g key={i}>
          <rect x={r.x + 4} y={r.y + 6} width={r.w} height={r.h} fill="var(--rd-shadow)" />
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="var(--rd-wall)" />
        </g>
      ))}
      {/* 轿厢：拉丝钢地板 + 内壁 + 后壁扶手 */}
      <rect x={car.x} y={car.y} width={car.w} height={car.h} rx={2} fill="url(#rd-steel) var(--rd-steel)" stroke="var(--rd-steel-2)" strokeWidth={2.5} />
      <rect x={car.x + 6} y={car.y + 6} width={car.w - 12} height={car.h - 14} fill="none" stroke="var(--rd-steel-3)" strokeOpacity={0.7} strokeWidth={1} />
      <line x1={car.x + 10} y1={car.y + 7} x2={car.x + car.w - 10} y2={car.y + 7} stroke="var(--rd-steel-3)" strokeWidth={3.5} strokeLinecap="round" />
      {/* 开门时轿厢点亮、灯光洒到门外 */}
      <rect className="fx-car-light" x={car.x} y={car.y} width={car.w} height={car.h} fill="var(--rd-car-light)" opacity={0} style={{ animationDelay: `${-phase}s`, mixBlendMode: "screen" }} />
      <polygon
        className="fx-car-light"
        points={`${-half},${frontY} ${half},${frontY} ${half + 32},${frontY + 90} ${-half - 32},${frontY + 90}`}
        fill="url(#rd-car-spill)"
        opacity={0}
        style={{ animationDelay: `${-phase}s` }}
      />
      {/* 门套 + 两扇中分门 */}
      <rect x={-half - 6} y={frontY - 10} width={6} height={10} fill="var(--rd-frame)" />
      <rect x={half} y={frontY - 10} width={6} height={10} fill="var(--rd-frame)" />
      <g className="fx-door" style={anim(-(half - 3))}>
        <rect x={-half} y={frontY - 8} width={half} height={5} fill="url(#rd-door-steel) var(--rd-steel)" stroke="var(--rd-steel-2)" strokeWidth={0.8} />
      </g>
      <g className="fx-door" style={anim(half - 3)}>
        <rect x={0} y={frontY - 8} width={half} height={5} fill="url(#rd-door-steel) var(--rd-steel)" stroke="var(--rd-steel-2)" strokeWidth={0.8} />
      </g>
      {/* 到站灯 + 召唤按钮（门外右侧） */}
      <g transform={`translate(${half + 18} ${frontY + 12})`}>
        <circle r={lamp * 0.62} fill="var(--rd-frame)" />
        <path className="fx-lantern" d={`M ${-lamp * 0.32} ${lamp * 0.18} L 0 ${-lamp * 0.3} L ${lamp * 0.32} ${lamp * 0.18} Z`} fill="var(--rd-lantern)" opacity={0.6} style={{ animationDelay: `${-phase}s` }} />
      </g>
    </g>
  );
}
