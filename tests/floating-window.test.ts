/** AI 助手浮窗的几何：默认右下角、始终留在视口里、按边 / 角改大小。 */
import { describe, expect, it } from "vitest";
import { clampRect, defaultRect, resizeRect } from "@/components/ui/floating-window";

describe("floating window geometry", () => {
  it("opens in the bottom-right corner below the top bar", () => {
    const r = defaultRect(1440, 900);
    expect(r).toEqual({ x: 1440 - 420 - 16, y: 900 - 640 - 16, w: 420, h: 640 });
    const small = defaultRect(800, 500);
    expect(small.y).toBeGreaterThanOrEqual(56);
  });

  it("stays inside the viewport when the window shrinks, and keeps the remembered size otherwise", () => {
    const saved = { x: 1000, y: 200, w: 420, h: 600 };
    expect(clampRect(saved, 1440, 900)).toEqual(saved);
    const shrunk = clampRect(saved, 900, 700);
    expect(shrunk.x + shrunk.w).toBeLessThanOrEqual(900 - 8);
    expect(shrunk.y + shrunk.h).toBeLessThanOrEqual(700 - 8);
    expect(shrunk.x).toBeGreaterThanOrEqual(8);
    const tiny = clampRect(saved, 300, 300);
    expect(tiny).toEqual({ x: 8, y: 8, w: 284, h: 284 });
    // dragged off-screen to the top-left: pulled back in
    expect(clampRect({ x: -500, y: -40, w: 420, h: 600 }, 1440, 900)).toMatchObject({ x: 8, y: 8 });
  });

  it("resizes from any edge or corner, keeping the opposite edge and the minimum size", () => {
    const start = { x: 600, y: 200, w: 420, h: 600 };
    expect(resizeRect(start, "e", 100, 0, 1440, 900)).toEqual({ ...start, w: 520 });
    expect(resizeRect(start, "w", -100, 0, 1440, 900)).toEqual({ ...start, x: 500, w: 520 });
    expect(resizeRect(start, "n", 0, 50, 1440, 900)).toEqual({ ...start, y: 250, h: 550 });
    expect(resizeRect(start, "se", 2000, 2000, 1440, 900)).toEqual({ ...start, w: 1440 - 8 - 600, h: 900 - 8 - 200 });
    // can't shrink below the minimum; the right edge stays put when dragging the left edge
    const narrow = resizeRect(start, "w", 400, 0, 1440, 900);
    expect(narrow.w).toBe(320);
    expect(narrow.x + narrow.w).toBe(start.x + start.w);
    expect(resizeRect(start, "nw", -5000, -5000, 1440, 900)).toMatchObject({ x: 8, y: 8 });
  });
});
