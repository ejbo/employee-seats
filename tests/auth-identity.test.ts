import { describe, expect, it } from "vitest";
import { displayNameOf, emailDomainAllowed, identityFromOidcClaims, normalizeEmail } from "@/lib/auth/identity";
import { resolveAuthSettings, type AuthEnvInput } from "@/lib/auth/settings";

describe("normalizeEmail", () => {
  it("trims, lower-cases and validates", () => {
    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(normalizeEmail("ａｌｉｃｅ@example.com")).toBe("alice@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail("a@b")).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
    expect(normalizeEmail(undefined)).toBeNull();
  });
});

describe("emailDomainAllowed", () => {
  it("allows everyone when the list is empty", () => {
    expect(emailDomainAllowed("x@anything.org", [])).toBe(true);
  });
  it("matches the domain and its subdomains, case-insensitively", () => {
    const list = ["example.com", "@Corp.example"];
    expect(emailDomainAllowed("a@example.com", list)).toBe(true);
    expect(emailDomainAllowed("a@mail.example.com", list)).toBe(true);
    expect(emailDomainAllowed("a@CORP.example", list)).toBe(true);
    expect(emailDomainAllowed("a@badexample.com", list)).toBe(false);
    expect(emailDomainAllowed("a@example.com.evil.io", list)).toBe(false);
    expect(emailDomainAllowed(null, list)).toBe(false);
  });
});

describe("identityFromOidcClaims", () => {
  it("maps standard claims", () => {
    const id = identityFromOidcClaims(
      { sub: "u-1", email: "Bob@Example.com", email_verified: true, name: "Bob Li", employee_number: "E-7" },
      { provider: "oidc", employeeNoClaim: "employee_number" },
    );
    expect(id).toEqual({
      provider: "oidc",
      subject: "u-1",
      email: "bob@example.com",
      emailVerified: true,
      name: "Bob Li",
      employeeNo: "E-7",
    });
  });

  it("falls back to preferred_username / upn for the email (Entra ID) and composes CJK names", () => {
    const id = identityFromOidcClaims(
      { sub: "abc", preferred_username: "carol@corp.example", family_name: "王", given_name: "小明" },
      { provider: "oidc" },
    );
    expect(id.email).toBe("carol@corp.example");
    expect(id.emailVerified).toBeNull();
    expect(id.name).toBe("王小明");
    expect(id.employeeNo).toBeNull();
  });

  it("keeps an explicit email_verified=false (string or boolean) and reads dotted claims", () => {
    const id = identityFromOidcClaims(
      { sub: "s", email: "d@x.io", email_verified: "false", ext: { staff_id: 1024 } },
      { provider: "oidc", employeeNoClaim: "ext.staff_id" },
    );
    expect(id.emailVerified).toBe(false);
    expect(id.employeeNo).toBe("1024");
  });

  it("requires a subject", () => {
    expect(() => identityFromOidcClaims({ email: "a@b.io" }, { provider: "oidc" })).toThrow();
  });

  it("displayNameOf prefers name, then the email local part, then the subject", () => {
    expect(displayNameOf({ name: " 张三 ", email: "z@x.io", subject: "s" })).toBe("张三");
    expect(displayNameOf({ name: null, email: "zhang.san@x.io", subject: "s" })).toBe("zhang.san");
    expect(displayNameOf({ name: "", email: null, subject: "sub-9" })).toBe("sub-9");
  });
});

describe("resolveAuthSettings", () => {
  const base: AuthEnvInput = {
    AUTH_LOCAL: true,
    AUTH_ALLOW_SIGNUP: false,
    AUTH_ALLOWED_EMAIL_DOMAINS: [],
    ENABLE_DEV_LOGIN: false,
    SUPER_ADMIN_EMAILS: [],
  };

  it("defaults to local accounts only", () => {
    const s = resolveAuthSettings(base, "production");
    expect(s).toMatchObject({ local: true, signup: false, oidc: null, dev: false });
  });

  it("enables OIDC only with issuer + client id, keeping the issuer verbatim", () => {
    expect(resolveAuthSettings({ ...base, OIDC_ISSUER: "https://idp.example.com/realms/x" }, "production").oidc).toBeNull();
    const s = resolveAuthSettings(
      { ...base, OIDC_ISSUER: "https://auth.example.com/application/o/seats/", OIDC_CLIENT_ID: "seats", OIDC_DISPLAY_NAME: "公司账号登录" },
      "production",
    );
    expect(s.oidc).toEqual({
      issuer: "https://auth.example.com/application/o/seats/",
      clientId: "seats",
      clientSecret: null,
      label: "公司账号登录",
      scope: "openid profile email",
      employeeNoClaim: null,
    });
  });

  it("never enables dev login in production, and signup needs local accounts", () => {
    expect(resolveAuthSettings({ ...base, ENABLE_DEV_LOGIN: true }, "production").dev).toBe(false);
    expect(resolveAuthSettings({ ...base, ENABLE_DEV_LOGIN: true }, "development").dev).toBe(true);
    expect(resolveAuthSettings({ ...base, AUTH_LOCAL: false, AUTH_ALLOW_SIGNUP: true }, "development").signup).toBe(false);
    expect(resolveAuthSettings({ ...base, AUTH_ALLOW_SIGNUP: true }, "development").signup).toBe(true);
  });

  it("normalizes domain and super-admin lists", () => {
    const s = resolveAuthSettings(
      { ...base, AUTH_ALLOWED_EMAIL_DOMAINS: [" @Example.com ", ""], SUPER_ADMIN_EMAILS: [" Boss@Example.com "] },
      "production",
    );
    expect(s.allowedEmailDomains).toEqual(["example.com"]);
    expect(s.superAdminEmails).toEqual(["boss@example.com"]);
  });
});
