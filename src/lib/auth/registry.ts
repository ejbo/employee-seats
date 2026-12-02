import "server-only";
import type { Provider } from "next-auth/providers";
import { env } from "@/lib/env";
import { resolveAuthSettings } from "@/lib/auth/settings";
import { localMethod } from "@/lib/auth/providers/local";
import { oidcMethod } from "@/lib/auth/providers/oidc";
import { devMethod } from "@/lib/auth/providers/dev";
import { jbooMethods } from "@/lib/auth/providers/jboo";
import { demoMethod } from "@/lib/auth/providers/demo";
import { isDemoMode } from "@/lib/demo/guest";

/**
 * The login-method registry: the ONE place that decides which Auth.js providers
 * exist. To add a method:
 *   1. write `providers/<name>.ts` returning a `LoginMethod` whose Auth.js provider
 *      hands the user object a `ticket` (see identity.ts):
 *        - redirect/OAuth/OIDC: return it from `profile()`;
 *        - token exchange / password-less: a Credentials provider whose
 *          `authorize()` verifies the token server-side and returns it;
 *   2. push it below (behind its env switch);
 *   3. pick `ui`: "button" renders a sign-in button on /auth/login, null keeps
 *      it off the login page (e.g. an embedded sign-in page that calls
 *      `signIn(id, { token })` itself).
 * The shared `signIn` callback (index.ts) then provisions / links the User row
 * by (provider, subject) → email (provision.ts), applies AUTH_ALLOWED_EMAIL_DOMAINS
 * and SUPER_ADMIN_EMAILS, and issues the same JWT session for every method.
 */
export interface LoginMethod {
  /** Auth.js provider id (callback path segment, `signIn(id)`). */
  id: string;
  /** Auth.js provider name. The login page translates the built-in methods itself and shows only a custom OIDC_DISPLAY_NAME verbatim. */
  label: string;
  /** How /auth/login renders it; null = not shown there. */
  ui: "password" | "button" | "dev" | null;
  provider: Provider;
}

export const authSettings = resolveAuthSettings(env, process.env.NODE_ENV);

function buildLoginMethods(): LoginMethod[] {
  const methods: LoginMethod[] = [];
  if (authSettings.oidc) methods.push(oidcMethod(authSettings.oidc));
  if (authSettings.jboo) methods.push(...jbooMethods(authSettings.jboo));
  if (authSettings.local) methods.push(localMethod());
  if (authSettings.dev) methods.push(devMethod());
  if (isDemoMode) methods.push(demoMethod());
  return methods;
}

export const loginMethods: LoginMethod[] = buildLoginMethods();

/** Serializable view for the login page (no provider internals). */
export type PublicLoginMethod = Pick<LoginMethod, "id" | "label" | "ui">;

export function publicLoginMethods(): PublicLoginMethod[] {
  return loginMethods.filter((m) => m.ui !== null).map(({ id, label, ui }) => ({ id, label, ui }));
}

export const isLocalAuthEnabled = authSettings.local;
export const isSignupEnabled = authSettings.signup;
export const isDevLoginEnabled = authSettings.dev;
/** DEMO_MODE: visitors enter as the shared guest account (providers/demo.ts). */
export { isDemoMode };
/** Jboo integration (SDK tag, framing, launch-token sign-in), or null. */
export const jbooSettings = authSettings.jboo;
