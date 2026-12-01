"use client";

import { useGuestKey } from "@/lib/ai/byok-client";
import { AiKeyForm, GuestKeyCard } from "./ai-key-form";
import { AI_USES } from "./ai-settings";

/** 演示访客的「AI 模型」：自带 key（只存在本浏览器），助手、户型图识别、照片生成物件都用它。 */
export function GuestAiSettings() {
  const key = useGuestKey();
  return (
    <div className="mt-6 max-w-xl space-y-2">
      {key ? <GuestKeyCard /> : <AiKeyForm mode="guest" autoFocus />}
      <p className="text-xs text-muted-foreground">{[...AI_USES.chat, ...AI_USES.vision].join(" · ")}</p>
    </div>
  );
}
