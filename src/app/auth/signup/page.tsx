import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isSignupEnabled } from "@/lib/auth";
import { getActor } from "@/lib/auth/guards";
import { needsSetup } from "@/lib/auth/accounts";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { AuthShell, firstParam } from "../auth-shell";
import { AccountForm } from "../account-form";

export const metadata: Metadata = { title: "注册" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SignupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const callbackUrl = firstParam(sp.callbackUrl) || undefined;
  // 以数据库为准：会话里的用户已不存在 / 已停用时按未登录处理（否则与登录墙互相重定向）。
  if (await getActor()) redirect(sanitizeCallbackPath(callbackUrl, process.env.NEXT_PUBLIC_BASE_PATH ?? ""));
  if (await needsSetup()) redirect("/auth/setup");
  if (!isSignupEnabled) redirect("/auth/login");
  const loginHref = callbackUrl ? `/auth/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/auth/login";
  return (
    <AuthShell title="注册账号">
      <AccountForm endpoint="/api/auth/signup" submitLabel="注册并登录" callbackUrl={callbackUrl} />
      <Link href={loginHref} className="mt-4 block text-center text-sm text-muted-foreground hover:text-foreground">
        已有账号，去登录
      </Link>
    </AuthShell>
  );
}
