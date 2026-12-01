/**
 * Password hashing with node:crypto scrypt (no native dependencies).
 *
 * Stored format: `scrypt$<N>$<r>$<p>$<salt b64>$<hash b64>` — the parameters
 * travel with the hash, so they can be raised later without invalidating
 * existing passwords. Pure and env-free (unit-tested).
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const N = 1 << 15;
const R = 8;
const P = 1;
const KEY_LEN = 64;
const SALT_LEN = 16;

function scrypt(password: string, salt: Buffer, keyLen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keyLen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** 128·N·r bytes of scratch memory, plus headroom. */
const maxmemFor = (n: number, r: number) => 128 * n * r * 2;

/** A reason the password is unacceptable, or null. */
export function passwordProblem(password: unknown): "weak_password" | "password_too_long" | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return "weak_password";
  if (password.length > PASSWORD_MAX) return "password_too_long";
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await scrypt(password.normalize("NFKC"), salt, KEY_LEN, { N, r: R, p: P, maxmem: maxmemFor(N, R) });
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

// Verified against when the account does not exist, so "no such user" and
// "wrong password" cost the same time (no account enumeration by latency).
let dummyHash: Promise<string> | null = null;

/** Constant-time check; `stored` null/garbage ⇒ false (after spending the same work). */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parsed = stored ? parseHash(stored) : null;
  if (!parsed) {
    dummyHash ??= hashPassword("not-a-real-password");
    const fallback = parseHash(await dummyHash)!;
    await derive(password, fallback);
    return false;
  }
  const key = await derive(password, parsed);
  return key.length === parsed.hash.length && timingSafeEqual(key, parsed.hash);
}

interface ParsedHash {
  n: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [n, r, p] = parts.slice(1, 4).map((v) => Number.parseInt(v, 10));
  if (![n, r, p].every((v) => Number.isInteger(v) && v > 0) || n > 1 << 20 || r > 32 || p > 16) return null;
  const salt = Buffer.from(parts[4], "base64");
  const hash = Buffer.from(parts[5], "base64");
  if (salt.length === 0 || hash.length === 0) return null;
  return { n, r, p, salt, hash };
}

function derive(password: string, h: ParsedHash): Promise<Buffer> {
  return scrypt(String(password ?? "").normalize("NFKC"), h.salt, h.hash.length, {
    N: h.n,
    r: h.r,
    p: h.p,
    maxmem: maxmemFor(h.n, h.r),
  });
}
