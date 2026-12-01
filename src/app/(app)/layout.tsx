import { requireUser } from "@/lib/auth/guards";
import { isDemoMode } from "@/lib/auth";
import { groupOffices, listOfficesWithStats } from "@/lib/offices/queries";
import { AppShell } from "@/components/shell/app-shell";
import { isLLMConfigured } from "@/lib/llm";
import { isAdmin } from "@/lib/permissions";
import type { AssistantState } from "@/components/assistant/state";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // 登录墙：未登录的访客带着当前路径去登录页。
  const actor = await requireUser();
  const offices = await listOfficesWithStats();
  // 「AI 助手」人人可见：配置了模型就能用；没配置时管理员在助手窗口里直接填 key，其他人看到一句说明；
  // 演示访客用自己的 key（只存在访客浏览器里，服务器的模型对访客不可用）
  const assistant: AssistantState = actor.guest ? "byok" : (await isLLMConfigured()) ? "ready" : isAdmin(actor.role) ? "setup" : "unavailable";
  return (
    <AppShell user={actor} groups={groupOffices(offices)} demo={isDemoMode} assistant={assistant}>
      {children}
    </AppShell>
  );
}
