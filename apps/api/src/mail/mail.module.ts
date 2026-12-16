import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { DevInboxController } from './dev-inbox.controller';
import { InboxTransport } from './inbox.transport';
import { LogTransport } from './log.transport';
import { MailService } from './mail.service';
import { SmtpTransport } from './smtp.transport';
import { MAIL_TRANSPORT, type MailTransport } from './mail.types';

/** Email for every module. MAIL_TRANSPORT picks how it leaves the API; see mail.types.ts. */
@Global()
@Module({
  controllers: [DevInboxController],
  providers: [
    {
      provide: MAIL_TRANSPORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): MailTransport => {
        const kind = config.get('MAIL_TRANSPORT', { infer: true });
        switch (kind) {
          case 'log': return new LogTransport();
          case 'inbox': return new InboxTransport(config.get('MAIL_INBOX_DIR', { infer: true }));
          case 'smtp': return new SmtpTransport(config.get('SMTP', { infer: true })!);
          default: throw new Error(`Unknown MAIL_TRANSPORT: ${String(kind)}`);
        }
      },
    },
    MailService,
  ],
  exports: [MailService, MAIL_TRANSPORT],
})
export class MailModule {}
