import "server-only";
import Credentials from "next-auth/providers/credentials";
import type { LoginTicket } from "@/lib/auth/identity";
import type { LoginMethod } from "@/lib/auth/registry";
import { DEMO_LOGIN_PROVIDER_ID, GUEST_NAME } from "@/lib/demo/mode";
import { ensureGuestUser } from "@/lib/demo/guest";

/**
 * Demo mode (DEMO_MODE=true): password-less entry as the shared guest account.
 * Not on the login page (`ui: null`): the login page calls `signIn("demo")`
 * itself (components/demo/demo-sign-in.tsx) unless the owner asked for the
 * form (`/auth/login?owner`).
 */
export function demoMethod(): LoginMethod {
  return {
    id: DEMO_LOGIN_PROVIDER_ID,
    label: GUEST_NAME,
    ui: null,
    provider: Credentials({
      id: DEMO_LOGIN_PROVIDER_ID,
      name: GUEST_NAME,
      credentials: {},
      async authorize() {
        const userId = await ensureGuestUser();
        const ticket: LoginTicket = { kind: "user", userId };
        return { id: userId, name: GUEST_NAME, email: null, ticket };
      },
    }),
  };
}
