import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";

describe("password hashing", () => {
  it("round-trips and rejects a wrong password", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h)).toBe(false);
  });

  it("salts every hash", async () => {
    const [a, b] = await Promise.all([hashPassword("same-password"), hashPassword("same-password")]);
    expect(a).not.toBe(b);
    expect(await verifyPassword("same-password", a)).toBe(true);
    expect(await verifyPassword("same-password", b)).toBe(true);
  });

  it("treats fullwidth input like its NFKC form", async () => {
    const h = await hashPassword("Ｐａｓｓ１２３４");
    expect(await verifyPassword("Pass1234", h)).toBe(true);
  });

  it("returns false for missing or malformed hashes", async () => {
    expect(await verifyPassword("whatever1", null)).toBe(false);
    expect(await verifyPassword("whatever1", "")).toBe(false);
    expect(await verifyPassword("whatever1", "bcrypt$2b$10$abc")).toBe(false);
    expect(await verifyPassword("whatever1", "scrypt$99999999$8$1$c2FsdA==$aGFzaA==")).toBe(false);
  });

  it("verifies hashes made with other (stored) parameters", async () => {
    // A hash produced with N=2^14 must still verify after the default changes.
    const { scryptSync } = await import("node:crypto");
    const salt = Buffer.from("0123456789abcdef");
    const key = scryptSync("legacy-pass", salt, 64, { N: 16384, r: 8, p: 1 });
    const stored = `scrypt$16384$8$1$${salt.toString("base64")}$${key.toString("base64")}`;
    expect(await verifyPassword("legacy-pass", stored)).toBe(true);
  });

  it("passwordProblem enforces length", () => {
    expect(passwordProblem("short")).toBe("weak_password");
    expect(passwordProblem(undefined)).toBe("weak_password");
    expect(passwordProblem("12345678")).toBeNull();
    expect(passwordProblem("x".repeat(129))).toBe("password_too_long");
  });
});
