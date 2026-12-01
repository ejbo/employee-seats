"use client";

import { useEffect, useMemo } from "react";
import { useDragStore } from "@/stores/drag-store";
import { useEditorStore } from "@/stores/editor-store";
import { useLibraryDragStore } from "@/stores/library-drag-store";
import { useGuideStore } from "./guide-store";
import { useGuideAutoStart } from "./guide-provider";
import { stepsFor, type GuideCaps } from "./steps";

/** 没在拖人 / 拖物件 */
function notDragging() {
  return !useDragStore.getState().drag && !useLibraryDragStore.getState().drag;
}

/** 编辑器空闲：选择工具、没选中东西、没在拖 */
function editorIdle() {
  const s = useEditorStore.getState();
  return s.tool === "select" && s.selection.length === 0 && notDragging();
}

/**
 * 楼层页的指引：
 *  - 第一次来（非编辑模式）放楼层指引；第一次进编辑模式放编辑器指引；
 *  - 用户菜单「使用指引」按当前模式重放对应那一趟。
 */
export function FloorGuide({ caps, editMode }: { caps: GuideCaps; editMode: boolean }) {
  const { canAssign, canEditLayout } = caps;
  const floorSteps = useMemo(() => stepsFor("floor", { canAssign, canEditLayout }), [canAssign, canEditLayout]);
  const editorSteps = useMemo(() => stepsFor("editor", { canAssign, canEditLayout }), [canAssign, canEditLayout]);

  useGuideAutoStart("floor", floorSteps, !editMode, notDragging);
  useGuideAutoStart("editor", editorSteps, editMode, editorIdle);

  useEffect(() => {
    const { start, setReplay } = useGuideStore.getState();
    setReplay(editMode ? () => start("editor", editorSteps) : () => start("floor", floorSteps));
    return () => setReplay(null);
  }, [editMode, editorSteps, floorSteps]);

  // 离开楼层页时收起正在放的指引
  useEffect(() => () => useGuideStore.getState().stop(), []);

  return null;
}
