import type { EmailMessage, EmailProvider } from "./types";

/** Logs instead of sending (CI, tests). Keeps the last messages in memory for inspection. */
export function consoleProvider(): EmailProvider & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return {
    name: "console",
    sent,
    async send(message) {
      sent.push(message);
      if (sent.length > 50) sent.shift();
      console.info(`[email] to=${message.to} subject=${JSON.stringify(message.subject)}`);
    },
  };
}
