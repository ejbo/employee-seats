/**
 * 演示访客自带的 AI key（浏览器端）。只存在这个浏览器的 localStorage 里（存不进去时只留在内存），
 * 每个 AI 请求随请求头带给服务器（byok-shared.ts::BYOK_HEADER），服务器用完即弃。
 */
import { useSyncExternalStore } from "react";
import { BYOK_HEADER, guestPreset } from "@/lib/llm/byok-shared";

export interface GuestKey {
  preset: string;
  /** 官方地址序号（服务器按预设表查地址） */
  region: number;
  model: string;
  apiKey: string;
}

const STORAGE_KEY = "seats.ai.guest-key";
const listeners = new Set<() => void>();
let memory: GuestKey | null = null;
let cachedRaw: string | null | undefined;
let cachedValue: GuestKey | null = null;

function parse(raw: string): GuestKey | null {
  try {
    const v = JSON.parse(raw) as Partial<GuestKey>;
    if (typeof v.preset !== "string" || !guestPreset(v.preset)) return null;
    if (!Number.isInteger(v.region) || (v.region as number) < 0) return null;
    if (typeof v.model !== "string" || !v.model || typeof v.apiKey !== "string" || v.apiKey.length < 8) return null;
    return { preset: v.preset, region: v.region as number, model: v.model, apiKey: v.apiKey };
  } catch {
    return null;
  }
}

export function getGuestKey(): GuestKey | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return memory;
  }
  if (raw === null) return memory;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedValue = parse(raw);
  }
  return cachedValue;
}

function emit() {
  for (const l of listeners) l();
}

export function saveGuestKey(key: GuestKey): void {
  memory = key;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(key));
  } catch {
    // 隐私模式等存不进去：只留在内存里，刷新后需要重新填
  }
  emit();
}

export function clearGuestKey(): void {
  memory = null;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useGuestKey(): GuestKey | null {
  return useSyncExternalStore(subscribe, getGuestKey, () => null);
}

// 连接时拿到的模型列表（只在内存里：换模型时不用再请求一次）
let listedModels: { preset: string; models: { id: string; name?: string; created?: string }[] } | null = null;

export function rememberGuestModels(preset: string, models: { id: string; name?: string; created?: string }[]): void {
  listedModels = { preset, models };
}

export function rememberedGuestModels(preset: string) {
  return listedModels?.preset === preset ? listedModels.models : [];
}

/** 带给服务器的请求头（没有 key 时为空）。 */
export function guestKeyHeaders(key: GuestKey | null = getGuestKey()): Record<string, string> {
  if (!key) return {};
  return { [BYOK_HEADER.key]: key.apiKey, [BYOK_HEADER.provider]: key.preset, [BYOK_HEADER.region]: String(key.region), [BYOK_HEADER.model]: key.model };
}
