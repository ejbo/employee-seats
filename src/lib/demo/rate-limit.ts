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

/**
 * 同时进行的上限（不排队）：拿到名额就返回释放函数（重复调用只释放一次），满了返回 null，由调用方直接拒绝。
 * 与 RateLimiter 一样只在本进程内生效。
 */
export class ConcurrencyGate {
  private running = 0;

  constructor(private readonly max: number) {}

  tryAcquire(): (() => void) | null {
    if (this.running >= this.max) return null;
    this.running++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.running--;
    };
  }

  get full(): boolean {
    return this.running >= this.max;
  }

  get active(): number {
    return this.running;
  }
}
