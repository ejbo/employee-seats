/**
 * AI 只有一个配置处：顶栏「AI 模型」（紧挨着主题切换）。旧的 /admin/ai 页面、管理页卡片、用户菜单项、
 * 各处内嵌的 key 表单都没有了；需要 AI 却用不了的地方只有一句话指回顶栏。
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import OldAiSettingsLink from "@/app/(app)/admin/ai/page";
import { AI_ENTRY, AI_REMINDERS, SOURCE_MARK, aiReminderKind } from "@/lib/ai/status";
import { knownTextOnly } from "@/lib/llm/presets";

const SRC = join(__dirname, "..", "src");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
function sources(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sources(p) : /\.(ts|tsx)$/.test(name) ? [relative(SRC, p)] : [];
  });
}

/** 跑一遍旧页面，拿到它重定向去的地址。 */
async function redirectOf(searchParams: Record<string, string>): Promise<string> {
  try {
    await OldAiSettingsLink({ searchParams: Promise.resolve(searchParams) });
  } catch (e) {
    const digest = String((e as { digest?: string }).digest ?? "");
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  throw new Error("no redirect");
}

describe("the old /admin/ai page", () => {
  it("is gone: old links land back in the app with the 「AI 模型」 dialog open", async () => {
    expect(await redirectOf({})).toBe("/?ai");
    expect(await redirectOf({ back: "/offices/o1/floors/f1?mode=edit" })).toBe("/offices/o1/floors/f1?mode=edit&ai");
    expect(await redirectOf({ back: "https://evil.example/x" })).toBe("/x?ai");
    expect(await redirectOf({ back: "//evil.example" })).toBe("/?ai");
    const page = read("app/(app)/admin/ai/page.tsx");
    expect(page).not.toMatch(/<AiSettings|<GuestKey|<h1/);
  });

  it("is no longer linked from the admin page, the user menu or anywhere else", () => {
    // 代码里以 /admin/ai 开头的字符串（链接、跳转）；API 路由 /api/admin/ai 仍是对话框背后的接口
    const linking = sources().filter((f) => f !== join("app", "(app)", "admin", "ai", "page.tsx") && /["'`]\/admin\/ai\b/.test(read(f)));
    expect(linking).toEqual([]);
    expect(read("app/(app)/admin/page.tsx")).not.toContain("AI 模型");
    expect(read("components/shell/user-menu.tsx")).not.toMatch(/AI 模型|Sparkles/);
  });
});

describe("one entry point", () => {
  it("sits in the top bar right next to the theme toggle", () => {
    expect(read("components/shell/top-bar.tsx")).toMatch(/<AiModelButton \/>\s*<ThemeToggle \/>/);
    expect(read("components/ai-settings/ai-button.tsx")).toContain("AI_ENTRY");
    expect(AI_ENTRY).toBe("AI 模型");
  });

  it("is the only place that renders AI settings or a key form", () => {
    const forms = /from "@\/components\/ai-settings\/(ai-settings|guest-key|advanced-dialog|ai-dialog-body)"/;
    const outside = sources().filter((f) => !f.startsWith(join("components", "ai-settings")) && forms.test(read(f)));
    expect(outside).toEqual([]);
    expect(existsSync(join(SRC, "components/ai-settings/ai-key-form.tsx"))).toBe(false);
    expect(existsSync(join(SRC, "components/ai-settings/guest-ai-settings.tsx"))).toBe(false);
    // 管理员设置、只读视图、访客 key 都在同一个对话框里
    const body = read("components/ai-settings/ai-dialog-body.tsx");
    for (const part of ["<AiSettings", "<GuestKeySettings", "<ReadOnly", 'kind="demo-off"']) expect(body).toContain(part);
  });

  it("is what every AI feature points to when AI isn't usable", () => {
    for (const f of ["components/assistant/assistant-window.tsx", "components/editor/floorplan-import/floorplan-wizard.tsx", "components/objects/object-studio.tsx"]) {
      expect(read(f), f).toContain("<AiReminder");
      expect(read(f), f).not.toMatch(/AiKeyForm|AiSetupInline|admin\/ai/);
    }
  });
});

describe("the one-line reminder", () => {
  it("tells admins to set it up, others to ask an admin, demo guests to bring a key or that the demo runs no AI", () => {
    expect(aiReminderKind({ mode: "server", canConfigure: true })).toBe("setup");
    expect(aiReminderKind({ mode: "server", canConfigure: false })).toBe("ask-admin");
    expect(aiReminderKind({ mode: "byok", canConfigure: false })).toBe("guest-key");
    expect(aiReminderKind({ mode: "off", canConfigure: false })).toBe("demo-off");
    for (const kind of ["setup", "ask-admin", "guest-key"] as const) expect(AI_REMINDERS[kind]).toContain(`顶栏「${AI_ENTRY}」`);
    expect(AI_REMINDERS["demo-off"]).toContain(SOURCE_MARK);
  });
});

describe("vision note in the dialog", () => {
  it("flags main models a preset says cannot read images, and stays quiet when unsure", () => {
    expect(knownTextOnly("deepseek", "deepseek-v4-pro")).toBe(true);
    expect(knownTextOnly("deepseek", "deepseek-flash")).toBe(false);
    expect(knownTextOnly("zhipu", "glm-5.3")).toBe(true);
    expect(knownTextOnly("openai", "gpt-6.1-sol")).toBe(false);
    // 预设没写哪些能看图 / 模型不在推荐列表里：不确定，不提示
    expect(knownTextOnly("xai", "grok-4.7")).toBe(false);
    expect(knownTextOnly("deepseek", "deepseek-some-new-model")).toBe(false);
    expect(knownTextOnly(null, "anything")).toBe(false);
  });
});
