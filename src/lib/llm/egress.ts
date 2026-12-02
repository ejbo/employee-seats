/**
 * LLM 出口：按 src/lib/net/proxy 的规则逐主机决定直连还是走 HTTPS_PROXY（NO_PROXY 里的主机、
 * 本机与私有网段直连）。失败信息里写清端点、路线与 errno。
 */
import { fetch as undiciFetch } from "undici";
import type { Translator } from "@/i18n/core";
import { egressFor } from "@/lib/net/proxy";
import { isLlmCancellation } from "./limits";

/** 网络层失败的事实（端点、路线、errno）；给人看的话由 describe(t) 按请求的语言生成。 */
export interface LLMNetworkFailure {
  endpoint: string;
  via: "proxy" | "direct";
  proxy?: string;
  code: string;
  detail: string;
}

export class LLMNetworkError extends Error {
  constructor(
    message: string,
    options?: { cause?: unknown },
    public readonly failure?: LLMNetworkFailure,
  ) {
    super(message, options);
    this.name = "LLMNetworkError";
  }

  /** 按语言重写报错（调用方拿到 t 之后：providers / discover）。 */
  describe(t: Translator): string {
    const f = this.failure;
    if (!f) return this.message;
    const route = f.via === "proxy" ? t("ai.server.viaProxy", { proxy: f.proxy ?? "" }) : t("ai.server.direct");
    const hint = f.via === "proxy" ? t("ai.server.hintProxy") : f.code === "ENOTFOUND" || f.code === "EAI_AGAIN" ? t("ai.server.hintDns") : t("ai.server.hintDirect");
    return t("ai.server.network", { route, endpoint: f.endpoint, detail: `${f.code ? `${f.code} ` : ""}${f.detail}`, hint });
  }
}


function endpointOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return url;
  }
}

export const llmFetch: typeof fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
  const url = typeof input === "string" || input instanceof URL ? String(input) : (input as Request).url;
  const eg = egressFor(url);
  try {
    if (eg.dispatcher) {
      const opts = { ...(init ?? {}), dispatcher: eg.dispatcher } as Parameters<typeof undiciFetch>[1];
      return (await undiciFetch(url, opts)) as unknown as Response;
    }
    return await fetch(input, init);
  } catch (e) {
    if (isLlmCancellation(e)) throw e;
    const err = e as NodeJS.ErrnoException & { cause?: unknown };
    const cause = err?.cause instanceof Error ? (err.cause as NodeJS.ErrnoException) : undefined;
    const code = err?.code ?? cause?.code ?? "";
    const detail = [err?.message, cause?.message].filter(Boolean).join(" ← ");
    console.error("[llm] request failed", { url, via: eg.via, proxy: eg.proxyUri, code, detail });
    const failure: LLMNetworkFailure = { endpoint: endpointOf(url), via: eg.via === "proxy" ? "proxy" : "direct", proxy: eg.proxyUri ?? undefined, code, detail };
    // 默认英文（日志）；到了有语言的地方再 localizeNetworkError
    const route = failure.via === "proxy" ? `via proxy ${failure.proxy ?? ""}` : "direct";
    throw new LLMNetworkError(`Model request failed (${route} ${failure.endpoint}): ${code ? `${code} ` : ""}${detail}`, { cause: e }, failure);
  }
}) as typeof fetch;
