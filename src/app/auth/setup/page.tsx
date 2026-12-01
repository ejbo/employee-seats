import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/auth/accounts";
import { AuthShell } from "../auth-shell";
import { AccountForm } from "../account-form";

export const metadata: Metadata = { title: "初始化" };

/** 首次运行：还没有任何账号时创建超级管理员；之后这个页面只会跳回登录页。 */
export default async function SetupPage() {
  if (!(await needsSetup())) redirect("/auth/login");
  return (
    <AuthShell title="创建管理员账号">
      <AccountForm endpoint="/api/auth/setup" submitLabel="创建并登录" />
    </AuthShell>
  );
}
