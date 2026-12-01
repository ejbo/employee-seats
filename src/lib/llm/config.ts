/**
 * 从环境变量解析 LLM 配置；纯函数，便于测试。
 *
 * - LLM_PROVIDER=anthropic：Claude API（默认 base URL api.anthropic.com，需要 key）。
 * - LLM_PROVIDER=openai-compatible（或 openai）：OpenAI，或任何 OpenAI 兼容端点
 *   （vLLM、Ollama、LiteLLM、企业网关……，用 LLM_BASE_URL 指定；本地端点常常免 key）。
 * 出口是否走代理由标准的 HTTPS_PROXY / NO_PROXY 决定（src/lib/net/proxy.ts）。
 */
export type LLMProviderId = "anthropic" | "openai-compatible";

export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5";
export const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_OPENAI_MODEL = "gpt-5.6-sol";

export interface LLMConfig {
  provider: LLMProviderId;
  apiKey: string | undefined;
  baseUrl: string;
  model: string;
}

export interface LLMEnvInput {
  LLM_PROVIDER?: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  /** shell 里常见的 OpenAI key：openai-compatible 且 LLM_API_KEY 未设时借用 */
  OPENAI_API_KEY?: string;
}

function normalizeProvider(raw: string | undefined): LLMProviderId {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "openai" || v === "openai-compatible") return "openai-compatible";
  return "anthropic";
}

export function resolveLLMConfig(env: LLMEnvInput): LLMConfig {
  const provider = normalizeProvider(env.LLM_PROVIDER);
  const apiKey = env.LLM_API_KEY ?? (provider === "anthropic" ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY);
  // openai-compatible 没给 base URL 但有 OpenAI key → 默认公网 OpenAI；自建端点必须显式配置 LLM_BASE_URL
  const baseUrl =
    env.LLM_BASE_URL ??
    (provider === "anthropic" ? DEFAULT_ANTHROPIC_BASE_URL : env.OPENAI_API_KEY && !env.LLM_API_KEY ? OPENAI_BASE_URL : "");
  const model =
    env.LLM_MODEL ?? (provider === "anthropic" ? DEFAULT_ANTHROPIC_MODEL : baseUrl === OPENAI_BASE_URL ? DEFAULT_OPENAI_MODEL : "");
  return { provider, apiKey, baseUrl, model };
}

/** 有足够信息可以调用模型：Anthropic 需要 key，OpenAI 兼容端点常常免 key。 */
export function isConfigured(cfg: LLMConfig): boolean {
  if (!cfg.model || !cfg.baseUrl) return false;
  return cfg.provider === "anthropic" ? Boolean(cfg.apiKey) : true;
}
