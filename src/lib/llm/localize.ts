import type { Translator } from "@/i18n/core";
import { LLMNetworkError } from "./egress";

/**
 * 网络层失败（egress.ts::LLMNetworkError）默认是英文的日志说法；到了知道请求语言的地方（providers / discover）
 * 换成给人看的话。其他错误原样返回。
 */
export function localizeNetworkError<E>(e: E, t: Translator): E {
  if (e instanceof LLMNetworkError && e.failure && typeof e.describe === "function") e.message = e.describe(t);
  return e;
}
