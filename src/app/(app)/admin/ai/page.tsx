import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { AiSettings } from "@/components/ai-settings/ai-settings";
import { GuestAiSettings } from "@/components/ai-settings/guest-ai-settings";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "AI 模型" };

/**
 * 「管理 → AI 模型」。从需要 AI 的地方跳来时带 `?back=<路径>`，顶上给一个返回按钮。
 * 演示访客看到的是自带 key 的表单（key 只存在访客浏览器里），看不到服务器的设置。
 */
export default async function AdminAiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireRole("ADMIN", "/admin/ai");
  const raw = (await searchParams).back;
  const back = raw ? sanitizeCallbackPath(raw) : null;
  return (
    <div className="mx-auto max-w-3xl px-6 pb-24 pt-8">
      {back && (
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3 text-muted-foreground">
          <Link href={back}>
            <ArrowLeft className="h-4 w-4" />
            返回
          </Link>
        </Button>
      )}
      <h1 className="text-xl font-semibold tracking-tight">AI 模型</h1>
      {actor.guest ? <GuestAiSettings /> : <AiSettings readOnly={false} />}
    </div>
  );
}
