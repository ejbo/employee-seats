import "server-only";
/**
 * AI 调用用哪个模型（每个 AI 路由都经过这里）：
 *
 * - 普通用户：服务器配置（顶栏「AI 模型」或 LLM_* 环境变量，见 settings.ts）。
 * - 演示访客，DEMO_AI=off（默认）：公开演示不运行 AI，一律 403 demo_ai_off，请求头里的 key 一概不读。
 * - 演示访客，DEMO_AI=byok：只用访客自己的 key（自带 key，BYOK）。key 存在访客浏览器里，随每个请求以请求头带来
 *   （byok-shared.ts::BYOK_HEADER），服务器只在这一次请求里用它：不写库、不写审计、不打日志、不回显，
 *   报错里出现也会被抹掉（connect.ts::scrubKey）。服务器配置的模型对访客永远不用。
 *
 * 防 SSRF（服务器在内网里）：访客只能指定预设服务商 + 官方地址的序号，地址由服务器按预设表查出来，
 * 不接受任何访客给的地址；本机 / 局域网服务与「自定义」不在可选范围；出站请求不跟随重定向。
 * 模型必须是预设列出的，或服务商自己列出的（列表按服务商缓存）。访客的 AI 调用按 IP 每小时限次，
 * 每次出站调用另占一个全站名额（DEMO_AI_MAX_CONCURRENT，满了 429 ai_busy，不排队）。
 */
import { ApiError } from "@/lib/api";
import type { Actor } from "@/lib/auth/guards";
import { clientIp } from "@/lib/demo/rate-limit";
import { demoAiMode, demoAiOff, guestAiBusy, guestAiFull, takeGuestAiToken, withGuestAiSlot } from "@/lib/demo/guest";
import { scrubKey, type AiModelInfo } from "./connect";
import { connectPreset, listModels } from "./discover";
import { llmFetch } from "./egress";
import { getProvider, isLLMConfigured, providerFor } from "./index";
import { notConfiguredFor } from "./not-configured";
import { BYOK_HEADER, guestPresetFor, isPlausibleKey, isPlausibleModelId, officialAddresses, presetModels } from "./byok-shared";
import type { AiPreset } from "./presets";
import type { AiSlot } from "./settings";
import type { LLMProvider } from "./types";

export interface GuestAi {
  preset: AiPreset;
  apiKey: string;
  /** 官方地址序号与对应地址 */
  region: number;
  baseUrl: string;
  model: string | null;
}

const invalid = (message: string) => new ApiError(400, "byok_invalid", { message });

/** 读访客请求头里的 key 配置；没带 key 返回 null。格式不对抛 400（不回显 key）。 */
export function readGuestAi(headers: Headers): GuestAi | null {
  const apiKey = headers.get(BYOK_HEADER.key)?.trim();
  if (!apiKey) return null;
  if (!isPlausibleKey(apiKey)) throw invalid("API key 格式不对，请完整复制");
  const preset = guestPresetFor(headers.get(BYOK_HEADER.provider), apiKey);
  if (!preset) throw invalid("请选择列表里的服务商");
  const rawRegion = headers.get(BYOK_HEADER.region)?.trim() || "0";
  const addresses = officialAddresses(preset);
  const region = /^\d{1,2}$/.test(rawRegion) ? Number(rawRegion) : -1;
  // key 前缀认出了别家时，序号属于原来那家，回到新服务商的主地址
  const baseUrl = addresses[preset.id === headers.get(BYOK_HEADER.provider) ? region : 0];
  if (!baseUrl) throw invalid("服务商地址无效");
  const model = headers.get(BYOK_HEADER.model)?.trim() || null;
  if (model && !isPlausibleModelId(model)) throw invalid("模型 ID 无效");
  return { preset, apiKey, region: addresses.indexOf(baseUrl), baseUrl, model };
}

/** 访客请求的出站 fetch：不跟随重定向（官方接口不会重定向；防止被引到内网地址）。 */
export const guestFetch: typeof fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
  llmFetch(input, { ...(init ?? {}), redirect: "error" })) as typeof fetch;

/** 访客能用 AI 吗：DEMO_AI=byok 才行（在读请求头里的 key 之前调用）。 */
function assertGuestAiOn() {
  if (demoAiMode !== "byok") throw demoAiOff();
}

function takeAiCall(headers: Headers) {
  // 全站名额已满：直接请稍后再试，不扣这个 IP 每小时的次数
  if (guestAiFull()) throw guestAiBusy();
  const d = takeGuestAiToken(clientIp(headers));
  if (!d.ok) throw new ApiError(429, "rate_limited", { retryAfter: d.retryAfterSec, message: `AI 调用太频繁，请 ${Math.max(1, Math.ceil(d.retryAfterSec / 60))} 分钟后再试` });
}

// ── 服务商列出过的模型（按服务商 + 地址缓存；模型列表对同一家的 key 基本相同，不按 key 区分，也就不留 key 的任何痕迹）──
const LISTED_TTL_MS = 6 * 3_600_000;
const listed = globalThis as unknown as { __byokListed?: Map<string, { at: number; ids: Set<string> }> };
function listedCache() {
  return (listed.__byokListed ??= new Map());
}
function remember(g: Pick<GuestAi, "preset" | "baseUrl">, models: AiModelInfo[]) {
  if (models.length) listedCache().set(`${g.preset.id}|${g.baseUrl}`, { at: Date.now(), ids: new Set(models.map((m) => m.id)) });
}
function isListed(g: GuestAi, model: string): boolean | null {
  const hit = listedCache().get(`${g.preset.id}|${g.baseUrl}`);
  if (!hit || Date.now() - hit.at > LISTED_TTL_MS) return null;
  return hit.ids.has(model);
}

/** 模型必须是预设列出的，或服务商列出的（缓存没有时用访客的 key 列一次）。 */
async function assertGuestModel(g: GuestAi & { model: string }) {
  if (presetModels(g.preset).has(g.model) || isListed(g, g.model)) return;
  let models: AiModelInfo[] = [];
  try {
    const found = await withGuestAiSlot(() => listModels({ name: g.preset.name, kind: g.preset.kind, baseUrl: g.baseUrl, apiKey: g.apiKey, fetchImpl: guestFetch }));
    models = found.models;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "ai_failed", { message: scrubKey(e instanceof Error ? e.message : "连接失败", g.apiKey) });
  }
  remember(g, models);
  if (!models.some((m) => m.id === g.model)) throw invalid(`${g.preset.name} 没有列出模型「${g.model}」，请重新选择`);
}

/** 用访客的 key 建调用实例：每次模型请求占一个全站名额；报错信息里抹掉 key。 */
function guestProvider(g: GuestAi & { model: string }): LLMProvider {
  const inner = providerFor({ provider: g.preset.kind === "anthropic" ? "anthropic" : "openai-compatible", apiKey: g.apiKey, baseUrl: g.baseUrl, model: g.model, name: g.preset.name }, guestFetch);
  return {
    id: inner.id,
    model: inner.model,
    async complete(opts) {
      try {
        return await withGuestAiSlot(() => inner.complete(opts));
      } catch (e) {
        if (e instanceof ApiError) throw e;
        if (e instanceof Error) e.message = scrubKey(e.message, g.apiKey);
        throw e;
      }
    },
  };
}

/**
 * 这个请求用哪个模型。其他人：服务器配置（没配置 → null）。访客：DEMO_AI=off 时 403（不读 key）；byok 时只看请求头里的
 * key（没有 → null），并扣一次 AI 限次。`required` 时没有可用模型直接抛 503 ai_not_configured（报错指回顶栏「AI 模型」）。
 */
export async function requestAi(actor: Actor, headers: Headers, slot: AiSlot, opts: { required: true }): Promise<LLMProvider>;
export async function requestAi(actor: Actor, headers: Headers, slot: AiSlot, opts?: { required?: boolean }): Promise<LLMProvider | null>;
export async function requestAi(actor: Actor, headers: Headers, slot: AiSlot, opts: { required?: boolean } = {}): Promise<LLMProvider | null> {
  if (!actor.guest) {
    if (await isLLMConfigured(slot)) return getProvider(slot);
    if (opts.required) throw notConfiguredFor(actor);
    return null;
  }
  assertGuestAiOn();
  const g = readGuestAi(headers);
  if (!g?.model) {
    if (opts.required) throw notConfiguredFor(actor);
    return null;
  }
  takeAiCall(headers);
  const ready = { ...g, model: g.model };
  await assertGuestModel(ready);
  return guestProvider(ready);
}

export interface GuestConnectResult {
  preset: string;
  region: number;
  model: string;
  models: AiModelInfo[];
  listUnavailable: boolean;
}

/**
 * 访客粘贴 key：认出服务商、依次试官方地址、列模型、挑起步模型。什么都不存，key 不回显。
 * 返回的 region / model 由浏览器存起来，之后随请求头带回。
 */
export async function guestConnect(headers: Headers, requestedPreset: string): Promise<GuestConnectResult> {
  assertGuestAiOn();
  const apiKey = headers.get(BYOK_HEADER.key)?.trim() ?? "";
  if (!isPlausibleKey(apiKey)) throw invalid("请粘贴完整的 API key");
  const preset = guestPresetFor(requestedPreset, apiKey);
  if (!preset) throw invalid("请选择列表里的服务商");
  takeAiCall(headers);
  const addresses = officialAddresses(preset);
  let found;
  try {
    found = await withGuestAiSlot(() => connectPreset(preset, apiKey, addresses, guestFetch));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "ai_failed", { message: scrubKey(e instanceof Error ? e.message : "连接失败", apiKey) });
  }
  const tidy = (u: string) => u.replace(/\/+$/, "");
  const region = Math.max(0, addresses.findIndex((a) => tidy(a) === tidy(found.baseUrl)));
  remember({ preset, baseUrl: addresses[region] }, found.models);
  return { preset: preset.id, region, model: found.model, models: found.models.slice(0, 500), listUnavailable: Boolean(found.listUnavailable) };
}
