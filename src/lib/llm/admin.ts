import "server-only";
/**
 * 顶栏「AI 模型」的服务端：读视图、只凭 key 连接、保存 / 移除、列模型、测试连接。
 *
 * 安全规则：
 * - 存库的 key 永不回传浏览器，视图里只有末 4 位（演示访客连末 4 位与地址都看不到）。
 * - 已保存的 key 只发往它被保存时的地址：草稿换了接口风格或地址，就必须重新输入 key
 *   （否则拿到管理员会话的人可以把地址指向自己的服务器，读出接口从不返回的 key）。
 * - 有明显前缀的 key 贴错了行，会连到它真正的服务商，不会发给贴错的那一家（presets.ts::presetForKey）。
 * - 每次修改写审计，审计里不含 key。
 */
import { z } from "zod";
import type { Translator } from "@/i18n/core";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import type { Actor } from "@/lib/auth/guards";
import { RateLimiter } from "@/lib/demo/rate-limit";
import { AiAddressError, normalizeBaseUrl, type AiModelInfo } from "./connect";
import { AiConnectError, connectPreset, listModels, testModel, type AiDraft } from "./discover";
import { AI_PRESETS, CUSTOM_PRESET_ID, presetById, presetForAddress, presetForKey, providerName, type AiKind } from "./presets";
import { keyHint, sealSecret } from "./secret";
import { AI_SLOTS, displayName, effectiveAi, invalidateAiSettings, isEffectiveConfigured, type AiSlot, type EffectiveConfig } from "./settings";

// i18n-exempt: audit summary wording, stored in Chinese (CLAUDE.md › i18n)
const SLOT_LABEL: Record<AiSlot, string> = { chat: "主模型", vision: "识图模型" };
const MIN_KEY_LENGTH = 8;

export interface AiSlotView {
  slot: AiSlot;
  /** db = 顶栏「AI 模型」里的设置；env = 环境变量；none = 未配置；same = 识图模型同主模型 */
  source: "db" | "env" | "none" | "same";
  configured: boolean;
  preset: string | null;
  kind: AiKind;
  name: string;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  keyHint: string | null;
  keyUnreadable: boolean;
}

export interface AiSettingsView {
  chat: AiSlotView;
  vision: AiSlotView;
}

function slotView(slot: AiSlot, cfg: EffectiveConfig, same: boolean, guest: boolean): AiSlotView {
  return {
    slot,
    source: same ? "same" : cfg.source,
    configured: isEffectiveConfigured(cfg),
    preset: cfg.preset,
    kind: cfg.kind,
    name: cfg.name,
    // 演示访客：看得到用的是哪家、哪个模型，看不到地址与 key 末位
    baseUrl: guest ? "" : cfg.baseUrl,
    model: cfg.model,
    hasKey: Boolean(cfg.apiKey) || Boolean(cfg.keyUnreadable),
    keyHint: guest ? null : cfg.keyHint,
    keyUnreadable: Boolean(cfg.keyUnreadable),
  };
}

export async function aiSettingsView(actor: Actor): Promise<AiSettingsView> {
  const ai = await effectiveAi();
  return { chat: slotView("chat", ai.chat, false, actor.guest), vision: slotView("vision", ai.vision, ai.visionSame, actor.guest) };
}

// ── 出站请求限速：每个管理员每分钟 30 次（连接 / 列模型 / 测试都会让服务器访问管理员填的地址）──
const outbound = new RateLimiter(30);
function takeOutbound(actor: Actor) {
  const d = outbound.take(actor.id);
  if (!d.ok) throw new ApiError(429, "rate_limited", { retryAfter: d.retryAfterSec });
}

const slotSchema = z.enum(AI_SLOTS as [AiSlot, ...AiSlot[]]);
const kindSchema = z.enum(["openai", "anthropic"]);
const keySchema = z.string().trim().max(1024).optional();

/** t：这次请求的语言（报错直接给人看）。 */
function tidyAddress(kind: AiKind, raw: string | null | undefined, t: Translator): string {
  try {
    const url = normalizeBaseUrl(kind, raw);
    if (!url) throw new ApiError(400, "invalid_input", { message: t("ai.server.baseUrlRequired") });
    return url;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "invalid_input", { message: e instanceof AiAddressError ? e.describe(t) : (e as Error).message });
  }
}

function toAiFailure(e: unknown, t: Translator): never {
  if (e instanceof ApiError) throw e;
  if (e instanceof AiConnectError || e instanceof Error) throw new ApiError(502, "ai_failed", { message: e.message });
  throw new ApiError(502, "ai_failed", { message: t("ai.server.connectFailed") });
}

/**
 * 草稿用哪个 key：输入了新 key 就用新的；没输入时，只有接口风格与地址都和已保存的一致才用已保存的
 * （识图模型没存 key 时同理借主模型的）。
 */
async function savedKeyFor(slot: AiSlot, kind: AiKind, baseUrl: string): Promise<string | null> {
  const ai = await effectiveAi();
  const candidates = slot === "vision" ? [ai.vision, ai.chat] : [ai.chat];
  for (const cfg of candidates) {
    if (cfg.apiKey && cfg.kind === kind && cfg.baseUrl.replace(/\/+$/, "") === baseUrl) return cfg.apiKey;
  }
  return null;
}

export const draftSchema = z.object({
  slot: slotSchema,
  preset: z.string().max(40).optional(),
  kind: kindSchema,
  baseUrl: z.string().trim().min(1).max(500),
  apiKey: keySchema,
  model: z.string().trim().max(200).optional(),
});
type DraftInput = z.infer<typeof draftSchema>;

async function resolveDraft(input: DraftInput, t: Translator): Promise<AiDraft & { preset: string }> {
  const baseUrl = tidyAddress(input.kind, input.baseUrl, t);
  const typed = input.apiKey?.trim() || null;
  const apiKey = typed ?? (await savedKeyFor(input.slot, input.kind, baseUrl));
  const preset = input.preset && presetById(input.preset) ? input.preset : (presetForAddress(input.kind, baseUrl)?.id ?? CUSTOM_PRESET_ID);
  return { name: providerName(preset, displayName(preset, baseUrl), t), kind: input.kind, baseUrl, apiKey, model: input.model, preset, t };
}

/** 列模型：草稿（地址 + 可选的新 key）或某个槽位当前生效的配置。t = 请求的语言。 */
export async function discoverModels(actor: Actor, input: DraftInput | { slot: AiSlot }, t: Translator): Promise<{ models: AiModelInfo[]; baseUrl: string; listUnavailable?: boolean }> {
  takeOutbound(actor);
  let draft: AiDraft;
  if ("kind" in input) draft = await resolveDraft(input, t);
  else {
    const cfg = (await effectiveAi())[input.slot];
    if (cfg.source === "none") throw new ApiError(400, "ai_not_configured");
    draft = { name: providerName(cfg.preset, cfg.name, t), kind: cfg.kind, baseUrl: cfg.baseUrl, apiKey: cfg.apiKey ?? null, t };
  }
  try {
    return await listModels(draft);
  } catch (e) {
    toAiFailure(e, t);
  }
}

/** 测试连接：草稿或某个槽位当前生效的配置；识图模型附一张小图一起测。 */
export async function testConnection(actor: Actor, input: (DraftInput & { model: string }) | { slot: AiSlot }, t: Translator) {
  takeOutbound(actor);
  let draft: AiDraft & { model: string };
  if ("kind" in input) draft = { ...(await resolveDraft(input, t)), model: input.model };
  else {
    const cfg = (await effectiveAi())[input.slot];
    if (cfg.source === "none") throw new ApiError(400, "ai_not_configured");
    if (cfg.keyUnreadable) throw new ApiError(400, "ai_key_unreadable");
    draft = { name: providerName(cfg.preset, cfg.name, t), kind: cfg.kind, baseUrl: cfg.baseUrl, apiKey: cfg.apiKey ?? null, model: cfg.model, t };
  }
  if (!draft.model) throw new ApiError(400, "invalid_input", { message: t("ai.server.chooseModel") });
  try {
    return await testModel(draft, input.slot === "vision");
  } catch (e) {
    toAiFailure(e, t);
  }
}

async function store(actor: Actor, slot: AiSlot, data: { preset: string; kind: AiKind; baseUrl: string; model: string; apiKey: string | null }, keyChanged: boolean, summaryExtra = "") {
  const before = await prisma.aiModelSetting.findUnique({ where: { slot } });
  const row = {
    preset: data.preset,
    kind: data.kind,
    baseUrl: data.baseUrl,
    model: data.model,
    apiKeyEnc: data.apiKey ? sealSecret(data.apiKey, env.AUTH_SECRET) : null,
    keyHint: data.apiKey ? keyHint(data.apiKey) || null : null,
    updatedById: actor.id,
  };
  await prisma.aiModelSetting.upsert({ where: { slot }, create: { slot, ...row }, update: row });
  invalidateAiSettings();
  const name = displayName(data.preset, data.baseUrl);
  await writeAudit(prisma, actor, {
    action: "ai.update",
    targetType: "aiSetting",
    targetId: slot,
    // 审计里只有服务商 / 地址 / 模型，不含 key
    before: before ? { preset: before.preset, kind: before.kind, baseUrl: before.baseUrl, model: before.model } : null,
    after: { preset: data.preset, kind: data.kind, baseUrl: data.baseUrl, model: data.model, keyChanged },
    // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
    summary: `设置${SLOT_LABEL[slot]}：${name} ${data.model}${keyChanged ? "（更换了 API key）" : ""}${summaryExtra}`,
  });
}

export const connectSchema = z.object({ slot: slotSchema, preset: z.string().max(40), apiKey: keySchema, baseUrl: z.string().trim().max(500).optional() });

/**
 * 只凭 key 连接一个服务商并保存（服务商列表里粘贴 key 即连接）。本机模型服务不需要 key，可带地址。
 * 返回实际连上的服务商（key 前缀认出别家时会换过去）。
 */
export async function quickConnect(actor: Actor, input: z.infer<typeof connectSchema>, t: Translator) {
  const asked = AI_PRESETS.find((p) => p.id === input.preset && p.id !== CUSTOM_PRESET_ID);
  if (!asked) throw new ApiError(400, "invalid_input", { message: t("ai.server.chooseProvider") });
  const typed = input.apiKey?.trim() || null;
  // 有明显前缀的 key 去它自己的服务商，绝不发给贴错的那一家
  const preset = (typed && presetForKey(typed)) || asked;
  // 识图模型选了和主模型同一家、没输 key：沿用主模型的 key 与地址（存库时不复制 key，运行时按地址借用）
  const chat = !typed && input.slot === "vision" ? (await effectiveAi()).chat : null;
  const borrow = chat?.apiKey && chat.preset === preset.id ? chat : null;
  if (!preset.noKey && !borrow && (!typed || typed.length < MIN_KEY_LENGTH)) throw new ApiError(400, "invalid_input", { message: t("ai.server.pasteFullKey") });
  takeOutbound(actor);
  const addresses = borrow ? [borrow.baseUrl] : preset.noKey && input.baseUrl ? [tidyAddress(preset.kind, input.baseUrl, t)] : [preset.baseUrl, ...(preset.altBaseUrls ?? [])];
  // 识图模型从能看图的推荐模型起步
  const target = input.slot === "vision" && preset.vision?.length ? { ...preset, models: preset.vision } : preset;
  let found;
  try {
    found = await connectPreset(target, typed ?? borrow?.apiKey ?? null, addresses, t);
  } catch (e) {
    toAiFailure(e, t);
  }
  // 借用时地址可能被规范化成别的写法：存主模型的原地址，保证运行时能借到
  const baseUrl = borrow ? borrow.baseUrl : found.baseUrl;
  await store(actor, input.slot, { preset: preset.id, kind: preset.kind, baseUrl, model: found.model, apiKey: typed }, Boolean(typed));
  return { preset: preset.id, model: found.model, models: found.models, listUnavailable: found.listUnavailable ?? false };
}

export const saveSchema = z.object({
  slot: slotSchema,
  preset: z.string().max(40).optional(),
  kind: kindSchema,
  baseUrl: z.string().trim().min(1).max(500),
  model: z.string().trim().min(1).max(200),
  /** 新 key；不填 = 沿用已保存的（地址不变时）/ 不用 key */
  apiKey: keySchema,
});

/** 保存完整配置（「高级」/「自定义」表单、换模型）。不测试：保存前可以先「测试连接」。 */
export async function saveSetting(actor: Actor, input: z.infer<typeof saveSchema>, t: Translator) {
  const baseUrl = tidyAddress(input.kind, input.baseUrl, t);
  const typed = input.apiKey?.trim() || null;
  const preset = input.preset && presetById(input.preset) ? input.preset : (presetForAddress(input.kind, baseUrl)?.id ?? CUSTOM_PRESET_ID);
  const apiKey = typed;
  if (!apiKey) {
    // 地址不变：沿用本槽位已保存的 key（换了地址就不沿用，见文件头）
    const existing = await prisma.aiModelSetting.findUnique({ where: { slot: input.slot } });
    if (existing?.apiKeyEnc && existing.kind === input.kind && existing.baseUrl === baseUrl) {
      await prisma.aiModelSetting.update({ where: { slot: input.slot }, data: { preset, model: input.model, updatedById: actor.id } });
      invalidateAiSettings();
      await writeAudit(prisma, actor, {
        action: "ai.update",
        targetType: "aiSetting",
        targetId: input.slot,
        before: { preset: existing.preset, kind: existing.kind, baseUrl: existing.baseUrl, model: existing.model },
        after: { preset, kind: input.kind, baseUrl, model: input.model, keyChanged: false },
        // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
        summary: `设置${SLOT_LABEL[input.slot]}：${displayName(preset, baseUrl)} ${input.model}`,
      });
      return;
    }
    const p = presetById(preset);
    // 识图模型与主模型同地址时运行时借用主模型的 key（settings.ts），这里不复制
    const borrowable = input.slot === "vision" && Boolean(await savedKeyFor("vision", input.kind, baseUrl));
    if (input.kind === "anthropic" && !borrowable) throw new ApiError(400, "invalid_input", { message: t("ai.server.keyRequired") });
    if (p && p.id !== CUSTOM_PRESET_ID && !p.noKey && !borrowable) throw new ApiError(400, "invalid_input", { message: t("ai.server.keyRequired") });
  } else if (apiKey.length < MIN_KEY_LENGTH) throw new ApiError(400, "invalid_input", { message: t("ai.server.pasteFullKey") });
  await store(actor, input.slot, { preset, kind: input.kind, baseUrl, model: input.model, apiKey }, Boolean(typed));
}

export async function removeSetting(actor: Actor, slot: AiSlot) {
  const existing = await prisma.aiModelSetting.findUnique({ where: { slot } });
  if (!existing) return;
  await prisma.aiModelSetting.delete({ where: { slot } });
  invalidateAiSettings();
  await writeAudit(prisma, actor, {
    action: "ai.remove",
    targetType: "aiSetting",
    targetId: slot,
    before: { preset: existing.preset, kind: existing.kind, baseUrl: existing.baseUrl, model: existing.model },
    // i18n-exempt: audit summary, stored in Chinese (CLAUDE.md › i18n)
    summary: slot === "vision" ? "识图模型改为同主模型" : `移除主模型设置（${displayName(existing.preset, existing.baseUrl)} ${existing.model}）`,
  });
}
