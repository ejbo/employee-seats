/**
 * Identity primitives shared by every login method (pure; no env, no DB — unit-tested).
 *
 * A login method never creates users itself. It hands the `signIn` callback a
 * `LoginTicket`:
 *   - `{ kind: "user" }`     — it already authenticated against OUR user table
 *                              (local email + password);
 *   - `{ kind: "identity" }` — an external party vouches for someone (OIDC, dev
 *                              login, a token-exchange provider…); provision.ts
 *                              maps that identity onto a User row by
 *                              (provider, subject), falling back to email.
 */

/** `User.provider` of accounts managed in this app (password and/or pre-provisioned). */
export const LOCAL_PROVIDER = "local";

export interface ExternalIdentity {
  /** Identity namespace stored in `User.provider` — e.g. "oidc", "dev". Several Auth.js providers may share one. */
  provider: string;
  /** Stable id inside that namespace (`User.subject`), e.g. the OIDC `sub`. */
  subject: string;
  email?: string | null;
  /** Only an explicit `false` blocks matching an existing account by email. */
  emailVerified?: boolean | null;
  name?: string | null;
  employeeNo?: string | null;
}

export interface IdentityPolicy {
  /** An unknown subject may sign in as the existing user with the same email. */
  linkByEmail: boolean;
  /** …and, if that user has no external identity yet (provider "local"), bind this one to it. */
  bindUnbound: boolean;
  /** Create a user on first sign-in when nothing matches. */
  autoCreate: boolean;
  /** Apply AUTH_ALLOWED_EMAIL_DOMAINS when creating a user. */
  restrictDomains: boolean;
}

export type LoginTicket =
  | { kind: "user"; userId: string }
  | { kind: "identity"; identity: ExternalIdentity; policy: IdentityPolicy };

/** Why a sign-in was refused; shown on /auth/error as `?error=<code>`. */
export type SignInRefusal = "AccountDisabled" | "DomainNotAllowed" | "AccountConflict" | "SignupClosed";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lower-cased, trimmed email, or null when it is not an email address. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.normalize("NFKC").trim().toLowerCase();
  return v.length <= 254 && EMAIL_RE.test(v) ? v : null;
}

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}

/**
 * Is `email` inside the allow-list? Empty list = everyone. `example.com` also
 * admits its subdomains (`mail.example.com`); a leading `@` or `.` is tolerated.
 */
export function emailDomainAllowed(email: string | null | undefined, allowed: readonly string[]): boolean {
  const list = allowed.map((d) => d.trim().toLowerCase().replace(/^[@.]+/, "")).filter(Boolean);
  if (list.length === 0) return true;
  const e = normalizeEmail(email);
  if (!e) return false;
  const domain = emailDomain(e);
  return list.some((d) => domain === d || domain.endsWith(`.${d}`));
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

function claimBool(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (v === "true") return true;
  if (v === "false") return false;
  return null;
}

/**
 * Map standard OIDC claims to an identity. Email falls back to
 * `preferred_username` / `upn` when those look like addresses (Entra ID often
 * omits `email`); the employee number comes from a configurable claim.
 */
export function identityFromOidcClaims(
  claims: Record<string, unknown>,
  opts: { provider: string; employeeNoClaim?: string | null },
): ExternalIdentity {
  const subject = text(claims.sub);
  if (!subject) throw new Error("OIDC claims have no sub");
  const email =
    normalizeEmail(claims.email) ?? normalizeEmail(claims.preferred_username) ?? normalizeEmail(claims.upn);
  const fullName = text(claims.name);
  const composed = [text(claims.family_name), text(claims.given_name)].filter(Boolean).join("");
  const name = fullName || composed || text(claims.nickname) || text(claims.preferred_username) || null;
  const employeeNo = opts.employeeNoClaim ? text(readClaim(claims, opts.employeeNoClaim)) || null : null;
  return {
    provider: opts.provider,
    subject,
    email,
    emailVerified: normalizeEmail(claims.email) ? claimBool(claims.email_verified) : null,
    name,
    employeeNo,
  };
}

/** Claim lookup that also understands dotted paths (`ext.employee_id`). */
function readClaim(claims: Record<string, unknown>, path: string): unknown {
  if (path in claims) return claims[path];
  let cur: unknown = claims;
  for (const part of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** The best display name an identity offers. */
export function displayNameOf(identity: Pick<ExternalIdentity, "name" | "email" | "subject">): string {
  const n = identity.name?.trim();
  if (n) return n.slice(0, 64);
  if (identity.email) return identity.email.slice(0, identity.email.indexOf("@")).slice(0, 64);
  return identity.subject.slice(0, 64);
}
