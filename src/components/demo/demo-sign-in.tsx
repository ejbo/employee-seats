"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSession, signIn } from "next-auth/react";
import { ExternalLink, Loader2, MapPinned, RotateCw } from "lucide-react";
import { sanitizeCallbackPath } from "@/lib/auth/callback-path";
import { withBasePath } from "@/lib/base-path";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/** Mirrors DEMO_LOGIN_PROVIDER_ID (src/lib/demo/mode.ts) without pulling the sample dataset into the client bundle. */
const DEMO_PROVIDER = "demo";

type Failure = "failed" | "cookies_blocked";

async function enter(): Promise<Failure | null> {
  try {
    const res = await signIn(DEMO_PROVIDER, { redirect: false });
    if (!res || res.error) return "failed";
  } catch {
    return "failed";
  }
  // Signed in but no session: the browser dropped the cookie (a cross-site <iframe>).
  // Going on would bounce between the app and this page forever.
  const session = await getSession();
  return session?.user?.id ? null : "cookies_blocked";
}

/**
 * The login page in demo mode: signs the visitor in as the shared guest account
 * straight away and goes on to the page that was asked for. Only a failure is
 * ever shown, with a way forward.
 */
export function DemoSignIn({ callbackUrl }: { callbackUrl?: string }) {
  const router = useRouter();
  const t = useT();
  const dest = sanitizeCallbackPath(callbackUrl, process.env.NEXT_PUBLIC_BASE_PATH ?? "");
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    let live = true;
    void enter().then((f) => {
      if (!live) return;
      if (!f) {
        router.replace(dest);
        router.refresh();
      } else {
        setFailure(f);
      }
    });
    return () => {
      live = false;
    };
  }, [attempt, dest, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      {!failure ? (
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label={t("auth.demo.entering")} />
      ) : (
        <div className="animate-rise w-full max-w-xs text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lift">
            <MapPinned className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium">{failure === "cookies_blocked" ? t("auth.embedded.cookiesBlocked") : t("auth.demo.unavailable")}</p>
          {failure === "cookies_blocked" ? (
            <Button className="mt-5" onClick={() => window.open(new URL(withBasePath(dest), window.location.origin).toString(), "_blank", "noopener")}>
              <ExternalLink className="h-4 w-4" />
              {t("common.openInNewWindow")}
            </Button>
          ) : (
            <Button
              className="mt-5"
              onClick={() => {
                setFailure(null);
                setAttempt((n) => n + 1);
              }}
            >
              <RotateCw className="h-4 w-4" />
              {t("common.retry")}
            </Button>
          )}
        </div>
      )}
    </main>
  );
}
