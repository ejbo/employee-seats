import "server-only";
import { customFetch } from "next-auth";
import type { OIDCConfig } from "next-auth/providers";
import { identityFromOidcClaims, type IdentityPolicy, type LoginTicket } from "@/lib/auth/identity";
import type { OidcSettings } from "@/lib/auth/settings";
import type { LoginMethod } from "@/lib/auth/registry";
import { egressFetch, hasProxy } from "@/lib/net/proxy";

/** What an external identity provider may do with accounts (shared with future IdP-backed methods). */
export const EXTERNAL_IDP_POLICY: IdentityPolicy = {
  linkByEmail: true,
  bindUnbound: true,
  autoCreate: true,
  restrictDomains: true,
};

/**
 * Generic OpenID Connect (authorization code + PKCE + state), configured by
 * discovery from `OIDC_ISSUER`. Callback: `<AUTH_URL>/callback/oidc`.
 */
export function oidcMethod(cfg: OidcSettings): LoginMethod {
  const provider: OIDCConfig<Record<string, unknown>> = {
    id: "oidc",
    name: cfg.label,
    type: "oidc",
    issuer: cfg.issuer,
    clientId: cfg.clientId,
    ...(cfg.clientSecret ? { clientSecret: cfg.clientSecret } : { client: { token_endpoint_auth_method: "none" } }),
    authorization: { params: { scope: cfg.scope } },
    checks: ["pkce", "state"],
    profile(claims) {
      const identity = identityFromOidcClaims(claims, { provider: "oidc", employeeNoClaim: cfg.employeeNoClaim });
      const ticket: LoginTicket = { kind: "identity", identity, policy: EXTERNAL_IDP_POLICY };
      return { id: identity.subject, name: identity.name ?? null, email: identity.email ?? null, ticket };
    },
    // Discovery / token / userinfo honour HTTPS_PROXY + NO_PROXY (undici ignores them).
    ...(hasProxy() ? { [customFetch]: egressFetch } : {}),
  };
  return { id: "oidc", label: cfg.label, ui: "button", provider };
}
