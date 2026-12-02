"use client";

import { useState } from "react";
import { Download, FileImage, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { FloorScene } from "@/lib/map/types";
import { downloadBlob, serializeMapSvg, svgToBlob, svgToPngBlob } from "@/lib/map/export";
import { withBasePath } from "@/lib/base-path";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** 等 2D 地图挂载出 svg（从 3D 切回 2D 后） */
async function waitForSvg(ref: React.RefObject<SVGSVGElement | null>, timeoutMs = 3000): Promise<SVGSVGElement | null> {
  const start = performance.now();
  while (!ref.current && performance.now() - start < timeoutMs) await new Promise((r) => setTimeout(r, 50));
  // 再等两帧让底图 / 文字布局稳定
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return ref.current;
}

export function ExportMenu({
  scene,
  officeName,
  svgRef,
  view = "2d",
  onSwitchTo2D,
}: {
  scene: FloorScene;
  officeName: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** 当前视图；3D 时导出图片会先切回 2D */
  view?: "2d" | "3d";
  onSwitchTo2D?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const t = useT("floor.export");
  const base = `${officeName}-${scene.floor.name}`.replace(/[\\/:*?"<>|]+/g, "_");
  const bounds = { x: 0, y: 0, w: scene.floor.width, h: scene.floor.height };

  async function run(kind: "svg" | "png") {
    setBusy(true);
    if (view === "3d" && onSwitchTo2D) onSwitchTo2D();
    const svg = view === "3d" ? await waitForSvg(svgRef) : svgRef.current;
    if (!svg) {
      toast.error(t("needs2D"));
      setBusy(false);
      return;
    }
    try {
      const text = serializeMapSvg(svg, bounds);
      if (kind === "svg") downloadBlob(svgToBlob(text), `${base}.svg`);
      else downloadBlob(await svgToPngBlob(text, Math.min(4000, Math.max(1600, scene.floor.width))), `${base}.png`);
      toast.success(t("done"));
    } catch (e) {
      // The renderer's own messages aren't localized; keep them in the console.
      console.error("[export]", e);
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8" disabled={busy} data-tour="export">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          {t("button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{t("plan")}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void run("png")}>
          <FileImage className="mr-2 h-4 w-4" />
          {t("png")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("svg")}>
          <FileImage className="mr-2 h-4 w-4" />
          {t("svg")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("seatList")}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={withBasePath(`/api/exports/seats.xlsx?floorId=${scene.floor.id}`)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            {t("excelFloor")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={withBasePath(`/api/exports/seats.xlsx?officeId=${scene.floor.officeId}`)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            {t("excelOffice")}
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
