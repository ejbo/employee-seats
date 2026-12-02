import NextAuth, { type DefaultSession } from "next-auth";
import { cache as reactCache } from "react";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { buildAuthCookies, embeddableCookies } from "@/lib/auth/cookies";
import { claimsStale, refreshClaims, type ClaimsRow } from "@/lib/auth/claims";
import { jbooSettings, loginMethods } from "@/lib/auth/registry";
import { completeSignIn } from "@/lib/auth/provision";
import type { LoginTicket } from "@/lib/auth/identity";
import { JBOO_IDENTITY_PROVIDER } from "@/lib/jboo/ids";
import type { GlobalRole } from "@/lib/permissions";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: GlobalRole;
      isActive: boolean;
      /** Jboo `sub` when this session came from Jboo (inside Jboo the page checks it is still the same person). */
      jbooSub?: string;
    } & DefaultSession["user"];
  }
  interface User {
    /** Set by every login method; consumed by the signIn callback (see registry.ts). */
    ticket?: LoginTicket;
    /** Our User.id, resolved by the signIn callback. */
    appUserId?: string;
  }
}

import type {} from "next-auth/jwt";

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    role?: GlobalRole;
    isActive?: boolean;
    claimsAt?: number;
    jbooSub?: string;
  }
}

export { isDemoMode, isDevLoginEnabled, isLocalAuthEnabled, isSignupEnabled, jbooSettings, publicLoginMethods } from "@/lib/auth/registry";

// Auth.js 把 basePath 当作它的挂载点：子路径部署时必须包含 Next 的 basePath，
// 否则回调 URL 少了前缀（见 docs/deploy.md）。根部署为 "/api/auth"。
const PUBLIC_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const AUTH_BASE_PATH = `${PUBLIC_BASE_PATH}/api/auth`;

const RAW_AUTH_URL = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";
const USE_SECURE_COOKIES = RAW_AUTH_URL
  ? RAW_AUTH_URL.startsWith("https://")
  : process.env.NODE_ENV === "production";
/** 接入 Jboo 时 cookie 要能活在 Jboo 网页版的跨站 iframe 里（SameSite=None; Secure; Partitioned，见 cookies.ts）。 */
const EMBEDDABLE_COOKIES = embeddableCookies({ jboo: Boolean(jbooSettings), authUrl: RAW_AUTH_URL });
if (jbooSettings && !EMBEDDABLE_COOKIES) {
  console.warn("[auth] Jboo is on but AUTH_URL is not https: sign-in can't survive inside the Jboo web app's iframe (the desktop app is fine).");
}

const CLAIMS_SELECT = { id: true, name: true, email: true, role: true, isActive: true } as const;

const memo: <T extends (...args: never[]) => unknown>(fn: T) => T =
  typeof reactCache === "function" ? reactCache : (fn) => fn;
const loadClaims = memo(async (userId: string): Promise<ClaimsRow | null> =>
  prisma.user.findUnique({ where: { id: userId }, select: CLAIMS_SELECT }),
);

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: env.AUTH_SECRET,
  basePath: AUTH_BASE_PATH,
  trustHost: true,
  session: { strategy: "jwt" },
  providers: loginMethods.map((m) => m.provider),
  useSecureCookies: USE_SECURE_COOKIES,
  // 应用独享的 cookie 名与路径（共享主机上不会与邻居应用互相踩踏）。
  cookies: buildAuthCookies({ basePath: PUBLIC_BASE_PATH, secure: USE_SECURE_COOKIES, embeddable: EMBEDDABLE_COOKIES }),
  // @auth/core 会把这两个路径原样写进 Location，需要自带部署前缀。
  pages: {
    signIn: `${PUBLIC_BASE_PATH}/auth/login`,
    error: `${PUBLIC_BASE_PATH}/auth/error`,
  },
  callbacks: {
    // 所有登录方式的唯一出口：把 ticket 落到 User 行上（provision.ts）。
    async signIn({ user }) {
      if (!user.ticket) return false;
      const result = await completeSignIn(user.ticket);
      if (!result.ok) return `${PUBLIC_BASE_PATH}/auth/error?error=${result.error}`;
      user.appUserId = result.userId;
      return true;
    },
    async jwt({ token, user, trigger }) {
      if (user?.appUserId) {
        const row = await prisma.user.findUnique({ where: { id: user.appUserId }, select: CLAIMS_SELECT });
        if (!refreshClaims(token, row)) return null;
        const ticket = user.ticket;
        token.jbooSub = ticket?.kind === "identity" && ticket.identity.provider === JBOO_IDENTITY_PROVIDER ? ticket.identity.subject : undefined;
      } else if (typeof token.uid === "string" && (trigger === "update" || claimsStale(token))) {
        // 用户已删除 / 停用（或换了数据库）：结束会话，而不是带着一个查无此人的 JWT 在登录页与应用之间来回跳。
        return refreshClaims(token, await loadClaims(token.uid));
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.uid === "string" ? token.uid : "";
        session.user.name = typeof token.name === "string" ? token.name : session.user.name;
        session.user.email = typeof token.email === "string" ? token.email : "";
        session.user.role = (token.role as GlobalRole | undefined) ?? "USER";
        session.user.isActive = token.isActive !== false;
        if (typeof token.jbooSub === "string") session.user.jbooSub = token.jbooSub;
      }
      return session;
    },
  },
});
