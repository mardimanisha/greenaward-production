/** A file sent with an email, such as a benchmark export. */
export interface MailAttachment {
  filename: string;
  content: string | Buffer;
  contentType: string;
}

/** One email. Plain text always; HTML is optional and built from the same words. */
export interface MailMessage {
  /** One address or several; each gets the same email (all in To). */
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: MailAttachment[];
  /** Where replies go, e.g. the staff member who shared a report. Client emails without one reply to their workspace's team address. */
  replyTo?: string;
  /** The workspace a client email is about (sea or inland). Sets Reply-To to MAIL_REPLY_TO_SEA or MAIL_REPLY_TO_INLAND. */
  scheme?: 'sea' | 'inland';
  /** What caused it, for the log (e.g. "staff.approve"). Never shown to the recipient. */
  kind: string;
}

export type OutgoingMail = Omit<MailMessage, 'to'> & { to: string[]; from: string };

/**
 * How email leaves the API. Pick one with MAIL_TRANSPORT:
 * - `log`: written to the API log, nothing is sent (development, tests).
 * - `smtp`: any SMTP service: Azure Communication Services, Microsoft 365, SendGrid, Mailgun, Brevo, Amazon SES, …
 * A provider with only an HTTP API is another class with the same `send`, registered in mail.module.ts.
 */
export interface MailTransport {
  readonly name: string;
  send(message: OutgoingMail): Promise<void>;
}

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');
