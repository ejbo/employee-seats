/**
 * Per-host outbound egress routing via the standard proxy variables.
 *
 * Some installs have no direct route to the internet and must reach external
 * services (a hosted LLM, a cloud identity provider) through an HTTP proxy,
 * while internal hosts (a local vLLM/Ollama box, an on-prem IdP, loopback)
 * must stay DIRECT — most proxies refuse internal destinations. So routing is
 * decided PER HOST from `HTTPS_PROXY` / `HTTP_PROXY` and `NO_PROXY`, with the
 * same meaning curl and most tooling give them.
 *
 * Two non-obvious facts this module exists to encode:
 *   1. undici (and so Node's fetch) IGNORES HTTP_PROXY/HTTPS_PROXY/NO_PROXY.
 *      We read them explicitly and attach a dispatcher.
 *   2. `new ProxyAgent('http://…')` (the STRING form) leaves `requestTls`
 *      undefined; the OBJECT form below is what lets TLS options (and
 *      NODE_EXTRA_CA_CERTS for a re-signing proxy) reach undici's connector.
 */

import net from 'node:net';
import { ProxyAgent, fetch as undiciFetch, type Dispatcher } from 'undici';
import { env } from '@/lib/env';

export type EgressVia = 'proxy' | 'direct';

export interface EgressDecision {
  /**
   * Pass to npm-undici `request({ dispatcher })` or npm-undici `fetch` ONLY —
   * never into Node's built-in fetch: the bundled undici's dispatch-handler
   * contract drifts across majors (Node 24 + undici 8 ⇒ UND_ERR_INVALID_ARG
   * "invalid onRequestStart method").
   */
  dispatcher: Dispatcher | undefined;
  via: EgressVia;
  /** Proxy URI with credentials redacted — safe to log. */
  proxyUri: string | null;
}

/** Hosts that are never proxied when NO_PROXY is unset: loopback and private ranges. */
export const DEFAULT_BYPASS = [
  'localhost',
  '127.0.0.1',
  '::1',
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  '169.254.0.0/16',
];

// ── proxy URI ────────────────────────────────────────────────────────────────

function normalizeProxyUri(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  // Accept a bare host, `host:port`, or a full URI — operators write all three.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      console.warn(`[egress] unsupported proxy protocol ${u.protocol} — going direct`);
      return null;
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    console.warn('[egress] proxy URL could not be parsed — going direct');
    return null;
  }
}

let proxyUriCache: string | null | undefined;
function proxyUri(): string | null {
  if (proxyUriCache === undefined) {
    const raw = env.HTTPS_PROXY ?? env.https_proxy ?? env.HTTP_PROXY ?? env.http_proxy;
    proxyUriCache = raw ? normalizeProxyUri(raw) : null;
  }
  return proxyUriCache;
}

/** True when a proxy is configured at all. */
export function hasProxy(): boolean {
  return proxyUri() !== null;
}

/** Strip `user:pass@` so a proxy URI can be logged. */
export function redactProxyUri(uri: string | null): string | null {
  if (!uri) return null;
  try {
    const u = new URL(uri);
    if (u.username || u.password) {
      u.username = u.username ? '***' : '';
      u.password = u.password ? '***' : '';
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    return uri.replace(/\/\/[^@/]+@/, '//***@');
  }
}

// ── bypass matching ──────────────────────────────────────────────────────────

function bypassPatterns(): string[] {
  const raw = env.NO_PROXY ?? env.no_proxy;
  if (!raw) return DEFAULT_BYPASS;
  const list = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_BYPASS;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = out * 256 + n;
  }
  return out;
}

function matchesCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

/** True when `hostname` must be reached directly, never through the proxy. */
export function hostBypassesProxy(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  const isIpv4 = net.isIPv4(host);
  for (const raw of bypassPatterns()) {
    // `host:port` entries: the port is irrelevant to the host decision.
    const pattern = raw.includes('/') ? raw : raw.replace(/:\d+$/, '');
    if (pattern === '*') return true;
    if (pattern.includes('/')) {
      if (isIpv4 && matchesCidr(host, pattern)) return true;
      continue;
    }
    // `.example.com` and `example.com` both mean "this domain AND its subdomains".
    const apex = pattern.startsWith('.') ? pattern.slice(1) : pattern.startsWith('*.') ? pattern.slice(2) : pattern;
    if (host === apex) return true;
    if (host.endsWith(`.${apex}`)) return true;
  }
  return false;
}

// ── dispatcher ───────────────────────────────────────────────────────────────

let proxyAgent: ProxyAgent | null | undefined;
function getProxyAgent(): ProxyAgent | undefined {
  if (proxyAgent === undefined) {
    proxyAgent = null;
    const uri = proxyUri();
    if (uri) {
      try {
        // OBJECT form — the string form silently drops requestTls (see header).
        proxyAgent = new ProxyAgent({ uri, requestTls: {} });
      } catch (e) {
        console.warn(`[egress] proxy init failed: ${(e as Error).message}`);
        proxyAgent = null;
      }
    }
  }
  return proxyAgent ?? undefined;
}

// ── the decision ─────────────────────────────────────────────────────────────

function hostnameOf(target: string | URL): string | null {
  try {
    return (typeof target === 'string' ? new URL(target) : target).hostname;
  } catch {
    return null;
  }
}

/** How a request to `target` should leave this box. */
export function egressFor(target: string | URL): EgressDecision {
  const host = hostnameOf(target);
  const uri = proxyUri();
  const redacted = redactProxyUri(uri);
  if (host && uri && !hostBypassesProxy(host)) {
    const agent = getProxyAgent();
    if (agent) return { dispatcher: agent, via: 'proxy', proxyUri: redacted };
  }
  return { dispatcher: undefined, via: 'direct', proxyUri: redacted };
}

/**
 * Drop-in `fetch` that applies the per-host egress decision. The dispatcher
 * branch must run on npm undici's OWN fetch — Node's built-in fetch rejects a
 * npm-undici dispatcher. On that branch a Request-object input keeps only its
 * URL; pass options via `init`.
 */
export const egressFetch: typeof fetch = ((input, init) => {
  const url = typeof input === 'string' || input instanceof URL ? input : (input as Request).url;
  const { dispatcher } = egressFor(url);
  if (!dispatcher) return fetch(input, init);
  const opts = { ...(init ?? {}), dispatcher } as Parameters<typeof undiciFetch>[1];
  return undiciFetch(url, opts) as unknown as Promise<Response>;
}) as typeof fetch;
