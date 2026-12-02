export type EmailMessage = {
  to: string;
  from: { email: string; name: string };
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
};

/** Anything that can deliver an email. Swap providers via EMAIL_PROVIDER. */
export type EmailProvider = {
  name: string;
  send(message: EmailMessage): Promise<void>;
};
