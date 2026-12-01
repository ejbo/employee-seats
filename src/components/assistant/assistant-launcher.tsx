"use client";

import dynamic from "next/dynamic";
import type { AssistantState } from "./state";

// 浮窗的开关 / 位置记在 localStorage 里：只在浏览器渲染，避免与服务端渲染的结果不一致
const AssistantDock = dynamic(() => import("./assistant-dock"), { ssr: false });

/** 页面右下角的 AI 助手（入口按钮 + 不挡页面的浮窗）。 */
export function AssistantLauncher({ state, admin }: { state: AssistantState; admin: boolean }) {
  return <AssistantDock state={state} admin={admin} />;
}
