"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ArrowLeftRight, Download, FileSpreadsheet, LayoutGrid, Loader2, Square, UserMinus, UserRoundCheck, Wand2, X } from "lucide-react";
import { api, fetcher } from "@/lib/api-client";
import { useLocale, useT } from "@/i18n/client";
import { withBasePath } from "@/lib/base-path";
import type { OfficeCapabilities } from "@/lib/permissions";
import type { FloorPageData } from "@/lib/floors/scene";
import { seatState } from "@/lib/map/types";
import { useFloorUrlState } from "@/hooks/use-floor-url-state";
import { useDragSession } from "@/hooks/use-drag-session";
import { useViewStore } from "@/stores/view-store";
import { useEditorUiStore } from "@/stores/editor-ui-store";
import type { Tool } from "@/stores/editor-store";
import type { DragPayload } from "@/stores/drag-store";
import { FloorMap2D } from "@/components/map2d/floor-map-2d";
import { FloorEditor } from "@/components/editor/floor-editor";
import { FloorMap3D } from "@/components/map3d/floor-map-3d";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AssignPanel } from "@/components/assign/assign-panel";
import { DragGhost } from "@/components/assign/drag-ghost";
import { EmployeePicker } from "@/components/assign/employee-picker";
import { ImportWizard } from "@/components/import/import-wizard";
import { FloorGuide } from "@/components/guide/floor-guide";
import { FloorHeader } from "./floor-header";
import { StatsStrip } from "./stats-strip";
import { DetailsPanel } from "./details-panel";
import { ExportMenu } from "./export-menu";
import { EmptyStateCard, type EmptyAction } from "./floor-empty-state";

/** 从查看 / 分配模式直接带着目的进入编辑器 */
export type EditIntent = "floorplan" | "room" | "seat-array" | "library";

export type FloorPagePayload = FloorPageData & { viewer: OfficeCapabilities };

type PendingConfirm =
  | { kind: "replace"; seatId: string; employeeId: string; employeeName: string; occupantName: string; seatCode: string; allowMove: boolean }
  | { kind: "release"; seatId: string; employeeName: string; seatCode: string };

export function FloorWorkspace({ initial }: { initial: FloorPagePayload }) {
  const floorId = initial.scene.floor.id;
  const locale = useLocale();
  const t = useT("floor");
  const tAll = useT();
  const { view, mode, style, seat: seatParam, update } = useFloorUrlState();
  const { data, mutate } = useSWR<FloorPagePayload>([`/api/floors/${floorId}`, locale], ([url]: [string, string]) => fetcher<FloorPagePayload>(url), {
    fallbackData: initial,
    revalidateOnFocus: true,
    refreshInterval: mode === "edit" ? 0 : 30_000,
  });
  const payload = data ?? initial;
  const { scene, office, floors, viewer, unassigned } = payload;
  const assignMode = mode === "assign" && viewer.canAssign;
  const editMode = mode === "edit" && viewer.canEditLayout;

  const selectedSeatId = useViewStore((s) => s.selectedSeatId);
  const selectSeat = useViewStore((s) => s.selectSeat);
  const requestFlyTo = useViewStore((s) => s.requestFlyTo);
  const reset = useViewStore((s) => s.reset);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const libraryOpen = useEditorUiStore((s) => s.libraryOpen);

  /** 进入编辑模式并直接打开对应的工具 / 对话框 */
  const startEditing = useCallback(
    (intent: EditIntent) => {
      const ui = useEditorUiStore.getState();
      if (intent === "floorplan") ui.setFloorplanWizardOpen(true);
      if (intent === "library") ui.setLibraryOpen(true);
      if (intent === "seat-array") ui.setSeatArrayOpen(true);
      if (intent === "room") ui.setPendingTool("room" satisfies Tool);
      // 2D / 3D 都能编辑：保持当前视图
      if (!editMode) update({ mode: "edit", seat: null });
    },
    [editMode, update],
  );

  /** 离开编辑模式时收起编辑器里的面板 / 对话框（它们的开关在共享 store 里） */
  const leaveEditor = useCallback(() => {
    const ui = useEditorUiStore.getState();
    ui.setLibraryOpen(false);
    ui.setSeatArrayOpen(false);
    ui.setFloorplanWizardOpen(false);
    ui.setPendingTool(null);
  }, []);

  /** 「移动/交换到…」：等待点击目标座位 */
  const [moveFromRaw, setMoveFrom] = useState<string | null>(null);
  // 只在分配模式下生效（切换模式时由 onModeChange 清掉）
  const moveFrom = assignMode ? moveFromRaw : null;

  // 切换楼层时清空交互状态
  useEffect(() => () => reset(), [floorId, reset]);

  // 深链接 ?seat=CODE：首次加载定位并选中
  const consumedSeatRef = useRef<string | null>(null);
  useEffect(() => {
    if (!seatParam || consumedSeatRef.current === seatParam) return;
    const seat = scene.seats.find((s) => s.code.toUpperCase() === seatParam.toUpperCase());
    if (!seat) return;
    consumedSeatRef.current = seatParam;
    selectSeat(seat.id);
    requestFlyTo(seat.id);
  }, [seatParam, scene.seats, selectSeat, requestFlyTo]);

  // ── 分配动作 ────────────────────────────────────────────────────────────
  const run = useCallback(
    async (label: string, fn: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await fn();
        toast.success(label);
        await mutate();
        return true;
      } catch (err) {
        toast.error(tAll.error(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [mutate, tAll],
  );

  const assign = useCallback(
    (seatId: string, employeeId: string, opts: { allowMove?: boolean; allowReplace?: boolean } = {}) => {
      const seat = scene.seats.find((s) => s.id === seatId);
      const emp = scene.employees[employeeId] ?? unassigned.find((e) => e.id === employeeId);
      const moving = Boolean(emp && scene.seats.some((s) => s.employeeId === employeeId));
      const params = { name: emp?.name ?? t("assign.someone"), seat: seat?.code ?? "" };
      return run(moving ? t("assign.moved", params) : t("assign.seated", params), () =>
        api(`/api/seats/${seatId}/assign`, { method: "POST", json: { employeeId, ...opts } }),
      );
    },
    [run, scene.employees, scene.seats, t, unassigned],
  );

  const release = useCallback(
    (seatId: string) => {
      const seat = scene.seats.find((s) => s.id === seatId);
      return run(t("assign.released", { seat: seat?.code ?? "" }), () => api(`/api/seats/${seatId}/release`, { method: "POST" }));
    },
    [run, scene.seats, t],
  );

  const swap = useCallback(
    (seatId: string, otherSeatId: string) => {
      const a = scene.seats.find((s) => s.id === seatId);
      const b = scene.seats.find((s) => s.id === otherSeatId);
      return run(t("assign.swapped", { a: a?.code ?? "", b: b?.code ?? "" }), () =>
        api(`/api/seats/${seatId}/swap`, { method: "POST", json: { otherSeatId } }),
      );
    },
    [run, scene.seats, t],
  );

  /** 把 employeeId（可能来自别的座位）放到 targetSeatId 上，按目标状态决定：分配 / 移动 / 交换 / 挤位确认 */
  const placeEmployee = useCallback(
    (targetSeatId: string, employeeId: string, fromSeatId: string | null) => {
      const target = scene.seats.find((s) => s.id === targetSeatId);
      if (!target || target.id === fromSeatId) return;
      if (seatState(target) === "reserved" || seatState(target) === "disabled") {
        toast.error(tAll.error("seat_not_assignable"));
        return;
      }
      const empName = scene.employees[employeeId]?.name ?? unassigned.find((e) => e.id === employeeId)?.name ?? t("assign.thisEmployee");
      if (target.employeeId) {
        if (fromSeatId) {
          void swap(fromSeatId, targetSeatId);
        } else {
          const occupant = scene.employees[target.employeeId];
          setConfirm({
            kind: "replace",
            seatId: targetSeatId,
            employeeId,
            employeeName: empName,
            occupantName: occupant?.name ?? t("assign.occupant"),
            seatCode: target.code,
            allowMove: Boolean(fromSeatId),
          });
        }
        return;
      }
      void assign(targetSeatId, employeeId, { allowMove: true });
    },
    [assign, scene.employees, scene.seats, swap, t, tAll, unassigned],
  );

  useDragSession(
    useCallback(
      (drag: DragPayload, overSeatId: string | null) => {
        if (!overSeatId) return;
        placeEmployee(overSeatId, drag.employeeId, drag.fromSeatId);
      },
      [placeEmployee],
    ),
  );

  // ── 选择 ────────────────────────────────────────────────────────────────
  const onSeatClick = useCallback(
    (id: string) => {
      if (moveFrom) {
        const from = scene.seats.find((s) => s.id === moveFrom);
        if (from?.employeeId && id !== moveFrom) placeEmployee(id, from.employeeId, moveFrom);
        setMoveFrom(null);
        return;
      }
      const seat = scene.seats.find((s) => s.id === id);
      const next = selectedSeatId === id ? null : id;
      // 点击选中只更新 URL，不触发深链接的飞行定位
      consumedSeatRef.current = next ? (seat?.code ?? null) : null;
      selectSeat(next);
      update({ seat: next ? (seat?.code ?? null) : null });
    },
    [moveFrom, placeEmployee, scene.seats, selectSeat, selectedSeatId, update],
  );

  const onBackgroundClick = useCallback(() => {
    if (moveFrom) {
      setMoveFrom(null);
      return;
    }
    if (selectedSeatId) {
      selectSeat(null);
      update({ seat: null });
    }
  }, [moveFrom, selectSeat, selectedSeatId, update]);

  useEffect(() => {
    if (!moveFrom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoveFrom(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moveFrom]);

  const selectedSeat = selectedSeatId ? scene.seats.find((s) => s.id === selectedSeatId) : null;
  const selectedState = selectedSeat ? seatState(selectedSeat) : null;

  // ── 空状态：直接给出下一步 ─────────────────────────────────────────────
  const emptyFloor = scene.seats.length === 0 && scene.zones.length === 0 && scene.decor.elements.length === 0 && !scene.floor.backgroundKey;
  const occupiedCount = scene.seats.reduce((n, s) => n + (s.employeeId ? 1 : 0), 0);
  const templateHref = withBasePath(`/api/imports/template?officeId=${office.id}`);
  let emptyCard: React.ReactNode = null;
  if (!editMode && emptyFloor) {
    const actions: EmptyAction[] = viewer.canEditLayout
      ? [
          { key: "floorplan", label: t("empty.importFloorplan"), icon: Wand2, primary: true, onClick: () => startEditing("floorplan"), tour: "empty-import-floorplan" },
          { key: "room", label: t("empty.drawRoom"), icon: Square, onClick: () => startEditing("room"), tour: "empty-draw-room" },
          { key: "seats", label: t("empty.seatArray"), icon: LayoutGrid, onClick: () => startEditing("seat-array"), tour: "empty-seat-array" },
        ]
      : [];
    emptyCard = <EmptyStateCard title={viewer.canEditLayout ? t("empty.blank") : t("empty.noLayout")} actions={actions} tour="floor-empty" />;
  } else if (!editMode && !assignMode && scene.seats.length > 0 && occupiedCount === 0 && (viewer.canEditLayout || (viewer.canAssign && unassigned.length > 0))) {
    const actions: EmptyAction[] = [];
    if (viewer.canEditLayout) {
      actions.push({ key: "import", label: t("empty.importRoster"), icon: FileSpreadsheet, primary: true, onClick: () => setRosterOpen(true), tour: "empty-import-roster" });
      actions.push({ key: "template", label: t("empty.downloadTemplate"), icon: Download, href: templateHref });
    }
    if (viewer.canAssign && unassigned.length > 0) actions.push({ key: "assign", label: t("empty.assignByHand", { count: unassigned.length }), icon: UserRoundCheck, onClick: () => update({ mode: "assign", view: "2d" }) });
    emptyCard = <EmptyStateCard title={t("empty.noOccupants")} actions={actions} position="bottom" tour="floor-no-occupants" />;
  }

  return (
    <div className="flex h-full flex-col">
      <FloorHeader
        office={office}
        floors={floors}
        floorId={floorId}
        floorName={scene.floor.name}
        view={view}
        mode={mode}
        style={style}
        caps={viewer}
        libraryOpen={libraryOpen}
        onViewChange={(v) => update({ view: v })}
        onStyleChange={(s) => update({ style: s })}
        onModeChange={(m) => {
          setMoveFrom(null);
          if (editMode && m !== "edit") leaveEditor();
          update({ mode: m });
        }}
        onImportRoster={() => setRosterOpen(true)}
        onImportFloorplan={() => startEditing("floorplan")}
        onToggleLibrary={() => useEditorUiStore.getState().toggleLibrary()}
        exportMenu={<ExportMenu scene={scene} officeName={office.name} svgRef={svgRef} view={view} onSwitchTo2D={() => update({ view: "2d" })} />}
      />
      <StatsStrip scene={scene} />
      <div className="relative min-h-0 flex-1">
        {editMode ? (
          <FloorEditor view={view} style={style} payload={payload} svgRef={svgRef} onSaved={(p) => void mutate(p, { revalidate: false })} />
        ) : view === "3d" ? (
          <FloorMap3D scene={scene} style={style} onSeatClick={onSeatClick} />
        ) : (
          <FloorMap2D scene={scene} style={style} assignMode={assignMode} svgRef={svgRef} onSeatClick={onSeatClick} onBackgroundClick={onBackgroundClick} />
        )}

        {emptyCard}

        {assignMode && view === "2d" && (
          <AssignPanel employees={unassigned} departments={scene.departments} onCreated={() => void mutate()} onImportRoster={viewer.canEditLayout ? () => setRosterOpen(true) : undefined} />
        )}

        {moveFrom && (
          <div data-ui className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs shadow-pop">
            <ArrowLeftRight className="h-3.5 w-3.5 text-info" />
            {t("assign.pickTarget")}
            <button type="button" className="ml-1 rounded-full p-0.5 hover:bg-muted" onClick={() => setMoveFrom(null)} aria-label={tAll("common.cancel")}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!editMode && (
        <DetailsPanel
          scene={scene}
          seatId={selectedSeatId}
          onClose={() => {
            selectSeat(null);
            update({ seat: null });
          }}
        >
          {assignMode && selectedSeat && (
            <div className="space-y-2">
              {selectedState === "occupied" && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={busy}
                    onClick={() => setMoveFrom(selectedSeat.id)}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    {t("assign.moveSwap")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 text-danger hover:text-danger"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        kind: "release",
                        seatId: selectedSeat.id,
                        seatCode: selectedSeat.code,
                        employeeName: scene.employees[selectedSeat.employeeId!]?.name ?? "",
                      })
                    }
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserMinus className="h-3.5 w-3.5" />}
                    {t("assign.release")}
                  </Button>
                </div>
              )}
              {selectedState === "free" && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t("assign.assignTo", { seat: selectedSeat.code })}</div>
                  <EmployeePicker
                    employees={unassigned}
                    departments={scene.departments}
                    compact
                    onPick={(employeeId) => void assign(selectedSeat.id, employeeId)}
                  />
                </div>
              )}
              {(selectedState === "reserved" || selectedState === "disabled") && (
                <p className="text-xs text-muted-foreground">{t("assign.notAssignable")}</p>
              )}
            </div>
          )}
        </DetailsPanel>
        )}
      </div>

      <DragGhost />
      <FloorGuide caps={viewer} editMode={editMode} />
      {viewer.canEditLayout && <ImportWizard open={rosterOpen} onOpenChange={setRosterOpen} defaultOfficeId={office.id} onDone={() => void mutate()} />}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.kind === "replace"
            ? t("assign.replaceTitle", { name: confirm.employeeName, seat: confirm.seatCode })
            : confirm?.kind === "release"
              ? t("assign.releaseTitle", { seat: confirm.seatCode })
              : ""
        }
        description={
          confirm?.kind === "replace"
            ? t("assign.replaceDescription", { seat: confirm.seatCode, occupant: confirm.occupantName })
            : confirm?.kind === "release"
              ? t("assign.releaseDescription", { name: confirm.employeeName })
              : undefined
        }
        confirmLabel={confirm?.kind === "release" ? t("assign.releaseConfirm") : tAll("common.confirm")}
        destructive={confirm?.kind === "release"}
        pending={busy}
        onConfirm={async () => {
          if (!confirm) return;
          const ok =
            confirm.kind === "replace"
              ? await assign(confirm.seatId, confirm.employeeId, { allowReplace: true, allowMove: confirm.allowMove })
              : await release(confirm.seatId);
          if (ok) setConfirm(null);
        }}
      />
    </div>
  );
}
