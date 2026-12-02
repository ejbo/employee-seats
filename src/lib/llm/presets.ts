/**
 * AI 服务商预设（顶栏「AI 模型」的服务商列表）。纯数据，前后端共用。
 *
 * - kind：接口风格。openai = OpenAI 兼容（POST {baseUrl}/chat/completions、GET {baseUrl}/models）；
 *   anthropic = Anthropic Messages（{baseUrl}/v1/messages、/v1/models）。
 * - models：推荐模型，常用的排第一；列在模型菜单最前面。新连接从「这个 key 能用的第一个推荐模型」开始，
 *   都不在列表里时按 prefer 的正则找最新的匹配，再不行取列表第一个（connect.ts::pickModel）。
 * - vision：推荐模型里能看图的那些（识图模型菜单把它们排前面）；不写 = 不确定。
 * - altBaseUrls：同一家的其他区域地址（只在某个区域可用的 key 会在那里连上）。
 * - noKey / local：本机模型服务，不需要 key。
 *
 * 模型名与地址：OpenAI / Claude / Gemini / Grok / OpenRouter / Mistral / Groq / Meta / 本机服务取自 Jboo 的预设
 * （2026-11-10 按各家模型页核对）；DeepSeek、通义千问、智谱 / Z.ai、Kimi、豆包、MiniMax、硅基流动
 * 于 2026-12-01 按各家官方文档重新核对（地址、key 控制台、推荐模型、哪些能看图）。过时也不要紧：
 * 连接时以服务商自己的模型列表为准。
 */
import type { TranslatorFor } from "@/i18n/core";

export type AiKind = "openai" | "anthropic";

/** 推荐模型的一两个字说明：ai 词典 notes.<code>。 */
export type ModelNote = "balanced" | "strongest" | "strongestPreview" | "strong" | "fast" | "fastest" | "fastCheaper" | "fastestCheapest" | "cheaper" | "cheapest" | "reasoningCheaper" | "sameFaster" | "coding" | "previous" | "longContext" | "smallest" | "auto" | "vision";

export interface AiPreset {
  id: string;
  kind: AiKind;
  /** 品牌名；随语言变的（通义千问 / Qwen …）在 ai 词典 providers.<id>，显示用 providerName() */
  name: string;
  baseUrl: string;
  altBaseUrls?: string[];
  keyUrl?: string;
  models: string[];
  /** 推荐模型的一两个字说明（代码，见 ModelNote） */
  notes?: Record<string, ModelNote>;
  prefer?: string[];
  vision?: string[];
  noKey?: boolean;
  local?: boolean;
  /** 直接列出（其余收在「更多」里） */
  featured?: boolean;
}

export const CUSTOM_PRESET_ID = "custom";

export const AI_PRESETS: AiPreset[] = [
  {
    id: "openai", kind: "openai", name: "OpenAI", featured: true, baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys",
    models: ["gpt-6.1-sol", "gpt-6-astra", "gpt-6.1-terra", "gpt-6-luna"],
    notes: { "gpt-6.1-sol": "balanced", "gpt-6-astra": "strongest", "gpt-6.1-terra": "fast", "gpt-6-luna": "cheapest" },
    vision: ["gpt-6.1-sol", "gpt-6-astra", "gpt-6.1-terra", "gpt-6-luna"],
    prefer: ["^gpt-[\\d.]+-sol$", "^gpt-\\d"],
  },
  {
    id: "anthropic", kind: "anthropic", name: "Claude", featured: true, baseUrl: "https://api.anthropic.com", keyUrl: "https://platform.claude.com/settings/keys",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
    notes: { "claude-opus-5-5": "strong", "claude-sonnet-5-5": "balanced", "claude-haiku-5-5": "fastestCheapest", "claude-fable-5-2": "strongest" },
    vision: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
    prefer: ["^claude-opus-"],
  },
  {
    id: "gemini", kind: "openai", name: "Gemini", featured: true, baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey",
    models: ["gemini-3.8-flash", "gemini-4-carbon", "gemini-4-argon", "gemini-3.5-flash-lite"],
    notes: { "gemini-3.8-flash": "balanced", "gemini-4-carbon": "strongest", "gemini-4-argon": "reasoningCheaper", "gemini-3.5-flash-lite": "fastestCheapest" },
    vision: ["gemini-3.8-flash", "gemini-4-carbon", "gemini-4-argon", "gemini-3.5-flash-lite"],
    prefer: ["^gemini-[\\d.]+-flash$"],
  },
  {
    // 官方文档给的地址不带 /v1（/v1 仍可用）；deepseek-flash 能看图，v4-pro 不能（api-docs.deepseek.com）
    id: "deepseek", kind: "openai", name: "DeepSeek", featured: true, baseUrl: "https://api.deepseek.com", altBaseUrls: ["https://api.deepseek.com/v1"], keyUrl: "https://platform.deepseek.com/api_keys",
    models: ["deepseek-v4-pro", "deepseek-flash"],
    notes: { "deepseek-v4-pro": "strongest", "deepseek-flash": "fastCheaper" },
    vision: ["deepseek-flash"],
    prefer: ["^deepseek-v[\\d.]+-pro$", "^deepseek-flash$"],
  },
  {
    // 阿里云百炼（DashScope OpenAI 兼容模式）；key 按地域，北京与新加坡不通用。最强款已是 qwen4-max（help.aliyun.com/zh/model-studio/models）
    id: "qwen", kind: "openai", name: "Qwen", featured: true, baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", altBaseUrls: ["https://dashscope-intl.aliyuncs.com/compatible-mode/v1"], keyUrl: "https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key",
    models: ["qwen3.7-plus", "qwen4-max", "qwen3.8-flash", "qwen3-coder-flash"],
    notes: { "qwen3.7-plus": "balanced", "qwen4-max": "strongest", "qwen3.8-flash": "fastCheaper", "qwen3-coder-flash": "coding" },
    vision: ["qwen3.7-plus", "qwen4-max", "qwen3.8-flash"],
    prefer: ["^qwen[\\d.]+-plus$", "^qwen-plus$"],
  },
  {
    // glm-5.3 只收文字，flash / flashx 原生多模态（docs.bigmodel.cn）
    id: "zhipu", kind: "openai", name: "Zhipu GLM", featured: true, baseUrl: "https://open.bigmodel.cn/api/paas/v4", keyUrl: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    models: ["glm-5.3", "glm-5.3-flash", "glm-5.3-flashx", "glm-5.2"],
    notes: { "glm-5.3": "strongest", "glm-5.3-flash": "cheaper", "glm-5.3-flashx": "fastest", "glm-5.2": "previous" },
    vision: ["glm-5.3-flash", "glm-5.3-flashx"],
    prefer: ["^glm-[\\d.]+$"],
  },
  {
    // 控制台已迁到 platform.kimi.com；三款都收图片（platform.kimi.com/docs）
    id: "moonshot", kind: "openai", name: "Kimi", featured: true, baseUrl: "https://api.moonshot.cn/v1", altBaseUrls: ["https://api.moonshot.ai/v1"], keyUrl: "https://platform.kimi.com/console/api-keys",
    models: ["kimi-k3.1-pro", "kimi-k3.1-pro-highspeed", "kimi-k3"],
    notes: { "kimi-k3.1-pro": "strongest", "kimi-k3.1-pro-highspeed": "sameFaster", "kimi-k3": "previous" },
    vision: ["kimi-k3.1-pro", "kimi-k3.1-pro-highspeed", "kimi-k3"],
    prefer: ["^kimi-k[\\d.]+-pro$", "^kimi-k[\\d.]+$"],
  },
  // 火山方舟：API key 直接用模型 ID（不需要 ep- 接入点）；推荐的四款都收图片（docs.volcengine.com/docs/82379/1330310）。
  // 海外的 BytePlus ModelArk 是另一套服务、另一批模型 ID，用「自定义」接。
  {
    id: "doubao", kind: "openai", name: "Doubao", featured: true, baseUrl: "https://ark.cn-beijing.volces.com/api/v3", keyUrl: "https://ark.volcengine.com/region:cn-beijing/apiKey",
    models: ["doubao-seed-2-1-lite-260915", "doubao-seed-2-1-pro-260915", "doubao-seed-2-1-turbo-260628", "doubao-seed-2-0-mini-260428"],
    notes: { "doubao-seed-2-1-lite-260915": "balanced", "doubao-seed-2-1-pro-260915": "strongest", "doubao-seed-2-1-turbo-260628": "longContext", "doubao-seed-2-0-mini-260428": "smallest" },
    vision: ["doubao-seed-2-1-lite-260915", "doubao-seed-2-1-pro-260915", "doubao-seed-2-1-turbo-260628", "doubao-seed-2-0-mini-260428"],
    prefer: ["^doubao-seed-[\\d-]+-lite-\\d+$", "^doubao-seed-[\\d-]+-pro-\\d+$"],
  },
  {
    id: "xai", kind: "openai", name: "Grok", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai/",
    models: ["grok-4.7", "grok-4.3", "grok-build-0.1"],
    notes: { "grok-4.7": "strongest", "grok-4.3": "fastCheaper", "grok-build-0.1": "coding" },
    prefer: ["^grok-[\\d.]+$"],
  },
  {
    id: "openrouter", kind: "openai", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys",
    models: ["anthropic/claude-sonnet-5.5", "openai/gpt-6.1-sol", "google/gemini-3.8-flash", "anthropic/claude-opus-5.5", "x-ai/grok-4.7", "deepseek/deepseek-v4-pro", "openrouter/auto"],
    notes: { "openrouter/auto": "auto" },
    vision: ["anthropic/claude-sonnet-5.5", "openai/gpt-6.1-sol", "google/gemini-3.8-flash", "anthropic/claude-opus-5.5"],
    prefer: ["^anthropic/claude-sonnet-[\\d.]+$", "^openai/gpt-[\\d.]+"],
  },
  {
    id: "mistral", kind: "openai", name: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys",
    models: ["mistral-large-4", "mistral-small-latest", "codestral-latest", "ministral-8b-latest"],
    notes: { "mistral-large-4": "strongest", "mistral-small-latest": "fastCheaper", "codestral-latest": "coding", "ministral-8b-latest": "smallest" },
    prefer: ["^mistral-large-\\d"],
  },
  {
    id: "groq", kind: "openai", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys",
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  // Z.ai = 智谱的国际站；Coding Plan 的专用地址不收：那个套餐只限它点名的工具使用。
  {
    id: "zai", kind: "openai", name: "Z.ai", baseUrl: "https://api.z.ai/api/paas/v4", keyUrl: "https://z.ai/manage-apikey/apikey-list",
    models: ["glm-5.3", "glm-5.3-flash", "glm-5.3-flashx"],
    notes: { "glm-5.3": "strongest", "glm-5.3-flash": "cheaper", "glm-5.3-flashx": "fastest" },
    vision: ["glm-5.3-flash", "glm-5.3-flashx"],
    prefer: ["^glm-[\\d.]+$"],
  },
  // 国内地址已改为 api.minimax.cn（旧的 api.minimaxi.com 仍可用）；M2.x 全部下线，现行两款都收图片
  // （platform.minimax.cn/docs）。思考内容可能以 <think> 混在正文里，json.ts 会剥掉。
  {
    id: "minimax", kind: "openai", name: "MiniMax", baseUrl: "https://api.minimax.cn/v1", altBaseUrls: ["https://api.minimax.io/v1", "https://api.minimaxi.com/v1"], keyUrl: "https://platform.minimax.cn/user-center/basic-information/interface-key",
    models: ["MiniMax-M3.1-Flash", "MiniMax-M3"],
    notes: { "MiniMax-M3.1-Flash": "fastCheaper", "MiniMax-M3": "strongest" },
    vision: ["MiniMax-M3.1-Flash", "MiniMax-M3"],
    prefer: ["^MiniMax-M[\\d.]+-Flash$", "^MiniMax-M[\\d.]+$"],
  },
  // 模型目录变化快、国内站与国际站命名不同（Pro/ 前缀），以列表为准（docs.siliconflow.cn）
  {
    id: "siliconflow", kind: "openai", name: "SiliconFlow", baseUrl: "https://api.siliconflow.cn/v1", altBaseUrls: ["https://api.siliconflow.com/v1"], keyUrl: "https://cloud.siliconflow.cn/account/ak",
    models: ["deepseek-ai/DeepSeek-V4-Flash", "Pro/deepseek-ai/DeepSeek-V4", "deepseek-ai/DeepSeek-V4-Pro", "zai-org/GLM-5.2", "Pro/moonshotai/Kimi-K2.6", "zai-org/GLM-4.6V"],
    notes: { "deepseek-ai/DeepSeek-V4-Flash": "balanced", "Pro/deepseek-ai/DeepSeek-V4": "strongest", "deepseek-ai/DeepSeek-V4-Pro": "strongest", "Pro/moonshotai/Kimi-K2.6": "vision", "zai-org/GLM-4.6V": "vision" },
    vision: ["Pro/moonshotai/Kimi-K2.6", "zai-org/GLM-4.6V"],
    prefer: ["DeepSeek-V[\\d.]+-Flash$", "DeepSeek-V\\d"],
  },
  {
    id: "meta", kind: "openai", name: "Meta", baseUrl: "https://api.meta.ai/v1", keyUrl: "https://dev.meta.ai/",
    models: ["muse-spark-1.3", "muse-ember-1.0", "muse-wonder-1.0"],
    notes: { "muse-spark-1.3": "balanced", "muse-ember-1.0": "fastCheaper", "muse-wonder-1.0": "strongestPreview" },
    prefer: ["^muse-spark"],
  },
  { id: "ollama", kind: "openai", name: "Ollama", baseUrl: "http://localhost:11434/v1", models: ["llama3.1", "deepseek-r1", "llama3.2", "qwen3", "gemma3"], vision: ["gemma3"], noKey: true, local: true },
  { id: "lmstudio", kind: "openai", name: "LM Studio", baseUrl: "http://localhost:1234/v1", models: [], noKey: true, local: true },
  { id: "vllm", kind: "openai", name: "vLLM", baseUrl: "http://localhost:8000/v1", models: [], noKey: true, local: true },
  { id: CUSTOM_PRESET_ID, kind: "openai", name: "Custom", baseUrl: "", models: [] },
];

const tidy = (url: string | null | undefined) => (url ?? "").trim().replace(/\/+$/, "");

export function presetById(id: string | null | undefined): AiPreset | undefined {
  return AI_PRESETS.find((p) => p.id === id);
}

type AiT = Pick<TranslatorFor<"ai">, "maybe">;
/** 服务商在当前语言里的名字（通义千问 / Qwen）；自定义地址 / 不认识的用 fallback（通常是主机名）。 */
export function providerName(id: string | null | undefined, fallback: string, t: AiT): string {
  if (!id || id === CUSTOM_PRESET_ID) return fallback || (t.maybe("providers.custom") ?? fallback);
  return t.maybe(`providers.${id}`) ?? presetById(id)?.name ?? fallback;
}
/** 推荐模型说明在当前语言里的文字。 */
export function noteText(note: ModelNote | undefined, t: AiT): string | undefined {
  return note ? (t.maybe(`notes.${note}`) ?? note) : undefined;
}

/** 地址属于哪个预设（同一接口风格下的主地址或备用地址）。 */
export function presetForAddress(kind: AiKind, baseUrl: string | null | undefined): AiPreset | undefined {
  const address = tidy(baseUrl);
  if (!address) return undefined;
  return AI_PRESETS.find((p) => p.kind === kind && p.id !== CUSTOM_PRESET_ID && (tidy(p.baseUrl) === address || p.altBaseUrls?.some((a) => tidy(a) === address)));
}

/**
 * 有明显前缀的 key 能认出是谁家的：贴错了行也会连到对的服务商，而且不会把 key 发给贴错的那一家。
 * 通用的 sk- 前缀（OpenAI 旧 key、DeepSeek、Kimi、通义、硅基流动……）认不出，不猜。
 */
const KEY_PREFIXES: [string, string][] = [
  ["sk-ant-", "anthropic"],
  ["sk-or-", "openrouter"],
  ["sk-proj-", "openai"],
  ["sk-svcacct-", "openai"],
  ["sk-admin-", "openai"],
  ["gsk_", "groq"],
  ["xai-", "xai"],
  ["AIza", "gemini"],
  ["LLM|", "meta"],
  ["LLM_", "meta"],
];

export function presetForKey(apiKey: string | null | undefined): AiPreset | undefined {
  const key = (apiKey ?? "").trim();
  if (!key) return undefined;
  const id = KEY_PREFIXES.find(([prefix]) => key.startsWith(prefix))?.[1];
  return presetById(id);
}

/** 服务商标志（public/providers/<id>.svg）；没有文件的显示首字母。 */
export const PRESETS_WITH_LOGO = new Set(["openai", "anthropic", "gemini", "deepseek", "qwen", "zhipu", "moonshot", "doubao", "xai", "openrouter", "mistral", "groq", "zai", "minimax", "siliconflow", "meta", "ollama", "lmstudio", "vllm"]);

/**
 * 已知不能看图的模型：预设写明了哪些推荐模型能看图（vision），而这个模型在推荐列表里却不在其中。
 * 预设没写 vision、或模型不在推荐列表里 = 不确定，返回 false。
 */
export function knownTextOnly(presetId: string | null | undefined, model: string): boolean {
  const p = presetById(presetId);
  if (!p?.vision?.length) return false;
  return p.models.includes(model) && !p.vision.includes(model);
}
