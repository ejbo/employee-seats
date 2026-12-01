/**
 * AI 助手的状态（app 布局里按当前用户算好）：
 * ready = 服务器配置了模型；setup = 没配置、当前是管理员（窗口里直接给 key 表单）；
 * unavailable = 没配置、不是管理员（一句说明）；byok = 公开演示的访客（用自己的 key，存在浏览器里）。
 */
export type AssistantState = "ready" | "setup" | "unavailable" | "byok";
