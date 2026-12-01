"use client";

import { FileImage } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { useRenderPrefs } from "@/stores/render-prefs-store";

/** 「图纸」风格的浮动控制条：原图透明度 / 增强 / 叠加矢量。 */
export function DrawingControls({ hasDrawing, allowVectorToggle = true, className = "bottom-3" }: { hasDrawing: boolean; allowVectorToggle?: boolean; className?: string }) {
  const { drawingOpacity, enhance, vectorOverlay, set } = useRenderPrefs();
  return (
    <div data-ui className={cn("absolute left-1/2 z-10 flex max-w-[calc(100%-2rem)] -translate-x-1/2", className, "items-center gap-3 rounded-xl border border-border bg-surface/95 px-3 py-1.5 text-xs shadow-lift backdrop-blur")}>
      <FileImage className="h-3.5 w-3.5 shrink-0 text-subtle" />
      {hasDrawing ? (
        <>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">原图</span>
            <input aria-label="原图纸不透明度" type="range" min={0.2} max={1} step={0.05} value={drawingOpacity} onChange={(e) => set({ drawingOpacity: Number(e.target.value) })} className="w-20 accent-(--info)" />
          </label>
          <label className="flex items-center gap-1.5">
            <Switch checked={enhance} onCheckedChange={(v) => set({ enhance: v })} aria-label="增强原图纸" />
            <span className="text-muted-foreground">增强</span>
          </label>
          {allowVectorToggle && (
            <label className="flex items-center gap-1.5">
              <Switch checked={vectorOverlay} onCheckedChange={(v) => set({ vectorOverlay: v })} aria-label="叠加矢量墙体" />
              <span className="text-muted-foreground">叠加墙体</span>
            </label>
          )}
        </>
      ) : (
        <span className="text-muted-foreground">这一层还没有图纸，显示的是矢量线稿；「导入 → 导入户型图」后可对照原图</span>
      )}
    </div>
  );
}
