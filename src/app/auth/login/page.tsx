import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CornerDownLeft, TriangleAlert } from "lucide-react";
import { isDemoMode, isSignupEnabled, jbooSettings, publicLoginMethods } from "@/lib/auth";
import { getActor } from "@/lib/auth/guards";
import { needsSetup } from "@/lib/auth/accounts";
import { isReturnableDest, sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { withBasePath } from "@/lib/base-path";
import { JBOO_OIDC_PROVIDER_ID } from "@/lib/jboo/ids";
import { DEFAULT_OIDC_LABEL } from "@/lib/auth/settings";
import { getT } from "@/i18n/server";
import { JbooEmbeddedSignIn } from "@/components/jboo/jboo-embedded-sign-in";
import { DemoSignIn } from "@/components/demo/demo-sign-in";
import { AuthShell, firstParam } from "../auth-shell";
import { ProviderButton } from "./provider-button";
import { PasswordLoginForm } from "./password-login-form";
import { DevLoginForm } from "./dev-login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("auth.login");
  return { title: t("title") };
}

type SearchParams = Record<string, string | string[] | undefined>;

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const callbackUrl = firstParam(sp.callbackUrl) || undefined;
  // 演示模式：访客直接以共享访客账号进入；`/auth/login?owner` 才显示登录表单（管理员用）。
  const ownerForm = isDemoMode && sp.owner !== undefined;

  // 以数据库为准（同登录墙 requireUser）：会话里的用户已不存在 / 已停用时显示登录表单，
  // 而不是把人送回应用、再被登录墙送回来，无限循环。演示访客要求 owner 表单时留在这里（登录后换成自己的会话）。
  const actor = await getActor();
  if (actor && !(ownerForm && actor.guest)) redirect(sanitizeCallbackPath(callbackUrl, basePath));
  if (isDemoMode && !ownerForm) return <DemoSignIn callbackUrl={callbackUrl} />;
  if (await needsSetup()) redirect("/auth/setup");

  // 错误码来自查询串，只保留安全字符后展示给用户（便于转述给管理员排查）。
  const rawError = firstParam(sp.error);
  const errorCode = rawError ? rawError.replace(/[^\w.-]/g, "").slice(0, 64) || "Default" : undefined;

  const returnTo = sanitizeCallbackPath(callbackUrl, basePath);
  const hasReturn = isReturnableDest(returnTo);

  const methods = publicLoginMethods();
  const buttons = methods.filter((m) => m.ui === "button");
  const password = methods.some((m) => m.ui === "password");
  const dev = methods.some((m) => m.ui === "dev");
  // Sign in with Jboo is a redirect flow: inside Jboo's frame it is hidden (the launch token signs in instead).
  const topLevelOnly = (id: string) => (id === JBOO_OIDC_PROVIDER_ID ? "jboo-top-level-only" : undefined);
  const onlyJbooButtons = buttons.length > 0 && buttons.every((m) => m.id === JBOO_OIDC_PROVIDER_ID);
  const t = await getT("auth.login");
  // 内置的按钮文字跟随界面语言；OIDC_DISPLAY_NAME 自定义的名字原样显示。
  const buttonLabel = (m: (typeof buttons)[number]) =>
    m.id === JBOO_OIDC_PROVIDER_ID ? t("jboo") : m.id === "oidc" && m.label === DEFAULT_OIDC_LABEL ? t("sso") : m.label;

  const page = (
    <AuthShell title={t("heading")}>
      {hasReturn && (
        <p className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          <CornerDownLeft className="mt-px h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1">
            {t("returnTo")}
            <span className="mt-0.5 block truncate font-mono text-[11px] text-foreground">{withBasePath(returnTo)}</span>
          </span>
        </p>
      )}

      {errorCode && (
        <div className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-danger">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            {t("notCompleted")}
          </p>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            {t.rich("errorHint", { code: <span className="font-mono text-foreground">{errorCode}</span> })}
          </p>
        </div>
      )}

      <div className="space-y-4">
        {buttons.length > 0 && (
          <div className="space-y-2">
            {buttons.map((m) => (
              <div key={m.id} className={topLevelOnly(m.id)}>
                <ProviderButton providerId={m.id} label={buttonLabel(m)} callbackUrl={callbackUrl} />
              </div>
            ))}
          </div>
        )}

        {buttons.length > 0 && password && (
          <div className={`flex items-center gap-3 text-xs text-subtle ${onlyJbooButtons ? "jboo-top-level-only" : ""}`}>
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>
        )}

        {password && (
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-lift">
            <PasswordLoginForm callbackUrl={callbackUrl} />
            {isSignupEnabled && (
              <Link
                href={callbackUrl ? `/auth/signup?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/auth/signup"}
                className="mt-4 block text-center text-sm text-muted-foreground hover:text-foreground"
              >
                {t("signUp")}
              </Link>
            )}
          </div>
        )}

        {dev && (
          <div className="rounded-2xl border border-dashed border-warning/60 bg-warning/5 p-5">
            <div className="mb-3 text-sm font-semibold">{t("devLogin")}</div>
            <DevLoginForm callbackUrl={callbackUrl} />
          </div>
        )}

        {methods.length === 0 && <p className="text-center text-sm text-danger">{t("noMethods")}</p>}
      </div>
    </AuthShell>
  );

  if (!jbooSettings) return page;
  // Inside Jboo (marked on <html> before first paint) the form gives way to the launch-token sign-in.
  return (
    <>
      <JbooEmbeddedSignIn callbackUrl={callbackUrl} />
      <div className="jboo-standalone-only">{page}</div>
    </>
  );
}
