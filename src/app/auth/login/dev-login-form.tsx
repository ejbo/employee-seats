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

export function DevLoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const router = useRouter();
  const t = useT("auth");
  const [email, setEmail] = useState("admin@example.com");
  const [name, setName] = useState(() => t("login.devName"));
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await signIn("dev", { email, name, redirect: false });
      if (!res || res.error) {
        setMsg(res?.error === "AccountDisabled" ? t("login.devAccountDisabled") : t("login.devFailed"));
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
        <Label htmlFor="dev-email">{t("fields.email")}</Label>
        <Input id="dev-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dev-name">{t("fields.name")}</Label>
        <Input id="dev-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      {msg && <p className="text-sm text-danger">{msg}</p>}
      <Button type="submit" disabled={pending} variant="outline" className="h-10 w-full rounded-xl">
        {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
        {t("login.submit")}
      </Button>
    </form>
  );
}
