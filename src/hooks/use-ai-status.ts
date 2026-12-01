"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/api-client";

export interface AiStatus {
  /** 主模型可用（AI 助手） */
  configured: boolean;
  /** 识图模型可用（户型图 / 照片识别；未单独设置时同主模型） */
  vision: boolean;
  provider: string | null;
  model: string | null;
  /** 当前用户能去「管理 → AI 模型」设置 */
  canConfigure: boolean;
  /** 演示访客（公开演示不运行 AI） */
  demo: boolean;
}

/** 服务端 AI 状态。configured 指识图可用（本 hook 的调用方都是识别功能）。enabled=false 时不请求。 */
export function useAiStatus(enabled = true) {
  const { data, isLoading } = useSWR<AiStatus>(enabled ? "/api/ai/status" : null, fetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  return { ai: data ?? null, loading: isLoading, configured: Boolean(data?.vision) };
}
