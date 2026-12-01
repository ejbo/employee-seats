"use client";

import { useMemo } from "react";
import { projectTopDown, type TopDownShape } from "@/lib/ai/object-spec-schema";
import type { ObjectSpec } from "@/lib/map/object-spec";

function Shape({ s, fill, stroke, sw }: { s: TopDownShape; fill: string; stroke: string; sw: number }) {
  return s.kind === "circle" ? (
    <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
  ) : (
    <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={fill} stroke={stroke} strokeWidth={sw} />
  );
}

/** 俯视符号（与画布上自定义物件的 ObjectGlyph 同一投影）；可描出选中的部件。 */
export function TopDownPreview({ spec, size = 120, highlightPart = null }: { spec: ObjectSpec; size?: number; highlightPart?: number | null }) {
  const shapes = useMemo(() => projectTopDown(spec), [spec]);
  const hi = useMemo(() => {
    const part = highlightPart !== null ? spec.parts[highlightPart] : undefined;
    return part ? projectTopDown({ ...spec, parts: [part] })[0] : null;
  }, [highlightPart, spec]);
  const [w, d] = spec.footprint;
  const k = size / Math.max(w, d, 1);
  return (
    <svg width={w * k} height={d * k} viewBox={`0 0 ${w} ${d}`} className="overflow-visible rounded border border-border bg-(--bp-paper)">
      <rect x={0} y={0} width={w} height={d} fill="none" stroke="var(--bp-line)" strokeWidth={1 / k} strokeDasharray={`${4 / k} ${3 / k}`} />
      {shapes.map((s, i) => (
        <Shape key={i} s={s} fill="var(--bp-object)" stroke="var(--bp-line)" sw={1 / k} />
      ))}
      {hi && <Shape s={hi} fill="none" stroke="var(--info)" sw={2.5 / k} />}
    </svg>
  );
}
