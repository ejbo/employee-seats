import "server-only";
import { CredentialsSignin, customFetch } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import type { OIDCConfig } from "next-auth/providers";
import { identityFromOidcClaims, type ExternalIdentity, type LoginTicket } from "@/lib/auth/identity";
import { EXTERNAL_IDP_POLICY } from "@/lib/auth/providers/oidc";
import type { LoginMethod } from "@/lib/auth/registry";
import type { JbooConfig } from "@/lib/jboo/config";
import { JBOO_IDENTITY_PROVIDER, JBOO_LAUNCH_PROVIDER_ID, JBOO_OIDC_PROVIDER_ID } from "@/lib/jboo/ids";
import { createLaunchTokenExchanger, type JbooMe, type LaunchTokenRefusal } from "@/lib/jboo/launch-token";
import { egressFetch, hasProxy } from "@/lib/net/proxy";

/** Refused launch token; the reason reaches the page as `code` (see components/jboo). */
class JbooLaunchRefused extends CredentialsSignin {
  constructor(reason: LaunchTokenRefusal) {
    super();
    this.code = reason;
  }
}

/**
 * Jboo hands out `email` with `email_verified: true` only for an address it has
 * proved; anyone can type any address into a Jboo account. An unproved address
 * must not link to an existing account here, pass AUTH_ALLOWED_EMAIL_DOMAINS or
 * match SUPER_ADMIN_EMAILS — so it is not passed on at all.
 */
function jbooIdentityFromClaims(claims: Record<string, unknown>): ExternalIdentity {
  const identity = identityFromOidcClaims(claims, { provider: JBOO_IDENTITY_PROVIDER });
  return identity.emailVerified === true ? identity : { ...identity, email: null, emailVerified: null };
}

function identityFromLaunch(me: JbooMe): ExternalIdentity {
  return { provider: JBOO_IDENTITY_PROVIDER, subject: me.sub, name: me.name, email: null };
}

/**
 * Two login methods for a Jboo-enabled install (see docs/jboo.md):
 *   - `jboo` — Sign in with Jboo on our own site: OIDC + PKCE against the Jboo
 *     instance (client id = app id; client secret = JBOO_SECRET_KEY if set).
 *     Callback `<AUTH_URL>/callback/jboo`.
 *   - `jboo-launch` — inside Jboo (desktop view or web iframe), password-less:
 *     the page posts the SDK's launch token, the server asks Jboo who it is for.
 *     Not on the login page (`ui: null`); components/jboo calls it.
 * Both hand the same identity (`jboo` + pairwise `sub`) to completeSignIn.
 */
export function jbooMethods(cfg: JbooConfig): LoginMethod[] {
  const proxied = hasProxy() ? { [customFetch]: egressFetch } : {};
  const oidc: OIDCConfig<Record<string, unknown>> = {
    id: JBOO_OIDC_PROVIDER_ID,
    name: "Jboo",
    type: "oidc",
    // Discovery: {JBOO_URL}/.well-known/openid-configuration; its `issuer` is JBOO_URL without a trailing slash.
    issuer: cfg.url,
    clientId: cfg.appId,
    ...(cfg.secretKey ? { clientSecret: cfg.secretKey } : { client: { token_endpoint_auth_method: "none" } }),
    authorization: { params: { scope: "openid profile email" } },
    checks: ["pkce", "state"],
    profile(claims) {
      const identity = jbooIdentityFromClaims(claims);
      const ticket: LoginTicket = { kind: "identity", identity, policy: EXTERNAL_IDP_POLICY };
      return { id: identity.subject, name: identity.name ?? null, email: identity.email ?? null, ticket };
    },
    ...proxied,
  };

  const exchange = createLaunchTokenExchanger({ jbooUrl: cfg.url, appId: cfg.appId, fetch: egressFetch });
  const launch = Credentials({
    id: JBOO_LAUNCH_PROVIDER_ID,
    name: "Jboo",
    credentials: { token: { type: "text" } },
    async authorize(credentials) {
      const result = await exchange(credentials?.token);
      if (!result.ok) {
        if (result.reason === "unreachable") console.warn("[jboo] launch token: Jboo did not answer");
        throw new JbooLaunchRefused(result.reason);
      }
      const identity = identityFromLaunch(result.me);
      const ticket: LoginTicket = { kind: "identity", identity, policy: EXTERNAL_IDP_POLICY };
      return { id: identity.subject, name: identity.name ?? null, email: null, ticket };
    },
  });

  return [
    { id: JBOO_OIDC_PROVIDER_ID, label: "使用 Jboo 登录", ui: "button", provider: oidc },
    { id: JBOO_LAUNCH_PROVIDER_ID, label: "Jboo", ui: null, provider: launch },
  ];
}
