import { describe, expect, it } from "vitest";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";
const t = createTranslator("zh", zh);
const tEn = createTranslator("en", en);
import { AiAddressError, describeProviderFailure, normalizeBaseUrl, pickModel, scrubKey, toModelList } from "@/lib/llm/connect";
import { GUEST_PRESETS, guestPresetFor, isPlausibleKey, isPlausibleModelId, officialAddresses } from "@/lib/llm/byok-shared";
import { publicAppUrl } from "@/lib/public-url";

describe("normalizeBaseUrl", () => {
  it("tidies what people paste from provider docs", () => {
    expect(normalizeBaseUrl("openai", "api.example.com/v1/")).toBe("https://api.example.com/v1");
    expect(normalizeBaseUrl("openai", "https://api.example.com/v1/chat/completions")).toBe("https://api.example.com/v1");
    expect(normalizeBaseUrl("openai", "http://localhost:11434/v1/models")).toBe("http://localhost:11434/v1");
    expect(normalizeBaseUrl("anthropic", "https://api.anthropic.com/v1/messages")).toBe("https://api.anthropic.com");
    expect(normalizeBaseUrl("anthropic", "https://gateway.example.com/anthropic/v1")).toBe("https://gateway.example.com/anthropic");
    expect(normalizeBaseUrl("openai", "  ")).toBeNull();
  });

  it("rejects non-http schemes and credentials in the address", () => {
    expect(() => normalizeBaseUrl("openai", "file:///etc/passwd")).toThrow();
    expect(() => normalizeBaseUrl("openai", "https://user:pass@api.example.com/v1")).toThrow();
  });
});

describe("pickModel", () => {
  const preset = { models: ["model-b", "model-a"], prefer: ["^model-x-\\d+$"] };
  it("starts on the first recommended model the key can use", () => {
    expect(pickModel(preset, [{ id: "model-a" }, { id: "model-b" }])).toBe("model-b");
    expect(pickModel(preset, [{ id: "model-z" }, { id: "model-a" }])).toBe("model-a");
  });
  it("falls back to the preferred pattern, then to the newest listed, then to the preset", () => {
    expect(pickModel(preset, [{ id: "other" }, { id: "model-x-3" }])).toBe("model-x-3");
    expect(pickModel(preset, [{ id: "newest" }, { id: "older" }])).toBe("newest");
    expect(pickModel(preset, [])).toBe("model-b");
  });
});

describe("toModelList", () => {
  it("drops non-chat models and duplicates, newest first", () => {
    const list = toModelList([
      { id: "gpt-a", created: 1_700_000_000 },
      { id: "text-embedding-3-large", created: 1_800_000_000 },
      { id: "gpt-b", created: 1_750_000_000 },
      { id: "gpt-a", created: 1_700_000_000 },
      { id: "models/gemini-x", created: 1_600_000_000 },
    ]);
    expect(list.map((m) => m.id)).toEqual(["gpt-b", "gpt-a", "gemini-x"]);
  });
  it("orders by version number when the provider gives no useful dates", () => {
    expect(toModelList([{ id: "m-2.5" }, { id: "m-10" }, { id: "m-3" }]).map((m) => m.id)).toEqual(["m-10", "m-3", "m-2.5"]);
  });
});

describe("describeProviderFailure", () => {
  it("turns provider errors into something a person can act on", () => {
    expect(describeProviderFailure("OpenAI", 401, '{"error":{"message":"Incorrect API key provided"}}', t)).toMatch(/拒绝了这个 API key/);
    expect(describeProviderFailure("Kimi", 402, '{"error":{"message":"insufficient balance"}}', t)).toMatch(/余额不足/);
    expect(describeProviderFailure("X", 429, "{}", t)).toMatch(/限流/);
    expect(describeProviderFailure("X", 400, '{"error":{"message":"model not found"}}', t)).toContain("model not found");
  });
  it("speaks the request's language", () => {
    expect(describeProviderFailure("OpenAI", 401, '{"error":{"message":"Incorrect API key provided"}}', tEn)).toBe("OpenAI rejected this API key. Check that you copied all of it, or create a new one.");
    expect(describeProviderFailure("X", 503, "{}", tEn)).toContain("X is having trouble (503)");
    const bad = (() => { try { normalizeBaseUrl("openai", "ftp://x.example.com"); } catch (e) { return e; } })();
    expect(bad).toBeInstanceOf(AiAddressError);
    expect((bad as AiAddressError).describe(tEn)).toBe("The address must start with http:// or https://");
    expect((bad as AiAddressError).describe(t)).toBe("地址必须以 http:// 或 https:// 开头");
  });
  it("never echoes a non-JSON body (an internal web page, say) back to the browser", () => {
    const message = describeProviderFailure("X", 200, "<html><body>secret intranet page</body></html>", t);
    expect(message).not.toContain("secret");
    expect(message).toMatch(/不是 AI 接口/);
  });
});

describe("publicAppUrl", () => {
  it("derives the app root (and so the MCP endpoint) from AUTH_URL", () => {
    expect(publicAppUrl("https://seats.example.com")).toBe("https://seats.example.com");
    expect(publicAppUrl("https://example.com/seats/api/auth")).toBe("https://example.com/seats");
    expect(publicAppUrl("https://example.com/seats/api/auth/")).toBe("https://example.com/seats");
    expect(publicAppUrl("http://localhost:3000", "/seats")).toBe("http://localhost:3000/seats");
  });
});

describe("scrubKey", () => {
  it("removes every occurrence of the key, plain or URL-encoded", () => {
    const key = "sk-abc/def+ghi=123456";
    expect(scrubKey(`bad key ${key}; again ${key}`, key)).toBe("bad key ••••; again ••••");
    expect(scrubKey(`?key=${encodeURIComponent(key)}`, key)).toBe("?key=••••");
    expect(scrubKey("nothing here", key)).toBe("nothing here");
    expect(scrubKey("text", undefined)).toBe("text");
  });
});

describe("guest presets (bring-your-own-key)", () => {
  it("offer only providers with official https addresses: no custom, local or LAN endpoints", () => {
    expect(GUEST_PRESETS.length).toBeGreaterThan(10);
    for (const p of GUEST_PRESETS) {
      expect(p.local || p.noKey || p.id === "custom").toBeFalsy();
      for (const a of officialAddresses(p)) {
        const host = new URL(a).hostname;
        expect(a.startsWith("https://")).toBe(true);
        expect(host).not.toMatch(/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/);
      }
    }
    expect(GUEST_PRESETS.map((p) => p.id)).not.toEqual(expect.arrayContaining(["custom"]));
    for (const id of ["ollama", "lmstudio", "vllm", "custom"]) expect(guestPresetFor(id, "sk-whatever-123")).toBeUndefined();
  });
  it("send a recognisable key to its own provider, but only when the requested provider is valid", () => {
    expect(guestPresetFor("deepseek", "sk-ant-api03-xyz")?.id).toBe("anthropic");
    expect(guestPresetFor("deepseek", "sk-plain-123456")?.id).toBe("deepseek");
    expect(guestPresetFor("ollama", "sk-ant-api03-xyz")).toBeUndefined();
  });
  it("check key and model shapes", () => {
    expect(isPlausibleKey("sk-1234")).toBe(false);
    expect(isPlausibleKey("sk-12345")).toBe(true);
    expect(isPlausibleKey("sk-1234 5678")).toBe(false);
    expect(isPlausibleModelId("anthropic/claude-sonnet-5.5")).toBe(true);
    expect(isPlausibleModelId("doubao-seed-2-1-lite-260915")).toBe(true);
    expect(isPlausibleModelId("../admin")).toBe(false);
    expect(isPlausibleModelId("a b")).toBe(false);
  });
});
