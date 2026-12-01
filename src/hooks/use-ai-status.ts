"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/api-client";

export interface AiStatus {
  configured: boolean;
  provider: string | null;
  model: string | null;
}

/** 服务端是否配置了 AI 模型（户型图识别 / 照片生成物件）。enabled=false 时不请求。 */
export function useAiStatus(enabled = true) {
  const { data, isLoading } = useSWR<AiStatus>(enabled ? "/api/ai/status" : null, fetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  return { ai: data ?? null, loading: isLoading, configured: Boolean(data?.configured) };
}
