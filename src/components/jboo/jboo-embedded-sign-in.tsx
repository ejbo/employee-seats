"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, MapPinned, RotateCw } from "lucide-react";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { withBasePath } from "@/lib/base-path";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import type { TranslatorFor } from "@/i18n/core";
import { EMBEDDED_ATTR, isEmbeddedWindow, signInWithLaunchToken, type JbooSignInFailure } from "./sdk";

/**
 * The login page inside Jboo. The root layout marks <html data-jboo-embedded>
 * before first paint, so the CSS below swaps the login form for this panel
 * without a flash; this signs in with the SDK's launch token and goes on to the
 * page that was asked for. Only a failure is ever shown, with a way to the
 * ordinary form (`data-jboo-embedded="form"`), minus the redirect-only
 * Sign in with Jboo button (`.jboo-top-level-only`), which cannot run in a frame.
 */
const ON = `html[${EMBEDDED_ATTR}]`;
const FORM = `html[${EMBEDDED_ATTR}="form"]`;
const CSS = [
  `html:not([${EMBEDDED_ATTR}]) .jboo-embedded-only,${FORM} .jboo-embedded-only{display:none!important}`,
  `${ON}:not([${EMBEDDED_ATTR}="form"]) .jboo-standalone-only{display:none!important}`,
  `${ON} .jboo-top-level-only{display:none!important}`,
].join("");

const REFUSALS = {
  AccountDisabled: "accountDisabled",
  SignupClosed: "notProvisioned",
  DomainNotAllowed: "notProvisioned",
  AccountConflict: "accountConflict",
} as const;

function describe(f: JbooSignInFailure, t: TranslatorFor<"auth.embedded">): { text: string; code?: string } {
  if (f === "no_token") return { text: t("noToken") };
  if (f === "unreachable") return { text: t("unreachable") };
  if (f === "cookies_blocked") return { text: t("cookiesBlocked") };
  const key = Object.prototype.hasOwnProperty.call(REFUSALS, f.refused) ? REFUSALS[f.refused as keyof typeof REFUSALS] : undefined;
  return { text: key ? t(key) : t("refused"), code: f.refused };
}

export function JbooEmbeddedSignIn({ callbackUrl }: { callbackUrl?: string }) {
  const router = useRouter();
  const t = useT();
  const tEmbedded = useT("auth.embedded");
  const dest = sanitizeCallbackPath(callbackUrl, process.env.NEXT_PUBLIC_BASE_PATH ?? "");
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<JbooSignInFailure | null>(null);

  useEffect(() => {
    if (!isEmbeddedWindow()) return;
    let live = true;
    void signInWithLaunchToken().then((r) => {
      if (!live) return;
      if (r.ok) {
        router.replace(dest);
        router.refresh();
      } else {
        setFailure(r.failure);
      }
    });
    return () => {
      live = false;
    };
  }, [attempt, dest, router]);

  const info = failure ? describe(failure, tEmbedded) : null;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <main className="jboo-embedded-only flex min-h-dvh items-center justify-center bg-background px-4">
        {!info ? (
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label={t("auth.embedded.signingIn")} />
        ) : (
          <div className="animate-rise w-full max-w-xs text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lift">
              <MapPinned className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium">{info.text}</p>
            {info.code && <p className="mt-1.5 font-mono text-xs text-muted-foreground">{info.code}</p>}
            <div className="mt-5 flex justify-center gap-2">
              {failure === "cookies_blocked" ? (
                <Button
                  onClick={() => window.open(new URL(withBasePath(dest), window.location.origin).toString(), "_blank", "noopener")}
                >
                  <ExternalLink className="h-4 w-4" />
                  {t("common.openInNewWindow")}
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    setFailure(null);
                    setAttempt((n) => n + 1);
                  }}
                >
                  <RotateCw className="h-4 w-4" />
                  {t("common.retry")}
                </Button>
              )}
              <Button variant="ghost" onClick={() => document.documentElement.setAttribute(EMBEDDED_ATTR, "form")}>
                {t("auth.embedded.otherMethods")}
              </Button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
