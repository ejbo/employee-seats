import type { Translator } from "@/i18n/core";
import { LLMHttpError, type LLMCompleteOptions, type LLMCompletion, type LLMMessage, type LLMProvider } from "./types";
import { acquireLlmSlot, completeDeadline } from "./limits";
import { describeProviderFailure, rejectsKey, scrubKey } from "./connect";
import { localizeNetworkError } from "./localize";

interface AnthropicMessagesResponse {
  content: Array<{ type: string; text?: string }>;
  stop_reason?: string | null;
  usage?: { input_tokens: number; output_tokens: number };
}

export interface AnthropicProviderOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** 报错里的服务商名 */
  name?: string;
  fetchImpl?: typeof fetch;
  /** 报错用的语言（请求的语言） */
  t: Translator;
}

const DEFAULT_MAX_TOKENS = 8192;

function toAnthropicContent(m: LLMMessage) {
  if (typeof m.content === "string") return m.content;
  return m.content.map((p) => (p.type === "text" ? { type: "text", text: p.text } : { type: "image", source: { type: "base64", media_type: p.mime, data: p.base64 } }));
}

export class AnthropicProvider implements LLMProvider {
  readonly id = "anthropic" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly name: string;
  private readonly t: Translator;

  constructor(opts: AnthropicProviderOptions) {
    this.t = opts.t;
    this.apiKey = opts.apiKey;
    this.name = opts.name ?? "Anthropic";
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.model = opts.model;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async complete(opts: LLMCompleteOptions): Promise<LLMCompletion> {
    const release = await acquireLlmSlot(opts.signal);
    const deadline = completeDeadline(opts.signal, this.t);
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: opts.model ?? this.model,
          max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
          ...(opts.system ? { system: opts.system } : {}),
          messages: opts.messages.map((m) => ({ role: m.role, content: toAnthropicContent(m) })),
        }),
        signal: deadline.signal,
      }).catch((e: unknown) => Promise.reject(localizeNetworkError(e, this.t)));
      if (!res.ok) {
        const text = scrubKey(await res.text().catch(() => ""), this.apiKey);
        console.error("[llm] anthropic error", res.status, text.slice(0, 500));
        throw new LLMHttpError(res.status, describeProviderFailure(this.name, res.status, text, this.t), rejectsKey(res.status, text));
      }
      const json = (await res.json()) as AnthropicMessagesResponse;
      const text = json.content
        .filter((b) => b.type === "text" && b.text)
        .map((b) => b.text)
        .join("\n");
      return { text, usage: json.usage ? { input: json.usage.input_tokens, output: json.usage.output_tokens } : null, finishReason: json.stop_reason ?? null };
    } finally {
      deadline.dispose();
      release();
    }
  }
}
