import nodemailer, { type Transporter } from 'nodemailer';
import type { MailTransport, OutgoingMail } from './mail.types';

export interface SmtpSettings { host: string; port: number; secure: boolean; user?: string; pass?: string }

/**
 * Sends through an SMTP server. Works with Azure Communication Services Email (smtp.azurecomm.net), Microsoft 365
 * (smtp.office365.com), SendGrid, Mailgun, Brevo, Postmark, Amazon SES and most others. Port 587 uses STARTTLS
 * (secure=false), port 465 TLS from the start (secure=true). TLS is required either way.
 */
export class SmtpTransport implements MailTransport {
  readonly name = 'smtp';
  private readonly smtp: Transporter;

  constructor(s: SmtpSettings) {
    this.smtp = nodemailer.createTransport({
      host: s.host, port: s.port, secure: s.secure, requireTLS: !s.secure,
      ...(s.user ? { auth: { user: s.user, pass: s.pass ?? '' } } : {}),
    });
  }

  async send(m: OutgoingMail): Promise<void> {
    await this.smtp.sendMail({
      from: m.from, to: m.to, subject: m.subject, text: m.text, html: m.html, replyTo: m.replyTo,
      attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    });
  }
}
