/**
 * 连接检查（顶栏「AI 模型」用）：列出一个地址 + key 能用的模型、发一句最短的对话测延迟。
 * 出站请求都走 llmFetch（遵守 HTTPS_PROXY / NO_PROXY）；报错翻译成能照着做的话，非 JSON 响应体不回显。
 */
import type { Translator } from "@/i18n/core";
import { llmFetch } from "./egress";
import { describeProviderFailure, isKeyProblem, looksLikeJson, notAnApi, pickModel, scrubKey, toModelList, type AiModelInfo } from "./connect";
import { providerFor } from "./index";
import { localizeNetworkError } from "./localize";
import { providerName, type AiKind, type AiPreset } from "./presets";
import { LLMHttpError, type LLMMessage } from "./types";

const LIST_TIMEOUT_MS = 15_000;

export interface AiDraft {
  name: string;
  kind: AiKind;
  baseUrl: string;
  apiKey: string | null;
  model?: string;
  /** 出站请求用的 fetch（默认 llmFetch；访客自带 key 时换成不跟随重定向的版本，见 byok.ts） */
  fetchImpl?: typeof fetch;
  /** 报错用的语言（请求的语言） */
  t: Translator;
}

export interface ModelDiscovery {
  models: AiModelInfo[];
  /** 实际连上的地址（试了带 /v1 的变体时可能与输入不同） */
  baseUrl: string;
  /** 地址像 API，但不给列模型：模型 ID 只能手填 */
  listUnavailable?: boolean;
}

/** 连接检查失败：message 直接给人看（按请求的语言）；keyRejected = 服务商拒绝了 key。 */
export class AiConnectError extends Error {
  constructor(
    message: string,
    public readonly keyRejected = false,
  ) {
    super(message);
    this.name = "AiConnectError";
  }
}

async function get(d: AiDraft, url: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  try {
    const res = await (d.fetchImpl ?? llmFetch)(url, { headers, signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
    return { status: res.status, body: scrubKey(await res.text().catch(() => ""), d.apiKey) };
  } catch (e) {
    localizeNetworkError(e, d.t);
    throw new AiConnectError(scrubKey(e instanceof Error ? e.message : d.t("ai.server.connectFailed"), d.apiKey));
  }
}

async function listOpenAi(d: AiDraft): Promise<ModelDiscovery> {
  const base = d.baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = d.apiKey ? { authorization: `Bearer ${d.apiKey}` } : {};
  // 文档里的地址有的带 /v1、有的不带
  const addresses = /\/v\d/.test(new URL(base).pathname) ? [base] : [base, `${base}/v1`];
  let failure: string | null = null;
  let listMissing = false;
  for (const address of addresses) {
    const { status, body } = await get(d, `${address}/models`, headers);
    if (looksLikeJson(body) && isKeyProblem(status, body)) throw new AiConnectError(describeProviderFailure(d.name, status, body, d.t), true);
    if (status < 200 || status >= 300 || !looksLikeJson(body)) {
      failure ??= describeProviderFailure(d.name, status, body, d.t);
      // key 能对话但不能列模型（受限 key、部分兼容服务）
      if ([403, 404, 405].includes(status) && looksLikeJson(body)) listMissing = true;
      continue;
    }
    const data = JSON.parse(body) as { data?: { id?: string; name?: string; display_name?: string; created?: unknown }[]; models?: { name?: string; model?: string; modified_at?: string }[] };
    if (new URL(address).hostname === "openrouter.ai") await assertOpenRouterKey(d, address, headers);
    if (Array.isArray(data.data)) return { models: toModelList(data.data.map((m) => ({ id: m.id, name: m.name ?? m.display_name, created: m.created }))), baseUrl: address };
    if (Array.isArray(data.models)) return { models: toModelList(data.models.map((m) => ({ id: m.model || m.name, created: m.modified_at }))), baseUrl: address };
    return { models: [], baseUrl: address, listUnavailable: true };
  }
  if (listMissing) return { models: [], baseUrl: base, listUnavailable: true };
  throw new AiConnectError(failure ?? notAnApi(d.t));
}

/** OpenRouter 的模型列表谁都能看，列出来不代表 key 有效。 */
async function assertOpenRouterKey(d: AiDraft, address: string, headers: Record<string, string>) {
  const { status, body } = await get(d, `${address}/key`, headers);
  if (status === 401) throw new AiConnectError(describeProviderFailure(d.name, 401, body, d.t), true);
}

async function listAnthropic(d: AiDraft): Promise<ModelDiscovery> {
  const base = d.baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = { "anthropic-version": "2023-06-01", ...(d.apiKey ? { "x-api-key": d.apiKey } : {}) };
  const { status, body } = await get(d, `${base}/v1/models?limit=1000`, headers);
  if (status >= 200 && status < 300 && looksLikeJson(body)) {
    const data = JSON.parse(body) as { data?: { id?: string; display_name?: string; created_at?: string }[] };
    return { models: toModelList((data.data ?? []).map((m) => ({ id: m.id, name: m.display_name, created: m.created_at }))), baseUrl: base };
  }
  if (looksLikeJson(body) && isKeyProblem(status, body)) throw new AiConnectError(describeProviderFailure(d.name, status, body, d.t), true);
  // Anthropic 兼容的第三方端点常常只实现了 /v1/messages
  if ([403, 404, 405].includes(status) && looksLikeJson(body)) return { models: [], baseUrl: base, listUnavailable: true };
  throw new AiConnectError(describeProviderFailure(d.name, status, body, d.t));
}

export async function listModels(d: AiDraft): Promise<ModelDiscovery> {
  return d.kind === "anthropic" ? listAnthropic(d) : listOpenAi(d);
}

/** 32×32 白色 PNG：识图模型的测试顺便验证它真的收图片（有的服务要求边长 > 10px）。 */
const TEST_IMAGE =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJklEQVR42u3NMQ0AAAwDoPo33arYsQQMkB6LQCAQCAQCgUAg+BIMi1X0ptsIcT0AAAAASUVORK5CYII=";

export interface TestResult {
  ms: number;
  model: string;
  reply: string;
}

/** 最短的一次对话；withImage 时附一张小图。失败抛 AiConnectError（服务商的原话已翻译）。 */
export async function testModel(d: AiDraft & { model: string }, withImage = false): Promise<TestResult> {
  const provider = providerFor({ provider: d.kind === "anthropic" ? "anthropic" : "openai-compatible", apiKey: d.apiKey ?? undefined, baseUrl: d.baseUrl, model: d.model, name: d.name }, d.t, d.fetchImpl);
  const prompt = "Reply with the single word OK.";
  const messages: LLMMessage[] = [{ role: "user", content: withImage ? [{ type: "image", mime: "image/png", base64: TEST_IMAGE }, { type: "text", text: prompt }] : prompt }];
  const started = Date.now();
  try {
    const r = await provider.complete({ messages, maxTokens: 64 });
    return { ms: Date.now() - started, model: d.model, reply: r.text.trim().slice(0, 120) };
  } catch (e) {
    throw new AiConnectError(scrubKey(e instanceof Error ? e.message : d.t("ai.server.testFailed"), d.apiKey), e instanceof LLMHttpError && e.keyRejected);
  }
}

/**
 * 只凭 key 连接一个预设：依次试主地址与备用地址（区域限定的 key 只在一处能用），列模型、挑起步模型；
 * 不给列模型的服务商就用推荐模型逐个发一句话，找到第一个能答的。
 */
export async function connectPreset(preset: AiPreset, apiKey: string | null, addresses: string[], t: Translator, fetchImpl?: typeof fetch): Promise<{ baseUrl: string; model: string; models: AiModelInfo[]; listUnavailable?: boolean }> {
  let failure: unknown = null;
  const name = providerName(preset.id, preset.name, t);
  for (const address of addresses) {
    const draft: AiDraft = { name, kind: preset.kind, baseUrl: address, apiKey, fetchImpl, t };
    try {
      const found = await listModels(draft);
      if (found.listUnavailable) {
        for (const model of preset.models) {
          try {
            await testModel({ ...draft, baseUrl: found.baseUrl, model });
            return { baseUrl: found.baseUrl, model, models: [], listUnavailable: true };
          } catch (e) {
            failure ??= e;
            if (e instanceof AiConnectError && e.keyRejected) break;
          }
        }
        throw failure ?? new AiConnectError(t("ai.server.noModelList", { name }));
      }
      const model = pickModel(preset, found.models);
      if (!model) throw new AiConnectError(t("ai.server.noModels", { name }));
      return { baseUrl: found.baseUrl, model, models: found.models };
    } catch (e) {
      failure ??= e;
    }
  }
  throw failure instanceof Error ? failure : new AiConnectError(t("ai.server.connectFailed"));
}
