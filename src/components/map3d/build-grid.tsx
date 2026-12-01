"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";

/** The edit grid sits above room floors so snap spacing remains visible indoors. */
export function BuildGrid({ width, height, step, color }: { width: number; height: number; step: number; color: string }) {
  const geometry = useMemo(() => {
    const points: number[] = [];
    const spacing = Math.max(step, 5, Math.ceil(Math.max(width, height) / 1000));
    for (let x = 0; x <= width; x += spacing) points.push(x / 100, 0.024, 0, x / 100, 0.024, height / 100);
    for (let y = 0; y <= height; y += spacing) points.push(0, 0.024, y / 100, width / 100, 0.024, y / 100);
    return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  }, [width, height, step]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <lineSegments geometry={geometry}><lineBasicMaterial color={color} transparent opacity={0.2} depthWrite={false} /></lineSegments>;
}
