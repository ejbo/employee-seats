"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInWithPassword } from "./login/password-login-form";

/** 首次初始化 / 自助注册：建本地账号，随即用同一组凭据登录。 */
export function AccountForm({
  endpoint,
  submitLabel,
  callbackUrl,
}: {
  endpoint: "/api/auth/setup" | "/api/auth/signup";
  submitLabel: string;
  callbackUrl?: string;
}) {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        await api(endpoint, { method: "POST", json: { name, email, password } });
      } catch (err) {
        setMsg(t.error(err, t("common.createFailed")));
        if (err instanceof ApiClientError && err.code === "already_setup") router.replace("/auth/login");
        return;
      }
      const error = await signInWithPassword(email, password);
      if (error) {
        router.replace("/auth/login");
        return;
      }
      router.push(sanitizeCallbackPath(callbackUrl, process.env.NEXT_PUBLIC_BASE_PATH ?? ""));
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-lift">
      <div className="space-y-1.5">
        <Label htmlFor="acct-name">{t("auth.fields.name")}</Label>
        <Input id="acct-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus required maxLength={64} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="acct-email">{t("auth.fields.email")}</Label>
        <Input id="acct-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="acct-password">{t("auth.fields.password")}</Label>
        <Input
          id="acct-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          placeholder={t("auth.fields.passwordHint")}
          minLength={8}
          required
        />
      </div>
      {msg && <p className="text-sm text-danger">{msg}</p>}
      <Button type="submit" disabled={pending} className="h-10 w-full rounded-xl">
        {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
