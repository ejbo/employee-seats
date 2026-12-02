import "server-only";
import Credentials from "next-auth/providers/credentials";
import { normalizeEmail, type LoginTicket } from "@/lib/auth/identity";
import type { LoginMethod } from "@/lib/auth/registry";

/**
 * Development login: any email + name, no password. Registered only when
 * ENABLE_DEV_LOGIN=true and NODE_ENV !== "production". Signs in as the existing
 * user with that email (without rebinding it) or creates one.
 */
export function devMethod(): LoginMethod {
  return {
    id: "dev",
    label: "Dev sign-in",
    ui: "dev",
    provider: Credentials({
      id: "dev",
      name: "Dev sign-in",
      credentials: {
        email: { label: "Email", type: "email" },
        name: { label: "Name", type: "text" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        if (!email) return null;
        const name = typeof credentials?.name === "string" ? credentials.name.trim().slice(0, 64) : "";
        const ticket: LoginTicket = {
          kind: "identity",
          identity: { provider: "dev", subject: email, email, emailVerified: true, name: name || null },
          policy: { linkByEmail: true, bindUnbound: false, autoCreate: true, restrictDomains: false },
        };
        return { id: email, name: name || email, email, ticket };
      },
    }),
  };
}
