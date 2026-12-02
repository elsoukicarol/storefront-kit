import "server-only";

import { env } from "@/server/env";

import { consoleProvider } from "./console";
import { mailpitProvider } from "./mailpit";
import { resendProvider } from "./resend";
import type { EmailProvider } from "./types";

export type { EmailMessage, EmailProvider } from "./types";

let provider: EmailProvider | undefined;

export function emailProvider(): EmailProvider {
  if (!provider) {
    const e = env();
    provider =
      e.EMAIL_PROVIDER === "resend"
        ? resendProvider(e.RESEND_API_KEY!)
        : e.EMAIL_PROVIDER === "mailpit"
          ? mailpitProvider(e.MAILPIT_URL)
          : consoleProvider();
  }
  return provider;
}
