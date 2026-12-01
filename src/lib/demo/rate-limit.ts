/**
 * 进程内的按键限速（令牌桶；纯逻辑，时钟可注入，单测覆盖）。演示模式下按客户端 IP 限制访客的 API 请求。
 *
 * 桶容量 = 每个窗口（默认一分钟）的配额（允许一个窗口的突发），之后按配额匀速回填。只在本进程内生效：
 * 单实例部署足够；多实例时每个实例各算各的。
 */
export interface RateDecision {
  ok: boolean;
  /** 被拒绝时：多少秒后再试（≥ 1）。 */
  retryAfterSec: number;
}

interface Bucket {
  tokens: number;
  at: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    /** 每个窗口的配额（窗口默认一分钟） */
    private readonly perWindow: number,
    private readonly now: () => number = Date.now,
    /** 最多记多少个键；超出时丢掉最久没用过的（被丢掉的键下次按满桶算）。 */
    private readonly maxKeys = 10_000,
    private readonly windowMs = 60_000,
  ) {}

  take(key: string, cost = 1): RateDecision {
    const t = this.now();
    const perMs = this.perWindow / this.windowMs;
    const prev = this.buckets.get(key);
    const tokens = prev ? Math.min(this.perWindow, prev.tokens + Math.max(0, t - prev.at) * perMs) : this.perWindow;
    // Map 保持插入顺序：先删再插 = 移到「最近使用」一端，裁剪时从另一端删。
    this.buckets.delete(key);
    if (tokens < cost) {
      this.buckets.set(key, { tokens, at: t });
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((cost - tokens) / perMs / 1000)) };
    }
    this.buckets.set(key, { tokens: tokens - cost, at: t });
    if (this.buckets.size > this.maxKeys) this.prune();
    return { ok: true, retryAfterSec: 0 };
  }

  get size(): number {
    return this.buckets.size;
  }

  private prune(): void {
    const target = Math.floor(this.maxKeys * 0.9);
    for (const key of this.buckets.keys()) {
      if (this.buckets.size <= target) break;
      this.buckets.delete(key);
    }
  }
}

/**
 * 客户端 IP：反向代理 / 隧道写入的头优先（Cloudflare 的 CF-Connecting-IP、nginx 的 X-Real-IP），
 * 其次 X-Forwarded-For 的第一个地址。应用只监听本机、前面一定有代理时这些头才可信。
 */
export function clientIp(h: { get(name: string): string | null }): string {
  const direct = h.get("cf-connecting-ip") ?? h.get("x-real-ip");
  if (direct?.trim()) return direct.trim();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || "unknown";
}
