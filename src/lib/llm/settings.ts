/**
 * 生效的 AI 配置。优先级：顶栏「AI 模型」存在库里的（AiModelSetting）> LLM_* 环境变量。
 *
 * - chat（主模型）：有库里的 chat 行就用它，否则用环境变量（config.ts::resolveLLMConfig）。
 * - vision（识图模型，户型图 / 照片识别用）：有库里的 vision 行就用它，否则同主模型。
 *   vision 行没存 key 时，只有地址与主模型完全相同才借用主模型的 key（key 只发往它被保存时的地址）。
 *
 * 读库结果在进程内缓存几秒（挂在 globalThis 上，路由与页面共用一份），保存 / 删除时立即失效：
 * 改完设置不用重启。读库失败（例如还没跑迁移）时退回环境变量并打一次日志。
 */
import { env } from "@/lib/env";
import { isConfigured, resolveLLMConfig, type LLMConfig, type LLMEnvInput } from "./config";
import { presetById, presetForAddress, type AiKind } from "./presets";
import { keyHint, openSecret } from "./secret";

export type AiSlot = "chat" | "vision";
export const AI_SLOTS: readonly AiSlot[] = ["chat", "vision"];

export interface StoredAiSetting {
  slot: string;
  preset: string;
  kind: string;
  baseUrl: string;
  model: string;
  apiKeyEnc: string | null;
  keyHint: string | null;
  updatedAt: Date;
}

export interface EffectiveConfig extends LLMConfig {
  /** db = 顶栏「AI 模型」里的设置；env = 环境变量；none = 都没有（未配置） */
  source: "db" | "env" | "none";
  kind: AiKind;
  /** 预设 id（按地址认出来的；认不出为 null） */
  preset: string | null;
  /** 给人看的服务商名（报错里用） */
  name: string;
  keyHint: string | null;
  /** 库里有 key 但解不开（换过 AUTH_SECRET） */
  keyUnreadable?: boolean;
}

export interface EffectiveAi {
  chat: EffectiveConfig;
  vision: EffectiveConfig;
  /** 识图模型就是主模型（没有单独设置） */
  visionSame: boolean;
}

export const kindOf = (provider: LLMConfig["provider"]): AiKind => (provider === "anthropic" ? "anthropic" : "openai");
const providerOf = (kind: string): LLMConfig["provider"] => (kind === "anthropic" ? "anthropic" : "openai-compatible");
const tidy = (url: string) => url.trim().replace(/\/+$/, "");

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function displayName(preset: string | null, baseUrl: string): string {
  const p = preset ? presetById(preset) : undefined;
  return p && p.id !== "custom" ? p.name : hostOf(baseUrl) || "AI";
}

function fromEnv(input: LLMEnvInput): EffectiveConfig {
  const cfg = resolveLLMConfig(input);
  const kind = kindOf(cfg.provider);
  const preset = presetForAddress(kind, cfg.baseUrl)?.id ?? null;
  return {
    ...cfg,
    source: isConfigured(cfg) ? "env" : "none",
    kind,
    preset,
    name: displayName(preset, cfg.baseUrl),
    keyHint: cfg.apiKey ? keyHint(cfg.apiKey) || null : null,
  };
}

function fromRow(row: StoredAiSetting, secret: string, borrow: EffectiveConfig | null): EffectiveConfig {
  const provider = providerOf(row.kind);
  let apiKey: string | undefined;
  let hint = row.keyHint;
  let keyUnreadable = false;
  if (row.apiKeyEnc) {
    try {
      apiKey = openSecret(row.apiKeyEnc, secret);
    } catch {
      keyUnreadable = true;
    }
  } else if (borrow?.apiKey && borrow.provider === provider && tidy(borrow.baseUrl) === tidy(row.baseUrl)) {
    apiKey = borrow.apiKey;
    hint = borrow.keyHint;
  }
  return {
    provider,
    kind: provider === "anthropic" ? "anthropic" : "openai",
    apiKey,
    baseUrl: row.baseUrl,
    model: row.model,
    source: "db",
    preset: row.preset,
    name: displayName(row.preset, row.baseUrl),
    keyHint: apiKey ? hint : null,
    ...(keyUnreadable ? { keyUnreadable } : {}),
  };
}

/** 纯函数：库里的行 + 环境变量 → 生效配置（单测覆盖优先级与 key 借用规则）。 */
export function resolveEffectiveAi(rows: StoredAiSetting[], envInput: LLMEnvInput, secret: string): EffectiveAi {
  const chatRow = rows.find((r) => r.slot === "chat");
  const visionRow = rows.find((r) => r.slot === "vision");
  const chat = chatRow ? fromRow(chatRow, secret, null) : fromEnv(envInput);
  const vision = visionRow ? fromRow(visionRow, secret, chat) : chat;
  return { chat, vision, visionSame: !visionRow };
}

/** 有足够信息可以调用（key 解不开的算未配置）。 */
export function isEffectiveConfigured(cfg: EffectiveConfig): boolean {
  return cfg.source !== "none" && !cfg.keyUnreadable && isConfigured(cfg);
}

// ── 读库 + 缓存 ─────────────────────────────────────────────────────────────
const TTL_MS = 5_000;
const store = globalThis as unknown as { __aiSettingsCache?: { at: number; rows: StoredAiSetting[] } | null; __aiSettingsWarned?: boolean };

export async function loadAiSettingRows(): Promise<StoredAiSetting[]> {
  const hit = store.__aiSettingsCache;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  let rows: StoredAiSetting[] = [];
  try {
    const { prisma } = await import("@/lib/db");
    rows = await prisma.aiModelSetting.findMany();
  } catch (e) {
    if (!store.__aiSettingsWarned) {
      store.__aiSettingsWarned = true;
      console.warn("[llm] could not read the AI model settings, falling back to the LLM_* environment variables:", e instanceof Error ? e.message : e);
    }
  }
  store.__aiSettingsCache = { at: Date.now(), rows };
  return rows;
}

export function invalidateAiSettings(): void {
  store.__aiSettingsCache = null;
}

export async function effectiveAi(): Promise<EffectiveAi> {
  return resolveEffectiveAi(await loadAiSettingRows(), env, env.AUTH_SECRET);
}
