import { resolveJbooConfig, type JbooConfig, type JbooEnvInput } from "@/lib/jboo/config";

/**
 * Which login methods are on, resolved from env (pure; unit-tested).
 * registry.ts turns these settings into Auth.js providers.
 */
export interface AuthEnvInput extends JbooEnvInput {
  AUTH_LOCAL: boolean;
  AUTH_ALLOW_SIGNUP: boolean;
  AUTH_ALLOWED_EMAIL_DOMAINS: string[];
  OIDC_ISSUER?: string;
  OIDC_CLIENT_ID?: string;
  OIDC_CLIENT_SECRET?: string;
  OIDC_DISPLAY_NAME?: string;
  OIDC_SCOPE?: string;
  OIDC_EMPLOYEE_NO_CLAIM?: string;
  ENABLE_DEV_LOGIN: boolean;
  SUPER_ADMIN_EMAILS: string[];
}

export interface OidcSettings {
  issuer: string;
  clientId: string;
  /** Absent ⇒ public client (PKCE only, token_endpoint_auth_method "none"). */
  clientSecret: string | null;
  label: string;
  scope: string;
  employeeNoClaim: string | null;
}

export interface AuthSettings {
  local: boolean;
  /** Self sign-up (only meaningful with local accounts). */
  signup: boolean;
  allowedEmailDomains: string[];
  oidc: OidcSettings | null;
  /** Sign in with Jboo + the launch-token exchange (both or neither). */
  jboo: JbooConfig | null;
  dev: boolean;
  superAdminEmails: string[];
}

/** Without OIDC_DISPLAY_NAME the login page shows its own translated "single sign-on" text (auth.login.sso). */
export const DEFAULT_OIDC_LABEL = "SSO";
export const DEFAULT_OIDC_SCOPE = "openid profile email";

export function resolveAuthSettings(e: AuthEnvInput, nodeEnv: string | undefined): AuthSettings {
  const oidc: OidcSettings | null =
    e.OIDC_ISSUER && e.OIDC_CLIENT_ID
      ? {
          // Kept verbatim: it must equal the discovery document's `issuer` exactly
          // (oauth4webapi compares them; Authentik's ends with "/", Keycloak's does not).
          issuer: e.OIDC_ISSUER,
          clientId: e.OIDC_CLIENT_ID,
          clientSecret: e.OIDC_CLIENT_SECRET ?? null,
          label: e.OIDC_DISPLAY_NAME ?? DEFAULT_OIDC_LABEL,
          scope: e.OIDC_SCOPE ?? DEFAULT_OIDC_SCOPE,
          employeeNoClaim: e.OIDC_EMPLOYEE_NO_CLAIM ?? null,
        }
      : null;
  return {
    local: e.AUTH_LOCAL,
    signup: e.AUTH_LOCAL && e.AUTH_ALLOW_SIGNUP,
    allowedEmailDomains: e.AUTH_ALLOWED_EMAIL_DOMAINS.map((d) => d.trim().toLowerCase().replace(/^[@.]+/, "")).filter(Boolean),
    oidc,
    jboo: resolveJbooConfig(e),
    dev: e.ENABLE_DEV_LOGIN && nodeEnv !== "production",
    superAdminEmails: e.SUPER_ADMIN_EMAILS.map((v) => v.trim().toLowerCase()).filter(Boolean),
  };
}
