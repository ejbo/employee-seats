/**
 * LLM 出口：按 src/lib/net/proxy 的规则逐主机决定直连还是走 HTTPS_PROXY（NO_PROXY 里的主机、
 * 本机与私有网段直连）。失败信息里写清端点、路线与 errno。
 */
import { fetch as undiciFetch } from "undici";
import { egressFor } from "@/lib/net/proxy";
import { isLlmCancellation } from "./limits";

export class LLMNetworkError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "LLMNetworkError";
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
    const route = eg.via === "proxy" ? `经代理 ${eg.proxyUri}` : "直连";
    const hint =
      eg.via === "proxy"
        ? "自建模型不要走代理：把它的主机加进 NO_PROXY"
        : code === "ENOTFOUND" || code === "EAI_AGAIN"
          ? "无法解析域名；若本机需经代理访问外网，请设置 HTTPS_PROXY"
          : "检查模型地址与端口是否可从本机直接访问";
    console.error("[llm] request failed", { url, via: eg.via, proxy: eg.proxyUri, code, detail });
    throw new LLMNetworkError(`调用模型失败（${route} ${endpointOf(url)}）：${code ? `${code} ` : ""}${detail}。${hint}`, { cause: e });
  }
}) as typeof fetch;
