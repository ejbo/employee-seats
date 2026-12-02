import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/auth/accounts";
import { getT } from "@/i18n/server";
import { AuthShell } from "../auth-shell";
import { AccountForm } from "../account-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("auth.setup");
  return { title: t("title") };
}

/** 首次运行：还没有任何账号时创建超级管理员；之后这个页面只会跳回登录页。 */
export default async function SetupPage() {
  if (!(await needsSetup())) redirect("/auth/login");
  const t = await getT("auth.setup");
  return (
    <AuthShell title={t("heading")}>
      <AccountForm endpoint="/api/auth/setup" submitLabel={t("submit")} />
    </AuthShell>
  );
}
