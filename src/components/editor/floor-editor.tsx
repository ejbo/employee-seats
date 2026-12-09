"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, CloudOff, LayoutGrid, Loader2, Sofa, Square, Wand2 } from "lucide-react";
import { useEditorStore } from "@/stores/editor-store";
import { useAutosave } from "@/hooks/use-autosave";
import type { FloorPagePayload } from "@/components/floor/floor-workspace";
import { EmptyStateCard } from "@/components/floor/floor-empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EditorCanvas } from "./editor-canvas";
import { ToolPalette } from "./tool-palette";
import { PropertiesPanel } from "./properties-panel";
import { SeatArrayDialog } from "./seat-array-dialog";
import { LibraryPanel, type Placement } from "./library-panel";
import { RenumberDialog } from "./renumber-dialog";
import { FillRoomDialog } from "./fill-room-dialog";
import { ShortcutsHelp } from "./shortcuts-help";
import { FloorplanWizard } from "./floorplan-import/floorplan-wizard";
import { useEditorUiStore } from "@/stores/editor-ui-store";
import { useObjectTypesStore } from "@/stores/object-types-store";
import type { RoomEl, SeatEl } from "@/lib/map/types";
import { polygonArea } from "@/lib/map/rectilinear";
import type { RenderStyle } from "@/lib/map/render-style";
import { useLocale, useT } from "@/i18n/client";

function Loading3D() {
  const t = useT("editor");
  return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t("loading3d")}</div>;
}

const Editor3D = dynamic(() => import("./editor-3d").then((m) => m.Editor3D), { ssr: false, loading: () => <Loading3D /> });

export function FloorEditor({
  payload,
  view = "2d",
  style = "standard",
  onSaved,
  svgRef,
}: {
  payload: FloorPagePayload;
  view?: "2d" | "3d";
  style?: RenderStyle;
  onSaved: (p: FloorPagePayload) => void;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}) {
  const floorId = payload.scene.floor.id;
  const selectionCount = useEditorStore((s) => s.selection.length);
  const tool = useEditorStore((s) => s.tool);
  const hydratedFloorId = useEditorStore((s) => s.floorId);
  const [placement, setPlacement] = useState<Placement>({ kind: "object", typeKey: "desk-straight" });
  const libraryOpen = useEditorUiStore((s) => s.libraryOpen);
  const setLibraryOpen = useEditorUiStore((s) => s.setLibraryOpen);
  const toggleLibrary = useEditorUiStore((s) => s.toggleLibrary);
  const arrayOpen = useEditorUiStore((s) => s.seatArrayOpen);
  const setArrayOpen = useEditorUiStore((s) => s.setSeatArrayOpen);
  const [showGrid, setShowGrid] = useState(true);
  const [renumberIds, setRenumberIds] = useState<string[] | null>(null);
  const [fillRoomId, setFillRoomId] = useState<string | null>(null);
  const [previewSeats, setPreviewSeats] = useState<SeatEl[] | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const wizardOpen = useEditorUiStore((s) => s.floorplanWizardOpen);
  const setWizardOpen = useEditorUiStore((s) => s.setFloorplanWizardOpen);
  const ready = hydratedFloorId === floorId;
  const locale = useLocale();
  const hydratedLocaleRef = useRef(locale);
  const t = useT("editor");

  useEffect(() => {
    if (view === "3d" && tool === "image") useEditorStore.getState().setTool("select");
  }, [view, tool]);

  // 进入编辑器：把当前场景灌进 store（切换楼层或未修改时切换语言重新灌）；自定义物件登记表也同步
  useEffect(() => {
    const store = useEditorStore.getState();
    const localeChanged = hydratedLocaleRef.current !== locale;
    if (store.floorId !== floorId || (localeChanged && store.saveStatus !== "dirty")) {
      store.hydrate(payload.scene);
      hydratedLocaleRef.current = locale;
    }
    if (payload.scene.objectTypes) useObjectTypesStore.getState().merge(Object.values(payload.scene.objectTypes));
  }, [floorId, locale, payload.scene]);

  // 从楼层顶栏 / 空状态带进来的工具（hydrate 会把工具重置为选择，所以等载入完成再切）
  useEffect(() => {
    if (!ready) return;
    const pending = useEditorUiStore.getState().pendingTool;
    if (pending) {
      useEditorStore.getState().setTool(pending);
      useEditorUiStore.getState().setPendingTool(null);
    }
  }, [ready]);

  const { saveNow, conflict, reload, force } = useAutosave({ floorId, enabled: ready, onSaved });

  // 离开编辑器时若有未保存改动，尽力保存一次
  useEffect(() => {
    return () => {
      if (useEditorStore.getState().saveStatus === "dirty") saveNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-map-canvas text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {t("loading")}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      {view === "3d" ? <Editor3D
        scene={payload.scene}
        renderStyle={style}
        libraryOpen={libraryOpen}
        placement={placement}
        onPlacementChange={setPlacement}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((g) => !g)}
        onToggleLibrary={toggleLibrary}
        onToggleHelp={() => setHelpOpen((o) => !o)}
        onSaveNow={saveNow}
        onFillRoom={setFillRoomId}
        previewSeats={previewSeats}
      /> : <EditorCanvas
        renderStyle={style}
        employees={payload.scene.employees}
        departments={payload.scene.departments}
        furnitureType={placement.kind === "object" ? placement.typeKey : "desk-straight"}
        furnitureTypeId={placement.kind === "object" ? (placement.typeId ?? null) : null}
        seatStyle={placement.kind === "seat" ? placement.style : "desk-basic"}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((g) => !g)}
        onToggleLibrary={toggleLibrary}
        onToggleHelp={() => setHelpOpen((o) => !o)}
        onSaveNow={saveNow}
        onRenumber={setRenumberIds}
        onFillRoom={setFillRoomId}
        previewSeats={previewSeats}
        svgRef={svgRef}
      />}
      <ToolPalette view={view} libraryOpen={libraryOpen} onToggleLibrary={toggleLibrary} showGrid={showGrid} onToggleGrid={() => setShowGrid((g) => !g)} onArray={() => setArrayOpen(true)} onHelp={() => setHelpOpen(true)} />
      {libraryOpen && (
        <LibraryPanel
          placement={placement}
          onPick={(p) => {
            setPlacement(p);
            useEditorStore.getState().setTool(p.kind === "seat" ? "seat" : "furniture");
          }}
          onClose={() => setLibraryOpen(false)}
        />
      )}
      {(view === "2d" || (tool === "select" && selectionCount > 0)) && <PropertiesPanel departments={payload.scene.departments} floorId={floorId} />}
      <SaveStatusPill onSaveNow={saveNow} />
      <EditorEmptyState onFillRoom={setFillRoomId} onArray={() => setArrayOpen(true)} />
      <SeatArrayDialog open={arrayOpen} onOpenChange={setArrayOpen} />
      <RenumberDialog open={renumberIds !== null} onOpenChange={(o) => !o && setRenumberIds(null)} seatIds={renumberIds ?? []} />
      <ShortcutsHelp view={view} open={helpOpen} onOpenChange={setHelpOpen} />
      {wizardOpen && <FloorplanWizard open={wizardOpen} onOpenChange={setWizardOpen} floorId={floorId} officeId={payload.scene.floor.officeId} onSave={saveNow} onRefresh={reload} initialFile={useEditorUiStore.getState().importFile} initialHints={useEditorUiStore.getState().importHints} />}
      <FillRoomDialog open={fillRoomId !== null} onOpenChange={(o) => !o && setFillRoomId(null)} roomId={fillRoomId} onPreview={setPreviewSeats} />

      <Dialog open={conflict !== null}>
        <DialogContent hideClose className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              {t("save.conflictTitle")}
            </DialogTitle>
            <DialogDescription>{t("save.conflictBody")}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => void force()}>
              {t("save.force")}
            </Button>
            <Button onClick={() => void reload()}>{t("save.reload")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * 编辑器里的下一步：
 *  - 整层是空的 → 导入户型图 / 画房间 / 批量放工位 / 物件库
 *  - 有房间但没有工位 → 「按房间填充工位」（列出房间，按面积排序）
 * 只在选择工具、没有选中东西时出现，不挡正在进行的操作。
 */
function EditorEmptyState({ onFillRoom, onArray }: { onFillRoom: (roomId: string) => void; onArray: () => void }) {
  const elements = useEditorStore((s) => s.elements);
  const hasBackground = useEditorStore((s) => Boolean(s.meta.backgroundKey));
  const tool = useEditorStore((s) => s.tool);
  const selectionCount = useEditorStore((s) => s.selection.length);
  const wizardOpen = useEditorUiStore((s) => s.floorplanWizardOpen);
  const t = useT("editor");
  const roomTypeLabel = useT("labels.roomType");
  const { count, rooms, seatCount } = useMemo(() => {
    const all = Object.values(elements);
    const rooms = all.filter((e): e is RoomEl => e.kind === "room").sort((a, b) => polygonArea(b.points) - polygonArea(a.points));
    return { count: all.length, rooms, seatCount: all.filter((e) => e.kind === "seat").length };
  }, [elements]);
  if (tool !== "select" || selectionCount > 0 || wizardOpen) return null;

  if (count === 0 && !hasBackground) {
    return (
      <EmptyStateCard
        title={t("empty.title")}
        tour="editor-empty"
        actions={[
          { key: "floorplan", label: t("props.importFloorplan"), icon: Wand2, primary: true, onClick: () => useEditorUiStore.getState().setFloorplanWizardOpen(true) },
          { key: "room", label: t("empty.drawRoom"), icon: Square, onClick: () => useEditorStore.getState().setTool("room") },
          { key: "array", label: t("empty.placeSeats"), icon: LayoutGrid, onClick: onArray },
          { key: "library", label: t("tools.furniture"), icon: Sofa, onClick: () => useEditorUiStore.getState().setLibraryOpen(true) },
        ]}
      />
    );
  }

  if (rooms.length > 0 && seatCount === 0) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button data-ui data-tour="fill-room" className="pointer-events-auto shadow-pop">
              <LayoutGrid className="h-4 w-4" />
              {t("empty.fillByRoom")}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" side="top" className="max-h-72 w-56 overflow-y-auto">
            {rooms.map((r) => (
              <DropdownMenuItem key={r.id} onSelect={() => onFillRoom(r.id)}>
                <span className="truncate">{r.name || roomTypeLabel(r.type)}</span>
                <span className="ml-auto pl-2 font-mono text-[10px] text-muted-foreground">{(polygonArea(r.points) / 10000).toFixed(0)} m²</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }
  return null;
}

function SaveStatusPill({ onSaveNow }: { onSaveNow: () => void }) {
  const status = useEditorStore((s) => s.saveStatus);
  const t = useT();
  const map = {
    saved: { icon: Check, text: t("common.saved"), cls: "text-success" },
    dirty: { icon: Loader2, text: t("editor.save.dirty"), cls: "text-muted-foreground" },
    saving: { icon: Loader2, text: t("editor.save.saving"), cls: "text-info" },
    conflict: { icon: AlertTriangle, text: t("editor.save.conflict"), cls: "text-warning" },
    error: { icon: CloudOff, text: t("editor.save.error"), cls: "text-danger" },
  } as const;
  const m = map[status];
  const Icon = m.icon;
  return (
    <button
      type="button"
      data-ui
      onClick={onSaveNow}
      className={`absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3 py-1 text-xs shadow-lift backdrop-blur ${m.cls}`}
      title={t("editor.save.shortcut")}
    >
      <Icon className={`h-3.5 w-3.5 ${status === "saving" ? "animate-spin" : ""}`} />
      {m.text}
    </button>
  );
}
