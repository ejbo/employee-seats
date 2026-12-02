/**
 * 存库的 API key 加密：AES-256-GCM，密钥由 AUTH_SECRET 经 HKDF-SHA256 派生（用途专用的 info，
 * 与会话签名互不影响）。格式 `v1:<base64url(iv 12B | tag 16B | 密文)>`。纯函数，单测覆盖。
 *
 * 换了 AUTH_SECRET 之后旧密文解不开（openSecret 抛错）：界面提示重新输入 key，不会静默用错 key。
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";
const SALT = "employee-seats";
const INFO = "employee-seats/ai-api-key/v1";

function deriveKey(secret: string): Buffer {
  if (!secret) throw new Error("AUTH_SECRET is missing; cannot encrypt the API key");
  return Buffer.from(hkdfSync("sha256", secret, SALT, INFO, 32));
}

export function sealSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}:${Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64url")}`;
}

export function openSecret(stored: string, secret: string): string {
  if (!stored.startsWith(`${VERSION}:`)) throw new Error("unknown_secret_format");
  const buf = Buffer.from(stored.slice(VERSION.length + 1), "base64url");
  if (buf.length < 29) throw new Error("bad_secret");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}

/** 界面上代替 key 显示的末 4 位。 */
export function keyHint(apiKey: string): string {
  const k = apiKey.trim();
  return k.length > 8 ? k.slice(-4) : "";
}
