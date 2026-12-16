import { Logger } from '@nestjs/common';
import type { MailTransport, OutgoingMail } from './mail.types';

/**
 * Development and tests: writes each email to the API log instead of sending it, and keeps the last 50 in memory
 * (`sent`) so tests can read them. Nothing leaves the machine.
 */
export class LogTransport implements MailTransport {
  readonly name = 'log';
  readonly sent: OutgoingMail[] = [];
  private readonly logger = new Logger('Mail');

  async send(message: OutgoingMail): Promise<void> {
    this.sent.push(message);
    if (this.sent.length > 50) this.sent.shift();
    const files = message.attachments?.length ? `\n[attached: ${message.attachments.map((a) => a.filename).join(', ')}]` : '';
    this.logger.log(`[${message.kind}] to ${message.to.join(', ')}: ${message.subject}\n${message.text}${files}`);
  }
}
