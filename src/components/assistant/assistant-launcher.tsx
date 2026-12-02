"use client";

import dynamic from "next/dynamic";

// 浮窗的开关 / 位置记在 localStorage 里：只在浏览器渲染，避免与服务端渲染的结果不一致
const AssistantDock = dynamic(() => import("./assistant-dock"), { ssr: false });

/** 页面右下角的 AI 助手（入口按钮 + 不挡页面的浮窗），人人可见；AI 用不了时窗口里只有一句话指回顶栏「AI 模型」。 */
export function AssistantLauncher() {
  return <AssistantDock />;
}
