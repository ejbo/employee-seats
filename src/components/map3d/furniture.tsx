"use client";

import { memo, useMemo } from "react";
import type { FloorScene } from "@/lib/map/types";
import { catalogDef, specFor } from "@/lib/map/catalog";
import { isFixtureType } from "@/lib/map/fixtures";
import type { Palette3D } from "@/lib/map3d/palette";
import { ProceduralInstances, type InstanceItem } from "./procedural-object";

/** All furniture shares geometry batches, including separate glass batches. */
export const Furniture = memo(function Furniture({ decor, objectTypes, p }: { decor: FloorScene["decor"]; objectTypes: FloorScene["objectTypes"]; p: Palette3D }) {
  const items = useMemo(() => {
    const result: InstanceItem[] = [];
    for (const el of decor.elements) {
      // 电梯 / 楼梯由 Fixtures3D 画（带剖切和动画）
      if (el.kind !== "furniture" || isFixtureType(el.typeKey)) continue;
      const spec = (el.typeId && objectTypes?.[el.typeId]?.spec) || specFor(catalogDef(el.typeKey));
      const base = {
        position: [(el.x + el.w / 2) / 100, 0, (el.y + el.h / 2) / 100] as [number, number, number],
        rotationY: -el.rotation * Math.PI / 180,
        scale: [el.w / spec.footprint[0], 1, el.h / spec.footprint[1]] as [number, number, number],
      };
      // InstancedMesh does not support negative scales. Mirror part transforms instead.
      const parts = el.flip ? spec.parts.map((part) => ({ ...part, pos: [-(part.pos?.[0] ?? 0), part.pos?.[1] ?? 0, part.pos?.[2] ?? 0] as [number, number, number], rot: [part.rot?.[0] ?? 0, -(part.rot?.[1] ?? 0), -(part.rot?.[2] ?? 0)] as [number, number, number] })) : spec.parts;
      const solid = parts.filter((part) => part.color !== "$glass");
      const glass = parts.filter((part) => part.color === "$glass");
      result.push({ ...base, key: el.id, spec: { ...spec, parts: solid } });
      if (glass.length) result.push({ ...base, key: `${el.id}:glass`, spec: { ...spec, parts: glass }, transparent: true });
    }
    return result;
  }, [decor.elements, objectTypes]);
  return <ProceduralInstances items={items} p={p} />;
});
