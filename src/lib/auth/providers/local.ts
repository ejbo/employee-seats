import "server-only";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/db";
import { normalizeEmail, type LoginTicket } from "@/lib/auth/identity";
import { verifyPassword } from "@/lib/auth/password";
import type { LoginMethod } from "@/lib/auth/registry";

/** Local accounts: email + password checked against `User.passwordHash`. */
export function localMethod(): LoginMethod {
  return {
    id: "local",
    label: "Password",
    ui: "password",
    provider: Credentials({
      id: "local",
      name: "Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        const row = email
          ? await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, passwordHash: true } })
          : null;
        // verifyPassword spends the same time when the row or hash is missing.
        const ok = await verifyPassword(password, row?.passwordHash ?? null);
        if (!row || !ok) return null;
        const ticket: LoginTicket = { kind: "user", userId: row.id };
        return { id: row.id, name: row.name, email: row.email, ticket };
      },
    }),
  };
}
