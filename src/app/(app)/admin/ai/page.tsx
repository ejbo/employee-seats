import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { AiSettings } from "@/components/ai-settings/ai-settings";

export const metadata: Metadata = { title: "AI 模型" };

export default async function AdminAiPage() {
  const actor = await requireRole("ADMIN", "/admin/ai");
  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <h1 className="text-xl font-semibold tracking-tight">AI 模型</h1>
      {actor.guest && <p className="mt-1 text-sm text-muted-foreground">公开演示不运行 AI，这里只读。</p>}
      <AiSettings readOnly={actor.guest} />
    </div>
  );
}
