"use client";

import useSWR, { mutate as globalMutate } from "swr";
import { fetcher } from "@/lib/api-client";
import { guestKeyHeaders, useGuestKey } from "@/lib/ai/byok-client";
import type { AiStatus } from "@/lib/ai/status";

export type { AiStatus } from "@/lib/ai/status";

export const AI_STATUS_KEY = "/api/ai/status";

// 稳定的函数引用（可以放进 useCallback 的依赖）
const byokHeaders = (): Record<string, string> => guestKeyHeaders();
const noHeaders = (): Record<string, string> => ({});

/** 在顶栏「AI 模型」里改了设置后刷新所有用到 AI 状态的地方。 */
export function refreshAiStatus() {
  return globalMutate(AI_STATUS_KEY);
}

/**
 * AI 状态（服务器配置 + 演示访客浏览器里的 key）。chat = 助手可用，vision = 识图可用；
 * mode = off（公开演示不运行 AI）时两者恒为 false。headers() 给 AI 请求带上访客的 key（只在 byok 时有）。
 * enabled=false 时不请求。
 */
export function useAiStatus(enabled = true) {
  const { data, isLoading, error } = useSWR<AiStatus>(enabled ? AI_STATUS_KEY : null, fetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  const guestKey = useGuestKey();
  const byok = data?.mode === "byok";
  const server = data?.mode === "server";
  return {
    ai: data ?? null,
    loading: isLoading,
    error,
    chat: byok ? Boolean(guestKey) : server && Boolean(data?.configured),
    vision: byok ? Boolean(guestKey) : server && Boolean(data?.vision),
    byok,
    headers: byok ? byokHeaders : noHeaders,
  };
}
