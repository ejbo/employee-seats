import { create } from "zustand";
import type { Tool } from "./editor-store";

/**
 * 编辑器里跨组件的 UI 开关（对话框、物件库等），不进历史、不持久化。
 * 楼层页顶栏也通过它把「导入户型图 / 物件库 / 画房间」带进编辑模式（pendingTool 在编辑器载入后生效）。
 */
interface EditorUiState {
  floorplanWizardOpen: boolean;
  importFile: File | null;
  importHints: string;
  startImport: (file: File, hints?: string) => void;
  setFloorplanWizardOpen: (open: boolean) => void;
  libraryOpen: boolean;
  setLibraryOpen: (open: boolean) => void;
  toggleLibrary: () => void;
  /** 进入编辑器后要切换到的工具 */
  pendingTool: Tool | null;
  setPendingTool: (tool: Tool | null) => void;
  seatArrayOpen: boolean;
  setSeatArrayOpen: (open: boolean) => void;
}

export const useEditorUiStore = create<EditorUiState>((set) => ({
  floorplanWizardOpen: false,
  /** 助手带进来的户型图 / 导入包：打开向导时直接载入 */
  importFile: null,
  importHints: "",
  startImport: (file, hints) => set({ importFile: file, importHints: hints?.slice(0, 500) ?? "", floorplanWizardOpen: true }),
  setFloorplanWizardOpen: (open) => set({ floorplanWizardOpen: open, ...(!open ? { importFile: null, importHints: "" } : {}) }),
  libraryOpen: false,
  setLibraryOpen: (open) => set({ libraryOpen: open }),
  toggleLibrary: () => set((s) => ({ libraryOpen: !s.libraryOpen })),
  pendingTool: null,
  setPendingTool: (tool) => set({ pendingTool: tool }),
  seatArrayOpen: false,
  setSeatArrayOpen: (open) => set({ seatArrayOpen: open }),
}));
