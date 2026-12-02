import type { Translator } from "@/i18n/core";
import { llmFetch } from "./egress";
import { AnthropicProvider } from "./anthropic";
import { OpenAiProvider } from "./openai";
import { effectiveAi, isEffectiveConfigured, type AiSlot, type EffectiveConfig } from "./settings";
import type { LLMConfig } from "./config";
import type { LLMProvider } from "./types";

export type { LLMProvider, LLMMessage, LLMPart, LLMCompleteOptions, LLMCompletion, LLMUsage } from "./types";
export { LLMHttpError } from "./types";
export { resolveLLMConfig, isConfigured } from "./config";
export { extractJsonObject, explainParseFailure, modelReplySample } from "./json";
export { LLMTimeoutError, isLlmCancellation, isLlmTimeout, llmQueueDepth } from "./limits";
export { LLMNetworkError } from "./egress";
export { effectiveAi, invalidateAiSettings, type AiSlot, type EffectiveConfig } from "./settings";

export class LLMConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LLMConfigError";
  }
}

/**
 * 生效的模型配置：chat = 主模型（助手），vision = 识图模型（户型图 / 照片识别，未单独设置时同主模型）。
 * 顶栏「AI 模型」里的设置优先于 LLM_* 环境变量，改完立即生效（settings.ts）。
 */
export async function currentLLMConfig(slot: AiSlot = "chat"): Promise<EffectiveConfig> {
  const ai = await effectiveAi();
  return slot === "vision" ? ai.vision : ai.chat;
}

export async function isLLMConfigured(slot: AiSlot = "chat"): Promise<boolean> {
  return isEffectiveConfigured(await currentLLMConfig(slot));
}

/**
 * 按配置建一个调用实例（不缓存：配置随时可能在「AI 模型」里被改掉，实例本身很轻）。
 * t = 这次请求的语言：服务商 / 网络 / 超时的报错都直接给人看。
 */
export function providerFor(cfg: Pick<LLMConfig, "provider" | "apiKey" | "baseUrl" | "model"> & { name?: string; keyUnreadable?: boolean }, t: Translator, fetchImpl: typeof fetch = llmFetch): LLMProvider {
  if (cfg.keyUnreadable) throw new LLMConfigError(t("ai.server.keyUnreadable"));
  if (!cfg.baseUrl || !cfg.model) throw new LLMConfigError(t("ai.server.notConfigured"));
  if (cfg.provider === "anthropic") {
    if (!cfg.apiKey) throw new LLMConfigError(t("ai.server.notConfigured"));
    return new AnthropicProvider({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl, model: cfg.model, name: cfg.name, fetchImpl, t });
  }
  return new OpenAiProvider({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl, model: cfg.model, name: cfg.name, fetchImpl, t });
}

export async function getProvider(slot: AiSlot, t: Translator): Promise<LLMProvider> {
  return providerFor(await currentLLMConfig(slot), t);
}
