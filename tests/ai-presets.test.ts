import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { AI_PRESETS, CUSTOM_PRESET_ID, PRESETS_WITH_LOGO, presetById, presetForAddress, presetForKey } from "@/lib/llm/presets";
import { normalizeBaseUrl } from "@/lib/llm/connect";

const real = AI_PRESETS.filter((p) => p.id !== CUSTOM_PRESET_ID);

describe("AI provider presets", () => {
  it("have unique ids and names", () => {
    expect(new Set(AI_PRESETS.map((p) => p.id)).size).toBe(AI_PRESETS.length);
    expect(new Set(AI_PRESETS.map((p) => p.name)).size).toBe(AI_PRESETS.length);
  });

  it("use valid, already-normalized http(s) addresses", () => {
    for (const p of real) {
      for (const address of [p.baseUrl, ...(p.altBaseUrls ?? [])]) {
        const url = new URL(address);
        expect(["http:", "https:"]).toContain(url.protocol);
        // 云端服务一律 https；只有本机服务用 http://localhost
        if (!p.local) expect(url.protocol, p.id).toBe("https:");
        expect(normalizeBaseUrl(p.kind, address), `${p.id} ${address}`).toBe(address);
      }
      if (p.keyUrl) expect(new URL(p.keyUrl).protocol).toBe("https:");
      if (!p.noKey) expect(p.keyUrl, `${p.id} needs a key link`).toBeTruthy();
    }
  });

  it("recommend at least one model for every cloud provider, with notes and vision picks drawn from that list", () => {
    for (const p of real) {
      if (!p.local) expect(p.models.length, p.id).toBeGreaterThan(0);
      expect(new Set(p.models).size, p.id).toBe(p.models.length);
      for (const id of Object.keys(p.notes ?? {})) expect(p.models, `${p.id} note ${id}`).toContain(id);
      for (const id of p.vision ?? []) expect(p.models, `${p.id} vision ${id}`).toContain(id);
      for (const pattern of p.prefer ?? []) expect(() => new RegExp(pattern)).not.toThrow();
    }
  });

  it("cover the mainstream international, Chinese and local providers", () => {
    for (const id of ["openai", "anthropic", "gemini", "xai", "deepseek", "openrouter", "mistral", "groq", "qwen", "zhipu", "zai", "moonshot", "doubao", "minimax", "siliconflow", "ollama", "lmstudio", "vllm", CUSTOM_PRESET_ID]) {
      expect(presetById(id), id).toBeTruthy();
    }
    expect(AI_PRESETS.filter((p) => p.featured).length).toBeGreaterThanOrEqual(6);
  });

  it("ship a logo for every preset that claims one", () => {
    for (const id of PRESETS_WITH_LOGO) {
      expect(presetById(id), id).toBeTruthy();
      expect(existsSync(resolve(__dirname, "../public/providers", `${id}.svg`)), id).toBe(true);
    }
  });
});

describe("key → provider detection", () => {
  it("recognises keys with a distinctive prefix", () => {
    expect(presetForKey("sk-ant-api03-abcdefghijklmnop")?.id).toBe("anthropic");
    expect(presetForKey("  sk-or-v1-abcdefghijklmnop ")?.id).toBe("openrouter");
    expect(presetForKey("sk-proj-abcdefghijklmnop")?.id).toBe("openai");
    expect(presetForKey("sk-svcacct-abcdefghijklmnop")?.id).toBe("openai");
    expect(presetForKey("gsk_abcdefghijklmnop")?.id).toBe("groq");
    expect(presetForKey("xai-abcdefghijklmnop")?.id).toBe("xai");
    expect(presetForKey("AIzaSyabcdefghijklmnop")?.id).toBe("gemini");
  });

  it("does not guess for the generic sk- prefix many providers share", () => {
    expect(presetForKey("sk-0123456789abcdef0123456789abcdef")).toBeUndefined();
    expect(presetForKey("")).toBeUndefined();
    expect(presetForKey(null)).toBeUndefined();
  });

  it("maps a saved address back to its preset, including regional alternates", () => {
    expect(presetForAddress("openai", "https://api.openai.com/v1/")?.id).toBe("openai");
    expect(presetForAddress("openai", "https://api.moonshot.ai/v1")?.id).toBe("moonshot");
    expect(presetForAddress("openai", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1")?.id).toBe("qwen");
    expect(presetForAddress("openai", "https://api.deepseek.com/v1")?.id).toBe("deepseek");
    expect(presetForAddress("anthropic", "https://api.anthropic.com")?.id).toBe("anthropic");
    // 同一地址换了接口风格就不算
    expect(presetForAddress("anthropic", "https://api.openai.com/v1")).toBeUndefined();
    expect(presetForAddress("openai", "https://llm.internal.example/v1")).toBeUndefined();
  });
});
