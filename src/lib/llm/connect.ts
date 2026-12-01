/**
 * 连接 AI 服务商的纯函数（前后端都可用，单测覆盖）：整理粘贴进来的地址、给模型列表排序、
 * 选一个起步模型、把服务商的报错翻译成能照着做的话。
 */
import type { AiKind, AiPreset } from "./presets";

export interface AiModelInfo {
  id: string;
  name?: string;
  /** ISO 时间；服务商没给有意义的日期时省略 */
  created?: string;
}

/** 不是对话模型的（嵌入、语音、绘图……）；最后一个是 OpenRouter 的半价排队通道。 */
const NON_CHAT_MODEL = /embed|whisper|tts|dall-?e|moderation|transcribe|realtime|audio|image|seedream|seedance|nano-banana|veo|lyria|sora|davinci|babbage|rerank|ocr|guard|:batch$/i;
const KEY_PROBLEM = /api.?key|authenticat|unauthori[sz]ed|令牌|鉴权|invalid.*token/i;
const NO_CREDIT = /insufficient[_ ](quota|balance|funds|credit)|current quota|balance|billing|credit|欠费|余额/i;

/**
 * 粘贴进来的地址常带完整端点、结尾斜杠或缺协议。返回 null 表示没填。
 * Anthropic 风格的地址去掉结尾 /v1（调用时自己加 /v1/messages）。
 */
export function normalizeBaseUrl(kind: AiKind, raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`「${value}」不是有效的地址`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("地址必须以 http:// 或 https:// 开头");
  if (url.username || url.password) throw new Error("地址里不要带账号密码，key 填在 API key 里");
  let path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|completions|models|messages)$/, "");
  if (kind === "anthropic") path = path.replace(/\/v1$/, "");
  return `${url.origin}${path}`;
}

/**
 * 新连接的起步模型：这个 key 能用的第一个推荐模型；推荐的都下线了，就按 prefer 的正则找列表里最新的匹配，
 * 再不行取列表第一个（最新）。服务商的列表说了算，预设过时也能落到真实存在的模型上。
 */
export function pickModel(preset: Pick<AiPreset, "models" | "prefer">, listed: AiModelInfo[]): string {
  const offered = new Set(listed.map((m) => m.id));
  const recommended = preset.models.find((id) => offered.has(id));
  if (recommended) return recommended;
  for (const pattern of preset.prefer ?? []) {
    const wanted = new RegExp(pattern);
    const match = listed.find((m) => wanted.test(m.id));
    if (match) return match.id;
  }
  return listed[0]?.id ?? preset.models[0] ?? "";
}

function toIso(value: unknown): string | undefined {
  if (typeof value === "number" && value > 0) return new Date(value > 1e12 ? value : value * 1000).toISOString();
  if (typeof value === "string" && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  return undefined;
}

/**
 * 对话模型，新的在前。有的服务商不给日期、或者把每个模型都标成请求时刻——这种日期没意义，
 * 改按名字里的版本号排（gemini-3-pro 排在 gemini-2.5-flash 前面）。
 */
export function toModelList(raw: { id?: unknown; name?: unknown; created?: unknown }[]): AiModelInfo[] {
  const seen = new Set<string>();
  const models: AiModelInfo[] = [];
  for (const entry of raw) {
    if (typeof entry.id !== "string" || !entry.id) continue;
    const id = entry.id.replace(/^models\//, "");
    if (seen.has(id)) continue;
    seen.add(id);
    models.push({ id, name: typeof entry.name === "string" && entry.name !== id ? entry.name : undefined, created: toIso(entry.created) });
  }
  const chat = models.filter((m) => !NON_CHAT_MODEL.test(m.id));
  const list = chat.length ? chat : models;
  const dates = new Set(list.map((m) => m.created).filter(Boolean));
  if (dates.size < 2) for (const m of list) delete m.created;
  return list.sort((a, b) => (b.created ?? "").localeCompare(a.created ?? "") || b.id.localeCompare(a.id, undefined, { numeric: true }));
}

function messageIn(body: string): string {
  try {
    const data = JSON.parse(body) as unknown;
    const first = (Array.isArray(data) ? data[0] : data) as { error?: { message?: string } | string; message?: string; detail?: string; base_resp?: { status_msg?: string } };
    const error = first?.error;
    return (typeof error === "object" ? error?.message : error) || first?.message || first?.detail || first?.base_resp?.status_msg || body;
  } catch {
    return body;
  }
}

export const looksLikeJson = (body: string) => /^\s*[[{]/.test(body);

/**
 * 把文字里出现的 API key 换成 ••••（有的服务商会在报错里原样回显 key）：写日志、拼报错前都先过一遍。
 * 同时处理 URL 编码过的写法。key 为空时原样返回。
 */
export function scrubKey(text: string, apiKey: string | null | undefined): string {
  const key = apiKey?.trim();
  if (!key || key.length < 4 || !text) return text;
  let out = text.split(key).join("••••");
  const encoded = encodeURIComponent(key);
  if (encoded !== key) out = out.split(encoded).join("••••");
  return out;
}

export const isKeyProblem = (status: number, body: string) => status === 401 || KEY_PROBLEM.test(messageIn(body));

export const NOT_AN_API = "这个地址看起来不是 AI 接口。检查 Base URL，通常以 /v1 结尾。";

/**
 * 服务商返回非 2xx 时给人看的话。非 JSON 的响应体一律不回显（地址填成了内网网页时，不把网页内容带回浏览器）。
 */
export function describeProviderFailure(name: string, status: number, body: string): string {
  if (body.trim() && !looksLikeJson(body)) return status === 404 ? `${name} 返回 404。${NOT_AN_API}` : `${name} 返回了错误（${status}），响应不是 JSON。${NOT_AN_API}`;
  const message = messageIn(body).trim().slice(0, 300);
  if (isKeyProblem(status, body)) return `${name} 拒绝了这个 API key。检查是否完整复制，或新建一个。`;
  if (status === 402 || NO_CREDIT.test(message)) return `${name} 接受了 key，但账户余额不足。充值后再试。`;
  if (status === 429) return `${name} 正在限流，稍等片刻再试。`;
  if (status >= 500) return `${name} 暂时出了问题（${status}），稍后再试。`;
  return `${name} 返回了错误（${status}）${message ? `：${message}` : ""}`;
}
