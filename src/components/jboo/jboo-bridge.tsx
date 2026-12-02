"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useTheme } from "@/components/theme/theme-provider";
import { loginHref } from "@/lib/auth/callback-path";
import { jbooPlaceLabel } from "@/lib/jboo/actions";
import { useT } from "@/i18n/client";
import { EMBEDDED_ATTR, isEmbeddedWindow, launchToken, signInWithLaunchToken, subOfToken, whenJboo } from "./sdk";

/**
 * Runs inside Jboo only (root layout mounts it when Jboo is configured; it does
 * nothing on our own site):
 *   - the theme follows Jboo's (`Jboo.onTheme`);
 *   - the session belongs to the person Jboo says is here — a different Jboo
 *     account on the same browser (Jboo signed out, someone else signed in)
 *     must not inherit the last person's session from the iframe's cookie jar;
 *   - rich presence ("Viewing Shanghai HQ · 3F", in the UI language) while on an office or floor.
 * Signing in from nothing happens on the login page (jboo-embedded-sign-in).
 * In demo mode everyone is the shared guest, so the session is left alone.
 */
export function JbooBridge({ demo = false }: { demo?: boolean }) {
  const { setTheme } = useTheme();

  // Same as the theme class: a dev Strict Mode remount drops the mark the inline script put on <html>.
  useLayoutEffect(() => {
    if (isEmbeddedWindow() && !document.documentElement.hasAttribute(EMBEDDED_ATTR)) {
      document.documentElement.setAttribute(EMBEDDED_ATTR, "");
    }
  }, []);

  useEffect(() => {
    if (!isEmbeddedWindow()) return;
    let live = true;
    void whenJboo().then((sdk) => {
      if (!sdk || !live) return;
      sdk.onTheme((t) => {
        if (live && (t?.mode === "light" || t?.mode === "dark")) setTheme(t.mode);
      });
      // In the web iframe the theme arrives with the host's answer to connect().
      sdk.connect().catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [setTheme]);

  return (
    <>
      {!demo && <SameJbooPerson />}
      <Presence />
    </>
  );
}

function SameJbooPerson() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const checked = useRef(false);
  const jbooSub = session?.user?.jbooSub ?? null;

  useEffect(() => {
    if (status !== "authenticated" || checked.current || !isEmbeddedWindow()) return;
    checked.current = true;
    void (async () => {
      const token = await launchToken();
      const sub = token ? subOfToken(token) : null;
      if (!sub || sub === jbooSub) return;
      const result = await signInWithLaunchToken();
      if (result.ok) {
        router.refresh();
      } else if (jbooSub) {
        // The session is another Jboo person's and this one could not be signed in: never keep it.
        await signOut({ redirect: false });
        router.replace(loginHref(`${window.location.pathname}${window.location.search}`));
      }
    })();
  }, [status, jbooSub, router]);

  return null;
}

function Presence() {
  const { status } = useSession();
  const pathname = usePathname();
  const t = useT("shell");
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated" || !isEmbeddedWindow()) return;
    let live = true;
    void (async () => {
      const label = pathname.startsWith("/offices/") ? await jbooPlaceLabel(pathname).catch(() => null) : null;
      const sdk = live ? await whenJboo() : null;
      if (!sdk || !live) return;
      const details = label ? t("activity", { place: label }) : "";
      if (details === (last.current ?? "")) return;
      last.current = details;
      (details ? sdk.setActivity({ details }) : sdk.clearActivity()).catch(() => {});
    })();
    return () => {
      live = false;
    };
  }, [status, pathname, t]);

  return null;
}
