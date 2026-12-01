import { requireUser } from "@/lib/auth/guards";
import { isDemoMode } from "@/lib/auth";
import { groupOffices, listOfficesWithStats } from "@/lib/offices/queries";
import { AppShell } from "@/components/shell/app-shell";
import { isLLMConfigured } from "@/lib/llm";
import { isAdmin } from "@/lib/permissions";
import type { AssistantState } from "@/components/assistant/assistant-launcher";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // 登录墙：未登录的访客带着当前路径去登录页。
  const actor = await requireUser();
  const offices = await listOfficesWithStats();
  // 「AI 助手」人人可见：配置了模型就能用；没配置时管理员点了去「管理 → AI 模型」，其他人看到一句说明；演示访客同理
  const assistant: AssistantState = actor.guest ? "demo" : (await isLLMConfigured()) ? "ready" : isAdmin(actor.role) ? "setup" : "unavailable";
  return (
    <AppShell user={actor} groups={groupOffices(offices)} demo={isDemoMode} assistant={assistant}>
      {children}
    </AppShell>
  );
}
