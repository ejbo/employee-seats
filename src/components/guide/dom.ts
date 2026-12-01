/** 使用指引的 DOM 侧小工具（只在浏览器里调用）。 */

/** 元素真的在屏幕上：有尺寸、没被隐藏、和视口有交集 */
export function isOnScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
  if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  return !el.closest("[inert]");
}

/** data-tour 名 → 第一个在屏幕上的元素 */
export function findAnchor(names: string[]): HTMLElement | null {
  for (const name of names) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(name)}"]`)) {
      if (!el.closest("[data-guide]") && isOnScreen(el)) return el;
    }
  }
  return null;
}

/** localStorage；被禁用 / 隐私模式下访问会抛错 → null */
export function safeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** 自动化截图（webdriver）、打印预览里不自动开始 */
export function autoStartAllowed(): boolean {
  try {
    if (navigator.webdriver) return false;
    if (window.matchMedia?.("print").matches) return false;
  } catch {
    return false;
  }
  return true;
}

/** 开着对话框 / 菜单 / 下拉 */
export function overlayOpen(): boolean {
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]'));
}

/** 焦点在输入框里 */
export function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return Boolean(a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable));
}
