import { describe, expect, it } from "vitest";
import {
  markSeen,
  parseSeen,
  placeCard,
  readSeen,
  resolveCurrent,
  seenKey,
  spotlightBox,
  stepsFor,
  visibleSteps,
  type GuideStep,
} from "@/components/guide/steps";
import zhGuide from "@/i18n/messages/zh/guide";
import enGuide from "@/i18n/messages/en/guide";

const VIEWER = { canAssign: false, canEditLayout: false };
const EDITOR = { canAssign: true, canEditLayout: false };
const MANAGER = { canAssign: true, canEditLayout: true };

const ids = (s: GuideStep[]) => s.map((x) => x.id);
const anchors = (s: GuideStep[]) => s.map((x) => x.anchors[0]);

describe("stepsFor", () => {
  it("viewer: search → 2D/3D → export", () => {
    expect(anchors(stepsFor("floor", VIEWER))).toEqual(["search", "view-toggle", "export"]);
  });

  it("assign-only role adds the mode switch with assign copy, no import", () => {
    const steps = stepsFor("floor", EDITOR);
    expect(anchors(steps)).toEqual(["search", "mode-switch", "view-toggle", "export"]);
    expect(zhGuide.steps[steps[1].id]).toContain("分配");
    expect(zhGuide.steps[steps[1].id]).not.toContain("编辑");
  });

  it("layout editors get mode switch + import, five steps max", () => {
    const steps = stepsFor("floor", MANAGER);
    expect(anchors(steps)).toEqual(["search", "mode-switch", "view-toggle", "import", "export"]);
    expect(ids(steps)).toContain("mode-edit");
  });

  it("every tour stays within five steps and one short line each", () => {
    for (const caps of [VIEWER, EDITOR, MANAGER]) {
      for (const tour of ["floor", "editor"] as const) {
        const steps = stepsFor(tour, caps);
        expect(steps.length).toBeLessThanOrEqual(5);
        for (const s of steps) {
          const zh = zhGuide.steps[s.id];
          const en = enGuide.steps[s.id];
          expect(zh).not.toContain("\n");
          expect(zh.length).toBeLessThanOrEqual(18);
          expect(typeof en === "string" && !en.includes("\n") && en.length <= 48).toBe(true);
        }
      }
    }
  });

  it("editor mini-tour: room → library → shortcuts, only for layout editors", () => {
    expect(ids(stepsFor("editor", MANAGER))).toEqual(["room", "library", "help"]);
    expect(stepsFor("editor", VIEWER)).toEqual([]);
    expect(stepsFor("editor", EDITOR)).toEqual([]);
  });
});

describe("visibleSteps", () => {
  it("drops steps whose anchors are all off screen", () => {
    const steps = stepsFor("floor", MANAGER);
    const shown = new Set(["search", "view-toggle", "export"]);
    expect(ids(visibleSteps(steps, (a) => shown.has(a)))).toEqual(["search", "view", "export"]);
  });

  it("accepts any of a step's fallback anchors", () => {
    const steps = stepsFor("editor", MANAGER);
    expect(ids(visibleSteps(steps, (a) => a === "object-library"))).toEqual(["library"]);
  });

  it("returns nothing when no anchor is on screen", () => {
    expect(visibleSteps(stepsFor("floor", VIEWER), () => false)).toEqual([]);
  });
});

describe("resolveCurrent", () => {
  const all = stepsFor("floor", MANAGER);
  it("starts at the first visible step", () => {
    expect(resolveCurrent(all, ["view", "export"], null)).toBe("view");
  });
  it("keeps the current step while it is visible", () => {
    expect(resolveCurrent(all, ["search", "view", "export"], "view")).toBe("view");
  });
  it("moves forward to the next visible step when the current one disappears", () => {
    expect(resolveCurrent(all, ["search", "export"], "mode-edit")).toBe("export");
  });
  it("falls back to the previous visible step at the end", () => {
    expect(resolveCurrent(all, ["search", "view"], "export")).toBe("view");
  });
  it("gives up when nothing is visible", () => {
    expect(resolveCurrent(all, [], "search")).toBeNull();
  });
});

describe("seen state", () => {
  function memoryStorage() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  }

  it("is keyed per user", () => {
    const s = memoryStorage();
    expect(markSeen(s, "u1", "floor")).toBe(true);
    expect(readSeen(s, "u1")).toEqual(new Set(["floor"]));
    expect(readSeen(s, "u2")).toEqual(new Set());
    expect(s.m.has(seenKey("u1"))).toBe(true);
  });

  it("accumulates tours", () => {
    const s = memoryStorage();
    markSeen(s, "u1", "floor");
    markSeen(s, "u1", "editor");
    expect(readSeen(s, "u1")).toEqual(new Set(["floor", "editor"]));
  });

  it("treats corrupt values as unseen", () => {
    expect(parseSeen("{not json")).toEqual(new Set());
    expect(parseSeen('{"floor":true}')).toEqual(new Set());
    expect(parseSeen('["floor","bogus"]')).toEqual(new Set(["floor"]));
  });

  it("reports unavailable storage as null so nothing auto-starts", () => {
    const throwing = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(readSeen(throwing, "u1")).toBeNull();
    expect(readSeen(null, "u1")).toBeNull();
    expect(markSeen(throwing, "u1", "floor")).toBe(false);
    expect(markSeen(null, "u1", "floor")).toBe(false);
  });

  it("reports a failed write (quota) as false", () => {
    const quota = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(markSeen(quota, "u1", "floor")).toBe(false);
  });
});

describe("placeCard", () => {
  const vp = { w: 1280, h: 800 };
  const card = { w: 288, h: 90 };

  it("goes below a header control, centred and clamped", () => {
    const p = placeCard({ x: 1200, y: 60, w: 60, h: 32 }, card, vp);
    expect(p.docked).toBe(false);
    expect(p.y).toBe(60 + 32 + 12);
    expect(p.x + p.w).toBeLessThanOrEqual(vp.w - 12);
  });

  it("honours a right-side preference for the tool palette", () => {
    const p = placeCard({ x: 12, y: 120, w: 36, h: 36 }, card, vp, "right");
    expect(p.x).toBe(12 + 36 + 12);
    expect(p.y).toBeGreaterThanOrEqual(12);
  });

  it("flips above when there is no room below", () => {
    const p = placeCard({ x: 400, y: 740, w: 80, h: 40 }, card, vp);
    expect(p.y).toBe(740 - 12 - 90);
  });

  it("docks to the bottom on phone widths", () => {
    const p = placeCard({ x: 20, y: 70, w: 100, h: 32 }, card, { w: 390, h: 844 });
    expect(p).toEqual({ x: 12, y: 844 - 12 - 90, w: 390 - 24, docked: true });
  });

  it("docks to the top when the target sits under the bottom dock", () => {
    const p = placeCard({ x: 20, y: 800, w: 100, h: 32 }, card, { w: 390, h: 844 });
    expect(p.y).toBe(12);
  });
});

describe("spotlightBox", () => {
  it("pads the target and stays inside the viewport", () => {
    expect(spotlightBox({ x: 100, y: 100, w: 50, h: 20 }, { w: 800, h: 600 })).toEqual({ x: 94, y: 94, w: 62, h: 32 });
    const edge = spotlightBox({ x: 0, y: 0, w: 50, h: 20 }, { w: 800, h: 600 });
    expect(edge.x).toBe(2);
    expect(edge.y).toBe(2);
  });
});
