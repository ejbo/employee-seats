import type { Actor } from "@/lib/auth/guards";
import type { OfficeGroup } from "@/lib/offices/queries";
import type { AssistantState } from "@/components/assistant/state";
import { AssistantLauncher } from "@/components/assistant/assistant-launcher";
import { isAdmin } from "@/lib/permissions";
import { TopBar } from "./top-bar";
import { Sidebar } from "./sidebar";
import { GuideProvider } from "@/components/guide/guide-provider";

export function AppShell({
  user,
  groups,
  demo,
  assistant,
  children,
}: {
  user: Actor;
  groups: OfficeGroup[];
  demo: boolean;
  /** 右下角「AI 助手」的状态（见 assistant/state.ts） */
  assistant: AssistantState;
  children: React.ReactNode;
}) {
  return (
    <GuideProvider userId={user.id}>
      <div className="flex h-dvh flex-col bg-background">
        <TopBar user={user} groups={groups} demo={demo} />
        <div className="flex min-h-0 flex-1">
          <Sidebar user={user} groups={groups} />
          <main className="min-w-0 flex-1 overflow-auto">{children}</main>
        </div>
      </div>
      <AssistantLauncher state={assistant} admin={!user.guest && isAdmin(user.role)} />
    </GuideProvider>
  );
}
