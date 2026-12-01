/**
 * 使用指引：步骤定义 + 纯逻辑（按角色筛步骤、已看过记录、卡片定位）。
 * 不碰 DOM / React，方便单测；可见性判断由调用方以谓词注入。
 */

export type TourId = "floor" | "editor";

export type Side = "bottom" | "top" | "right" | "left";

export interface GuideStep {
  id: string;
  /** data-tour 名，按顺序取第一个在屏幕上的 */
  anchors: string[];
  /** 一行文案 */
  text: string;
  /** 卡片优先放在哪一侧（放不下再换） */
  side?: Side;
  /** 按角色决定是否出现 */
  when?: (caps: GuideCaps) => boolean;
}

export interface GuideCaps {
  canAssign: boolean;
  canEditLayout: boolean;
}

/** 楼层页：按版面从左到右、从上到下排列 */
const FLOOR_STEPS: GuideStep[] = [
  { id: "search", anchors: ["search"], text: "搜人或座位号，一键定位" },
  { id: "mode-edit", anchors: ["mode-switch"], text: "分配座位、编辑布局，在这里切换", when: (c) => c.canEditLayout },
  { id: "mode-assign", anchors: ["mode-switch"], text: "切到「分配」，把人拖到座位上", when: (c) => c.canAssign && !c.canEditLayout },
  { id: "view", anchors: ["view-toggle"], text: "切到 3D 看立体效果" },
  { id: "import", anchors: ["import"], text: "导入人员名单或户型图", when: (c) => c.canEditLayout },
  { id: "export", anchors: ["export"], text: "导出平面图或座位表" },
];

/** 第一次进编辑模式 */
const EDITOR_STEPS: GuideStep[] = [
  { id: "room", anchors: ["editor-room-tool"], text: "画房间，墙会自动生成", side: "right", when: (c) => c.canEditLayout },
  { id: "library", anchors: ["editor-library-tool", "object-library"], text: "工位和家具从物件库拖进来", side: "right", when: (c) => c.canEditLayout },
  { id: "help", anchors: ["editor-help"], text: "按 ? 随时查看全部快捷键", side: "right", when: (c) => c.canEditLayout },
];

const TOURS: Record<TourId, GuideStep[]> = { floor: FLOOR_STEPS, editor: EDITOR_STEPS };

/** 按角色筛出这一趟的步骤（还没看屏幕） */
export function stepsFor(tour: TourId, caps: GuideCaps): GuideStep[] {
  return TOURS[tour].filter((s) => !s.when || s.when(caps));
}

/** 在屏幕上的步骤（锚点不在的直接跳过，绝不悬空显示） */
export function visibleSteps(steps: GuideStep[], isShown: (anchor: string) => boolean): GuideStep[] {
  return steps.filter((s) => s.anchors.some(isShown));
}

/**
 * 当前步骤消失（窗口变窄、模式变化）时该落到哪一步：
 * 优先原顺序里后面最近的可见步，其次前面最近的；都没有返回 null。
 */
export function resolveCurrent(all: GuideStep[], visibleIds: string[], currentId: string | null): string | null {
  if (visibleIds.length === 0) return null;
  if (currentId === null) return visibleIds[0];
  if (visibleIds.includes(currentId)) return currentId;
  const order = all.map((s) => s.id);
  const at = order.indexOf(currentId);
  if (at < 0) return visibleIds[0];
  for (let i = at + 1; i < order.length; i++) if (visibleIds.includes(order[i])) return order[i];
  for (let i = at - 1; i >= 0; i--) if (visibleIds.includes(order[i])) return order[i];
  return null;
}

// ── 已看过：localStorage，按用户区分 ────────────────────────────────────────

export const SEEN_PREFIX = "seats-guide.v1:";

export function seenKey(userId: string): string {
  return `${SEEN_PREFIX}${userId}`;
}

/** 存储里的原始值 → 看过的指引；坏数据当作没看过 */
export function parseSeen(raw: string | null): Set<TourId> {
  if (!raw) return new Set();
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return new Set();
    return new Set(v.filter((t): t is TourId => t === "floor" || t === "editor"));
  } catch {
    return new Set();
  }
}

export function serializeSeen(seen: Set<TourId>): string {
  return JSON.stringify([...seen].sort());
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** 读不到存储（隐私模式、被禁用）返回 null —— 调用方据此不自动开始 */
export function readSeen(storage: StorageLike | null | undefined, userId: string): Set<TourId> | null {
  if (!storage) return null;
  try {
    return parseSeen(storage.getItem(seenKey(userId)));
  } catch {
    return null;
  }
}

/** 记一笔；写不进去返回 false */
export function markSeen(storage: StorageLike | null | undefined, userId: string, tour: TourId): boolean {
  if (!storage) return false;
  try {
    const seen = parseSeen(storage.getItem(seenKey(userId)));
    seen.add(tour);
    storage.setItem(seenKey(userId), serializeSeen(seen));
    return true;
  } catch {
    return false;
  }
}

// ── 卡片定位 ────────────────────────────────────────────────────────────────

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placement {
  x: number;
  y: number;
  /** 卡片宽度（停靠时撑满） */
  w: number;
  /** 窄屏停靠在底部 / 顶部 */
  docked: boolean;
}

export const DOCK_BELOW = 640;

/**
 * 卡片放在目标旁边：优先 side，放不下按 下 → 上 → 右 → 左 依次尝试，再不行就停靠到底部。
 * 窄屏（< 640px）一律停靠底部；目标在底部被挡住时改停顶部。
 */
export function placeCard(
  target: Box,
  card: { w: number; h: number },
  vp: { w: number; h: number },
  side: Side = "bottom",
  { gap = 12, margin = 12 }: { gap?: number; margin?: number } = {},
): Placement {
  const clampX = (x: number, w: number) => Math.max(margin, Math.min(x, vp.w - margin - w));
  const clampY = (y: number) => Math.max(margin, Math.min(y, vp.h - margin - card.h));

  const dock = (): Placement => {
    const w = vp.w - margin * 2;
    const bottomY = vp.h - margin - card.h;
    const covers = target.y + target.h > bottomY - gap;
    return { x: margin, y: covers ? margin : bottomY, w, docked: true };
  };
  if (vp.w < DOCK_BELOW) return dock();

  const cx = target.x + target.w / 2 - card.w / 2;
  const cy = target.y + target.h / 2 - card.h / 2;
  const tries: Record<Side, () => Placement | null> = {
    bottom: () => {
      const y = target.y + target.h + gap;
      return y + card.h <= vp.h - margin ? { x: clampX(cx, card.w), y, w: card.w, docked: false } : null;
    },
    top: () => {
      const y = target.y - gap - card.h;
      return y >= margin ? { x: clampX(cx, card.w), y, w: card.w, docked: false } : null;
    },
    right: () => {
      const x = target.x + target.w + gap;
      return x + card.w <= vp.w - margin ? { x, y: clampY(cy), w: card.w, docked: false } : null;
    },
    left: () => {
      const x = target.x - gap - card.w;
      return x >= margin ? { x, y: clampY(cy), w: card.w, docked: false } : null;
    },
  };
  const order: Side[] = [side, ...(["bottom", "top", "right", "left"] as const).filter((s) => s !== side)];
  for (const s of order) {
    const p = tries[s]();
    if (p) return p;
  }
  return dock();
}

/** 高亮框：目标外扩一点，并收进视口 */
export function spotlightBox(target: Box, vp: { w: number; h: number }, pad = 6): Box {
  const x = Math.max(2, target.x - pad);
  const y = Math.max(2, target.y - pad);
  const r = Math.min(vp.w - 2, target.x + target.w + pad);
  const b = Math.min(vp.h - 2, target.y + target.h + pad);
  return { x, y, w: Math.max(0, r - x), h: Math.max(0, b - y) };
}
