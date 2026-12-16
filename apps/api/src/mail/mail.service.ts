import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { MAIL_TRANSPORT, type MailMessage, type MailTransport } from './mail.types';

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * Sends email after a change has been saved. A failed email never undoes or fails the change: it is logged, and the
 * person can still see the result on screen. Call it after the database transaction, not inside it.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');

  constructor(@Inject(MAIL_TRANSPORT) private readonly transport: MailTransport, private readonly config: ConfigService<Env, true>) {}

  /** The console's address, for links in staff emails. */
  get consoleUrl() { return this.config.get('CONSOLE_URL', { infer: true }); }
  /** The Client Portal's address, for links in client emails. */
  get portalUrl() { return this.config.get('PORTAL_URL', { infer: true }); }

  /** The team address client emails of a workspace reply to. */
  replyToFor(scheme: 'sea' | 'inland'): string {
    return scheme === 'sea' ? this.config.get('MAIL_REPLY_TO_SEA', { infer: true }) : this.config.get('MAIL_REPLY_TO_INLAND', { infer: true });
  }

  /** Answers the addresses it went to (none when there was no valid address or sending failed). */
  async send(message: MailMessage): Promise<string[]> {
    const to = [...new Set((Array.isArray(message.to) ? message.to : [message.to]).map((x) => x.trim().toLowerCase()).filter((x) => EMAIL.test(x)))];
    if (!to.length) return [];
    // Client emails ask people to reply, so a reply must reach a person: the sharer, or the workspace's team.
    const replyTo = message.replyTo ?? (message.scheme ? this.replyToFor(message.scheme) : undefined);
    try {
      await this.transport.send({ ...message, to, from: this.config.get('MAIL_FROM', { infer: true }), ...(replyTo ? { replyTo } : {}) });
      return to;
    } catch (e) {
      this.logger.error(`Could not send ${message.kind} to ${to.join(', ')}: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    }
  }
}
