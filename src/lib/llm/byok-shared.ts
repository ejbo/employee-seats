/**
 * 访客自带 key（公开演示）：前后端共用的纯数据与校验。服务端逻辑见 byok.ts，浏览器端见 src/lib/ai/byok-client.ts。
 *
 * 访客只能选预设服务商，请求只发往该服务商的官方地址（主地址或它列出的区域地址，按序号选）：
 * 不接受任何自定义地址，本机 / 局域网服务（Ollama 等）与「自定义」一律不在列表里。
 */
import { AI_PRESETS, CUSTOM_PRESET_ID, presetForKey, type AiPreset } from "./presets";

/** 随每个 AI 请求带上的请求头（key 只在这一次请求里用，服务器不存、不记日志、不回显）。 */
export const BYOK_HEADER = {
  key: "x-ai-key",
  provider: "x-ai-provider",
  model: "x-ai-model",
  /** 官方地址的序号：0 = 主地址，1… = altBaseUrls */
  region: "x-ai-region",
} as const;

const MIN_KEY_LENGTH = 8;
const MAX_KEY_LENGTH = 1024;

/** 访客可选的服务商：有官方公网地址、需要 key 的预设（不含本机服务与自定义）。 */
export const GUEST_PRESETS: readonly AiPreset[] = AI_PRESETS.filter((p) => p.id !== CUSTOM_PRESET_ID && !p.local && !p.noKey && /^https:\/\//.test(p.baseUrl));

export function guestPreset(id: string | null | undefined): AiPreset | undefined {
  return GUEST_PRESETS.find((p) => p.id === id);
}

/** 某个预设的官方地址（序号即 region）。 */
export function officialAddresses(preset: AiPreset): string[] {
  return [preset.baseUrl, ...(preset.altBaseUrls ?? [])];
}

/** key 的形状：可打印 ASCII、不含空白，长度合理。 */
export function isPlausibleKey(key: string): boolean {
  return key.length >= MIN_KEY_LENGTH && key.length <= MAX_KEY_LENGTH && /^[\x21-\x7e]+$/.test(key);
}

/** 模型 ID 的形状（各家的 ID 只用这些字符；带斜杠的是 OpenRouter / 硅基流动的命名）。 */
export function isPlausibleModelId(model: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/.test(model);
}

/** 预设里列出的模型（推荐 + 能看图的）。 */
export function presetModels(preset: AiPreset): Set<string> {
  return new Set([...preset.models, ...(preset.vision ?? [])]);
}

/**
 * 访客选的服务商 + 粘贴的 key → 实际要连的服务商。选的必须是访客可选的预设（否则 undefined，直接拒绝）；
 * key 有明显前缀时去它自己的那家（绝不发给贴错的那一家），但那家也必须是访客可选的预设。
 */
export function guestPresetFor(requested: string | null | undefined, apiKey: string): AiPreset | undefined {
  const chosen = guestPreset(requested);
  if (!chosen) return undefined;
  const detected = presetForKey(apiKey);
  return detected && guestPreset(detected.id) ? detected : chosen;
}
