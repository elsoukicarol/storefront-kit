import type { EmailProvider } from "./types";

/** Local development inbox (docker compose): http://localhost:8025. Uses Mailpit's send API. */
export function mailpitProvider(baseUrl: string): EmailProvider {
  return {
    name: "mailpit",
    async send(message) {
      const res = await fetch(new URL("/api/v1/send", baseUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          From: { Email: message.from.email, Name: message.from.name },
          To: [{ Email: message.to }],
          ReplyTo: message.replyTo ? [{ Email: message.replyTo }] : undefined,
          Subject: message.subject,
          HTML: message.html,
          Text: message.text,
        }),
      });
      if (!res.ok) throw new Error(`Mailpit responded ${res.status}: ${await res.text()}`);
    },
  };
}
