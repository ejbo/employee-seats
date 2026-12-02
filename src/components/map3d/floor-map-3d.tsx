"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { FloorScene } from "@/lib/map/types";
import type { RenderStyle } from "@/lib/map/render-style";
import { useT } from "@/i18n/client";

function Loading3D() {
  const t = useT("map3d");
  return (
    <div className="flex h-full items-center justify-center bg-map-canvas text-sm text-muted-foreground">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      {t("loading")}
    </div>
  );
}

const Scene3D = dynamic(() => import("./scene").then((m) => m.Scene3D), {
  ssr: false,
  loading: () => <Loading3D />,
});

export function FloorMap3D({ scene, style = "standard", onSeatClick }: { scene: FloorScene; style?: RenderStyle; onSeatClick?: (seatId: string) => void }) {
  return <Scene3D scene={scene} renderStyle={style} onSeatClick={onSeatClick} />;
}
