import { describe, expect, it } from "vitest";
import { claimsStale, refreshClaims, ROLE_CLAIMS_TTL_MS, type ClaimsRow } from "@/lib/auth/claims";

const row: ClaimsRow = { id: "u1", name: "Alice", email: "a@example.com", role: "ADMIN", isActive: true };

describe("refreshClaims (session JWT vs. the User row)", () => {
  it("refreshes the claims of a live user", () => {
    const token: Record<string, unknown> = { uid: "u1", role: "USER" };
    expect(refreshClaims(token, row, 1000)).toBe(token);
    expect(token).toMatchObject({ uid: "u1", sub: "u1", name: "Alice", email: "a@example.com", role: "ADMIN", isActive: true, claimsAt: 1000 });
  });

  it("ends the session when the user no longer exists (e.g. after a DB reset) — no login ⇄ app redirect loop", () => {
    expect(refreshClaims({ uid: "gone" }, null)).toBeNull();
  });

  it("ends the session of a disabled user", () => {
    expect(refreshClaims({ uid: "u1" }, { ...row, isActive: false })).toBeNull();
  });
});

describe("claimsStale", () => {
  it("re-reads the row after the TTL or when the token has no timestamp", () => {
    expect(claimsStale({}, 0)).toBe(true);
    expect(claimsStale({ claimsAt: 1000 }, 1000 + ROLE_CLAIMS_TTL_MS)).toBe(false);
    expect(claimsStale({ claimsAt: 1000 }, 1001 + ROLE_CLAIMS_TTL_MS)).toBe(true);
  });
});
