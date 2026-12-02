import { redirect } from "next/navigation";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";

/**
 * AI 模型只在顶栏「AI 模型」里配置，这里不再有页面。旧链接（`/admin/ai`、`/admin/ai?back=<路径>`）
 * 跳回应用并打开那个对话框（`?ai`，顶栏按钮读到后打开并从地址栏去掉）。
 */
export default async function OldAiSettingsLink({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const back = sanitizeCallbackPath((await searchParams).back);
  const [path, hash = ""] = back.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}ai${hash ? `#${hash}` : ""}`);
}
