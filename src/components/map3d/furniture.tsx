"use client";

import { memo, useMemo } from "react";
import type { FloorScene } from "@/lib/map/types";
import { catalogDef, specFor } from "@/lib/map/catalog";
import { isFixtureType } from "@/lib/map/fixtures";
import { surfaceElevation } from "@/lib/map/mount";
import type { Palette3D } from "@/lib/map3d/palette";
import { ProceduralInstances, type InstanceItem } from "./procedural-object";

/**
 * 整层家具共用实例化批次（玻璃 / 灯光部件自动分到各自的批次）。
 * 桌面物件（台灯、咖啡机…）抬到下面台面的高度：家具台面与工位桌面都算（mount.ts）。
 */
export const Furniture = memo(function Furniture({ decor, seats, objectTypes, p }: { decor: FloorScene["decor"]; seats: FloorScene["seats"]; objectTypes: FloorScene["objectTypes"]; p: Palette3D }) {
  const items = useMemo(() => {
    const result: InstanceItem[] = [];
    const surfaces = [...decor.elements.filter((el) => el.kind === "furniture"), ...seats];
    for (const el of decor.elements) {
      // 电梯 / 楼梯由 Fixtures3D 画（带剖切和动画）
      if (el.kind !== "furniture" || isFixtureType(el.typeKey)) continue;
      const spec = (el.typeId && objectTypes?.[el.typeId]?.spec) || specFor(catalogDef(el.typeKey));
      const y = surfaceElevation(el, surfaces) / 100;
      // InstancedMesh 不支持负缩放：镜像改为翻转部件
      const parts = el.flip ? spec.parts.map((part) => ({ ...part, pos: [-(part.pos?.[0] ?? 0), part.pos?.[1] ?? 0, part.pos?.[2] ?? 0] as [number, number, number], rot: [part.rot?.[0] ?? 0, -(part.rot?.[1] ?? 0), -(part.rot?.[2] ?? 0)] as [number, number, number] })) : spec.parts;
      result.push({
        key: el.id,
        spec: parts === spec.parts ? spec : { ...spec, parts },
        position: [(el.x + el.w / 2) / 100, y, (el.y + el.h / 2) / 100],
        rotationY: -el.rotation * Math.PI / 180,
        scale: [el.w / spec.footprint[0], 1, el.h / spec.footprint[1]],
      });
    }
    return result;
  }, [decor.elements, objectTypes, seats]);
  return <ProceduralInstances items={items} p={p} />;
});
