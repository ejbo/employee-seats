"use client";

import { useStore } from "zustand";
import {
  Armchair,
  CircleHelp,
  DoorOpen,
  Square,
  Grid3x3,
  Hand,
  Image as ImageIcon,
  LayoutGrid,
  MousePointer2,
  PenLine,
  Redo2,
  Sofa,
  SquareDashed,
  Type,
  Undo2,
} from "lucide-react";
import { redo, undo, useEditorStore, type Tool } from "@/stores/editor-store";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type PaletteTool = Extract<Tool, "select" | "pan" | "seat" | "room" | "zone" | "wall" | "door" | "label" | "furniture" | "image">;

const TOOLS: { key: PaletteTool; hint: string; icon: typeof MousePointer2 }[] = [
  { key: "select", hint: "V", icon: MousePointer2 },
  { key: "pan", hint: "H", icon: Hand },
  { key: "seat", hint: "S", icon: Armchair },
  { key: "room", hint: "R", icon: Square },
  { key: "zone", hint: "Z", icon: SquareDashed },
  { key: "wall", hint: "W", icon: PenLine },
  { key: "door", hint: "D", icon: DoorOpen },
  { key: "label", hint: "T", icon: Type },
  { key: "furniture", hint: "F", icon: Sofa },
  { key: "image", hint: "B", icon: ImageIcon },
];

export function ToolPalette({
  view = "2d",
  libraryOpen,
  onToggleLibrary,
  showGrid,
  onToggleGrid,
  onArray,
  onHelp,
}: {
  view?: "2d" | "3d";
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  onArray: () => void;
  onHelp: () => void;
}) {
  const t = useT("editor.tools");
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  const canUndo = useStore(useEditorStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useEditorStore.temporal, (s) => s.futureStates.length > 0);

  return (
    <TooltipProvider delayDuration={300}>
      <div data-ui data-tour="editor-tools" className="absolute left-3 top-3 z-10 flex flex-col gap-1 rounded-xl border border-border bg-surface/95 p-1 shadow-pop backdrop-blur">
        {TOOLS.filter((item) => view !== "3d" || item.key !== "image").map(({ key, hint, icon: Icon }) => {
          const label = t(key);
          return (
          <Tooltip key={key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => {
                  if (key === "furniture") onToggleLibrary();
                  else setTool(key);
                }}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg transition",
                  (key === "furniture" ? libraryOpen : tool === key) ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
                aria-label={label}
                data-tour={key === "room" ? "editor-room-tool" : key === "furniture" ? "editor-library-tool" : `editor-tool-${key}`}
              >
                <Icon className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {label} <kbd className="ml-1 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">{hint}</kbd>
            </TooltipContent>
          </Tooltip>
          );
        })}

        <div className="my-0.5 h-px bg-border" />
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={onArray} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label={t("seatArray")}>
              <LayoutGrid className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("seatArray")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={onHelp} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label={t("shortcuts")} data-tour="editor-help">
              <CircleHelp className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("shortcuts")} <kbd className="ml-1 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">?</kbd></TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleGrid}
              className={cn("flex h-9 w-9 items-center justify-center rounded-lg transition hover:bg-muted", showGrid ? "text-foreground" : "text-subtle")}
              aria-label={t("grid")}
            >
              <Grid3x3 className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {t("grid")} <kbd className="ml-1 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">G</kbd>
          </TooltipContent>
        </Tooltip>
        <div className="my-0.5 h-px bg-border" />
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={undo} disabled={!canUndo} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={t("undo")}>
              <Undo2 className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("undo")} <kbd className="ml-1 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">⌘Z</kbd></TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={redo} disabled={!canRedo} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30" aria-label={t("redo")}>
              <Redo2 className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("redo")} <kbd className="ml-1 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">⇧⌘Z</kbd></TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
