/** 照片 → GeneratedObject（服务端调用视觉模型）。支持带上一次结果 + 反馈的再生成。 */
import type { Translator } from "@/i18n/core";
import { getProvider } from "@/lib/llm";
import type { LLMMessage, LLMPart, LLMProvider } from "@/lib/llm";
import { explainParseFailure, extractJsonObject } from "@/lib/llm/json";
import { generatedObjectSchema, OBJECT_SYSTEM_PROMPT, type GeneratedObject } from "./object-spec-schema";

export interface RecognizeObjectInput {
  image: { mime: "image/jpeg" | "image/png" | "image/webp"; base64: string };
  prompt?: string;
  previous?: GeneratedObject;
  feedback?: string;
  signal?: AbortSignal;
  /** 用哪个模型（路由按请求选好，见 llm/byok.ts::requestAi）；缺省 = 服务器配置的识图模型 */
  provider?: LLMProvider;
  /** 请求的语言：报错直接给人看；英文界面时物件名与说明用英文 */
  t: Translator;
}

const ENGLISH_TEXT = "\nThe user's interface is in English: write name, part names and assumptions in English.";

export async function recognizeObject(input: RecognizeObjectInput): Promise<{ result: GeneratedObject; raw: string }> {
  const { t } = input;
  const provider = input.provider ?? (await getProvider("vision", t));
  // i18n-exempt: prompt sent to the model
  const parts: LLMPart[] = [{ type: "image", mime: input.image.mime, base64: input.image.base64 }, { type: "text", text: `请把这个物件建成参数化模型。${input.prompt ? `要求：${input.prompt}` : ""}` }];
  const messages: LLMMessage[] = [{ role: "user", content: parts }];
  if (input.previous && input.feedback) {
    messages.push({ role: "assistant", content: JSON.stringify(input.previous) });
    // i18n-exempt: prompt sent to the model
    messages.push({ role: "user", content: `请根据反馈修改后重新输出完整 JSON：${input.feedback}` });
  }
  const reply = await provider.complete({ system: OBJECT_SYSTEM_PROMPT + (t.locale === "en" ? ENGLISH_TEXT : ""), messages, json: true, maxTokens: 6000, signal: input.signal });
  const obj = extractJsonObject(reply.text);
  if (!obj) throw new Error(explainParseFailure(t("ai.server.stageObject"), reply, t));
  const parsed = generatedObjectSchema.safeParse(obj);
  if (!parsed.success) throw new Error(t("ai.server.objectMalformed", { detail: `${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }));
  return { result: parsed.data, raw: reply.text };
}
