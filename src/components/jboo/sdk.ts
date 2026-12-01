/**
 * The Jboo app SDK as this app uses it (client only). The root layout adds the
 * SDK's `<script async>` only when Jboo is configured, so every helper here
 * copes with it being absent, late, blocked or old: Jboo must never break the
 * app.
 */
import { getSession, signIn } from "next-auth/react";
import { JBOO_LAUNCH_PROVIDER_ID } from "@/lib/jboo/ids";

export { EMBEDDED_ATTR } from "./embedded";

export interface JbooTheme {
  mode: "light" | "dark";
  colors?: Record<string, string>;
}

export interface JbooActivity {
  details?: string;
  state?: string;
  ttlSeconds?: number;
}

interface JbooSdk {
  embedded: boolean;
  mode: "desktop" | "iframe" | "standalone";
  connect(): Promise<unknown>;
  getToken(): Promise<string>;
  onTheme(listener: (theme: JbooTheme) => void): void;
  setActivity(activity: JbooActivity): Promise<unknown>;
  clearActivity(): Promise<unknown>;
}

declare global {
  interface Window {
    Jboo?: JbooSdk;
    JbooAppBridge?: unknown;
  }
}

/** The SDK's own test: Jboo desktop's preload bridge, or a parent window (CSP lets only us and Jboo frame us). */
export function isEmbeddedWindow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.JbooAppBridge) || window.parent !== window;
  } catch {
    return true;
  }
}

let sdkPromise: Promise<JbooSdk | null> | null = null;

/** window.Jboo once the async SDK tag has run; null if it never does (blocked, Jboo down). */
export function whenJboo(timeoutMs = 15_000): Promise<JbooSdk | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.Jboo) return Promise.resolve(window.Jboo);
  sdkPromise ??= new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (window.Jboo) resolve(window.Jboo);
      else if (Date.now() - started > timeoutMs) resolve(null);
      else setTimeout(tick, 50);
    };
    tick();
  });
  return sdkPromise.then((sdk) => {
    if (!sdk) sdkPromise = null; // let a later caller (retry button) wait again
    return sdk;
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** A launch token that is still good (the SDK asks Jboo for a new one near expiry), or null. */
export async function launchToken(): Promise<string | null> {
  const sdk = await whenJboo();
  if (!sdk?.embedded) return null;
  try {
    await withTimeout(sdk.connect(), 20_000);
    return await withTimeout(sdk.getToken(), 20_000);
  } catch {
    return null;
  }
}

/** The `sub` a launch token names — unverified, only to notice a different person (the server re-checks). */
export function subOfToken(token: string): string | null {
  try {
    const part = token.split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "="))) as { sub?: unknown };
    return typeof claims.sub === "string" ? claims.sub : null;
  } catch {
    return null;
  }
}

export type JbooSignInFailure =
  /** No SDK / no token: Jboo did not answer. */
  | "no_token"
  /** The server could not reach Jboo. */
  | "unreachable"
  /** Signed in, but the browser dropped the session cookie (third-party cookies blocked in the iframe). */
  | "cookies_blocked"
  /** Refused by our own rules (AccountDisabled, DomainNotAllowed, SignupClosed, …) — the code is shown. */
  | { refused: string };

export type JbooSignInResult = { ok: true; sub: string | null } | { ok: false; failure: JbooSignInFailure };

let running: Promise<JbooSignInResult> | null = null;

/** Trade the SDK's launch token for an Auth.js session. One at a time per page (Strict Mode, bridge + login page). */
export function signInWithLaunchToken(): Promise<JbooSignInResult> {
  running ??= (async (): Promise<JbooSignInResult> => {
    const token = await launchToken();
    if (!token) return { ok: false, failure: "no_token" };
    let res: Awaited<ReturnType<typeof signIn>> | undefined;
    try {
      res = await signIn(JBOO_LAUNCH_PROVIDER_ID, { token, redirect: false });
    } catch {
      return { ok: false, failure: "unreachable" };
    }
    if (!res || res.error) {
      if (res?.error === "CredentialsSignin") {
        return { ok: false, failure: res.code === "unreachable" ? "unreachable" : { refused: res.code || "CredentialsSignin" } };
      }
      return { ok: false, failure: { refused: res?.error ?? "Default" } };
    }
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, failure: "cookies_blocked" };
    return { ok: true, sub: session.user.jbooSub ?? null };
  })().finally(() => {
    running = null;
  });
  return running;
}
