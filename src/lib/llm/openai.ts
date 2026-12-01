import { LLMHttpError, type LLMCompleteOptions, type LLMCompletion, type LLMMessage, type LLMProvider } from "./types";
import { acquireLlmSlot, completeDeadline } from "./limits";
import { describeProviderFailure, NOT_AN_API, scrubKey } from "./connect";

interface OpenAiChatResponse {
  choices: Array<{ message?: { content?: string | Array<{ type: string; text?: string }>; reasoning_content?: string; reasoning?: string }; finish_reason?: string }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}

export interface OpenAiProviderOptions {
  apiKey?: string;
  baseUrl: string;
  model: string;
  /** 报错里的服务商名 */
  name?: string;
  fetchImpl?: typeof fetch;
}

type TokenParam = "max_tokens" | "max_completion_tokens";

/**
 * 输出上限参数名：公网 OpenAI 的新模型只认 max_completion_tokens（max_tokens 会 400），自建 vLLM / 网关和多数
 * 兼容服务认 max_tokens。先按地址猜，被 400 点名拒绝就换另一个重发一次，并按「地址 + 模型」记住。
 */
const learned = new Map<string, TokenParam>();
const MAX_REMEMBERED = 300;

function toOpenAiContent(m: LLMMessage) {
  if (typeof m.content === "string") return m.content;
  return m.content.map((p) => (p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.base64}` } }));
}

export class OpenAiProvider implements LLMProvider {
  readonly id = "openai-compatible" as const;
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly name: string;

  constructor(opts: OpenAiProviderOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.model = opts.model;
    this.name = opts.name ?? "模型服务";
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async complete(opts: LLMCompleteOptions): Promise<LLMCompletion> {
    const release = await acquireLlmSlot(opts.signal);
    const deadline = completeDeadline(opts.signal);
    try {
      const model = opts.model ?? this.model;
      const memo = `${this.baseUrl} ${model}`;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
      const messages = [...(opts.system ? [{ role: "system" as const, content: opts.system }] : []), ...opts.messages.map((m) => ({ role: m.role, content: toOpenAiContent(m) }))];
      let param: TokenParam = learned.get(memo) ?? (/api\.openai\.com/.test(this.baseUrl) ? "max_completion_tokens" : "max_tokens");
      // 不用 response_format：自建 vLLM 上不稳定，统一走 extractJsonObject。
      const send = (p: TokenParam) =>
        this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({ model, ...(opts.maxTokens ? { [p]: opts.maxTokens } : {}), stream: false, messages }),
          signal: deadline.signal,
        });
      let res = await send(param);
      if (res.status === 400 && opts.maxTokens) {
        const body = await res.clone().text().catch(() => "");
        if (/max_(completion_)?tokens/.test(body)) {
          param = param === "max_tokens" ? "max_completion_tokens" : "max_tokens";
          res = await send(param);
          if (res.ok) {
            if (learned.size >= MAX_REMEMBERED) learned.clear();
            learned.set(memo, param);
          }
        }
      }
      if (!res.ok) {
        const text = scrubKey(await res.text().catch(() => ""), this.apiKey);
        console.error("[llm] openai-compatible error", res.status, text.slice(0, 500));
        throw new LLMHttpError(res.status, describeProviderFailure(this.name, res.status, text));
      }
      if (/text\/html/i.test(res.headers.get("content-type") ?? "")) throw new LLMHttpError(res.status, NOT_AN_API);
      const json = (await res.json()) as OpenAiChatResponse;
      const choice = json.choices?.[0];
      const message = choice?.message;
      const content = message?.content;
      const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => p.text ?? "").join("") : "";
      return {
        text,
        usage: json.usage ? { input: json.usage.prompt_tokens, output: json.usage.completion_tokens } : null,
        finishReason: choice?.finish_reason ?? null,
        reasoning: message?.reasoning_content ?? message?.reasoning ?? null,
      };
    } finally {
      deadline.dispose();
      release();
    }
  }
}
