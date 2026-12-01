/**
 * The role / status claims carried in the session JWT (pure; unit-tested).
 *
 * The JWT is the session, so it outlives the row it names: after a DB reset,
 * or once an account is deleted or disabled, the cookie still decodes. Pages
 * behind the login wall check the database (guards.ts `getActor`), so a token
 * that still looked valid elsewhere bounced the visitor between /auth/login
 * ("already signed in") and the app ("not signed in") forever. `refreshClaims`
 * ends such a session instead: Auth.js treats a null token as signed out and
 * clears the cookie on the next /api/auth/session call.
 */
import type { GlobalRole } from "@/lib/permissions";

/** How long the claims in the JWT are trusted before the row is read again (SessionProvider polls every 60 s). */
export const ROLE_CLAIMS_TTL_MS = 90_000;

export interface ClaimsRow {
  id: string;
  name: string;
  email: string | null;
  role: GlobalRole;
  isActive: boolean;
}

export function applyClaims(token: Record<string, unknown>, row: ClaimsRow, now = Date.now()): void {
  token.uid = row.id;
  token.sub = row.id;
  token.name = row.name;
  token.email = row.email;
  token.role = row.isActive ? row.role : "USER";
  token.isActive = row.isActive;
  token.claimsAt = now;
}

export function claimsStale(token: Record<string, unknown>, now = Date.now()): boolean {
  const at = token.claimsAt;
  return typeof at !== "number" || now - at > ROLE_CLAIMS_TTL_MS;
}

/** The token with fresh claims, or null — the session is over — when the user is gone or disabled. */
export function refreshClaims<T extends Record<string, unknown>>(token: T, row: ClaimsRow | null, now = Date.now()): T | null {
  if (!row || !row.isActive) return null;
  applyClaims(token, row, now);
  return token;
}
