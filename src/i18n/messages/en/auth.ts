import type zh from "../zh/auth";
import type { Translation } from "@/i18n/core";

const auth: Translation<typeof zh> = {
  fields: {
    name: "Name",
    email: "Email",
    password: "Password",
    passwordHint: "At least 8 characters",
  },
  login: {
    title: "Sign in",
    heading: "Office Seat Map",
    returnTo: "After signing in, you'll go back to",
    notCompleted: "Sign-in didn't finish",
    errorHint: "Try again. If it keeps failing, give your admin the error code {code}.",
    or: "or",
    signUp: "Create an account",
    devLogin: "Dev sign-in",
    devName: "Dev Admin",
    noMethods: "No sign-in method is configured. Check the environment variables.",
    sso: "Single sign-on",
    jboo: "Sign in with Jboo",
    submit: "Sign in",
    wrongCredentials: "Wrong email or password",
    accountDisabled: "This account is disabled. Contact your admin.",
    failed: "Sign-in failed. Try again.",
    devAccountDisabled: "This account is disabled",
    devFailed: "Sign-in failed: enter a valid email",
  },
  setup: {
    title: "Setup",
    heading: "Create the admin account",
    submit: "Create and sign in",
  },
  signup: {
    title: "Sign up",
    heading: "Create an account",
    submit: "Sign up",
    haveAccount: "Have an account? Sign in",
  },
  error: {
    title: "Sign-in error",
    heading: "Sign-in didn't finish",
    code: "Error code: {code}",
    hint: "If this keeps happening, give your admin the error code.",
    retry: "Sign in again",
    home: "Go home",
    reason: {
      configuration: "The server's sign-in settings are wrong (client_id / secret / callback URL).",
      accessdenied: "This account can't sign in.",
      accountdisabled: "This account has been disabled. Contact your admin.",
      domainnotallowed: "This email domain can't sign in here.",
      accountconflict: "This email belongs to another account. Contact your admin.",
      signupclosed: "This account hasn't been set up yet. Contact your admin.",
      verification: "The sign-in link expired or was already used. Sign in again.",
      default: "Something went wrong while signing in.",
    },
  },
  demo: {
    entering: "Entering",
    unavailable: "Can't get in right now. Try again later.",
  },
  embedded: {
    signingIn: "Signing in",
    cookiesBlocked: "Your browser blocked cookies for this embedded page",
    noToken: "No sign-in info came from Jboo",
    unreachable: "Can't reach Jboo right now",
    refused: "Jboo sign-in was refused",
    accountDisabled: "This account is disabled. Contact your admin.",
    notProvisioned: "This Jboo account hasn't been set up yet. Contact your admin.",
    accountConflict: "Account conflict. Contact your admin.",
    otherMethods: "Other ways to sign in",
  },
};

export default auth;
