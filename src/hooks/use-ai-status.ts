"use client";

import useSWR, { mutate as globalMutate } from "swr";
import { fetcher } from "@/lib/api-client";
import { guestKeyHeaders, useGuestKey } from "@/lib/ai/byok-client";

export interface AiStatus {
  /** 服务器的主模型可用（AI 助手） */
  configured: boolean;
  /** 服务器的识图模型可用（户型图 / 照片识别；未单独设置时同主模型） */
  vision: boolean;
  provider: string | null;
  model: string | null;
  /** 当前用户能在「管理 → AI 模型」设置服务器的模型 */
  canConfigure: boolean;
  /** 公开演示的访客 */
  demo: boolean;
  /** 访客自带 key：服务器的模型对访客不可用，可用与否看浏览器里存的 key */
  byok: boolean;
}

export const AI_STATUS_KEY = "/api/ai/status";

// 稳定的函数引用（可以放进 useCallback 的依赖）
const byokHeaders = (): Record<string, string> => guestKeyHeaders();
const noHeaders = (): Record<string, string> => ({});

/** 管理员在别处改了设置后刷新所有用到 AI 状态的地方。 */
export function refreshAiStatus() {
  return globalMutate(AI_STATUS_KEY);
}

/**
 * AI 状态（服务器配置 + 访客浏览器里的 key）。chat = 助手可用，vision = 识图可用（configured 同 vision，
 * 本 hook 的老调用方都是识别功能）。headers() 给 AI 请求带上访客的 key。enabled=false 时不请求。
 */
export function useAiStatus(enabled = true) {
  const { data, isLoading } = useSWR<AiStatus>(enabled ? AI_STATUS_KEY : null, fetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  const guestKey = useGuestKey();
  const byok = Boolean(data?.byok);
  const chat = byok ? Boolean(guestKey) : Boolean(data?.configured);
  const vision = byok ? Boolean(guestKey) : Boolean(data?.vision);
  return {
    ai: data ?? null,
    loading: isLoading,
    chat,
    vision,
    configured: vision,
    byok,
    headers: byok ? byokHeaders : noHeaders,
  };
}
