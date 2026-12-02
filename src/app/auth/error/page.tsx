import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { getT } from "@/i18n/server";
import { AuthFrame } from "../auth-shell";
import { AuthRetryLink } from "./auth-retry-link";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("auth.error");
  return { title: t("title") };
}

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

/** @auth/core error codes (lower-cased) that have their own explanation; anything else gets `default`. */
const REASONS = ["configuration", "accessdenied", "accountdisabled", "domainnotallowed", "accountconflict", "signupclosed", "verification"] as const;
type Reason = (typeof REASONS)[number] | "default";

export default async function AuthErrorPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  let code = firstParam(sp.error).replace(/[^\w.-]/g, "").slice(0, 64) || "Default";
  if (/^(undefined|null)$/i.test(code)) code = "Default";
  const lower = code.toLowerCase();
  const reason: Reason = (REASONS as readonly string[]).includes(lower) ? (lower as Reason) : "default";
  const callbackUrl = firstParam(sp.callbackUrl) || undefined;
  const t = await getT("auth.error");

  return (
    <AuthFrame>
      <div className="animate-rise w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-lift">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-danger/10 text-danger">
          <TriangleAlert className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t(`reason.${reason}`)}</p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 font-mono text-xs text-muted-foreground">{t("code", { code })}</p>
        <p className="mt-4 text-xs text-muted-foreground">{t("hint")}</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <AuthRetryLink
            callbackUrl={callbackUrl}
            className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          />
          <Link
            href="/"
            className="flex h-10 items-center justify-center rounded-lg border border-border px-5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            {t("home")}
          </Link>
        </div>
      </div>
    </AuthFrame>
  );
}
