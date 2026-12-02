"use client";

import { useState, useTransition } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/client";

export type PasswordSignInError = "wrongCredentials" | "accountDisabled" | "failed";

/** signIn("local") 并回到目标页；初始化 / 注册成功后也走这里。失败时返回 `auth.login.*` 里的文案键。 */
export async function signInWithPassword(email: string, password: string): Promise<PasswordSignInError | null> {
  const res = await signIn("local", { email, password, redirect: false });
  if (!res || res.error) return res?.error === "CredentialsSignin" ? "wrongCredentials" : res?.error === "AccountDisabled" ? "accountDisabled" : "failed";
  return null;
}

export function PasswordLoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const router = useRouter();
  const t = useT("auth");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const error = await signInWithPassword(email, password);
      if (error) {
        setMsg(t(`login.${error}`));
        return;
      }
      // 路由器会自己补 basePath；sanitize 保证不会变成开放重定向。
      router.push(sanitizeCallbackPath(callbackUrl, process.env.NEXT_PUBLIC_BASE_PATH ?? ""));
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="login-email">{t("fields.email")}</Label>
        <Input
          id="login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          autoFocus
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="login-password">{t("fields.password")}</Label>
        <Input
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </div>
      {msg && <p className="text-sm text-danger">{msg}</p>}
      <Button type="submit" disabled={pending} className="h-10 w-full rounded-xl">
        {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
        {t("login.submit")}
      </Button>
    </form>
  );
}
