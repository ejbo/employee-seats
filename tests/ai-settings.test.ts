import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/env", () => ({ env: { AUTH_SECRET: "unused-in-these-tests" } }));
import { keyHint, openSecret, sealSecret } from "@/lib/llm/secret";
import { isEffectiveConfigured, resolveEffectiveAi, type StoredAiSetting } from "@/lib/llm/settings";

const SECRET = "test-auth-secret-0123456789";

describe("API key encryption (AES-256-GCM, key from AUTH_SECRET via HKDF)", () => {
  it("round-trips and never stores the plain key", () => {
    const sealed = sealSecret("sk-proj-abcdef1234567890", SECRET);
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("abcdef1234567890");
    expect(openSecret(sealed, SECRET)).toBe("sk-proj-abcdef1234567890");
  });

  it("uses a fresh IV each time", () => {
    expect(sealSecret("same", SECRET)).not.toBe(sealSecret("same", SECRET));
  });

  it("detects tampering and a different AUTH_SECRET", () => {
    const sealed = sealSecret("sk-secret-value-1234", SECRET);
    const raw = Buffer.from(sealed.slice(3), "base64url");
    raw[raw.length - 1] ^= 0x01;
    expect(() => openSecret(`v1:${raw.toString("base64url")}`, SECRET)).toThrow();
    const tag = Buffer.from(sealed.slice(3), "base64url");
    tag[14] ^= 0x01;
    expect(() => openSecret(`v1:${tag.toString("base64url")}`, SECRET)).toThrow();
    expect(() => openSecret(sealed, "another-auth-secret-0123")).toThrow();
    expect(() => openSecret("v0:whatever", SECRET)).toThrow();
  });

  it("shows only the last four characters", () => {
    expect(keyHint("sk-proj-abcdef1234567890")).toBe("7890");
    expect(keyHint("short")).toBe("");
  });
});

function row(slot: "chat" | "vision", over: Partial<StoredAiSetting> & { apiKey?: string | null } = {}): StoredAiSetting {
  const { apiKey = "sk-db-key-0000000001", ...rest } = over;
  return { slot, preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-db", apiKeyEnc: apiKey ? sealSecret(apiKey, SECRET) : null, keyHint: apiKey ? keyHint(apiKey) : null, updatedAt: new Date(), ...rest };
}

const ENV = { LLM_PROVIDER: "anthropic", LLM_MODEL: "claude-env", ANTHROPIC_API_KEY: "sk-ant-env-key-12345678" };

describe("effective AI configuration: database over env", () => {
  it("uses the env vars when nothing is saved", () => {
    const ai = resolveEffectiveAi([], ENV, SECRET);
    expect(ai.chat).toMatchObject({ source: "env", provider: "anthropic", model: "claude-env", apiKey: "sk-ant-env-key-12345678", preset: "anthropic", name: "Claude" });
    expect(ai.visionSame).toBe(true);
    expect(ai.vision).toBe(ai.chat);
  });

  it("reports nothing configured without env or saved settings", () => {
    const ai = resolveEffectiveAi([], {}, SECRET);
    expect(ai.chat.source).toBe("none");
    expect(isEffectiveConfigured(ai.chat)).toBe(false);
  });

  it("prefers the saved main model over the env vars", () => {
    const ai = resolveEffectiveAi([row("chat")], ENV, SECRET);
    expect(ai.chat).toMatchObject({ source: "db", provider: "openai-compatible", model: "gpt-db", apiKey: "sk-db-key-0000000001", keyHint: "0001" });
    expect(isEffectiveConfigured(ai.chat)).toBe(true);
    expect(ai.vision).toBe(ai.chat);
  });

  it("uses a separate vision model when one is saved", () => {
    const ai = resolveEffectiveAi([row("chat"), row("vision", { preset: "qwen", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-vl", apiKey: "sk-qwen-key-00000002" })], ENV, SECRET);
    expect(ai.visionSame).toBe(false);
    expect(ai.vision).toMatchObject({ source: "db", model: "qwen-vl", apiKey: "sk-qwen-key-00000002", name: "Qwen", preset: "qwen" });
    expect(ai.chat.model).toBe("gpt-db");
  });

  it("lends the main model's key to a keyless vision setting only at the very same address", () => {
    const sameAddress = resolveEffectiveAi([row("chat"), row("vision", { model: "gpt-vision", apiKey: null })], ENV, SECRET);
    expect(sameAddress.vision).toMatchObject({ model: "gpt-vision", apiKey: "sk-db-key-0000000001" });
    const elsewhere = resolveEffectiveAi([row("chat"), row("vision", { baseUrl: "https://evil.example/v1", apiKey: null })], ENV, SECRET);
    expect(elsewhere.vision.apiKey).toBeUndefined();
    // 同地址但接口风格不同也不借
    const otherKind = resolveEffectiveAi([row("chat"), row("vision", { kind: "anthropic", apiKey: null })], ENV, SECRET);
    expect(otherKind.vision.apiKey).toBeUndefined();
  });

  it("treats a key it cannot decrypt (AUTH_SECRET changed) as not configured", () => {
    const ai = resolveEffectiveAi([row("chat")], ENV, "a-different-auth-secret-9");
    expect(ai.chat.keyUnreadable).toBe(true);
    expect(ai.chat.apiKey).toBeUndefined();
    expect(isEffectiveConfigured(ai.chat)).toBe(false);
  });

  it("accepts keyless local servers", () => {
    const ai = resolveEffectiveAi([row("chat", { preset: "ollama", baseUrl: "http://localhost:11434/v1", model: "llama3.1", apiKey: null })], {}, SECRET);
    expect(ai.chat).toMatchObject({ source: "db", apiKey: undefined, name: "Ollama" });
    expect(isEffectiveConfigured(ai.chat)).toBe(true);
  });
});
